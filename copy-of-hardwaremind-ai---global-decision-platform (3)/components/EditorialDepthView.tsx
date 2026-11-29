import { useRef, useState } from 'react';
import { ArrowLeft, Bookmark, Heart, MessageCircle, Share2 } from 'lucide-react';
import type { EditorialDepthArticle } from '../data/editorialDepthPreview';
import { publicEditorialShareUrl } from '../data/editorialShare';
import { ArticleDiscussion } from './ArticleDiscussion';
import './EditorialDepthView.css';

function useArticleToggle(articleId: string, action: 'like' | 'bookmark') {
    const key = `aiva:editorial:${articleId}:${action}`;
    const [active, setActive] = useState(() => {
        try { return localStorage.getItem(key) === '1'; } catch { return false; }
    });
    return [active, () => {
        const next = !active;
        try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* session state remains available */ }
        setActive(next);
    }] as const;
}

function ArticleFigure({ figure }: { figure: EditorialDepthArticle['sections'][number]['figure'] }) {
    const [expanded, setExpanded] = useState(false);
    return (
        <figure>
            <div className="depth-figure-scroll" role={expanded ? 'region' : undefined}
                tabIndex={expanded ? 0 : undefined} aria-label={expanded ? figure.title : undefined}>
                <img className={expanded ? 'depth-figure-expanded' : undefined} width={640} height={312}
                    src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(figure.svg)}`}
                    alt={`${figure.title}。${figure.description}`} />
            </div>
            <figcaption>
                {figure.before}<a href={figure.source[0]}>{figure.source[1]}</a>{figure.after}
            </figcaption>
            <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? '还原图片' : '放大图片'}
            </button>
        </figure>
    );
}

export function EditorialDepthView({ articleId, depthArticle, onBack, onSignIn, isDark }: {
    articleId: string;
    depthArticle: EditorialDepthArticle;
    onBack: () => void;
    onSignIn: () => void;
    isDark: boolean;
}) {
    const [liked, toggleLike] = useArticleToggle(articleId, 'like');
    const [saved, toggleSaved] = useArticleToggle(articleId, 'bookmark');
    const [showShare, setShowShare] = useState(false);
    const [shareStatus, setShareStatus] = useState('');
    const comments = useRef<HTMLElement>(null);
    const shareUrl = publicEditorialShareUrl(articleId);

    async function share(method: 'system' | 'copy') {
        if (!shareUrl) return;
        setShareStatus('');
        try {
            if (method === 'system') {
                await navigator.share({ url: shareUrl });
                return;
            }
            await navigator.clipboard.writeText(shareUrl);
            setShareStatus('文章链接已复制');
        } catch (error) {
            if (!(error instanceof DOMException && error.name === 'AbortError')) {
                setShareStatus('暂时无法分享，请重试。');
            }
        }
    }

    return (
        <article className={`editorial-depth${isDark ? ' editorial-depth-dark' : ''}`} lang="zh-CN">
            <button type="button" onClick={onBack}><ArrowLeft size={18} aria-hidden="true" />返回</button>
            <header>
                <p className="depth-meta">前沿情报 · <time dateTime="2026-11-28T04:00:00+09:00">2026 年 11 月 28 日</time> · NIMS、东京理科大学</p>
                <h1>{depthArticle.title}</h1>
                <p className="depth-dek">{depthArticle.lead}</p>
            </header>
            {depthArticle.sections.map(section => (
                <section key={section.heading}>
                    <h2>{section.heading}</h2>
                    {section.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
                    <ArticleFigure figure={section.figure} />
                </section>
            ))}
            <section className="depth-sources">
                <h2>原始来源与核验范围</h2>
                <ol>{depthArticle.sources.map(({ link, note }) => (
                    <li key={link[0]}><a href={link[0]}>{link[1]}</a>{note}</li>
                ))}</ol>
            </section>
            <aside className="depth-analysis" aria-labelledby="depth-analysis">
                <h2 id="depth-analysis">Aiva 分析</h2>
                {depthArticle.analysis.map(({ heading, paragraph }) => (
                    <div key={heading}><h3>{heading}</h3><p>{paragraph}</p></div>
                ))}
            </aside>
            <div className="depth-actions" role="group" aria-label="文章互动">
                <button type="button" aria-pressed={liked} onClick={toggleLike}>
                    <Heart size={18} aria-hidden="true" />喜欢
                </button>
                <button type="button" aria-pressed={saved} onClick={toggleSaved}>
                    <Bookmark size={18} aria-hidden="true" />收藏
                </button>
                <button type="button" aria-expanded={showShare} aria-controls="depth-share" onClick={() => setShowShare(!showShare)}>
                    <Share2 size={18} aria-hidden="true" />转发
                </button>
                <button type="button" onClick={() => comments.current?.focus()}>
                    <MessageCircle size={18} aria-hidden="true" />评论
                </button>
                {showShare && (
                    <div id="depth-share" className="depth-share-options">
                        {shareUrl ? (
                            <>
                                {typeof navigator.share === 'function' && (
                                    <button type="button" onClick={() => void share('system')}>系统分享</button>
                                )}
                                <button type="button" onClick={() => void share('copy')}>复制链接</button>
                                {shareStatus && <p role="status">{shareStatus}</p>}
                            </>
                        ) : <p role="status">文章尚未公开</p>}
                    </div>
                )}
            </div>
            <section ref={comments} className="depth-comments" tabIndex={-1} aria-labelledby="depth-comments">
                <h2 id="depth-comments">用户评论</h2>
                <ArticleDiscussion articleId={articleId} onSignIn={onSignIn} />
            </section>
        </article>
    );
}

