import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import './IntroAnimation.css';

const storageKey = 'aiva_intro_scan_v2';
let seen = false;

function shouldPlay() {
    if (seen || typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    try { return window.localStorage.getItem(storageKey) === null; } catch { return false; }
}

export function IntroAnimation() {
    const [phase, setPhase] = useState<'playing' | 'skipping' | 'done'>(() => shouldPlay() ? 'playing' : 'done');

    useEffect(() => {
        if (phase === 'done') return;
        seen = true;
        try { window.localStorage.setItem(storageKey, '1'); } catch { /* Keep the in-memory guard. */ }
        const skip = () => setPhase(value => value === 'playing' ? 'skipping' : value);
        const key = (event: KeyboardEvent) => { if (event.key === 'Escape') skip(); };
        const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        const motionChanged = () => { if (motion.matches) setPhase('done'); };
        window.addEventListener('keydown', key);
        motion.addEventListener('change', motionChanged);
        return () => {
            window.removeEventListener('keydown', key);
            motion.removeEventListener('change', motionChanged);
        };
    }, [phase]);

    if (phase === 'done') return null;

    return createPortal(
        <div
            className="aiva-intro"
            data-aiva-intro={phase}
            onAnimationEnd={event => {
                if (event.animationName === 'aiva-intro-skip-out' || event.animationName === 'aiva-intro-finish') setPhase('done');
            }}
        >
            <div className="aiva-intro-scene">
                <div className="aiva-intro-mark" aria-hidden="true">
                    <div className="aiva-intro-scanner"><div className="aiva-intro-line" /></div>
                    <div className="aiva-intro-dot" />
                    <div className="aiva-intro-label"><span>GLOBAL HARDWARE INTELLIGENCE</span></div>
                    <svg aria-hidden="true" className="aiva-intro-globe" viewBox="0 0 240 240" fill="none">
                        <circle cx="120" cy="120" r="116" />
                        <ellipse cx="120" cy="120" rx="58" ry="116" />
                        <ellipse cx="120" cy="120" rx="116" ry="50" />
                        <path d="M4 120h232M120 4v232" />
                    </svg>
                    <p className="aiva-intro-title">永远比市场早一步看见未<span>来</span></p>
                </div>
                <button type="button" className="aiva-intro-skip" aria-label="跳过开场动画" onClick={() => setPhase(value => value === 'playing' ? 'skipping' : value)}>跳过</button>
            </div>
        </div>,
        document.body,
    );
}
