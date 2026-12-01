import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { sourceLink, type EditorialRuntime, type RuntimeArticle } from '../data/editorialRuntime';
import { RuntimeArticleSvg } from './RuntimeArticleSvg';

function ArticleBody({ article }: { article: RuntimeArticle }) {
    const { body, insight } = article.locales.zh;
    const source = sourceLink(article.sourceUrl);

    return (
        <div className="space-y-4 leading-relaxed">
            {body.map((block, index) => block.kind === 'paragraph' ? <p key={index}>{block.text}</p> : (
                <figure key={index} className="my-6">
                    <RuntimeArticleSvg svg={block.svg} />
                    <figcaption className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">{block.caption}</figcaption>
                </figure>
            ))}
            {insight && <p className="whitespace-pre-line"><strong>Aiva 洞察</strong>{'　'}{insight}</p>}
            {source && <a href={source} target="_blank" rel="noreferrer" className="underline underline-offset-4">{article.source}</a>}
        </div>
    );
}

export function NewsDetailView({ runtime, error }: { runtime?: EditorialRuntime; error: boolean }) {
    const { id } = useParams();
    const article = runtime?.articles.find(item => item.id === id);
    const title = article?.locales.zh.title ?? (error ? '内容加载失败，请刷新' : runtime ? '未找到稿件' : '正在加载稿件…');
    return (
        <article className="mx-auto max-w-4xl px-6 py-10 text-zinc-900 dark:text-zinc-100" lang="zh">
            <Link to="/" className="mb-6 inline-flex items-center gap-2 rounded-full px-4 py-2 hover:bg-zinc-500/10">
                <ArrowLeft size={18} aria-hidden="true" />返回首页
            </Link>
            <header className="mb-6 border-b border-current/15 pb-6">
                {article && <p className="mb-2 text-sm">{article.source} · <time dateTime={article.occurredAt}>{article.displayDate}</time></p>}
                <h1 role={error ? 'alert' : undefined} className="text-3xl font-bold leading-snug md:text-4xl">{title}</h1>
            </header>
            {article && <ArticleBody article={article} />}
        </article>
    );
}
