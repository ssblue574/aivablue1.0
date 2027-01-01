import { OfficialRenderBadge } from './OfficialRenderImage';
import { ProductPlate, ViewHint } from './ProductVisual';
import type { ProductVisual } from '../data/productVisual';
import { useState } from 'react';
import { Aperture, Bot, Camera, Car, Gamepad2, Headphones, House, Monitor, Package, Router, Smartphone, Telescope, Watch } from 'lucide-react';
import { clsx } from 'clsx';
import type { CardImageStatus } from '../data/editorialRuntime';

interface ImageWithFallbackProps {
    src?: string;
    imageStatus?: CardImageStatus;
    visual?: ProductVisual;
    alt: string;
    className?: string;
    imageClassName?: string;
    category?: string;
    loading?: 'eager' | 'lazy';
}

function getFallbackIcon(category: string | undefined, name: string) {
    const label = `${category ?? ''} ${name}`;
    if (/望远镜|星邻|\b(?:seestar|telescope)\b/i.test(label)) return Telescope;
    if (/镜头|\blens\b|\b\d+(?:\.\d+)?\s*mm\s+f\d/i.test(label)) return Aperture;
    if (/路由|无线网络|\b(?:router|wifi|wi-fi|archer)\b/i.test(label)) return Router;
    if (/穿戴|手表|腕表|运动表|智能表|手环|智能戒指|\b(?:watch|smartwatch|wearable)\b/i.test(label)) return Watch;
    if (/音频|耳机|耳放|音响|\b(?:audio|headphones?|speaker|dac)\b/i.test(label)) return Headphones;
    if (/机器人|\brobot/i.test(label)) return Bot;
    if (/影像|相机|摄像|\bcamera\b/i.test(label)) return Camera;
    if (/智能家居|家用智能|家电|\bsmart home\b/i.test(label)) return House;
    if (/汽车|\b(?:car|automotive|vehicle)\b/i.test(label)) return Car;
    if (/游戏|\b(?:gaming|console)\b/i.test(label)) return Gamepad2;
    if (/手机|\b(?:phone|smartphone)\b/i.test(label)) return Smartphone;
    if (/数码与计算|显示器|电脑|\b(?:computer|monitor|laptop)\b/i.test(label)) return Monitor;
    return Package;
}

export function ImageWithFallback({ src, alt, className, imageClassName, category, imageStatus, visual, loading = 'lazy' }: ImageWithFallbackProps) {
    const [failedSrc, setFailedSrc] = useState<string>();
    const image = src?.trim();
    if (imageStatus) {
        const validLocalImage = image?.startsWith('/images/') && image !== failedSrc;
        const illustrated = imageStatus === 'fallback' || (imageStatus === 'real' && !validLocalImage);
        const Icon = getFallbackIcon(category, alt);
        return (
            <div data-image-status={illustrated ? 'fallback' : validLocalImage ? imageStatus : undefined} className={clsx(className, 'bg-[#f1f2f5] dark:bg-[#202126]')}>
                {illustrated && visual ? <ProductPlate visual={visual}/> : validLocalImage ? (
                    <img src={image} alt={illustrated ? '' : alt} loading={loading} decoding="async"
                        className="absolute inset-0 h-full w-full object-contain" onError={() => setFailedSrc(image)} />
                ) : imageStatus === 'official-render' ? (
                    <div data-image-unavailable="" className="absolute inset-0 grid place-items-center text-xs text-zinc-500 dark:text-zinc-400">图片暂不可用</div>
                ) : (
                    <div aria-hidden="true" className="absolute inset-0 grid place-items-center text-zinc-500"><Icon size={48} strokeWidth={1.25} /></div>
                )}
                {validLocalImage && imageStatus === 'official-render' && <OfficialRenderBadge />}
                {visual?.model && <ViewHint />}
                {illustrated && <span data-illustration-note="" style={{ fontSize: 10, color: '#6b7280', backgroundColor: '#f1f2f5' }}
                    className="pointer-events-none absolute bottom-1.5 right-1.5 z-10 rounded px-1.5 py-0.5">示意图</span>}
            </div>
        );
    }
    if (image && image !== failedSrc) {
        return (
            <img src={image} alt={alt} className={clsx(className, imageClassName)}
                loading={loading} onError={() => setFailedSrc(image)} />
        );
    }

    const Icon = getFallbackIcon(category, alt);
    return (
        <div
            aria-hidden="true"
            data-image-fallback=""
            className={clsx(className, 'grid place-items-center bg-zinc-100 text-zinc-500')}
        >
            <Icon size={32} strokeWidth={1.6} />
        </div>
    );
}
