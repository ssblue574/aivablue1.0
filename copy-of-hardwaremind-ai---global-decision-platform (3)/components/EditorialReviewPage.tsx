import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
    loadEditorialReviewEntry,
    parseEditorialReviewPath,
    readEditorialEntryToken,
    rememberEditorialReviewEntry,
} from '../data/editorialReviewEntry';
import { editorialReviewPath } from '../data/editorialReviewAccess';
import { EditorialDepthView } from './EditorialDepthView';
import { editorialArtFor } from '../data/editorialArt';
import './EditorialReviewPage.css';

type Result = Awaited<ReturnType<typeof loadEditorialReviewEntry>>;
type ReviewEntry = { token: string; result: Result };

const missingInstructions = '请回到原私有对话，重新打开最新的完整手机审阅入口。';
const expiredInstructions = '请回原私有对话索取新的手机审阅入口。';

export function EditorialReviewPage({ onSignIn }: { onSignIn: () => void }) {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const route = parseEditorialReviewPath(pathname);
    const { linkToken, articleId } = route ?? {};
    const token = route ? linkToken ?? readEditorialEntryToken() : null;
    const [entry, setEntry] = useState<ReviewEntry | null>(null);
    const state = entry?.token === token ? entry.result : null;
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        if (!token) return;
        const request = new AbortController();
        const timeout = window.setTimeout(() => {
            request.abort();
            setEntry({ token, result: { kind: 'unavailable' } });
        }, 15_000);
        void loadEditorialReviewEntry(token, request.signal).then(result => {
            if (request.signal.aborted) return;
            if (result.kind === 'ready') rememberEditorialReviewEntry(token, result.reviewKey);
            setEntry({ token, result });
        }).finally(() => window.clearTimeout(timeout));
        return () => { request.abort(); window.clearTimeout(timeout); };
    }, [token, retry]);

    useEffect(() => {
        if (state?.kind !== 'ready' || !token) return;
        const expire = () => {
            if (Date.now() >= state.expiresAt) setEntry({ token, result: { kind: 'expired' } });
        };
        expire();
        const timeout = window.setTimeout(expire, Math.max(0, state.expiresAt - Date.now()));
        window.addEventListener('focus', expire);
        return () => { window.clearTimeout(timeout); window.removeEventListener('focus', expire); };
    }, [state, token]);

    const keepTokenInPath = Boolean(linkToken && readEditorialEntryToken() !== linkToken);
    const listPath = keepTokenInPath ? editorialReviewPath + '/access/' + linkToken : editorialReviewPath;
    useEffect(() => {
        window.scrollTo(0, 0);
        if (linkToken && state?.kind === 'ready' && !keepTokenInPath) {
            navigate(listPath + (articleId ? '/read/' + articleId : ''), { replace: true });
        }
    }, [articleId, keepTokenInPath, linkToken, listPath, navigate, state?.kind]);

    const ready = state?.kind === 'ready' ? state : null;
    const article = ready && articleId && Object.hasOwn(ready.preview.articles, articleId)
        ? ready.preview.articles[articleId] : null;

    if (article && articleId) return (
        <main className="editorial-review" lang="zh-CN">
            <EditorialDepthView key={articleId} articleId={articleId} depthArticle={article}
                backLabel="返回审阅列表" onBack={() => navigate(listPath)} onSignIn={onSignIn} isDark={false} />
        </main>
    );

    return (
        <main className="editorial-review" lang="zh-CN">
            <section className="editorial-review-list" aria-labelledby="review-heading">
                <h1 id="review-heading">两篇深稿 · 私有审阅</h1>
                {ready && !articleId ? (
                    <ul>
                        {ready.preview.feed.articles.map(({ id }) => {
                            const story = ready.preview.articles[id];
                            const art = editorialArtFor(id);
                            return <li key={id}>
                                <Link to={listPath + '/read/' + id}>
                                    {art && <img src={art.cover.src} alt="" />}
                                    <span>{story.channel === 'frontier' ? '前沿情报' : '初创雷达'}</span>
                                    <strong>{story.title}</strong>
                                </Link>
                            </li>;
                        })}
                    </ul>
                ) : ready ? (
                    <p>此稿件不在本次审阅中。<Link to={listPath}>返回审阅列表</Link></p>
                ) : !token ? (
                    <p role="status">缺少审阅授权。{missingInstructions}</p>
                ) : !state ? (
                    <p role="status">正在打开审阅稿件…</p>
                ) : state.kind === 'expired' || state.kind === 'invalid' ? (
                    <p role="status">{state.kind === 'expired' ? '审阅授权已过期。' : '审阅链接无效。'}{expiredInstructions}</p>
                ) : (
                    <div role="status">
                        <p>暂时无法加载审阅稿件。请检查网络后重试，或回到原私有对话重新打开入口。</p>
                        <button type="button" onClick={() => { setEntry(null); setRetry(value => value + 1); }}>重新加载</button>
                    </div>
                )}
            </section>
        </main>
    );
}