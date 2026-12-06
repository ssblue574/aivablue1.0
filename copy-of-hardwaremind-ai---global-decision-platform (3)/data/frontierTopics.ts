// Migrate only historical articles reviewed as technology events. Retail listings,
// hardware launches and same-model availability remain available at their original URLs.
const legacyHeadlineTopics = new Map([
    ['llama-cpp-small-test-merge-20261128', '开源与开发工具'],
    ['robots-last-exam-first-release', '机器人研究'],
]);

export function isFrontierHeadline(article: { id: string; channel: string; kind?: string }) {
    if (article.channel !== 'intel') return false;
    if (article.kind !== undefined) return article.kind === 'headline';
    return legacyHeadlineTopics.has(article.id);
}

export function legacyFrontierTopic(id: string) {
    return legacyHeadlineTopics.get(id);
}
