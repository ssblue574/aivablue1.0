import { Language, NewsItem, Product, KeynoteItem, CommunityPost } from './types';
import { NEWS_LIBRARY } from './news';
import { PRODUCT_LIBRARY } from './products';
import { KEYNOTE_LIBRARY } from './keynotes';
import { COMMUNITY_POSTS, getLocalizedCommunityPosts } from './community';
import { toNews, toProduct, toKeynote } from './helpers';
import { generateMilestones } from './generators';

export * from './types';
export * from './news';
export * from './products';
export * from './keynotes';
export * from './community';
export * from './helpers';
export * from './generators';
export * from './homeShowcase';
export * from './productTypes';

export const getNewsFeed = (lang: Language): NewsItem[] => {
    try {
        return NEWS_LIBRARY.map(n => toNews(n, lang)).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    } catch (error) {
        console.error('Error in getNewsFeed:', error);
        return [];
    }
};

// Original catalog records used by existing comparison, favorites and detail links.
export const getLegacyProducts = (lang: Language): Product[] =>
    PRODUCT_LIBRARY.filter(product => !product.isClassic).map(product => toProduct(product, lang));

export const getKeynotes = (lang: Language): KeynoteItem[] => {
    return KEYNOTE_LIBRARY.map(k => toKeynote(k, lang)).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
};

export const getCategories = (lang: Language): string[] => {
    const all = PRODUCT_LIBRARY.map(p => p.locales[lang].category);
    return [lang === 'zh' ? '全部' : 'All', ...Array.from(new Set(all))];
};

export const getCommunityPosts = (lang: Language): CommunityPost[] => getLocalizedCommunityPosts(lang);

const GENERATED_MILESTONES = generateMilestones();

export const getMilestones = (lang: Language): Product[] => {
    // Combine existing classics with generated milestones
    const existingClassics = PRODUCT_LIBRARY.filter(p => p.isClassic).map(p => toProduct(p, lang));
    const generatedMilestones = GENERATED_MILESTONES.map(p => toProduct(p, lang));
    return [...existingClassics, ...generatedMilestones];
};
