import { useMemo, type ReactNode } from 'react';
import './RuntimeArticleSvg.css';

const svgNamespace = 'http://www.w3.org/2000/svg';
const elements = new Set([
    'svg', 'title', 'desc', 'g', 'path', 'line', 'polyline', 'polygon', 'rect',
    'circle', 'ellipse', 'text', 'tspan',
]);
const attributes = new Set([
    'xmlns', 'id', 'viewBox', 'preserveAspectRatio', 'role', 'aria-label', 'aria-labelledby', 'aria-describedby',
    'x', 'y', 'x1', 'x2', 'y1', 'y2', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'd', 'points', 'transform',
    'fill', 'fill-rule', 'fill-opacity', 'opacity', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
    'stroke-dasharray', 'stroke-opacity', 'font-family', 'font-weight', 'font-size', 'text-anchor', 'dominant-baseline',
]);

function validateSvg(markup: string) {
    const document = new DOMParser().parseFromString(markup, 'image/svg+xml');
    const svg = document.documentElement;
    if (document.doctype || svg.localName !== 'svg' || !svg.hasAttribute('viewBox')) return null;

    // Runtime data may contain markup. Inline only static SVG elements and attributes.
    for (const element of [svg, ...svg.querySelectorAll('*')]) {
        if (element.namespaceURI !== svgNamespace || !elements.has(element.localName) || element.prefix) return null;
        for (const attribute of element.attributes) {
            if (!attributes.has(attribute.name)) return null;
            if (attribute.name === 'xmlns' && attribute.value !== svgNamespace) return null;
            if ((attribute.name === 'fill' || attribute.name === 'stroke')
                && !/^(?:#[\da-f]{3,8}|[a-z]+)$/i.test(attribute.value.trim())) return null;
        }
    }
    return new XMLSerializer().serializeToString(svg);
}

export function RuntimeArticleSvg({ svg, thumbnail = false, fallback = null }: {
    svg: string;
    thumbnail?: boolean;
    fallback?: ReactNode;
}) {
    const artwork = useMemo(() => validateSvg(svg), [svg]);
    if (!artwork) return fallback;
    return (
        <div className={thumbnail ? 'runtime-article-svg runtime-article-svg-thumbnail' : 'runtime-article-svg'}
            dangerouslySetInnerHTML={{ __html: artwork }} />
    );
}
