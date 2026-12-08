import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from datetime import date

SCRIPT = Path(__file__).resolve().parents[1] / "collect-queue.py"
spec = importlib.util.spec_from_file_location("aiva_queue_collector", SCRIPT)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
DAY = date(2026, 12, 8)
SITE = {
    "name": "Official Test Lab",
    "channel": "intel",
    "feed": "https://official.example/rss",
    "hosts": ["official.example"],
    "accept": r"\b(?:releases|publishes|launches|introduces)\b",
}


def rss(*items):
    return ("<rss version='2.0'><channel><title>Test</title>" + "".join(items)
            + "</channel></rss>").encode()


def item(title, url, day="Mon, 07 Dec 2026 17:45:00 GMT"):
    return (f"<item><title>{title}</title><link>{url}</link><pubDate>{day}</pubDate>"
            "<description>THIS BODY MUST NEVER BE STORED, including predictions.</description></item>")


class QueueCandidates(unittest.TestCase):
    def test_rss_metadata_and_beijing_date(self):
        doc = rss(item("Lab releases a tool", "https://official.example/tool?utm_source=rss&amp;id=12"))
        [row] = mod.collect_xml(doc, SITE, DAY)
        self.assertEqual(row["occurredAt"], "2026-12-08")
        self.assertEqual(row["sourceUrl"], "https://official.example/tool?id=12")
        self.assertEqual(row["sources"], [row["sourceUrl"]])
        self.assertEqual(row["eventType"], "official-publication")
        self.assertEqual(set(row), {"id", "channel", "title", "occurredAt", "eventType",
                                    "sourceName", "sourceUrl", "sources"})
        self.assertNotIn("THIS BODY", json.dumps(row))

    def test_forecasts_old_future_unknown_date_and_wrong_host_are_rejected(self):
        doc = rss(
            item("Lab releases forecast", "https://official.example/forecast"),
            item("Lab launches next week?", "https://official.example/q"),
            item("Lab releases a tool", "https://outside.example/only"),
            item("Lab releases a tool", "https://official.example/old",
                 "Thu, 03 Dec 2026 17:45:00 GMT"),
            item("Lab publishes a report", "https://official.example/future",
                 "Wed, 09 Dec 2026 08:00:00 GMT"),
            item("Lab introduces an API", "https://official.example/unknown", "bad timestamp"),
        )
        self.assertEqual(mod.collect_xml(doc, SITE, DAY), [])

    def test_atom_uses_published_not_updated_and_ignores_non_alternate_link(self):
        doc = b"""<feed xmlns="http://www.w3.org/2005/Atom">
         <entry><title>Lab publishes research</title><updated>2026-12-08T09:00:00Z</updated>
         <link rel="alternate" href="https://official.example/no-published"/></entry>
         <entry><title>Lab releases tooling</title><published>2026-12-07T18:00:00Z</published>
         <link rel="enclosure" href="https://official.example/not-article"/>
         <link rel="alternate" href="https://official.example/actual?id=3"/>
         </entry></feed>"""
        [row] = mod.collect_xml(doc, SITE, DAY)
        self.assertEqual(row["sourceUrl"], "https://official.example/actual?id=3")

    def test_only_nasa_root_gets_known_namespace_spacing_repair(self):
        feed = rss(item("NASA releases results", "https://science.nasa.gov/results"))
        feed = feed.replace(b"version='2.0'", b'version="2.0" xmlns:apod="https://science.nasa.gov/apod/"xmlns:media="http://search.yahoo.com/mrss/"')
        nasa = {**SITE, "feed":"https://science.nasa.gov/feed/", "hosts":["science.nasa.gov"]}
        self.assertEqual(len(mod.collect_xml(feed, nasa, DAY)), 1)
        with self.assertRaises(mod.ET.ParseError):
            mod.collect_xml(feed, SITE, DAY)

    def test_literal_html_in_cdata_is_ignored_but_xml_dtd_is_rejected(self):
        item_xml = item("Lab publishes results", "https://official.example/results")
        item_xml = item_xml.replace("THIS BODY MUST NEVER BE STORED, including predictions.",
                                  "<![CDATA[<!DOCTYPE html><p>Do not store HTML.</p>]]>")
        feed = rss(item_xml)
        self.assertEqual(len(mod.collect_xml(feed, SITE, DAY)), 1)
        with self.assertRaises(ValueError):
            mod.collect_xml(b"<!DOCTYPE rss>" + feed, SITE, DAY)

    def test_untrusted_markup_not_a_feed(self):
        for doc in (b"<html />", b"<rss />", b"<!DOCTYPE rss><rss />"):
            with self.subTest(doc=doc), self.assertRaises(ValueError):
                mod.collect_xml(doc, SITE, DAY)

    def test_classic_uses_explicit_event_date_on_the_same_calendar_anniversary(self):
        classic = {**SITE, "channel": "classic", "accept": r"\b(?:invented|launched)\b"}
        doc = rss(
            item("Archive: a device launched on December 8, 1985", "https://official.example/archive"),
            item("Archive: Lab invented a device", "https://official.example/no-historic-date"),
            item("Archive: a device launched on 7 December 1985", "https://official.example/not-today"),
            item("Archive: a device launched on 8 December 1985 and 8 December 1986",
                 "https://official.example/ambiguous"),
            item("Archive: a device launched on 2026-12-08", "https://official.example/not-historic"),
            item("Archive: a device launched on 1981-12-08?", "https://official.example/question"),
        )
        [row] = mod.collect_xml(doc, classic, DAY)
        self.assertEqual(row["occurredAt"], "1985-12-08")
        self.assertEqual(row["eventType"], "archival-reference")
        self.assertEqual(row["sourceUrl"], "https://official.example/archive")

    def test_classic_accepts_full_temporal_metadata_not_feed_dates(self):
        classic = {**SITE, "channel": "classic", "accept": r"\b(?:invented|launched)\b"}
        feed = rss(
            item("Archive: Lab invented a device", "https://official.example/dated").replace(
                "</item>", '<dcterms:temporal xmlns:dcterms="http://purl.org/dc/terms/">'
                '1968-12-08</dcterms:temporal></item>'),
            item("Archive: Lab launched a device", "https://official.example/updated-only"),
        )
        [row] = mod.collect_xml(feed, classic, DAY)
        self.assertEqual(row["occurredAt"], "1968-12-08")

    def test_dedup_atomic_rerun_and_partial_source_failure(self):
        doc = rss(
            item("Lab launches a tool", "https://official.example/tool?utm_source=new"),
            item("Lab launches a tool", "https://official.example/tool"),
        )

        def fetch(source):
            if source["name"] == "offline":
                raise TimeoutError("test timeout")
            return doc

        with tempfile.TemporaryDirectory() as tmp:
            snapshot = Path(tmp) / "subdir" / "date.json"
            data = mod.capture([SITE, {**SITE, "name": "offline"}], snapshot, DAY, fetch)
            self.assertEqual(len(data), 1)
            self.assertEqual(len(data[0]["sources"]), 1)
            self.assertEqual(json.loads(snapshot.read_text()), data)
            self.assertEqual(mod.capture([], snapshot, DAY, fetch), data)

    def test_no_sources_is_not_an_empty_success(self):
        with tempfile.TemporaryDirectory() as tmp:
            snapshot = Path(tmp) / "date.json"
            with self.assertRaisesRegex(RuntimeError, "No official feed"):
                mod.capture([SITE], snapshot, DAY, lambda source: b"<html>blocked</html>")
            self.assertFalse(snapshot.exists())


if __name__ == "__main__":
    unittest.main()
