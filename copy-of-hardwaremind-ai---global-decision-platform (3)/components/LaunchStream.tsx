import { useEffect, useRef } from 'react';

// Only mounted after a viewer requests a stream. Keep HLS out of the initial page bundle.
export function LaunchStream({ src, title, onFailure }: {
    src: string; title: string; onFailure: () => void;
}) {
    const player = useRef<HTMLVideoElement>(null);
    useEffect(() => {
        const video = player.current!;
        let disposed = false;
        let hls: import('hls.js').default | undefined;
        const play = () => { if (!disposed) void video.play().catch(() => { /* Native controls stay available. */ }); };
        import('hls.js').then(({ default: Hls }) => {
            if (disposed) return;
            if (Hls.isSupported()) {
                hls = new Hls({ capLevelToPlayerSize: true });
                hls.on(Hls.Events.ERROR, (_, error) => {
                    if (!disposed && error.fatal) onFailure();
                });
                hls.on(Hls.Events.MANIFEST_PARSED, play);
                hls.loadSource(src);
                hls.attachMedia(video);
            } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
                video.src = src;
                play();
            } else onFailure();
        }).catch(() => { if (!disposed) onFailure(); });
        return () => {
            disposed = true;
            hls?.destroy();
        };
    }, [src, onFailure]);

    return <video ref={player} controls playsInline aria-label={title} onError={onFailure}
        className="aspect-video w-full rounded-xl bg-black object-contain" />;
}
