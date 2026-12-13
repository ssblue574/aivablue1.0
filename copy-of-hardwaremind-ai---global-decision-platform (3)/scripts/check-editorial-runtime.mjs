import assert from 'node:assert/strict';
import { assertEditorial, editorialFields } from '../../scripts/editorial-policy.mjs';
import { readFileSync } from 'node:fs';

const { cards, articles, classics, ...extra } = JSON.parse(readFileSync(new URL('../public/editorial-runtime.json', import.meta.url)));
const keys = (value, expected, label) => assert.deepEqual(Object.keys(value).sort(), expected.split(' ').sort(), label);
const hasText = value => typeof value === 'string';
const nullableText = value => value === null || hasText(value);
const ids = list => new Set(list.map(x => x.id));
const approvedId = /^[A-Za-z0-9_-]+$/;
// Legacy records predate admission tracking. Allow only the new fields emitted by merge-inbox.
function admissionFields(record) {
    if (!Object.hasOwn(record, 'admittedOn')) return [];
    const day = record.admittedOn;
    assert.ok(hasText(day) && /^\d{4}-\d{2}-\d{2}$/.test(day)
        && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day, record.id);
    return ['admittedOn'];
}
function policyFields(record) {
    if (!['product','flash'].includes(record.kind)) return [];
    const draft = { ...record, channel: record.kind, title: record.locales?.zh?.title, lead: record.locales?.zh?.lead };
    assertEditorial(draft,record.admittedOn);
    return Object.keys(editorialFields(draft,record.admittedOn));
}
function productFields(card) {
    if (card.kind !== 'product' || !Object.hasOwn(card, 'admittedOn')) return [];
    assert.ok([card.brand, card.model].every(v => hasText(v) && v.trim()), card.id);
    assert.ok(hasText(card.brandCountry) && /^[A-Z]{2}$/.test(card.brandCountry), card.id);
    assert.ok(Array.isArray(card.features) && card.features.length >= 3
        && card.features.every(v => hasText(v) && v.trim()), card.id);
    assert.ok(card.price?.value > 0 && hasText(card.price.currency) && card.price.currency.trim(), card.id);
    for (const value of [card.brandOriginUrl, card.priceSourceUrl]) {
        assert.ok(hasText(value) && /^https:\/\//i.test(value), card.id);
        const url = new URL(value);
        assert.ok(url.hostname.includes('.') && !url.username && !url.password, card.id);
    }
    return ['brand', 'model', 'brandCountry', 'brandOriginUrl', 'features', 'priceSourceUrl'];
}
function checkImage(record) {
    if (Object.hasOwn(record, 'imageLicenseUrl')) {
        assert.ok(typeof record.imageLicenseUrl === 'string' && record.imageLicenseUrl.trim(), record.id);
        const license = new URL(record.imageLicenseUrl);
        assert.ok(['https:', 'http:'].includes(license.protocol) && !license.username && !license.password, record.id);
    }
    assert.ok(approvedId.test(record.id), record.id);
    const render = record.imageStatus === 'official-render';
    const hasPhoto = render || record.imageStatus === 'real';
    assert.ok(hasPhoto || record.imageStatus === 'fallback', record.id);
    if (render) assert.ok(record.kind === 'product' && hasText(record.imageCredit) && record.imageCredit.trim()
        && hasText(record.imageSourceUrl) && /^https:\/\//i.test(record.imageSourceUrl), record.id);
    if (Object.hasOwn(record, 'imageCredit')) assert.ok(hasText(record.imageCredit) && record.imageCredit.trim(), record.id);
    if (Object.hasOwn(record, 'imageSourceUrl')) assert.ok(hasText(record.imageSourceUrl) && /^https?:\/\//i.test(record.imageSourceUrl), record.id);
    assert.ok(hasPhoto ? record.image === `/images/cards/${record.id}.webp`
        : /^\/images\/card-illustrations\/[a-z]+\.svg$/.test(record.image), record.id);
    const image = readFileSync(new URL(`../public${record.image}`, import.meta.url));
    if (hasPhoto) assert.ok(image.subarray(0, 4).toString() === 'RIFF' && image.subarray(8, 12).toString() === 'WEBP', record.id);
    else assert.ok(image.toString().startsWith('<svg '), record.id);
}

assert.equal(Object.keys(extra).length, 0, 'Unexpected runtime root keys');
assert.ok(Array.isArray(cards) && Array.isArray(articles) && Array.isArray(classics));
assert.deepEqual(classics, cards.filter(card => card.kind === 'classic'), 'Classic archive differs from cards');
assert.equal(ids(cards).size, cards.length, 'Duplicate card IDs');
assert.equal(ids(articles).size, articles.length, 'Duplicate article IDs');

for (const card of cards) {
    // imageRights / imageCaption：经典卡与产品卡都要能挂图权与图注，否则合并进来的署名在构建时被拦。
    const optionalCardFields = ['marketDate', 'specs', 'channels', 'story', 'imageCredit', 'imageSourceUrl', 'imageLicenseUrl', 'imageRights', 'imageCaption', 'line'].filter(key => Object.hasOwn(card, key));
    keys(card, ['id', 'name', 'gist', 'source', 'sourceUrl', 'occurredAt', 'channel', 'kind', 'category',
        'image', 'imageStatus', 'market', 'price', 'state', 'risk', 'gap',
        ...optionalCardFields, ...admissionFields(card), ...productFields(card), ...policyFields(card)].join(' '), card.id);
    if (Object.hasOwn(card, 'specs')) {
        assert.ok(Array.isArray(card.specs) && card.specs.length > 0, card.id);
        for (const spec of card.specs) {
            keys(spec, 'label value', card.id);
            assert.ok([spec.label, spec.value].every(value => hasText(value) && value.trim()), card.id);
        }
    }
    if (Object.hasOwn(card, 'story')) {
        const story = card.story;
        keys(story, 'brandLine opening chapters', card.id);
        assert.ok([story.brandLine, story.opening].every(value => hasText(value) && value.trim()), card.id);
        assert.ok(Array.isArray(story.chapters) && story.chapters.length >= 2, card.id);
        for (const chapter of story.chapters) {
            keys(chapter, 'kicker title body facts', card.id);
            assert.ok([chapter.kicker, chapter.title, chapter.body].every(value => hasText(value) && value.trim()), card.id);
            assert.ok(Array.isArray(chapter.facts) && chapter.facts.length === 2, card.id);
            for (const fact of chapter.facts) {
                keys(fact, 'label value', card.id);
                assert.ok([fact.label, fact.value].every(value => hasText(value) && value.trim()), card.id);
            }
        }
    }
    if (Object.hasOwn(card, 'channels')) {
        const channels = card.channels;
        assert.ok(Array.isArray(channels) && channels.length > 0, card.id);
        for (const channel of channels) {
            assert.ok(hasText(channel.name) && channel.name.trim(), card.id);
        }
    }

    if (Object.hasOwn(card, 'marketDate')) {
        const date = card.marketDate;
        assert.ok(date && typeof date === 'object' && card.market && card.kind !== 'classic', card.id);
        keys(date, 'field value sourceUrl', card.id);
        assert.ok(['firstSaleDate', 'announcedDate', 'scheduledSaleDate', 'crowdfundingDate'].includes(date.field), card.id);
        assert.ok(typeof date.value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date.value), card.id);
        assert.ok(!Number.isNaN(Date.parse(date.value)) && new Date(date.value).toISOString().slice(0,10) === date.value, card.id);
        assert.ok(typeof date.sourceUrl === 'string' && /^https?:\/\//i.test(date.sourceUrl), card.id);
    }
    checkImage(card);
    assert.ok(card.id && [card.name, card.gist].every(hasText), card.id);
    assert.ok([card.source, card.sourceUrl, card.occurredAt, card.image, card.market, card.category].every(nullableText), card.id);
    assert.ok(['startup', 'intel'].includes(card.channel), card.id);
    assert.ok(['catalog', 'product', 'classic'].includes(card.kind), card.id);
    assert.ok(card.kind !== 'classic' || card.channel === 'intel', card.id);
    assert.ok(card.state === null || ['在售', '可订', '概念', '停产'].includes(card.state), card.id);
    assert.ok([card.risk, card.gap].every(value => hasText(value) && value.trim()), card.id);
    if (card.price !== null) {
        keys(card.price, 'value currency type', card.id);
        assert.ok(Number.isFinite(card.price.value) && nullableText(card.price.currency) && nullableText(card.price.type), card.id);
    }
}
for (const article of articles) {
    const optional = ['gap', 'founded', 'location', 'customerType', 'stage', 'line'].filter(key => Object.hasOwn(article, key));
    optional.push(...admissionFields(article));
    if (Object.hasOwn(article, 'line')) assert.equal(article.line, '资讯', article.id);
    if (Object.hasOwn(article, 'kind')) {
        assert.ok(['flash', 'headline'].includes(article.kind) && article.channel === 'intel', `${article.id}: unexpected article kind/channel`);
    }
    for (const key of optional) assert.ok(hasText(article[key]) && article[key].trim(), `${article.id} 的 ${key} 为空`);
    keys(article, ['id', 'channel', 'occurredAt', 'displayDate', 'source', 'sourceUrl', 'locales', 'image', 'imageStatus', ...optional, ...policyFields(article), ...['imageCredit', 'imageSourceUrl', 'imageLicenseUrl'].filter(key => Object.hasOwn(article, key)), ...(Object.hasOwn(article, 'kind') ? ['kind'] : [])].join(' '), article.id);
    checkImage(article);
    assert.ok(article.id && ['startup', 'intel'].includes(article.channel), article.id);
    assert.ok([article.occurredAt, article.displayDate, article.source].every(hasText) && nullableText(article.sourceUrl), article.id);
    keys(article.locales, 'zh', article.id);
    const locale = article.locales.zh;
    keys(locale, 'title lead body insight', article.id);
    assert.ok([locale.title, locale.lead, locale.insight].every(hasText) && Array.isArray(locale.body), article.id);
    for (const block of locale.body) {
        if (block.kind === 'paragraph') {
            keys(block, 'kind text', article.id);
            assert.ok(hasText(block.text), article.id);
        } else {
            assert.equal(block.kind, 'figure', article.id);
            keys(block, 'kind svg caption', article.id);
            assert.ok(block.svg.startsWith('<svg') && hasText(block.caption), article.id);
        }
    }
}
console.log(`[editorial] schema valid: ${cards.length} cards, ${articles.length} articles`);
