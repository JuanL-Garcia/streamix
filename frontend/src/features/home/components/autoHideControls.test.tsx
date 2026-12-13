import { useRef } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import useAutoHideControls from '../../../../packages/player/src/useAutoHideControls'

function Harness({ pinned = false, enabled = true }: { pinned?: boolean; enabled?: boolean }) {
    const ref = useRef<HTMLDivElement>(null)
    const visible = useAutoHideControls(ref, enabled, pinned)
    return <div ref={ref} data-testid="player" tabIndex={0}>
        <div className="streamix-player-controls" data-testid="controls" data-visible={visible}>
            <button type="button">Play</button>
            <details><summary>Audio</summary><button type="button">English</button></details>
        </div>
    </div>
}
beforeEach(() => vi.useFakeTimers())
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const controls = () => screen.getByTestId('controls')

describe('Controls inactivity timer', () => {
    it('hides at five seconds, resets on motion and wakes for keyboard activity', () => {
        render(<Harness />)
        advance(4999)
        expect(controls()).toHaveAttribute('data-visible', 'true')
        advance(1)
        expect(controls()).toHaveAttribute('data-visible', 'false')
        fireEvent.pointerMove(screen.getByTestId('player'))
        expect(controls()).toHaveAttribute('data-visible', 'true')
        advance(4000)
        fireEvent.pointerMove(screen.getByTestId('player'))
        advance(4000)
        expect(controls()).toHaveAttribute('data-visible', 'true')
        advance(1000)
        expect(controls()).toHaveAttribute('data-visible', 'false')
        fireEvent.keyDown(document.body, { key: 'ArrowRight' })
        expect(controls()).toHaveAttribute('data-visible', 'true')
    })
    it('keeps open selectors visible and restarts the timer when they close', () => {
        render(<Harness />)
        const details = document.querySelector('details')!
        act(() => { details.open = true; details.dispatchEvent(new Event('toggle')) })
        advance(15000)
        expect(controls()).toHaveAttribute('data-visible', 'true')
        act(() => { details.open = false; details.dispatchEvent(new Event('toggle')) })
        advance(4999)
        expect(controls()).toHaveAttribute('data-visible', 'true')
        advance(1)
        expect(controls()).toHaveAttribute('data-visible', 'false')
    })
    it('does not hide during a held pointer and restarts after release outside the player', () => {
        render(<Harness />)
        fireEvent.pointerDown(screen.getByTestId('player'))
        advance(15000)
        expect(controls()).toHaveAttribute('data-visible', 'true')
        fireEvent.pointerUp(window)
        advance(5000)
        expect(controls()).toHaveAttribute('data-visible', 'false')
    })
    it('keeps keyboard-focused controls accessible until focus leaves them', () => {
        render(<Harness />)
        fireEvent.keyDown(document.body, { key: 'Tab' })
        act(() => screen.getByRole('button', { name: 'Play' }).focus())
        advance(10000)
        expect(controls()).toHaveAttribute('data-visible', 'true')
        act(() => screen.getByTestId('player').focus())
        advance(5000)
        expect(controls()).toHaveAttribute('data-visible', 'false')
    })
    it('keeps controls visible with the episode panel open and cleans up timers on unmount', () => {
        const view = render(<Harness pinned />)
        advance(15000)
        expect(controls()).toHaveAttribute('data-visible', 'true')
        view.rerender(<Harness pinned={false} />)
        advance(5000)
        expect(controls()).toHaveAttribute('data-visible', 'false')
        view.unmount()
        expect(vi.getTimerCount()).toBe(0)
    })
    it('does not attach timers when disabled', () => {
        render(<Harness enabled={false} />)
        advance(20000)
        expect(controls()).toHaveAttribute('data-visible', 'true')
        expect(vi.getTimerCount()).toBe(0)
    })
})
