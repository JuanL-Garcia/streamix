import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SegmentSkipButton from '../../../../packages/player/src/SegmentSkipButton'
import type { VideoSegments } from '../../../../packages/player/src/SegmentSkipButton'

beforeEach(() => vi.useFakeTimers())
afterEach(() => { cleanup(); vi.useRealTimers() })
const segments = { introStart: 10, introEnd: 40, creditsStart: 500, creditsEnd: 590 }
const labels = { intro: 'Saltar intro', credits: 'Omitir créditos' }
function setup(position = 10) {
    const onSeek = vi.fn()
    const props = { segments, currentTime: position, duration: 600, controlsVisible: false, onSeek, labels }
    const view = render(<SegmentSkipButton {...props} />)
    return { ...view, onSeek, props }
}

describe('Segment buttons', () => {
    it('announces for five seconds then follows control visibility without restarting on time updates', () => {
        const view = setup()
        expect(screen.getByRole('button', { name: 'Saltar intro' })).toHaveAttribute('data-visible', 'true')
        act(() => vi.advanceTimersByTime(4000))
        view.rerender(<SegmentSkipButton {...view.props} currentTime={14} />)
        act(() => vi.advanceTimersByTime(1000))
        expect(document.querySelector('button')).toHaveAttribute('data-visible', 'false')
        expect(document.querySelector('button')).toHaveAttribute('inert')
        view.rerender(<SegmentSkipButton {...view.props} currentTime={15} controlsVisible />)
        expect(screen.getByRole('button', { name: 'Saltar intro' })).toBeInTheDocument()
        view.rerender(<SegmentSkipButton {...view.props} currentTime={16} />)
        expect(document.querySelector('button')).toHaveAttribute('data-visible', 'false')
    })
    it('removes the button at the exact end and announces again on re-entry', () => {
        const view = setup()
        act(() => vi.advanceTimersByTime(5000))
        view.rerender(<SegmentSkipButton {...view.props} currentTime={40} />)
        expect(document.querySelector('button')).toBeNull()
        view.rerender(<SegmentSkipButton {...view.props} currentTime={20} />)
        expect(screen.getByRole('button', { name: 'Saltar intro' })).toHaveAttribute('data-visible', 'true')
        view.unmount()
        expect(vi.getTimerCount()).toBe(0)
    })
    it.each([[10, 'Saltar intro', 40], [500, 'Omitir créditos', 590]] as const)('jumps to the end at %s', (position, label, end) => {
        const view = setup(position)
        fireEvent.click(screen.getByRole('button', { name: label }))
        expect(view.onSeek).toHaveBeenCalledWith(end, position === 10 ? "intro" : "credits")
    })
    it.each([0, 9.9, 40, 499.9, 590, 600])('is absent outside the half-open ranges at %s', position => {
        setup(position)
        expect(document.querySelector('button')).toBeNull()
    })
    it.each([null, { ...segments, introStart: null }, { ...segments, introEnd: 10 }, { ...segments, introEnd: 700 }, { ...segments, introStart: -1 }])('ignores missing or invalid ranges', invalid => {
        render(<SegmentSkipButton segments={invalid as VideoSegments | null} currentTime={20} duration={600} controlsVisible onSeek={vi.fn()} labels={labels} />)
        expect(document.querySelector('button')).toBeNull()
    })
    it('accepts an intro beginning at zero and translates through supplied labels', () => {
        render(<SegmentSkipButton segments={{ ...segments, introStart: 0 }} currentTime={0} duration={600} controlsVisible={false} onSeek={vi.fn()} labels={{ intro: 'Skip intro', credits: 'Skip credits' }} />)
        expect(screen.getByRole('button', { name: 'Skip intro' })).toBeInTheDocument()
    })
})
