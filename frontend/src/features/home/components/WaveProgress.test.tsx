import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WaveProgress from '../../../../packages/player/src/WaveProgress'

class TestPointerEvent extends MouseEvent {
    readonly pointerId: number;
    readonly isPrimary: boolean;
    readonly pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
        this.isPrimary = init.isPrimary ?? true;
        this.pointerType = init.pointerType ?? 'mouse';
    }
}

beforeEach(() => {
    vi.stubGlobal('PointerEvent', TestPointerEvent);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 400, height: 24, right: 400, bottom: 24, x: 0, y: 0, toJSON() {} });
    HTMLElement.prototype.setPointerCapture = vi.fn();
    HTMLElement.prototype.hasPointerCapture = vi.fn(() => true);
    HTMLElement.prototype.releasePointerCapture = vi.fn();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const labels = { elapsed: 'Elapsed', remaining: 'Remaining', total: 'Total duration', seekPreview: 'Seek to' };
function setup(duration = 600) {
    const onSeek = vi.fn();
    render(<WaveProgress playing={false} currentTime={60} duration={duration} onSeek={onSeek} label="Seek" labels={labels} />);
    return { onSeek, slider: screen.getByRole('slider', { name: 'Seek' }) };
}

describe('Wave seeking', () => {
    it('previews hover without seeking and clears it when leaving', () => {
        const { slider, onSeek } = setup();
        fireEvent.pointerMove(slider, { clientX: 200 });
        expect(document.querySelector('.streamix-seek-preview')).toHaveTextContent('5:00');
        expect(onSeek).not.toHaveBeenCalled();
        fireEvent.pointerLeave(slider);
        expect(document.querySelector('.streamix-seek-preview')).toBeNull();
    });
    it('clicks and drags locally, committing only on release and clamping outside the bar', () => {
        const { slider, onSeek } = setup();
        fireEvent.pointerDown(slider, { clientX: 100, button: 0 });
        fireEvent.pointerMove(slider, { clientX: 300 });
        expect(slider).toHaveAttribute('aria-valuenow', '450');
        expect(onSeek).not.toHaveBeenCalled();
        fireEvent.pointerUp(slider, { clientX: 300 });
        expect(onSeek).toHaveBeenLastCalledWith(450);
        fireEvent.pointerDown(slider, { clientX: 200 });
        fireEvent.pointerUp(slider, { clientX: 900 });
        expect(onSeek).toHaveBeenLastCalledWith(600);
        fireEvent.pointerDown(slider, { clientX: 200 });
        fireEvent.pointerUp(slider, { clientX: -100 });
        expect(onSeek).toHaveBeenLastCalledWith(0);
        expect(onSeek).toHaveBeenCalledTimes(3);
    });
    it('cancels dragging without changing playback', () => {
        const { slider, onSeek } = setup();
        fireEvent.pointerDown(slider, { clientX: 200 });
        fireEvent.pointerCancel(slider);
        fireEvent.pointerUp(slider, { clientX: 200 });
        expect(onSeek).not.toHaveBeenCalled();
        expect(slider).toHaveAttribute('aria-valuenow', '60');
        fireEvent.pointerDown(slider, { clientX: 200 });
        fireEvent.keyDown(slider, { key: 'Escape' });
        fireEvent.pointerUp(slider, { clientX: 200 });
        expect(onSeek).not.toHaveBeenCalled();
    });
    it('supports touch and removes the preview after releasing', () => {
        const { slider, onSeek } = setup();
        fireEvent.pointerDown(slider, { clientX: 200, pointerType: 'touch' });
        fireEvent.pointerUp(slider, { clientX: 300, pointerType: 'touch' });
        expect(onSeek).toHaveBeenCalledWith(450);
        expect(document.querySelector('.streamix-seek-preview')).toBeNull();
    });
    it('supports arrows, Home/End and page increments', () => {
        const { slider, onSeek } = setup();
        for (const [key, target] of [['ArrowRight', 65], ['ArrowLeft', 55], ['Home', 0], ['End', 600], ['PageUp', 120], ['PageDown', 0]] as const) {
            fireEvent.keyDown(slider, { key });
            expect(onSeek).toHaveBeenLastCalledWith(target);
        }
    });
    it.each([0, Number.NaN, Infinity])('disables seeking with unknown duration %s', duration => {
        const { slider, onSeek } = setup(duration);
        expect(slider).toHaveAttribute('aria-disabled', 'true');
        fireEvent.pointerDown(slider, { clientX: 200 });
        fireEvent.pointerUp(slider, { clientX: 200 });
        fireEvent.keyDown(slider, { key: 'End' });
        expect(onSeek).not.toHaveBeenCalled();
        expect(screen.getByLabelText('Total duration: --:--')).toBeInTheDocument();
    });
});
