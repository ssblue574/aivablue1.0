#!/usr/bin/env python3
"""Collect factual metadata from allow-listed first-party RSS/Atom feeds."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import hashlib
import html
import json
import os
from pathlib import Path
import re
import tempfile
from urllib.error import HTTPError
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
BEIJING = timezone(timedelta(hours=8))
MAX_BYTES = 3_000_000
FETCH_TIMEOUT_SECONDS = 30
MAX_AGE_DAYS = 3
TRACKERS = {"fbclid", "gclid", "mc_cid", "mc_eid", "ref"}
# Avoid even retaining publishers' overt forecasts, questions, or editorial judgements.
OPINION = re.compile(
    r"\?|[？]|\b(?:forecast\w*|predict\w*|speculat\w*|rumou?rs?|expect(?:s|ed|ation\w*)?|"
    r"could|might|will|to (?:launch|release|announce|publish|unveil|introduce|demonstrate|discuss|ship)|plan(?:s|ned)? to|set to|upcoming|coming soon|world.s (?:best|most)|"
    r"breakthrough|revolution(?:ary|izes?)?|opinion|editorial|review|my take|top picks|"
    r"what to (?:expect|know))\b|预计|预测|展望|猜测|传闻|有望|将于|即将|看好|最强",
    re.IGNORECASE,
)


def local_name(tag):
    return tag.rsplit("}", 1)[-1]


def field(element, *names):
    for name in names:
        for child in element:
            if local_name(child.tag) == name:
                return "".join(child.itertext()).strip()
    return ""


def bez_date(raw):
    try:
        if len(raw) == 10:
            return date.fromisoformat(raw)
        try:
            value = datetime.fromisoformat(raw)
        except ValueError:
            value = parsedate_to_datetime(raw)
        if value.tzinfo is None:
            return None  # No guessing the publisher's timezone.
        return value.astimezone(BEIJING).date()
    except (ValueError, TypeError, OverflowError):
        return None


def canonical(raw, hosts):
    try:
        u = urlsplit(raw.strip())
        if u.scheme != "https" or u.hostname not in hosts or u.username is not None \
                or u.password is not None or u.port not in (None, 443) \
                or not u.path.strip("/") or re.search(r"[\x00-\x20\\]", raw):
            return None
        query = sorted((k, v) for k, v in parse_qsl(u.query, keep_blank_values=True)
                       if not k.lower().startswith("utm_") and k.lower() not in TRACKERS)
        return urlunsplit(("https", u.hostname, u.path.rstrip("/"), urlencode(query), ""))
    except ValueError:
        return None


def article_url(entry, hosts):
    for link in entry:
        if local_name(link.tag) == "link" and link.get("rel", "alternate") == "alternate":
            url = canonical(link.get("href") or (link.text or ""), hosts)
            if url:
                return url
    return None


# Only complete dates on official archive records are eligible. The publication
# timestamp of a museum post is never its historical event date.
ARCHIVE_TEMPORAL = "{http://purl.org/dc/terms/}temporal"
MONTHS = {
    name: i for i, name in enumerate(
        ("January", "February", "March", "April", "May", "June", "July",
         "August", "September", "October", "November", "December"), 1
    )
}
MONTH = "|".join(MONTHS)
MONTH_FIRST = re.compile(
    rf"\b(?P<month>{MONTH})\s+(?P<day>\d{{1,2}}),\s+(?P<year>\d{{4}})\b", re.I)
DAY_FIRST = re.compile(
    rf"\b(?P<day>\d{{1,2}})\s+(?P<month>{MONTH})\s+(?P<year>\d{{4}})\b", re.I)
ISO_HISTORY_DATE = re.compile(r"(?<![\d/-])\d{4}-\d{2}-\d{2}(?![\d/-])")


def archive_event_date(entry, title, day):
    dates = set()
    # The temporal-coverage field is not dc:date/Atom published, and must
    # contain a single exact ISO calendar date to be considered.
    explicit = [field(entry, "eventDate")] + [
        "".join(child.itertext()).strip() for child in entry if child.tag == ARCHIVE_TEMPORAL
    ]
    for value in explicit:
        if ISO_HISTORY_DATE.fullmatch(value):
            historical = bez_date(value)
            if historical is not None:
                dates.add(historical)
    for match in ISO_HISTORY_DATE.finditer(title):
        historical = bez_date(match[0])
        if historical is not None:
            dates.add(historical)
    for pattern in (MONTH_FIRST, DAY_FIRST):
        for match in pattern.finditer(title):
            try:
                dates.add(date(int(match["year"]), MONTHS[match["month"].title()], int(match["day"])))
            except ValueError:
                return None
    if len(dates) != 1:
        return None  # Skip ambiguous dates instead of picking one.
    event = next(iter(dates))
    if event.year >= day.year or (event.month, event.day) != (day.month, day.day):
        return None
    return event


def collect_xml(xml, source, day):
    # A feed may include a literal HTML document in CDATA (for example NASA Science).
    # Ignore comments/CDATA only for the declaration check; parse the original XML.
    # Reject NUL-encoded XML rather than letting an alternate encoding hide a DTD.
    markup = re.sub(br"<!--.*?-->|<!\[CDATA\[.*?\]\]>", b"", xml, flags=re.S)
    if b"\0" in xml or re.search(br"<!\s*(?:DOCTYPE|ENTITY)\b", markup, flags=re.I):
        raise ValueError("DTD/entity declarations are not allowed")
    if source.get("feed") == "https://science.nasa.gov/feed/":
        # NASA's root sometimes joins these two namespace attributes without a space.
        # Correct only that exact root token; leave all item text and XML checks intact.
        root_tag = re.search(br"<rss\b[^>]*>", xml[:4096])
        if root_tag:
            a, b = root_tag.span()
            fixed = root_tag[0].replace(b'apod/"xmlns:media=', b'apod/" xmlns:media=', 1)
            xml = xml[:a] + fixed + xml[b:]
    root = ET.fromstring(xml)
    root_type = local_name(root.tag).lower()
    if root_type not in {"rss", "feed", "rdf"}:
        raise ValueError("not an RSS or Atom feed")
    channel = next((x for x in root if local_name(x.tag) == "channel"), None)
    if root_type == "rss" and channel is None:
        raise ValueError("RSS channel missing")
    container = channel if root_type == "rss" else root
    entries = [entry for entry in container if local_name(entry.tag) in {"item", "entry"}]
    allowed = re.compile(source["accept"], re.IGNORECASE)
    output = []
    for entry in entries:
        title = re.sub(r"\s+", " ", html.unescape(field(entry, "title"))).strip()
        if not (5 <= len(title) <= 180) or OPINION.search(title) or not allowed.search(title):
            continue
        if re.search(r"[<>\x00-\x1f\x7f]", title):
            continue
        if source["channel"] == "classic":
            occurred = archive_event_date(entry, title, day)
            if occurred is None:
                continue
            event_type = "archival-reference"
        else:
            # Publication is the observable fact, not a delivery or event date.
            occurred = bez_date(field(entry, "pubDate", "published", "date"))
            if occurred is None or not (0 <= (day - occurred).days <= MAX_AGE_DAYS):
                continue
            event_type = "official-publication"
        url = article_url(entry, source["hosts"])
        if url is None:
            continue
        output.append({
            "id": "feed-" + hashlib.sha256(url.encode("utf-8")).hexdigest()[:24],
            "channel": source["channel"],
            "title": title,
            "occurredAt": occurred.isoformat(),
            "eventType": event_type,
            "sourceName": source["name"],
            "sourceUrl": url,
            "sources": [url],
        })
    return output


class SourceRedirects(HTTPRedirectHandler):
    def __init__(self, hosts):
        self.hosts = hosts

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not canonical(newurl, self.hosts):
            raise HTTPError(req.full_url, code, "unexpected redirect destination", headers, fp)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def download(source):
    hosts = source["hosts"]
    if not canonical(source["feed"], hosts):
        raise ValueError("feed is not on the configured HTTPS source host")
    request = Request(source["feed"], headers={
        "User-Agent": "AivaEditorialQueue/1.0",
        "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml",
    })
    with build_opener(SourceRedirects(hosts)).open(request, timeout=FETCH_TIMEOUT_SECONDS) as response:
        if response.status != 200:
            raise ValueError(f"unexpected HTTP {response.status}")
        body = response.read(MAX_BYTES + 1)
    if len(body) > MAX_BYTES:
        raise ValueError("feed exceeds size limit")
    return body


def capture(config, target, day, fetch=download):
    if target.exists():
        # Do not replace a dated snapshot on rerun, including an intentionally empty one.
        prior = json.loads(target.read_text(encoding="utf-8"))
        if not isinstance(prior, list):
            raise ValueError("existing daily snapshot is not a JSON array")
        print(f"Retained existing snapshot ({len(prior)} candidates)")
        return prior

    merged = {}
    ok = 0
    with ThreadPoolExecutor(max_workers=4) as workers:
        requests = [(source, workers.submit(fetch, source)) for source in config]
        for source, request in requests:
            try:
                items = collect_xml(request.result(), source, day)
            except (OSError, ValueError, ET.ParseError) as error:
                print(f"Source failed: {source['name']}: {error}")
                continue
            ok += 1
            print(f"Source read: {source['name']}: {len(items)} candidates")
            for item in items:
                merged.setdefault(item["sourceUrl"], item)
    if ok == 0:
        raise RuntimeError("No official feed could be read; no daily snapshot was written")
    items = sorted(merged.values(), key=lambda x: (x["occurredAt"], x["id"]), reverse=True)
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False, mode="w",
                                     encoding="utf-8", newline="\n") as file:
        temporary = Path(file.name)
        json.dump(items, file, ensure_ascii=False, indent=2)
        file.write("\n")
    try:
        # Atomic create. An overlapping invocation cannot overwrite the winning file.
        os.link(temporary, target)
    except FileExistsError:
        return capture(config, target, day, fetch)
    finally:
        temporary.unlink()
    print(f"{ok}/{len(config)} official feeds readable; {len(items)} unique candidates: {target.name}")
    return items


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--date", type=date.fromisoformat, default=datetime.now(BEIJING).date())
    specified = args.parse_args()
    filename = ROOT / "data" / "queue" / "candidates" / f"{specified.date.isoformat()}.json"
    config = json.loads((ROOT / "data" / "config" / "queue-sources.json").read_text(encoding="utf-8"))
    capture(config, filename, specified.date)


if __name__ == "__main__":
    main()
