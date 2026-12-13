import { useEffect, useState } from "react";
import "./PauseInfoOverlay.css";

export type PauseInfo = {
    title: string | null; ageLabel: string | null; seasonCount: number; episodeCount: number;
    tags: { code: string; name: string }[]; description: string | null;
};

type Props = { info: PauseInfo; seasonsLabel: string; episodesLabel: string };

/** This component is mounted only while paused; no timer can start media playback. */
export default function PauseInfoOverlay({ info, seasonsLabel, episodesLabel }: Props) {
    const [visible, setVisible] = useState(false);
    useEffect(() => {
        const timer = setTimeout(() => setVisible(true), 3000);
        return () => clearTimeout(timer);
    }, []);
    if (!visible || !info.title?.trim()) return null;
    const title = info.title.trim();
    const words = title.split(/\s+/);
    const split = Math.ceil(words.length / 2);
    const first = words.length > 1 ? words.slice(0, split).join(" ") : title.slice(0, Math.ceil(title.length / 2));
    const second = words.length > 1 ? words.slice(split).join(" ") : title.slice(Math.ceil(title.length / 2));
    return <section className="streamix-pause-info" aria-label={title}>
        <h2>{first}{words.length > 1 ? " " : ""}<span>{second}</span></h2>
        <div className="streamix-pause-meta">
            {info.ageLabel && <span className="streamix-pause-rating">{info.ageLabel}</span>}
            <span>{info.seasonCount} {seasonsLabel}</span>
            <span>{info.episodeCount} {episodesLabel}</span>
        </div>
        {info.tags.length > 0 && <div className="streamix-pause-tags">{info.tags.map(tag => <span key={tag.code}>{tag.name}</span>)}</div>}
        {info.description?.trim() && <p>{info.description}</p>}
    </section>;
}
