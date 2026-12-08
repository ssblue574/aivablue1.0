import type { CardImageStatus } from '../data/editorialRuntime';
import './OfficialRenderImage.css';

export function OfficialRenderBadge() {
    return <span className="official-render-badge" data-official-render-badge="">官方渲染</span>;
}

export function ImageCreditLine({ status, credit }: { status: CardImageStatus; credit?: string }) {
    const render = status === 'official-render';
    const attribution = credit?.trim();
    if (!render && (status !== 'real' || !attribution)) return null;
    return (
        <figcaption className="image-credit-line" data-official-render-caption={render ? '' : undefined}
            title={[render ? '官方渲染图，非实拍' : '', attribution].filter(Boolean).join(' · ')}>
            {render && <span className="image-credit-disclaimer">官方渲染图，非实拍</span>}
            {attribution && <span className="image-credit-attribution" data-image-credit="">{attribution}</span>}
        </figcaption>
    );
}
