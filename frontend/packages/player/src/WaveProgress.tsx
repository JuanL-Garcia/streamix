import { useId, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

type Props = {
    currentTime: number;
    duration: number;
    playing: boolean;
    disabled?: boolean;
    onSeek?: (seconds: number) => void;
    label: string;
    labels: { elapsed: string; remaining: string; total: string; seekPreview: string };
};

/** Waveform seek control: dragging previews locally and commits only on release. */
export default function WaveProgress({ currentTime, duration, playing, disabled = false, onSeek, label, labels }: Props) {
    const waveId = useId();
    const remainingPattern = `${waveId}-remaining`;
    const playedPattern = `${waveId}-played`;
    const activePointer = useRef<number | null>(null);
    const [draft, setDraft] = useState<number | null>(null);
    const [hover, setHover] = useState<number | null>(null);
    const total = Number.isFinite(duration) && duration > 0 ? duration : 0;
    const position = Number.isFinite(currentTime) ? Math.min(total, Math.max(0, currentTime)) : 0;
    const canSeek = !disabled && total > 0 && Boolean(onSeek);
    const displayed = canSeek && draft !== null ? draft * total : position;
    const percentage = total > 0 ? displayed / total * 100 : 0;
    const preview = canSeek ? draft ?? hover : null;

    function fraction(event: ReactPointerEvent<HTMLDivElement>): number | null {
        const rect = event.currentTarget.getBoundingClientRect();
        return rect.width > 0 ? Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) : null;
    }

    function cancelDrag() {
        activePointer.current = null;
        setDraft(null);
        setHover(null);
    }

    return <div className="streamix-player-timeline">
        <div
            className="progress-container"
            role="slider"
            tabIndex={0}
            aria-label={label}
            aria-orientation="horizontal"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={displayed}
            aria-valuetext={`${labels.elapsed}: ${formatTime(displayed)}; ${labels.total}: ${total ? formatTime(total) : "--:--"}`}
            aria-disabled={!canSeek}
            data-playing={playing && !disabled && draft === null}
            data-dragging={draft !== null}
            onPointerDown={event => {
                if (!canSeek || !event.isPrimary || event.button !== 0 || activePointer.current !== null) return;
                const value = fraction(event);
                if (value === null) return;
                event.preventDefault();
                event.currentTarget.focus();
                event.currentTarget.setPointerCapture(event.pointerId);
                activePointer.current = event.pointerId;
                setDraft(value);
                setHover(value);
            }}
            onPointerMove={event => {
                if (!canSeek || (activePointer.current !== null && activePointer.current !== event.pointerId)) return;
                const value = fraction(event);
                if (value === null) return;
                setHover(value);
                if (activePointer.current === event.pointerId) setDraft(value);
            }}
            onPointerUp={event => {
                if (activePointer.current !== event.pointerId) return;
                const value = fraction(event);
                activePointer.current = null;
                setDraft(null);
                setHover(event.pointerType === "mouse" ? value : null);
                if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                if (canSeek && value !== null) onSeek?.(value * total);
            }}
            onPointerCancel={event => {
                if (activePointer.current === event.pointerId) cancelDrag();
            }}
            onLostPointerCapture={event => {
                if (activePointer.current === event.pointerId) cancelDrag();
            }}
            onPointerLeave={() => { if (activePointer.current === null) setHover(null); }}
            onBlur={() => { if (activePointer.current === null) setHover(null); }}
            onKeyDown={event => {
                if (event.key === "Escape" && activePointer.current !== null) {
                    event.preventDefault();
                    event.stopPropagation();
                    cancelDrag();
                    return;
                }
                if (!canSeek || activePointer.current !== null) return;
                const destinations: Record<string, number> = {
                    ArrowLeft: position - 5, ArrowDown: position - 5,
                    ArrowRight: position + 5, ArrowUp: position + 5,
                    PageDown: position - total * 0.1, PageUp: position + total * 0.1,
                    Home: 0, End: total,
                };
                if (!(event.key in destinations)) return;
                event.preventDefault();
                onSeek?.(Math.min(total, Math.max(0, destinations[event.key])));
            }}
        >
                <svg
                    className="progress-wave"
                    width="100%"
                    height="100%"
                    aria-hidden="true"
                    focusable="false"
                >
                    <defs>
                        <pattern
                            id={remainingPattern}
                            patternUnits="userSpaceOnUse"
                            width="96"
                            height="24"
                        >
                            <path
                                className="progress-track-wave"
                                d="M0 12 Q12 4 24 12 T48 12 T72 12 T96 12 T120 12 T144 12"
                            />
                        </pattern>
                        <pattern
                            id={playedPattern}
                            patternUnits="userSpaceOnUse"
                            width="96"
                            height="24"
                        >
                            <path
                                className="progress-played-wave"
                                d="M0 12 Q12 4 24 12 T48 12 T72 12 T96 12 T120 12 T144 12"
                            />
                        </pattern>
                    </defs>
                    <rect
                        className="progress-track"
                        width="100%"
                        height="100%"
                        fill={`url(#${remainingPattern})`}
                    />
                    <rect
                        className="progress-fill"
                        width={`${percentage}%`}
                        height="100%"
                        fill={`url(#${playedPattern})`}
                    />
                </svg>
            <span className="streamix-progress-handle" style={{ left: `${percentage}%` }} aria-hidden="true" />
            {preview !== null && <div className="streamix-seek-preview" aria-hidden="true"
                style={{ left: `clamp(60px, ${preview * 100}%, calc(100% - 60px))` }}>
                <small>{labels.seekPreview}</small>
                <strong>{formatTime(preview * total)}</strong>
            </div>}
        </div>
        <div className="streamix-player-times">
            <span className="streamix-player-time-position">
                <span title={labels.elapsed} aria-label={`${labels.elapsed}: ${formatTime(displayed)}`}>{formatTime(displayed)}</span>
                <span aria-hidden="true"> / </span>
                <span title={labels.total} aria-label={`${labels.total}: ${total ? formatTime(total) : "--:--"}`}>{total ? formatTime(total) : "--:--"}</span>
            </span>
            <span className="streamix-player-time-remaining" title={labels.remaining}
                aria-label={`${labels.remaining}: ${total ? formatTime(total - displayed) : "--:--"}`}>
                {labels.remaining} <span>{total ? `−${formatTime(total - displayed)}` : "--:--"}</span>
            </span>
        </div>
    </div>;
}

function formatTime(seconds: number): string {
    const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    const remaining = String(total % 60).padStart(2, "0");
    return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${remaining}` : `${minutes}:${remaining}`;
}
