import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, ChevronRight, Play, X } from 'lucide-react';
import type { RuntimeArticle, StandaloneVideo } from '../data/editorialRuntime';
import { launchClips } from '../data/launchMedia';
import { LaunchVideo } from './LaunchVideo';

export type Screening = { video: StandaloneVideo; article?: RuntimeArticle };
export const filmPath = '/videos/launch/';

const titles: Record<string, [string, string]> = {
    'tracecoach': ['TraceCoach 在电路板上标出走线错误', 'Spotting PCB routing errors with TraceCoach'],
    'product-lens-zh': ['Product Lens 把修改意见变成示例', 'Showing a coding agent what to change'],
    'releaselens-demo-zh': ['ReleaseLens 对比两个版本的发布文件', 'Comparing releases with ReleaseLens'],
    'opendive-2048': ['OpenDive 用语音操作 Mac', 'Controlling a Mac by voice with OpenDive'],
    'swoop-turntable': ['Swoop 如何处理临时改口的指令', 'Changing instructions with Swoop'],
    'replicant': ['ReplicantX0X 在同一段节奏里切换鼓组', 'Switching drum kits with ReplicantX0X'],
    'sceneproof': ['SceneProof 核对一段八秒动画', 'Checking an eight-second render with SceneProof'],
    'opensky-shopping': ['Opensky 用语音购物和操作桌面', 'Voice shopping and desktop tasks with Opensky'],
    'formloop-zh': ['FormLoop 从训练记录生成计划', 'From log to training plan with FormLoop'],
    'onemorechar-zh': ['OneMoreChar 找出文字越界的临界点', 'Finding the layout limit with OneMoreChar'],
    'jinbay': ['GenDrawer 对照钢板图纸与孔位', 'Checking steel plate drawings with GenDrawer'],
    'astra': ['GPT-6.3 Astra 展开八层电路板', 'Inside an eight-layer board with GPT-6.3 Astra'],
    'realita': ['商汤 Realita 在生成中切换动作', 'Directing motion with SenseNova Realita'],
    'mate-x8': ['华为 Mate X8 及全场景新品发布会', 'Huawei Mate X8 launch highlights'],
    'huawei-1028': ['华为双十一焕新季发布会回顾', 'Huawei autumn launch highlights'],
    'nvidia': ['NVIDIA GTC 华盛顿特区专题演讲', 'NVIDIA GTC Washington, DC'],
    'wwdc': ['WWDC26 主题演讲', 'WWDC26 keynote'],
    'honor': ['荣耀 700 系列发布会回顾', 'Honor 700 series launch'],
};

const streams = new Map([
    ['https://www.nvidia.cn/gtc/dc/spotlight-sessions/', { file: 'nvidia', duration: '3:22:45' }],
    ['https://developer.apple.com/cn/videos/play/wwdc2026/101/', { file: 'wwdc', duration: '1:16:14' }],
    ['https://www.honor.com/cn/activity/honor-700-series-launch/', { file: 'honor', duration: '1:18:31' }],
]);

export function previewOf({ video, article }: Screening, isZh: boolean) {
    const clips = launchClips.get(video.url);
    const first = clips?.[0] ?? streams.get(video.url);
    const title = first && titles[first.file]?.[isZh ? 0 : 1];
    return {
        file: first?.file,
        poster: first ? filmPath + first.file + '.jpg' : article?.image?.startsWith('/images/') ? article.image : undefined,
        title: title || video.title,
        count: clips?.length ?? 1,
        duration: first?.duration,
    };
}

export function dateLabel(date: string, isZh: boolean) {
    const [year, month, day] = date.split('-').map(Number);
    if (isZh) return year + '年' + month + '月' + day + '日';
    return new Date(year, month - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

type PreviewProps = { item: Screening; isZh: boolean; onPlay: () => void };

export function FilmPreview({ item, isZh, onPlay }: PreviewProps) {
    const { title, poster, count, duration } = previewOf(item, isZh);
    const when = item.video.occurredAt;
    return <li>
        <button className="film-preview" type="button" onClick={onPlay} aria-haspopup="dialog"
            aria-label={(isZh ? '播放 ' : 'Play ') + title}>
            <span className="film-still">
                {poster && <img src={poster} alt="" loading="lazy" decoding="async" />}
                <span className="film-play"><Play size={14} fill="currentColor" aria-hidden="true" /></span>
                {duration && <span className="film-duration">{duration}</span>}
            </span>
            <span className="film-title">{title}</span>
            <span className="film-info">
                <time dateTime={when}>{dateLabel(when, isZh)}</time>
                {count > 1 && <span>{isZh ? count + ' 段视频' : count + ' clips'}</span>}
            </span>
        </button>
    </li>;
}

export function Spotlight({ item, isZh, onPlay }: PreviewProps) {
    const { title, duration } = previewOf(item, isZh);
    return <button type="button" className="launch-feature" onClick={onPlay} aria-haspopup="dialog"
        aria-label={(isZh ? '播放 ' : 'Play ') + title}>
        <img src={filmPath + 'astra-feature.jpg'} fetchPriority="high" alt="" width="1920" height="1080" />
        <span className="feature-copy">
            <span className="feature-credit">OpenAI <span aria-hidden="true">·</span> GPT-6.3 Astra</span>
            <span className="feature-headline">{isZh ? <>八层电路板，<br />逐层展开。</> : <>Eight layers.<br />One board.</>}</span>
            <span className="feature-cta"><Play size={15} fill="currentColor" aria-hidden="true" />
                {isZh ? '播放演示' : 'Play demo'}<span>{duration}</span>
            </span>
        </span>
    </button>;
}

export function ScreeningDialog({ item, isZh, onClose }: Omit<PreviewProps, 'onPlay'> & { onClose: () => void }) {
    const ref = useRef<HTMLDialogElement>(null);
    const { video, article } = item;
    const { title, poster } = previewOf(item, isZh);
    useEffect(() => {
        const modal = ref.current!;
        const previous = document.body.style.overflow;
        const trigger = document.activeElement;
        if (modal.showModal) modal.showModal();
        else modal.setAttribute('open', '');
        modal.querySelector('h2')?.focus({ preventScroll: true });
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = previous;
            modal.close?.();
            if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
        };
    }, []);
    return <dialog ref={ref} className="launch-screen" aria-labelledby="launch-now-playing"
        onCancel={event => { event.preventDefault(); onClose(); }}
        onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
        <div className="screen-body">
            <div className="screen-heading">
                <h2 id="launch-now-playing" tabIndex={-1}>{title}</h2>
                <button type="button" onClick={onClose} aria-label={isZh ? '关闭播放器' : 'Close player'}><X size={20} /></button>
            </div>
            <LaunchVideo video={video} isZh={isZh} poster={poster} startPlaying />
            {video.summary && <p className="screen-summary">{video.summary}</p>}
            <div className="screen-links">
                {article && <Link to={'/news/' + encodeURIComponent(article.id)}>
                    {isZh ? '阅读快讯' : 'Read briefing'}<ChevronRight size={15} />
                </Link>}
                {video.sourceUrl !== video.url && <a href={video.sourceUrl} target="_blank" rel="noopener noreferrer">
                    {isZh ? '官方资料' : 'Official source'}<ArrowUpRight size={15} />
                </a>}
            </div>
        </div>
    </dialog>;
}
