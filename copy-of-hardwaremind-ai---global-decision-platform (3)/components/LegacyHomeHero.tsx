import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Brain, ChevronDown, ChevronUp, Play, Radar, ShoppingBag, Sparkles, Target } from 'lucide-react';
import { clsx } from 'clsx';
import { EarthBackground } from './EarthBackground';
import { PageTransition } from './PageTransition';
import { useTheme } from '../ThemeContext';
import { useReducedMotion } from '../hooks/useReducedMotion';

type HeroKey = keyof typeof import('../locales/zh').zh;

export function LegacyHomeHero({ t, cardCount }: { t: (key: HeroKey) => string; cardCount?: number }) {
    const navigate = useNavigate();
    const { theme } = useTheme();
    const isDark = theme === 'dark';
    const prefersReducedMotion = useReducedMotion();
    const [backgroundMotion, setBackgroundMotion] = useState<'system' | 'playing' | 'paused'>('system');
    const backgroundPlaying = backgroundMotion === 'playing' || (backgroundMotion === 'system' && !prefersReducedMotion);
    const [showCoreValues, setShowCoreValues] = useState(false);
    const [activeValuePillar, setActiveValuePillar] = useState(0);
    const cardTotal = cardCount?.toLocaleString(t('home_date_format')) ?? '—';
    useEffect(() => {
        if (!showCoreValues || prefersReducedMotion) return;
        const id = window.setInterval(() => setActiveValuePillar(previous => (previous + 1) % 3), 5000);
        return () => window.clearInterval(id);
    }, [showCoreValues, prefersReducedMotion]);

    const valuePillars = [
        {
            id: 'curator',
            icon: Target,
            title: t('core_value_1_title'),
            subtitle: t('core_value_1_subtitle'),
            description: t('core_value_1_desc'),
            color: '#00FFC6',
            stats: [
                { label: t('core_value_1_stat1_label'), value: cardTotal },
                { label: t('core_value_1_stat2_label'), value: '99%' },
            ]
        },
        {
            id: 'launchpad',
            icon: ShoppingBag,
            title: t('core_value_2_title'),
            subtitle: t('core_value_2_subtitle'),
            description: t('core_value_2_desc'),
            color: '#FF4D00',
            stats: [
                { label: t('core_value_2_stat1_label'), value: '150+' },
                { label: t('core_value_2_stat2_label'), value: '100%' },
            ]
        },
        {
            id: 'brain',
            icon: Brain,
            title: t('core_value_3_title'),
            subtitle: t('core_value_3_subtitle'),
            description: t('core_value_3_desc'),
            color: '#8B5CF6',
            stats: [
                { label: t('core_value_3_stat1_label'), value: '50K+' },
                { label: t('core_value_3_stat2_label'), value: '94%' },
            ]
        }
    ];

    return (
        <div className={clsx("relative z-10", isDark ? "bg-black" : "bg-[#fafafa]")}>
            {/* CSS Animations for heavy storm clouds */}
            <style>{`
                @keyframes stormCloudFlow1 {
                    0% { background-position: 0% 0%; transform: translate(0, 0) scale(1); }
                    20% { background-position: 25% 20%; transform: translate(2%, 3%) scale(1.005); }
                    40% { background-position: 50% 40%; transform: translate(0%, 5%) scale(1.01); }
                    60% { background-position: 75% 60%; transform: translate(-2%, 4%) scale(1.008); }
                    80% { background-position: 50% 80%; transform: translate(-1%, 2%) scale(1.002); }
                    100% { background-position: 0% 100%; transform: translate(0, 0) scale(1); }
                }
                @keyframes stormCloudFlow2 {
                    0% { background-position: 100% 100%; transform: translate(0, 0) scale(1); }
                    25% { background-position: 75% 75%; transform: translate(-3%, -2%) scale(0.998); }
                    50% { background-position: 50% 50%; transform: translate(-5%, -1%) scale(0.995); }
                    75% { background-position: 25% 25%; transform: translate(-2%, 1%) scale(0.998); }
                    100% { background-position: 100% 0%; transform: translate(0, 0) scale(1); }
                }
                @keyframes stormCloudFlow3 {
                    0% { background-position: 50% 50%; transform: translate(0, 0) scale(1); }
                    20% { background-position: 30% 35%; transform: translate(3%, 2%) scale(1.01); }
                    40% { background-position: 70% 65%; transform: translate(-2%, 4%) scale(1.015); }
                    60% { background-position: 50% 80%; transform: translate(-3%, 1%) scale(1.008); }
                    80% { background-position: 30% 50%; transform: translate(2%, -1%) scale(0.998); }
                    100% { background-position: 50% 50%; transform: translate(0, 0) scale(1); }
                }
                @keyframes stormCloudFlow4 {
                    0% { background-position: 0% 0%; transform: translate(0, 0) scale(1); }
                    50% { background-position: 100% 100%; transform: translate(1%, 1%) scale(1.002); }
                    100% { background-position: 0% 0%; transform: translate(0, 0) scale(1); }
                }
                @keyframes stormCloudFlow5 {
                    0% { background-position: 100% 0%; transform: translate(0, 0) scale(1); }
                    33% { background-position: 50% 33%; transform: translate(-1%, 1%) scale(1.001); }
                    66% { background-position: 0% 66%; transform: translate(1%, -1%) scale(0.999); }
                    100% { background-position: 100% 100%; transform: translate(0, 0) scale(1); }
                }
            `}</style>

            {/* === HERO SECTION === */}
            <div data-home-masthead=""
                className={clsx(
                    "relative z-10 w-full min-h-[100vh] flex flex-col justify-center overflow-hidden",
                    isDark ? "bg-transparent" : "hero-gradient-light"
                )}
            >
                <div aria-hidden="true" className="absolute inset-0 pointer-events-none"
                    data-hero-background="" data-hero-theme={theme} data-hero-motion={backgroundPlaying ? 'playing' : 'paused'}
                    data-hero-motion-choice={backgroundMotion}>
                    {isDark ? <EarthBackground /> : <div data-hero-day-art="" className="absolute inset-0" />}
                    <div className="aiva-desktop-hero-sweep" data-hero-sweep="" />
                </div>
                <button type="button" data-hero-motion-toggle="" aria-pressed={backgroundPlaying}
                    onClick={() => setBackgroundMotion(backgroundPlaying ? 'paused' : 'playing')}
                    className={clsx("hidden md:inline-flex absolute right-5 top-20 z-30 rounded-full border px-3 py-2 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400",
                        isDark ? "border-white/25 bg-black/35 text-white/80 hover:text-white" : "border-slate-300 bg-white/70 text-slate-700 hover:text-slate-950")}>
                    {t('home_date_format') === 'zh-CN' ? '背景动效' : 'Background motion'}
                </button>
                <style>{`
                    [data-hero-day-art] {
                        background:
                            repeating-radial-gradient(circle at 72% 48%, transparent 0 53px, rgba(67,103,137,.12) 54px, transparent 55px 76px),
                            radial-gradient(ellipse at 72% 48%, #dcecf8 0%, #edf4f9 34%, transparent 62%),
                            linear-gradient(130deg, #fefefe 2%, #f4f8fc 65%, #e9f0f7 100%);
                    }
                    .aiva-desktop-hero-sweep { display: none; }
                    [data-hero-theme="light"] .aiva-desktop-hero-sweep {
                        background: radial-gradient(ellipse 15% 38% at 48% 54%, rgba(61,132,195,.27) 0%, rgba(90,151,207,.1) 44%, transparent 100%);
                    }
                    @media (min-width: 768px) {
                        .aiva-desktop-hero-sweep {
                            display: block; position: absolute; inset: 12% 0;
                            background: radial-gradient(ellipse 12% 38% at 48% 54%, rgba(160,196,230,.16) 0%, rgba(157,185,213,.055) 44%, transparent 100%);
                            opacity: .72; will-change: transform, opacity;
                            animation: aiva-background-traverse 10s ease-in-out infinite alternate;
                        }
                        [data-hero-motion="paused"] .aiva-desktop-hero-sweep { display: none; }
                        [data-hero-motion="paused"] * { animation-play-state: paused !important; }
                    }
                    @keyframes aiva-background-traverse {
                        from { transform: translate3d(-27%, 7%, 0); opacity: .46; }
                        to { transform: translate3d(28%, -7%, 0); opacity: .92; }
                    }
                    @media (min-width: 768px) and (prefers-reduced-motion: reduce) {
                        [data-hero-motion-choice="playing"] .aiva-desktop-hero-sweep {
                            animation-duration: 10s !important; animation-iteration-count: infinite !important;
                        }
                    }
                `}</style>

                {/* CSS Animations */}
                <style>{`
                    @keyframes rotateEarth {
                        0% {
                            transform: rotate(0deg);
                        }
                        100% {
                            transform: rotate(360deg);
                        }
                    }

                    @keyframes rotateStars {
                        0% {
                            transform: rotate(0deg);
                        }
                        100% {
                            transform: rotate(360deg);
                        }
                    }

                    @keyframes rotateStars2 {
                        0% {
                            transform: rotate(0deg);
                        }
                        100% {
                            transform: rotate(-360deg);
                        }
                    }

                    @keyframes rotateMoon {
                        0% {
                            transform: rotate(0deg) translateX(200px) rotate(0deg);
                        }
                        100% {
                            transform: rotate(360deg) translateX(200px) rotate(-360deg);
                        }
                    }

                    @keyframes rotateSlow {
                        0% { transform: rotate(0deg); }
                        100% { transform: rotate(360deg); }
                    }

                    @keyframes pulseSun {
                        0%, 100% { transform: scale(1); filter: brightness(1); }
                        50% { transform: scale(1.08); filter: brightness(1.15); }
                    }

                    @keyframes floatMoon {
                        0%, 100% { transform: translateY(0) translateX(0); }
                        25% { transform: translateY(-12px) translateX(8px); }
                        50% { transform: translateY(0) translateX(15px); }
                        75% { transform: translateY(12px) translateX(8px); }
                    }

                    @keyframes shootingStar {
                        0%, 85%, 100% { opacity: 0; transform: rotate(-35deg) translateX(0); }
                        88% { opacity: 1; }
                        93% { opacity: 1; transform: rotate(-35deg) translateX(250px); }
                        95% { opacity: 0; transform: rotate(-35deg) translateX(300px); }
                    }

                    @keyframes twinkle {
                        0%, 100% { opacity: 0.2; }
                        50% { opacity: 1; }
                    }
                `}</style>

                <div className="relative z-20 max-w-7xl mx-auto w-full px-4 sm:px-6 pt-28 md:pt-36 pb-20">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-10 items-center">
                        {/* Left Column - Text Content */}
                        <div className="text-left space-y-6">
                            {/* Top Badge - First to appear */}
                            <PageTransition
                                type={prefersReducedMotion ? 'fade' : 'slide'}
                                delay={prefersReducedMotion ? 0 : 100}
                                duration={prefersReducedMotion ? 300 : 600}
                            >
                                <div className="flex items-center justify-start">
                                    <div className={clsx(
                                        "inline-flex items-center gap-3 px-4 py-2 rounded-full border backdrop-blur-md",
                                        isDark ? "bg-white/10 border-white/20" : "bg-white/70 border-black/5"
                                    )}>
                                        <span className="relative flex h-2 w-2">
                                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#00FFC6] opacity-75"></span>
                                            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#00FFC6]"></span>
                                        </span>
                                        <span className={clsx(
                                            "text-xs font-semibold uppercase tracking-[0.18em]",
                                            isDark ? "text-white/80" : "text-black/70"
                                        )}>
                                            {t('hero_badge')}
                                        </span>
                                    </div>
                                </div>
                            </PageTransition>

                            {/* Main Headline - Second to appear */}
                            <PageTransition
                                type={prefersReducedMotion ? 'fade' : 'slide'}
                                delay={prefersReducedMotion ? 0 : 250}
                                duration={prefersReducedMotion ? 300 : 700}
                            >
                                <h1
                                    className={clsx("text-4xl md:text-5xl lg:text-6xl xl:text-7xl tracking-tight leading-[1.1]", isDark ? "text-white" : "text-slate-950")}
                                    style={{
                                        fontFamily: '"Noto Serif SC", "Source Han Serif SC", "Songti SC", Georgia, serif',
                                        fontWeight: 300,
                                        letterSpacing: '0.02em',
                                        textShadow: isDark ? '0 2px 8px rgba(0, 0, 0, 0.8), 0 4px 16px rgba(0, 0, 0, 0.6)' : undefined
                                    }}
                                >
                                    {t('hero_title')}
                                </h1>
                            </PageTransition>

                            {/* Subtitle - Third to appear */}
                            <PageTransition
                                type={prefersReducedMotion ? 'fade' : 'slide'}
                                delay={prefersReducedMotion ? 0 : 400}
                                duration={prefersReducedMotion ? 300 : 700}
                            >
                                <p
                                    className={clsx("text-lg md:text-xl leading-relaxed max-w-xl", isDark ? "text-white" : "text-slate-700")}
                                    style={{
                                        fontFamily: '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
                                        fontWeight: 300,
                                        letterSpacing: '0.04em',
                                        textShadow: isDark ? '0 1px 4px rgba(0, 0, 0, 0.7), 0 2px 8px rgba(0, 0, 0, 0.5)' : undefined
                                    }}
                                >
                                    {t('hero_subtitle')}
                                </p>
                            </PageTransition>

                            {/* CTA Buttons - Fourth to appear */}
                            <PageTransition
                                type={prefersReducedMotion ? 'fade' : 'slide'}
                                delay={prefersReducedMotion ? 0 : 550}
                                duration={prefersReducedMotion ? 300 : 700}
                            >
                                <div className="flex flex-col sm:flex-row items-start gap-3 sm:gap-4">
                                    <button
                                        onClick={() => navigate('/products')}
                                        className={clsx(
                                            "group relative px-8 py-4 text-sm sm:text-base font-semibold rounded-full neo-button",
                                            "bg-gradient-to-r from-[#00c7b0] via-[#0f7bff] to-[#0044ff] text-white",
                                            "shadow-[0_0_32px_rgba(0,136,255,0.38)] hover:shadow-[0_14px_48px_rgba(0,136,255,0.45)]",
                                            "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00ffc6] focus-visible:ring-offset-2",
                                            isDark ? "focus-visible:ring-offset-black" : "focus-visible:ring-offset-white"
                                        )}
                                    >
                                        <span className="flex items-center gap-2">
                                            <Radar size={18} />
                                            {t('hero_cta')}
                                            <ArrowUpRight size={16} className="group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform" />
                                        </span>
                                    </button>
                                    <button
                                        onClick={() => navigate('/keynote')}
                                        className={clsx(
                                            "px-8 py-4 font-semibold rounded-full text-sm sm:text-base transition-all neo-button",
                                            isDark
                                                ? "text-white border border-white/20"
                                                : "text-black border border-black/10 bg-white/80"
                                        )}
                                    >
                                        <span className="flex items-center gap-2">
                                            <Play size={16} />
                                            {t('home_read_more')}
                                        </span>
                                    </button>
                                </div>
                            </PageTransition>

                            {/* Core Values Button - Fifth to appear */}
                            <PageTransition
                                type={prefersReducedMotion ? 'fade' : 'slide'}
                                delay={prefersReducedMotion ? 0 : 700}
                                duration={prefersReducedMotion ? 300 : 600}
                            >
                                <button
                                    aria-expanded={showCoreValues}
                                    aria-controls="core-values"
                                    onClick={() => {
                                        if (!showCoreValues) {
                                            setShowCoreValues(true);
                                            setTimeout(() => {
                                                const element = document.getElementById('core-values');
                                                if (element) {
                                                    element.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                                }
                                            }, 100);
                                        } else {
                                            setShowCoreValues(false);
                                        }
                                    }}
                                    className={clsx("group inline-flex items-center gap-2 transition-colors", isDark ? "text-white/50 hover:text-white/80" : "text-slate-600 hover:text-slate-950")}
                                >
                                    <Sparkles size={14} className={clsx("transition-colors", isDark ? "text-white/40 group-hover:text-[#00FFC6]" : "text-slate-600 group-hover:text-sky-700")} />
                                    <span className="text-sm">
                                        {t('core_values_badge')}
                                    </span>
                                    {showCoreValues ? <ChevronUp size={14} strokeWidth={1.5} aria-hidden="true" data-chevron="up" />
                                        : <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" data-chevron="down" />}
                                </button>
                            </PageTransition>
                        </div>

                        {/* Right Column - Stats/Visual Element */}
                        <div className="hidden lg:flex flex-col items-end justify-center space-y-6">
                            {/* Elegant Stats Cards */}
                            <PageTransition
                                type={prefersReducedMotion ? 'fade' : 'scale'}
                                delay={prefersReducedMotion ? 0 : 400}
                                duration={prefersReducedMotion ? 300 : 800}
                            >
                                <div className="grid grid-cols-2 gap-4 w-full max-w-md">
                                    <div className={clsx("p-5 rounded-2xl", isDark ? "glass-card" : "glass-card-light")}>
                                        <div className={clsx("text-3xl font-light mb-1", isDark ? "text-white" : "text-black")} style={{ fontFamily: '"Noto Serif SC", serif' }}>{cardTotal}</div>
                                        <div className={clsx("text-xs uppercase tracking-wider", isDark ? "text-white/50" : "text-gray-600")}>
                                            {t('stats_projects_tracked')}
                                        </div>
                                    </div>
                                    <div className={clsx("p-5 rounded-2xl", isDark ? "glass-card" : "glass-card-light")}>
                                        <div className={clsx("text-3xl font-light mb-1", isDark ? "text-white" : "text-black")} style={{ fontFamily: '"Noto Serif SC", serif' }}>150+</div>
                                        <div className={clsx("text-xs uppercase tracking-wider", isDark ? "text-white/50" : "text-gray-600")}>
                                            {t('stats_global_channels')}
                                        </div>
                                    </div>
                                    <div className={clsx("p-5 rounded-2xl", isDark ? "glass-card" : "glass-card-light")}>
                                        <div className={clsx("text-3xl font-light mb-1", isDark ? "text-white" : "text-black")} style={{ fontFamily: '"Noto Serif SC", serif' }}>99%</div>
                                        <div className={clsx("text-xs uppercase tracking-wider", isDark ? "text-white/50" : "text-gray-600")}>
                                            {t('stats_noise_reduction')}
                                        </div>
                                    </div>
                                    <div className={clsx("p-5 rounded-2xl", isDark ? "glass-card" : "glass-card-light")}>
                                        <div className={clsx("text-3xl font-light mb-1", isDark ? "text-white" : "text-black")} style={{ fontFamily: '"Noto Serif SC", serif' }}>24/7</div>
                                        <div className={clsx("text-xs uppercase tracking-wider", isDark ? "text-white/50" : "text-gray-600")}>
                                            {t('stats_realtime_monitor')}
                                        </div>
                                    </div>
                                </div>
                            </PageTransition>

                            {/* Subtle Tagline */}
                            <PageTransition
                                type={prefersReducedMotion ? 'fade' : 'slide'}
                                delay={prefersReducedMotion ? 0 : 700}
                                duration={prefersReducedMotion ? 300 : 600}
                            >
                                <p className={clsx("text-sm text-right max-w-xs", isDark ? "text-white/50" : "text-slate-600")} style={{ fontFamily: '"Noto Sans SC", sans-serif', letterSpacing: '0.05em' }}>
                                    {t('stats_tagline')}
                                </p>
                            </PageTransition>
                        </div>
                    </div>
                </div>

                {/* Smooth transition from dark hero to content area */}
                <div className={clsx(
                    "absolute bottom-0 left-0 right-0 h-16 z-20",
                    isDark
                        ? "bg-gradient-to-t from-black via-black/80 to-transparent"
                        : "bg-gradient-to-t from-[#fafafa] via-[#fafafa]/80 to-transparent"
                )} />
            </div>

            {/* === THREE CORE VALUE PILLARS === */}
            {showCoreValues && (
                <section id="core-values" className="py-24 relative overflow-hidden animate-fade-in z-10">
                    {/* Jobs-Inspired Minimalist Background with Future AI Elements */}
                    <div className={clsx("absolute inset-0 z-0 overflow-hidden", isDark ? "opacity-0" : "")}>
                        {/* Base - Elegant Minimal Gradient (Jobs Style) - Only for Light Mode */}
                        <div className={clsx(
                            "absolute inset-0",
                            isDark
                                ? "bg-transparent"
                                : "bg-gradient-to-b from-[#fafafa] via-[#ffffff] to-[#f5f5f7]"
                        )} />

                        {/* Subtle Grid Pattern - Very Light (Tech Feel) */}
                        <div
                            className="absolute inset-0 opacity-[0.03]"
                            style={{
                                backgroundImage: `linear-gradient(${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)'} 1px, transparent 1px),
                                             linear-gradient(90deg, ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)'} 1px, transparent 1px)`,
                                backgroundSize: '80px 80px',
                            }}
                        />

                        {/* Soft Glow Points - Future AI Elements (Very Subtle) */}
                        <div
                            className={clsx(
                                "absolute top-1/4 left-1/4 w-[600px] h-[600px] rounded-full blur-[150px] opacity-[0.08]",
                                isDark ? "bg-white" : "bg-black"
                            )}
                            style={{
                                animation: 'gentlePulse 8s ease-in-out infinite',
                            }}
                        />
                        <div
                            className={clsx(
                                "absolute bottom-1/4 right-1/4 w-[500px] h-[500px] rounded-full blur-[120px] opacity-[0.06]",
                                isDark ? "bg-white" : "bg-black"
                            )}
                            style={{
                                animation: 'gentlePulse 10s ease-in-out infinite',
                                animationDelay: '2s',
                            }}
                        />
                        <div
                            className={clsx(
                                "absolute top-1/2 right-1/3 w-[400px] h-[400px] rounded-full blur-[100px] opacity-[0.05]",
                                isDark ? "bg-white" : "bg-black"
                            )}
                            style={{
                                animation: 'gentlePulse 12s ease-in-out infinite',
                                animationDelay: '4s',
                            }}
                        />

                        {/* Subtle Particle Points - AI Intelligence (Minimal) */}
                        <div className="absolute inset-0">
                            {Array.from({ length: 20 }).map((_, i) => (
                                <div
                                    key={`particle-${i}`}
                                    className={clsx(
                                        "absolute rounded-full",
                                        isDark ? "bg-white" : "bg-black"
                                    )}
                                    style={{
                                        width: `${Math.random() * 1.5 + 0.5}px`,
                                        height: `${Math.random() * 1.5 + 0.5}px`,
                                        left: `${Math.random() * 100}%`,
                                        top: `${Math.random() * 100}%`,
                                        opacity: Math.random() * 0.3 + 0.1,
                                        animation: `particleFade ${Math.random() * 4 + 3}s ease-in-out infinite`,
                                        animationDelay: `${Math.random() * 2}s`
                                    }}
                                />
                            ))}
                        </div>

                        {/* Elegant Overlay - Jobs Refinement */}
                        <div className={clsx(
                            "absolute inset-0",
                            isDark
                                ? "bg-gradient-to-b from-transparent via-transparent to-black/5"
                                : "bg-gradient-to-b from-transparent via-transparent to-white/10"
                        )} />
                    </div>

                    {/* CSS Animations */}
                    <style>{`
                    @keyframes gentlePulse {
                        0%, 100% { opacity: 0.08; transform: scale(1); }
                        50% { opacity: 0.12; transform: scale(1.05); }
                    }
                    @keyframes particleFade {
                        0%, 100% { opacity: 0.1; transform: scale(1); }
                        50% { opacity: 0.3; transform: scale(1.2); }
                    }
                `}</style>

                    <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
                        {/* Section Header */}
                        <div className="text-center mb-16 relative">
                            {/* Close Button */}
                            <button
                                onClick={() => setShowCoreValues(false)}
                                className={clsx(
                                    "absolute top-0 right-0 p-2 rounded-full transition-all duration-300 hover:scale-110",
                                    isDark
                                        ? "text-white/60 hover:text-white hover:bg-white/10"
                                        : "text-black/60 hover:text-black hover:bg-black/10"
                                )}
                                aria-label={t('close')}
                            >
                                <ChevronDown
                                    size={20}
                                    className="rotate-180"
                                    strokeWidth={1.5}
                                />
                            </button>

                            <div className={clsx(
                                "inline-flex items-center gap-2 px-4 py-2 rounded-full border mb-6",
                                isDark ? "border-white/10 bg-white/5" : "border-black/10 bg-black/5"
                            )}>
                                <Sparkles size={14} className="text-[#00FFC6]" />
                                <span className={clsx("text-xs font-bold uppercase tracking-[0.2em]", isDark ? "text-white/60" : "text-black/60")}>
                                    {t('core_values_badge')}
                                </span>
                            </div>
                            <h2 className={clsx("text-4xl md:text-5xl font-bold mb-4", isDark ? "text-white" : "text-black")}>
                                {t('core_values_title')}
                            </h2>
                            <p className={clsx("text-lg max-w-2xl mx-auto", isDark ? "text-white/50" : "text-black/50")}>
                                {t('core_values_subtitle')}
                            </p>
                        </div>

                        {/* Value Pillars Grid */}
                        <div className="grid md:grid-cols-3 gap-6">
                            {valuePillars.map((pillar, index) => {
                                const Icon = pillar.icon;
                                const isActive = activeValuePillar === index;
                                return (
                                    <div
                                        key={pillar.id}
                                        onClick={() => setActiveValuePillar(index)}
                                        className={clsx(
                                            "group relative p-8 rounded-3xl border cursor-pointer transition-all duration-500",
                                            isDark
                                                ? "bg-[#111] border-white/10 hover:border-white/20"
                                                : "bg-white border-black/10 hover:border-black/20 shadow-sm hover:shadow-lg",
                                            isActive && "ring-2",
                                        )}
                                        style={{
                                            '--pillar-color': pillar.color,
                                            ringColor: isActive ? pillar.color : 'transparent'
                                        } as React.CSSProperties}
                                    >
                                        {/* Icon */}
                                        <div
                                            className={clsx(
                                                "w-16 h-16 rounded-2xl flex items-center justify-center mb-6 transition-all duration-500",
                                                isActive ? "scale-110" : ""
                                            )}
                                            style={{ backgroundColor: `${pillar.color}20` }}
                                        >
                                            <Icon size={28} style={{ color: pillar.color }} />
                                        </div>

                                        {/* Title */}
                                        <h3 className={clsx("text-2xl font-bold mb-2", isDark ? "text-white" : "text-black")}>
                                            {pillar.title}
                                        </h3>
                                        <p className="text-sm mb-4" style={{ color: pillar.color }}>
                                            {pillar.subtitle}
                                        </p>

                                        {/* Description */}
                                        <p className={clsx(
                                            "text-sm leading-relaxed mb-6",
                                            isDark ? "text-white/60" : "text-black/60"
                                        )}>
                                            {pillar.description}
                                        </p>

                                        {/* Stats */}
                                        <div className="flex gap-6">
                                            {pillar.stats.map(stat => (
                                                <div key={stat.label}>
                                                    <div className={clsx("text-2xl font-bold", isDark ? "text-white" : "text-black")}>
                                                        {stat.value}
                                                    </div>
                                                    <div className={clsx("text-xs uppercase tracking-wider", isDark ? "text-white/40" : "text-black/40")}>
                                                        {stat.label}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>

                                        {/* Active Indicator */}
                                        <div
                                            className={clsx(
                                                "absolute bottom-0 left-1/2 -translate-x-1/2 h-1 rounded-full transition-all duration-500",
                                                isActive ? "w-20 opacity-100" : "w-0 opacity-0"
                                            )}
                                            style={{ backgroundColor: pillar.color }}
                                        />
                                    </div>
                                );
                            })}
                        </div>

                        {/* Pillar Navigation Dots */}
                        <div className="flex justify-center gap-2 mt-8">
                            {valuePillars.map((pillar, index) => (
                                <button
                                    key={pillar.id}
                                    onClick={() => setActiveValuePillar(index)}
                                    className={clsx(
                                        "w-2 h-2 rounded-full transition-all duration-300",
                                        activeValuePillar === index
                                            ? "w-8"
                                            : (isDark ? "bg-white/20 hover:bg-white/40" : "bg-black/20 hover:bg-black/40")
                                    )}
                                    style={{
                                        backgroundColor: activeValuePillar === index ? pillar.color : undefined
                                    }}
                                />
                            ))}
                        </div>
                    </div>
                </section>
            )}

        </div>
    );
}
