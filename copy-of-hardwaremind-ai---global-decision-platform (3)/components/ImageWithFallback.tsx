import { useState } from 'react';
import { Package } from 'lucide-react';
import { clsx } from 'clsx';

interface ImageWithFallbackProps {
    src?: string;
    alt: string;
    brand?: string;
    className?: string;
    loading?: 'eager' | 'lazy';
}

export function ImageWithFallback({ src, alt, brand, className, loading = 'lazy' }: ImageWithFallbackProps) {
    const [failedSrc, setFailedSrc] = useState<string>();
    const image = src?.trim();
    if (image && image !== failedSrc) {
        return <img src={image} alt={alt} className={className} loading={loading} onError={() => setFailedSrc(image)} />;
    }

    const initial = (brand || alt).match(/\p{L}/u)?.[0].toUpperCase();
    return (
        <div
            aria-hidden="true"
            className={clsx(className, 'grid place-items-center bg-[#eee8df] font-semibold text-[#6b5545] dark:bg-[#292621] dark:text-[#dec2a6]')}
        >
            {initial ? <span className="text-3xl">{initial}</span> : <Package size={24} />}
        </div>
    );
}
