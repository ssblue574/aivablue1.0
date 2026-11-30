import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { EditorialDepthArticle, EditorialFigure, EditorialText } from '../data/publicEditorial';
import { editorialArtFor } from '../data/editorialArt';
import './EditorialDepthView.css';

function LinkedText({ parts }: { parts: EditorialText }) {
    return <>{parts.map((part, index) => typeof part === 'string'
        ? part : <a key={index} href={part.href}>{part.text}</a>)}</>;
}

function ArticleFigure({ figure }: { figure: EditorialFigure }) {
    const [expanded, setExpanded] = useState(false);
    return (
        <figure>
            <div className="depth-figure-scroll" role={expanded ? 'region' : undefined}
                tabIndex={expanded ? 0 : undefined} aria-label={expanded ? figure.title : undefined}>
                <img className={expanded ? 'depth-figure-expanded' : undefined} width={figure.width} height={figure.height}
                    src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(figure.svg)}`}
                    alt={figure.title} />
            </div>
            <figcaption>
                <LinkedText parts={figure.caption} />
            </figcaption>
            <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? '还原图片' : '放大图片'}
            </button>
        </figure>
    );
}

function EditorialPlate({ plate, cover = false }: {
    plate: { src: string; alt: string; caption: string };
    cover?: boolean;
}) {
    return <figure className={'depth-plate' + (cover ? ' depth-cover' : '')}>
        <img src={plate.src} alt={plate.alt} decoding="async" loading={cover ? 'eager' : 'lazy'} />
        <figcaption><span>{plate.caption}</span><small>Aiva · AI 概念配图</small></figcaption>
    </figure>;
}

export function EditorialDepthView({ articleId, depthArticle }: { articleId: string; depthArticle: EditorialDepthArticle }) {
    const art = editorialArtFor(articleId);
    return (
        <article className="editorial-depth" data-tone={art?.tone} lang="zh-CN">
            <Link className="editorial-back" to="/"><ArrowLeft size={18} aria-hidden="true" />返回首页</Link>
            <header>
                <div className="depth-mast"><b>Aiva</b><span>{depthArticle.channel === 'frontier' ? '前沿情报' : '初创雷达'}</span></div>
                <h1>{depthArticle.title}</h1>
                <p className="depth-meta">
                    <time dateTime={depthArticle.datePrecision === 'day' ? depthArticle.dateLabel : depthArticle.occurredAt}>
                        {depthArticle.dateLabel}
                    </time>{' · '}{depthArticle.source}
                </p>
                {art && <EditorialPlate plate={art.cover} cover />}
                <p className="depth-dek">{depthArticle.lead}</p>
            </header>
            {depthArticle.sections.map((section, sectionIndex) => (
                <section className="depth-story-section" key={section.heading}>
                    <h2>{section.heading}</h2>
                    {section.blocks.map((block, index) => block.kind === 'figure'
                        ? <ArticleFigure key={index} figure={block} />
                        : <p key={index}><LinkedText parts={block.content} /></p>)}
                    {art && sectionIndex === 0 && <EditorialPlate plate={art.detail} />}
                </section>
            ))}
            <section className="depth-sources">
                <h2>原始来源与核验范围</h2>
                <ol>{depthArticle.sources.map((source, index) => (
                    <li key={index}><LinkedText parts={source} /></li>
                ))}</ol>
            </section>
            <aside className="depth-analysis" aria-labelledby="depth-analysis">
                <h2 id="depth-analysis">Aiva 分析</h2>
                {depthArticle.analysis.map(({ heading, paragraph }) => (
                    <div key={heading}><h3>{heading}</h3><p>{paragraph}</p></div>
                ))}
            </aside>
        </article>
    );
}
