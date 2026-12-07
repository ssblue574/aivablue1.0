import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { HomeCard, mapProductCard } from './HomeCard';
import type { RuntimeCard } from '../data/editorialRuntime';
import './RecommendationRail.css';

function Recommendation({ card, eager, duplicate }: { card: RuntimeCard; eager: boolean; duplicate: boolean }) {
    const slot = useRef<HTMLLIElement>(null);
    const [visible, setVisible] = useState(eager);
    useEffect(() => {
        if (visible || !card.image || !slot.current) return;
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) {
                setVisible(true);
                observer.disconnect();
            }
        });
        observer.observe(slot.current);
        return () => observer.disconnect();
    }, [card.image, visible]);
    return <li ref={slot} className="aiva-rail-slot"><HomeCard item={mapProductCard(card)} variant="compact" rail railDuplicate={duplicate} loadImage={visible} /></li>;
}

export function RecommendationRail({ cards }: { cards: RuntimeCard[] }) {
    const viewport = useRef<HTMLDivElement>(null);
    const track = useRef<HTMLDivElement>(null);
    const pointer = useRef<{ id: number; startX: number; initialScroll: number; dragging: boolean } | null>(null);
    const suppressDragClick = useRef(false);
    const distance = cards.length * 236;
    const usesNativeScroll = () =>
        window.matchMedia('(any-pointer: coarse), (prefers-reduced-motion: reduce)').matches;

    function animationOffset(slider: HTMLDivElement) {
        const transform = getComputedStyle(slider).transform;
        return transform === 'none' ? 0 : -new DOMMatrixReadOnly(transform).m41;
    }

    function start(event: PointerEvent<HTMLDivElement>) {
        if (!event.isPrimary || event.button !== 0) return;
        suppressDragClick.current = false;
        // Touch and pen use the browser's own horizontal scroll/tap arbitration.
        if (event.pointerType !== 'mouse') return;
        const view = event.currentTarget;
        pointer.current = { id: event.pointerId, startX: event.clientX, initialScroll: view.scrollLeft, dragging: false };
    }

    function move(event: PointerEvent<HTMLDivElement>) {
        const gesture = pointer.current;
        const view = viewport.current;
        const slider = track.current;
        if (!gesture || gesture.id !== event.pointerId || !view || !slider || !distance) return;
        const delta = event.clientX - gesture.startX;
        if (!gesture.dragging && Math.abs(delta) < 6) return;
        if (!gesture.dragging) {
            // Capturing on pointerdown would retarget an ordinary click away from the link.
            const offset = animationOffset(slider);
            view.setPointerCapture(event.pointerId);
            view.dataset.dragging = '';
            gesture.initialScroll += offset;
            gesture.dragging = true;
            suppressDragClick.current = true;
        }
        view.scrollLeft = gesture.initialScroll - delta;
    }

    function resumeTrack() {
        const view = viewport.current;
        const slider = track.current;
        if (!view || !slider || !distance || view.dataset.dragging === undefined) return;
        if (!usesNativeScroll()) {
            slider.style.setProperty('--aiva-rail-delay', -(view.scrollLeft % distance) / 40 + 's');
            view.scrollLeft = 0;
        }
        delete view.dataset.dragging;
    }

    function end(event: PointerEvent<HTMLDivElement>) {
        const gesture = pointer.current;
        if (gesture?.id !== event.pointerId) return;
        pointer.current = null;
        if (gesture.dragging) resumeTrack();
    }

    if (!cards.length) return null;
    if (cards.length === 1) return <section data-home-rail="" data-home-rail-single="" className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6 lg:px-8" aria-labelledby="aiva-rail-title">
        <h2 id="aiva-rail-title" className="mb-3 text-xl font-bold sm:text-2xl">新品推荐</h2>
        <HomeCard item={mapProductCard(cards[0])} variant="compact" rail loadImage />
    </section>;
    return (
        <section data-home-rail="" className="aiva-rail bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100" aria-labelledby="aiva-rail-title">
            <header className="mx-auto flex max-w-[1440px] items-center justify-between px-4 pb-3 pt-4 sm:px-6 lg:px-8">
                <h2 id="aiva-rail-title" className="text-xl font-bold sm:text-2xl">新品推荐</h2>
                <Link to="/products" className="rounded px-1 py-2 text-sm font-semibold underline-offset-4 hover:underline">查看全部 →</Link>
            </header>
            <div className="relative">
                <div ref={viewport} className="aiva-rail-viewport" tabIndex={0} role="region" aria-label="新品推荐横向列表"
                    onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
                    onPointerLeave={event => {
                        if (!pointer.current?.dragging) end(event);
                    }}
                    onDragStart={event => event.preventDefault()}
                    onClickCapture={event => {
                        if (!suppressDragClick.current || event.detail === 0) return;
                        suppressDragClick.current = false;
                        event.preventDefault();
                        event.stopPropagation();
                    }}
                    onKeyDown={event => {
                        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                        event.preventDefault();
                        const view = event.currentTarget;
                        if (view.dataset.dragging === undefined && !usesNativeScroll() && track.current) {
                            const offset = animationOffset(track.current);
                            view.dataset.dragging = '';
                            view.scrollLeft += offset;
                        }
                        view.scrollLeft += event.key === 'ArrowLeft' ? -236 : 236;
                    }} onBlur={event => {
                        if (!event.relatedTarget || !event.currentTarget.contains(event.relatedTarget)) resumeTrack();
                    }}>
                    <div ref={track} data-rail-track="" className="aiva-rail-track"
                        style={{ '--aiva-rail-distance': -distance + 'px', '--aiva-rail-duration': distance / 40 + 's' } as CSSProperties}>
                        {[0, 1].map(copy => <ul key={copy} className="aiva-rail-group" aria-hidden={copy ? true : undefined}>
                            {cards.map((card, index) => <Recommendation key={card.id} card={card} eager={copy === 0 && index < 6} duplicate={copy === 1} />)}
                        </ul>)}
                    </div>
                </div>
                <span aria-hidden="true" className="aiva-rail-fade aiva-rail-fade-left" />
                <span aria-hidden="true" className="aiva-rail-fade aiva-rail-fade-right" />
            </div>
        </section>
    );
}
