// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { launchClips, launchVideoFor } from './launchMedia';
import type { RuntimeArticle } from './editorialRuntime';

describe('快讯发布视频', () => {
    it('站内清单和文件一致，播放地址及字幕完整', () => {
        const root = 'public/videos/launch/';
        const files = readdirSync(root);
        const clips = [...launchClips.values()].flat();
        expect(clips.map(c => c.file + '.mp4').sort()).toEqual(files.filter(f => f.endsWith('.mp4')).sort());
        for (const c of clips) {
            expect(c.file).toMatch(/^[a-z0-9-]+$/);
            expect(files).toContain(c.file + '.jpg');
            if (c.captions) expect(readFileSync(root + c.file + '.vtt', 'utf8')).toMatch(/^WEBVTT/);
        }
    });

    it('只有已发布的对应版本可以显示随版演示，保留原有视频优先级', () => {
        const article: RuntimeArticle = JSON.parse(readFileSync('public/editorial-runtime.json', 'utf8'))
            .articles.find((a: RuntimeArticle) => a.id === 'flash-swoop-voice-corrections-20261216');
        const video = launchVideoFor(article)!;
        expect(launchClips.get(video.url)?.map(c => c.file)).toEqual(['swoop-turntable', 'swoop-mobility']);
        expect(launchVideoFor({ ...article, launch: false })).toBeUndefined();
        expect(launchVideoFor({ ...article, kind: 'headline' })).toBeUndefined();
        expect(launchVideoFor({ ...article, sourceUrl: article.sourceUrl + '1' })).toBeUndefined();
        const original = { ...video, url: 'https://example.com/other' };
        expect(launchVideoFor({ ...article, video: original })).toEqual(original);
    });
});
