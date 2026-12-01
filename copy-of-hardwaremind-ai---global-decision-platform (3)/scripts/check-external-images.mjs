import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', 'playwright-report', 'test-results', 'e2e']);
const SOURCE_EXTENSIONS = /\.(?:[cm]?[jt]sx?|json|html)$/i;
const IMAGE_FIELD = /(?:^|[A-Z_])(?:images?|imageUrl|imageSources|gallery|thumbnail(?:Url)?|avatar(?:Url)?|poster(?:Url)?|cover(?:Url)?)$/i;
const IMAGE_EXTENSION = /\.(?:avif|bmp|gif|ico|jpe?g|png|svg|tiff?|webp)$/i;
const IMAGE_HOSTS = new Set(['images.unsplash.com', 'picsum.photos', 'images.pexels.com', 'i.ytimg.com', 'img.youtube.com']);
const ownHosts = new Set(['aivablue.netlify.app']);
for (const value of [process.env.URL, process.env.DEPLOY_URL, process.env.DEPLOY_PRIME_URL]) {
    if (value) {
        try { ownHosts.add(new URL(value).hostname); } catch { /* optional Netlify setting */ }
    }
}

async function* sourceFiles(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) yield* sourceFiles(file);
        else if (entry.isFile() && SOURCE_EXTENSIONS.test(entry.name) &&
            !/\.(?:test|spec|d)\.[cm]?[jt]sx?$/.test(entry.name) && !/^(?:package-lock|tsconfig).*\.json$/.test(entry.name)) yield file;
    }
}

function scanFile(file, text, found) {
    function add(value, imageContext, position, id) {
        const src = value.trim();
        if (!/^(?:https?:)?\/\//i.test(src)) return;
        let url;
        try { url = new URL(src, 'https://aivablue.netlify.app'); } catch { return; }
        if (!['http:', 'https:'].includes(url.protocol) || ownHosts.has(url.hostname) || url.username || url.password) return;
        if (!imageContext && !IMAGE_EXTENSION.test(url.pathname) && !IMAGE_HOSTS.has(url.hostname)) return;
        url.hash = '';
        if (!found.has(url.href)) {
            const line = text.slice(0, position).split('\n').length;
            found.set(url.href, { source: path.relative(process.cwd(), file) + ':' + line, ids: new Set() });
        }
        if (id) found.get(url.href).ids.add(id);
    }

    if (/\.html$/i.test(file)) {
        for (const tag of text.matchAll(/<img\b[^>]*>/gi)) {
            const src = tag[0].match(/\s+src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
            if (src) add((src[1] ?? src[2] ?? src[3]).replace(/&amp;/g, '&'), true, tag.index);
        }
        return;
    }

    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    function visit(node, imageContext = false, ownerId) {
        if (ts.isObjectLiteralExpression(node)) {
            const ownId = node.properties.find(property => ts.isPropertyAssignment(property) &&
                (ts.isStringLiteralLike(property.name) ? property.name.text : property.name.getText(source)) === 'id' &&
                ts.isStringLiteralLike(property.initializer));
            ownerId = ownId?.initializer.text ?? ownerId;
        }
        if (ts.isJsxAttribute(node) && node.name.getText(source) === 'src' &&
            ['img', 'imagewithfallback'].includes(node.parent?.parent?.tagName?.getText(source).toLowerCase())) {
            if (node.initializer) visit(node.initializer, true, ownerId);
        } else if (ts.isPropertyAssignment(node) || ts.isVariableDeclaration(node)) {
            if (!node.initializer) return;
            const name = ts.isStringLiteralLike(node.name) ? node.name.text : node.name.getText(source);
            const isImage = IMAGE_FIELD.test(name) || (imageContext && /^(src|url)$/i.test(name));
            visit(node.initializer, isImage, ownerId);
        } else if (ts.isStringLiteralLike(node)) {
            add(node.text, imageContext, node.getStart(source), ownerId);
        } else {
            ts.forEachChild(node, child => visit(child, imageContext, ownerId));
        }
    }
    visit(source);
}

async function checkImages() {
    const found = new Map();
    for await (const file of sourceFiles(process.cwd())) scanFile(file, await readFile(file, 'utf8'), found);
    const entries = [...found].sort(([a], [b]) => a.localeCompare(b));
    const results = [];
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(16, entries.length) }, async () => {
        while (next < entries.length) {
            const index = next++;
            const [url, { source, ids }] = entries[index];
            const reference = `IDs=${[...ids].sort().join(', ') || 'unassigned'}; ${source}`;
            try {
                const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
                if (response.status >= 400) results[index] = { kind: 'http', message: `HTTP ${response.status} ${url} (${reference})` };
            } catch (error) {
                const reason = error.cause?.code ?? error.name;
                results[index] = { kind: 'network', message: `HEAD unavailable (${reason}) ${url} (${reference})` };
            }
        }
    }));
    for (const result of results) {
        if (result) console.warn('[external images] ' + result.message);
    }
    const httpErrors = results.filter(result => result?.kind === 'http').length;
    const unavailable = results.filter(result => result?.kind === 'network').length;
    console.log(`[external images] ${entries.length} unique external URLs checked, ${httpErrors} HTTP 4xx/5xx, ${unavailable} unavailable. Advisory only.`);
}

await checkImages().catch(error => console.warn('[external images] Scan warning: ' + error.message));
