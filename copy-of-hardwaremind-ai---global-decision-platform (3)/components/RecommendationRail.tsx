import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { HomeCard, mapProductCard } from './HomeCard';
import type { RuntimeCard } from '../data/editorialRuntime';
import './RecommendationRail.css';

function Recommendation({ card, eager }: { card: RuntimeCard; eager: boolean }) {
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
    return <li ref={slot} className="aiva-rail-slot"><HomeCard item={mapProductCard(card)} variant="compact" rail loadImage={visible} /></li>;
}

export function RecommendationRail({ cards }: { cards: RuntimeCard[] }) {
    const viewport = useRef<HTMLDivElement>(null);
    const track = useRef<HTMLDivElement>(null);
    const pointer = useRef<{ id: number; startX: number; initialScroll: number; dragging: boolean } | null>(null);
    const distance = cards.length * 236;

    function start(event: PointerEvent<HTMLDivElement>) {
        if (!event.isPrimary || event.button !== 0) return;
        const view = event.currentTarget;
        pointer.current = { id: event.pointerId, startX: event.clientX, initialScroll: view.scrollLeft, dragging: false };
        view.setPointerCapture(event.pointerId);
    }

    function move(event: PointerEvent<HTMLDivElement>) {
        const gesture = pointer.current;
        const view = viewport.current;
        const slider = track.current;
        if (!gesture || !view || !slider || !distance) return;
        const delta = event.clientX - gesture.startX;
        if (!gesture.dragging && Math.abs(delta) < 6) return;
        if (!gesture.dragging) {
            const transform = getComputedStyle(slider).transform;
            const offset = transform === 'none' ? 0 : -new DOMMatrixReadOnly(transform).m41;
            view.dataset.dragging = '';
            gesture.initialScroll += offset;
            gesture.dragging = true;
        }
        view.scrollLeft = gesture.initialScroll - delta;
    }

    function end() {
        const view = viewport.current;
        const slider = track.current;
        if (pointer.current?.dragging && view && slider && distance) {
            if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                slider.style.setProperty('--aiva-rail-delay', -(view.scrollLeft % distance) / 40 + 's');
                view.scrollLeft = 0;
            }
            delete view.dataset.dragging;
        }
        pointer.current = null;
    }

    if (!cards.length) return null;
    return (
        <section data-home-rail="" className="aiva-rail bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100" aria-labelledby="aiva-rail-title">
            <header className="mx-auto flex max-w-[1440px] items-center justify-between px-4 pb-3 pt-4 sm:px-6 lg:px-8">
                <h2 id="aiva-rail-title" className="text-xl font-bold sm:text-2xl">新品推荐</h2>
                <Link to="/products" className="rounded px-1 py-2 text-sm font-semibold underline-offset-4 hover:underline">查看全部 →</Link>
            </header>
            <div className="relative">
                <div ref={viewport} className="aiva-rail-viewport" tabIndex={0} role="region" aria-label="新品推荐横向列表"
                    onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
                    onKeyDown={event => {
                        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                        event.preventDefault();
                        const view = event.currentTarget;
                        if (view.dataset.dragging === undefined) {
                            const transform = track.current && getComputedStyle(track.current).transform;
                            const offset = transform && transform !== 'none' ? -new DOMMatrixReadOnly(transform).m41 : 0;
                            view.dataset.dragging = '';
                            view.scrollLeft = offset;
                        }
                        view.scrollLeft += event.key === 'ArrowLeft' ? -236 : 236;
                    }} onBlur={() => {
                        if (viewport.current?.dataset.dragging !== undefined) {
                            pointer.current = { id: -1, startX: 0, initialScroll: 0, dragging: true };
                            end();
                        }
                    }}>
                    <div ref={track} data-rail-track="" className="aiva-rail-track"
                        style={{ '--aiva-rail-distance': -distance + 'px', '--aiva-rail-duration': distance / 40 + 's' } as CSSProperties}>
                        {[0, 1].map(copy => <ul key={copy} className="aiva-rail-group" aria-hidden={copy ? true : undefined}>
                            {cards.map((card, index) => <Recommendation key={card.id} card={card} eager={copy === 0 && index < 6} />)}
                        </ul>)}
                    </div>
                </div>
                <span aria-hidden="true" className="aiva-rail-fade aiva-rail-fade-left" />
                <span aria-hidden="true" className="aiva-rail-fade aiva-rail-fade-right" />
            </div>
        </section>
    );
}
