import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import './IntroAnimation.css';

const storageKey = 'aiva_intro_v1';
const duration = 2600;
const points = Array.from({ length: 48 }, (_, index) => {
    const angle = (index * 137.508) % 360;
    const radians = angle * Math.PI / 180;
    const radius = 42 + index * 4.9;
    return { angle, x: Math.cos(radians) * radius, y: Math.sin(radians) * radius };
});

function shouldPlay() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    try { return sessionStorage.getItem(storageKey) === null; } catch { return false; }
}

export function IntroAnimation({ onReveal }: { onReveal: (active: boolean) => void }) {
    const [playing, setPlaying] = useState(shouldPlay);
    const finish = useCallback((skipped: boolean) => {
        try { sessionStorage.setItem(storageKey, '1'); } catch { /* Storage may become unavailable. */ }
        if (skipped) onReveal(false);
        setPlaying(false);
    }, [onReveal]);

    useEffect(() => {
        if (!playing) return;
        onReveal(true);
        const { style } = document.documentElement;
        const previousOverflow = style.overflow;
        style.overflow = 'hidden';
        const skip = () => finish(true);
        const key = (event: KeyboardEvent) => { if (event.key === 'Escape') skip(); };
        const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        const timer = window.setTimeout(() => finish(false), duration);
        window.addEventListener('keydown', key);
        window.addEventListener('wheel', skip, { passive: true });
        window.addEventListener('scroll', skip, { passive: true });
        window.addEventListener('touchmove', skip, { passive: true });
        motion.addEventListener('change', skip);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('keydown', key);
            window.removeEventListener('wheel', skip);
            window.removeEventListener('scroll', skip);
            window.removeEventListener('touchmove', skip);
            motion.removeEventListener('change', skip);
            style.overflow = previousOverflow;
        };
    }, [finish, playing, onReveal]);

    if (!playing) return null;
    return createPortal(
        <div className="aiva-intro" data-aiva-intro="">
            <svg aria-hidden="true" className="aiva-intro-radar" viewBox="-320 -320 640 640">
                <defs>
                    <linearGradient id="aiva-radar-tail" gradientUnits="userSpaceOnUse" x1="0" x2="32"><stop stopColor="#f3f2ee" /><stop offset="1" stopColor="#c9a87c" stopOpacity="0" /></linearGradient>
                    <radialGradient id="aiva-radar-flash"><stop stopColor="#f3f2ee" /><stop offset="1" stopColor="#c9a87c" stopOpacity="0" /></radialGradient>
                </defs>
                <g className="aiva-intro-rings" fill="none" stroke="#c9a87c">
                    {[84, 160, 242].map(radius => <circle key={radius} r={radius} opacity=".46" />)}
                    {Array.from({ length: 36 }, (_, i) => <path key={i} d={i % 3 ? 'M244 0h5' : 'M244 0h13'} transform={'rotate(' + i * 10 + ')'} />)}
                </g>
                {points.map(({ x, y, angle }, i) => (
                    <g key={i} transform={'translate(' + x + ' ' + y + ')'}>
                        <g className="aiva-intro-point" style={{ '--appear': i * 12 + 'ms', '--dx': -x + 'px', '--dy': -y + 'px' } as CSSProperties}>
                            <circle r={i % 4 === 0 ? 2 : 1.2} fill="#f3f2ee" />
                            <path className="aiva-intro-tail" d="M0 0h32" stroke="url(#aiva-radar-tail)" strokeWidth="1" transform={'rotate(' + angle + ')'} />
                        </g>
                        <circle className="aiva-intro-afterglow" r="3" fill="#f3f2ee" style={{ '--sweep': 1500 + angle * 700 / 360 + 'ms' } as CSSProperties} />
                    </g>
                ))}
                <circle className="aiva-intro-flash" r="120" fill="url(#aiva-radar-flash)" />
                <g className="aiva-intro-sweep">
                    <path d="M0 0 L204 -150 A253 253 0 0 1 253 0 Z" fill="#c9a87c" opacity=".19" />
                    <path d="M0 0h253" stroke="#f3f2ee" strokeWidth="2" />
                </g>
                <circle className="aiva-intro-eye" r=".5" fill="#f3f2ee" />
            </svg>
            <button type="button" className="aiva-intro-skip" aria-label="跳过开场动画" onClick={() => finish(true)}>跳过</button>
        </div>, document.body
    );
}
