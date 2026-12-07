import { Link, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useDisclosureActivation } from '../hooks/useDisclosureActivation';
import { useMemo } from 'react';
import type { EditorialRuntime } from '../data/editorialRuntime';
import { searchPublishedSite } from '../data/siteSearch';

const labels = {
    zh: {product:'发现新品', classic:'经典回顾', intel:'前沿情报', startup:'初创雷达', flash:'发布快讯'},
    en: {product:'Products', classic:'Classics', intel:'Frontier', startup:'Startups', flash:'Launch briefs'},
};

function SearchResultLink({ href, children }: { href: string; children: ReactNode }) {
    const navigate = useNavigate();
    const open = useDisclosureActivation<HTMLAnchorElement>(() => navigate(href), true);
    return <Link className="block py-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
        style={{ touchAction: 'manipulation' }} to={href} {...open}>{children}</Link>;
}

export function SiteSearchView({ query, runtime, error, lang, legacyMilestoneIds }: {
    query: string; runtime?: EditorialRuntime; error: boolean; lang: 'zh' | 'en'; legacyMilestoneIds: Set<string>;
}) {
    const zh = lang === 'zh';
    const results = useMemo(() => runtime && query.trim() ? searchPublishedSite(runtime, query, legacyMilestoneIds) : [],
        [runtime, query, legacyMilestoneIds]);
    return <section className="mx-auto max-w-4xl px-5 py-12 sm:px-8">
        <h1 className="mb-4 text-3xl font-semibold">{zh ? '全站搜索' : 'Search Aiva'}</h1>
        {!query.trim() ? <p>{zh ? '输入品牌、型号或标题。' : 'Enter a brand, model or title.'}</p> :
            error ? <p role="alert">{zh ? '搜索目录加载失败，请刷新重试。' : 'Search data could not be loaded. Please refresh.'}</p> :
            !runtime ? <p role="status">{zh ? '正在搜索…' : 'Searching…'}</p> :
            <>
                <p className="mb-5 opacity-70" role="status">{zh ? `“${query}” · ${results.length} 条结果` : `${results.length} results for “${query}”`}</p>
                {results.length === 0 && <p>{zh ? '没有找到匹配内容，请试试品牌、型号或更短的标题。' : 'No matches. Try a brand, model or shorter title.'}</p>}
                <ul className="divide-y divide-zinc-300 dark:divide-zinc-700">
                    {results.map(result => <li key={result.href}>
                        <SearchResultLink href={result.href}>
                            <p className="mb-1 text-xs opacity-70">{labels[lang][result.group]}</p>
                            <h2 className="text-lg font-semibold">{result.title}</h2>
                            {result.lead && <p className="mt-1 text-sm opacity-75">{result.lead}</p>}
                        </SearchResultLink>
                    </li>)}
                </ul>
            </>}
    </section>;
}
