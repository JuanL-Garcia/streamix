import { useEffect, useState } from "react";
import type { RefObject } from "react";

/** Activity changes visibility only; media time updates never restart the timer. */
export default function useAutoHideControls(
    rootRef: RefObject<HTMLElement | null>,
    enabled: boolean,
    keepVisible = false,
    delay = 5000,
) {
    const [visible, setVisible] = useState(true);

    useEffect(() => {
        const root = rootRef.current;
        if (!root || !enabled) return;
        const document = root.ownerDocument;
        const window = document.defaultView!;
        const pointers = new Set<number>();
        let keyboardInteraction = false;
        let timer: ReturnType<typeof setTimeout>;

        function protectedInteraction() {
            const controls = [...root!.querySelectorAll('.streamix-player-controls, .streamix-segment-action')];
            const focused = document.activeElement;
            return keepVisible || pointers.size > 0 || controls.some(control => Boolean(control.querySelector('details[open]')))
                || Boolean(focused && controls.some(control => control.contains(focused)) && (keyboardInteraction || focused.matches(':focus-visible')));
        }
        function schedule() {
            clearTimeout(timer);
            timer = setTimeout(() => {
                if (protectedInteraction()) schedule();
                else setVisible(false);
            }, delay);
        }
        function reveal() {
            setVisible(true);
            schedule();
        }
        function down(event: PointerEvent) {
            keyboardInteraction = false;
            pointers.add(event.pointerId);
            reveal();
        }
        function release(event: PointerEvent) {
            if (pointers.delete(event.pointerId)) reveal();
        }
        function key(event: KeyboardEvent) {
            // The player also wakes when keyboard focus is on the page itself.
            if (event.target === document.body || event.target === document || root!.contains(event.target as Node)) {
                keyboardInteraction = true;
                reveal();
            }
        }
        function toggle(event: Event) {
            if (event.target instanceof HTMLDetailsElement) reveal();
        }
        root.addEventListener('pointermove', reveal);
        root.addEventListener('pointerdown', down, true);
        root.addEventListener('focusin', reveal);
        root.addEventListener('focusout', schedule);
        root.addEventListener('toggle', toggle, true);
        document.addEventListener('keydown', key, true);
        window.addEventListener('pointerup', release, true);
        window.addEventListener('pointercancel', release, true);
        schedule();
        return () => {
            clearTimeout(timer);
            root.removeEventListener('pointermove', reveal);
            root.removeEventListener('pointerdown', down, true);
            root.removeEventListener('focusin', reveal);
            root.removeEventListener('focusout', schedule);
            root.removeEventListener('toggle', toggle, true);
            document.removeEventListener('keydown', key, true);
            window.removeEventListener('pointerup', release, true);
            window.removeEventListener('pointercancel', release, true);
        };
    }, [rootRef, enabled, keepVisible, delay]);

    return !enabled || keepVisible || visible;
}
