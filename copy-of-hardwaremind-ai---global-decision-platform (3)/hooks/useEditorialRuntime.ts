import { useEffect, useState } from 'react';
import type { EditorialRuntime } from '../data/editorialRuntime';

export function useEditorialRuntime(enabled: boolean) {
    const [runtime, setRuntime] = useState<EditorialRuntime>();
    const [error, setError] = useState(false);

    useEffect(() => {
        if (!enabled) return;
        const controller = new AbortController();
        setError(false);
        fetch('/editorial-runtime.json', { signal: controller.signal, cache: 'no-store' })
            .then(async response => {
                if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
                    throw new Error('Editorial data unavailable');
                }
                const data: EditorialRuntime = await response.json();
                if (!Array.isArray(data.cards) || !Array.isArray(data.articles) || !Array.isArray(data.classics)) {
                    throw new Error('Editorial data is incomplete');
                }
                if (!controller.signal.aborted) setRuntime(data);
            })
            .catch(() => {
                if (!controller.signal.aborted) setError(true);
            });
        return () => controller.abort();
    }, [enabled]);
    return { runtime, error };
}
