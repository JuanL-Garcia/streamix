import { useEffect, useState } from "react";

export type VideoSegments = {
    introStart: number | null; introEnd: number | null;
    creditsStart: number | null; creditsEnd: number | null;
};
type Props = {
    segments: VideoSegments | null; currentTime: number; duration: number; controlsVisible: boolean;
    onSeek: (seconds: number, kind: "intro" | "credits") => void;
    suppressCredits?: boolean;
    labels: { intro: string; credits: string };
};

export default function SegmentSkipButton({ segments, currentTime, duration, controlsVisible, onSeek, labels, suppressCredits = false }: Props) {
    if (!segments || !Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) return null;
    for (const kind of ["intro", "credits"] as const) {
        if (kind === "credits" && suppressCredits) continue;
        const start = segments[`${kind}Start`];
        const end = segments[`${kind}End`];
        if (typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start) || !Number.isFinite(end)
            || start < 0 || end <= start || end > duration || currentTime < start || currentTime >= end) continue;
        // Unmounting outside the interval resets the five-second announcement on re-entry.
        return <SegmentAction key={`${kind}:${start}:${end}`} controlsVisible={controlsVisible} kind={kind} onSkip={() => onSeek(end, kind)} label={labels[kind]} />;
    }
    return null;
}

function SegmentAction({ controlsVisible, onSkip, label, kind }: { controlsVisible: boolean; onSkip: () => void; label: string; kind: "intro" | "credits" }) {
    const [announcing, setAnnouncing] = useState(true);
    useEffect(() => {
        const timer = setTimeout(() => setAnnouncing(false), 5000);
        return () => clearTimeout(timer);
    }, []);
    const visible = announcing || controlsVisible;
    return <button type="button" className="streamix-segment-action" data-segment={kind} data-visible={visible}
        aria-hidden={!visible} inert={!visible} onClick={onSkip}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m5 4 12 8-12 8ZM18 4h3v16h-3Z" /></svg>
        {label}
    </button>;
}
