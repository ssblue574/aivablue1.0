import { useEffect, useRef, useState, type FormEvent } from 'react';
import { articleCommentProof } from '../data/editorialReviewAccess';
import { articleDiscussionClient } from '../services/supabaseService';

type Comment = {
    id: string;
    body: string;
    created_at: string;
    author_label: string;
    is_mine: boolean;
};

type Discussion = { rows: Comment[]; status: 'loading' | 'ready' | 'denied' | 'error' };

export function ArticleDiscussion({ articleId, onSignIn }: {
    articleId: string;
    onSignIn: () => void;
}) {
    const client = articleDiscussionClient;
    const [userId, setUserId] = useState<string | null | undefined>(undefined);
    const [discussion, setDiscussion] = useState<Discussion>({ rows: [], status: 'loading' });
    const [revision, refresh] = useState(0);
    const [body, setBody] = useState('');
    const [posting, setPosting] = useState(false);
    const [postError, setPostError] = useState('');
    const currentUser = useRef<string | null | undefined>(undefined);


    useEffect(() => {
        if (!client) return;
        const { data } = client.auth.onAuthStateChange((_event, session) => {
            const id = session?.user.is_anonymous ? null : session?.user.id ?? null;
            if (id === currentUser.current) return;
            currentUser.current = id;
            setDiscussion({ rows: [], status: 'loading' });
            setBody('');
            setPostError('');
            setUserId(id);
        });
        return () => data.subscription.unsubscribe();
    }, [client]);

    useEffect(() => {
        if (!client || userId === undefined) return;
        const request = new AbortController();
        void articleCommentProof(articleId)
            .then(proof => client.rpc('list_article_comments', {
                p_article_id: articleId,
                p_review_proof: proof,
            }).abortSignal(request.signal))
            .then(({ data, error }) => {
                if (request.signal.aborted) return;
                setDiscussion(error
                    ? { rows: [], status: error.code === '42501' ? 'denied' : 'error' }
                    : { rows: data ?? [], status: 'ready' });
            }).catch(() => {
                if (!request.signal.aborted) setDiscussion({ rows: [], status: 'error' });
            });
        return () => request.abort();
    }, [articleId, client, revision, userId]);

    async function post(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const text = body.trim();
        if (!client || !userId || !text || posting || discussion.status !== 'ready') return;
        setPosting(true);
        setPostError('');
        try {
            const proof = await articleCommentProof(articleId);
            if (currentUser.current !== userId) return;
            const { error } = await client.rpc('post_article_comment', {
                p_article_id: articleId,
                p_body: text,
                p_review_proof: proof,
            });
            if (currentUser.current !== userId) return;
            if (error) {
                setPostError('发表失败，请重试。');
                return;
            }
            setBody('');
            refresh(value => value + 1);
        } catch {
            if (currentUser.current === userId) setPostError('发表失败，请重试。');
        } finally {
            setPosting(false);
        }
    }

    if (!client) return <p>此预览尚未配置隔离评论环境，暂时无法读取或提交评论。</p>;
    if (discussion.status === 'loading') return <p role="status">正在读取评论…</p>;
    if (discussion.status === 'error') return (
        <div>
            <p role="status">暂时无法读取评论。</p>
            <button type="button" onClick={() => {
                setDiscussion({ rows: [], status: 'loading' });
                refresh(value => value + 1);
            }}>重试</button>
        </div>
    );
    if (discussion.status === 'denied') return userId
        ? <p>当前会话无权查看此稿件的评论。</p>
        : <button type="button" onClick={onSignIn}>登录后查看评论</button>;

    return (
        <div className="article-discussion-content">
            {discussion.rows.length ? (
                <ul className="article-comments">
                    {discussion.rows.map(comment => (
                        <li key={comment.id}>
                            <div className="article-comment-meta">
                                <strong>{comment.author_label}{comment.is_mine ? '（我）' : ''}</strong>
                                <time dateTime={comment.created_at}>{new Date(comment.created_at).toLocaleString('zh-CN')}</time>
                            </div>
                            <p>{comment.body}</p>
                        </li>
                    ))}
                </ul>
            ) : <p>暂无评论。</p>}
            {userId ? (
                <form onSubmit={event => void post(event)}>
                    <label htmlFor="article-comment">写评论</label>
                    <textarea id="article-comment" rows={3} maxLength={1000}
                        value={body} onChange={event => setBody(event.target.value)} required />
                    <button type="submit" disabled={posting || !body.trim()}>
                        {posting ? '发表中…' : '发表评论'}
                    </button>
                    {postError && <p role="alert">{postError}</p>}
                </form>
            ) : <button type="button" onClick={onSignIn}>登录后发表评论</button>}
        </div>
    );
}

