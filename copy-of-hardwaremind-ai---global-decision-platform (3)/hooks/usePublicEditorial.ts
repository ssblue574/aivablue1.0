import { useEffect, useMemo, useState } from 'react';
import { nextPublicEditorialChange, visiblePublicEditorial } from '../data/publicEditorial';

export function usePublicEditorial() {
    const [now, setNow] = useState(Date.now);

    useEffect(() => {
        const refresh = () => setNow(Date.now());
        const boundary = nextPublicEditorialChange(now);
        const timer = boundary === null ? undefined : window.setTimeout(
            refresh, Math.min(2_147_483_647, Math.max(0, boundary - Date.now())),
        );
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [now]);

    return useMemo(() => visiblePublicEditorial(now), [now]);
}