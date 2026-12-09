import type { CardImageStatus } from '../data/editorialRuntime';
import './OfficialRenderImage.css';

export function OfficialRenderBadge() {
    return <span className="official-render-badge" data-official-render-badge="">官方渲染</span>;
}

export function ImageCreditLine({ status, credit, licenseUrl }: { status: CardImageStatus; credit?: string; licenseUrl?: string }) {
    const render = status === 'official-render';
    const attribution = credit?.trim();
    let license: string | undefined;
    try {
        const parsed = licenseUrl && new URL(licenseUrl);
        if (parsed && /^https?:$/.test(parsed.protocol) && !parsed.username && !parsed.password) license = parsed.href;
    } catch { /* Drop invalid license URLs from older or incomplete records. */ }
    if (!render && (status !== 'real' || !attribution)) return null;
    return (
        <figcaption className="image-credit-line" data-official-render-caption={render ? '' : undefined}
            title={[render ? '官方渲染图，非实拍' : '', attribution].filter(Boolean).join(' · ')}>
            {render && <span className="image-credit-disclaimer">官方渲染图，非实拍</span>}
            {attribution && <span className="image-credit-attribution" data-image-credit="">{attribution}</span>}
            {license && <a href={license} target="_blank" rel="noopener noreferrer">图片使用依据 ↗</a>}
        </figcaption>
    );
}
