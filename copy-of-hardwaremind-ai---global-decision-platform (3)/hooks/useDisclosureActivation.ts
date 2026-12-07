import { useRef, type MouseEvent, type PointerEvent } from 'react';

/** Keep touch, native click, and keyboard activation in sync even when a toggle moves after reflow. */
export function useDisclosureActivation<T extends HTMLElement = HTMLButtonElement>(onActivate: () => void, preventDefault = false) {
    const start = useRef<{id:number; x:number; y:number} | null>(null);
    const lastTouch = useRef(-Infinity);
    return {
        onPointerDown(event: PointerEvent<T>) {
            if (event.pointerType === 'touch' && event.isPrimary) {
                start.current = {id:event.pointerId,x:event.clientX,y:event.clientY};
            }
        },
        onPointerUp(event: PointerEvent<T>) {
            const original = start.current;
            start.current = null;
            if (event.pointerType !== 'touch' || !original || original.id !== event.pointerId) return;
            if (Math.hypot(original.x - event.clientX, original.y - event.clientY) > 12) return;
            const box = event.currentTarget.getBoundingClientRect();
            if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) return;
            lastTouch.current = performance.now();
            onActivate();
        },
        onPointerCancel() { start.current = null; },
        onClick(event: MouseEvent<T>) {
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
            if (preventDefault) event.preventDefault();
            if (event.detail !== 0 && performance.now() - lastTouch.current < 450) return;
            onActivate();
        },
    };
}
