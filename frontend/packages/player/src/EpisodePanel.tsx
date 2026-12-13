import { useEffect, useRef } from "react";

export type PanelEpisode = {
    publicId: string;
    title: string;
    thumbnail: string | null;
    duration: number;
    playbackReady: boolean;
};

export type PanelSeason = {
    id: number;
    name: string;
    episodes: PanelEpisode[];
};

type EpisodePanelProps = {
    open: boolean;
    currentVideoId: string;
    seasons: PanelSeason[];
    loading: boolean;
    error: boolean;
    labels: {
        title: string;
        close: string;
        loading: string;
        error: string;
        retry: string;
        empty: string;
        current: string;
        unavailable: string;
    };
    onSelect: (publicId: string) => void;
    onClose: () => void;
    onRetry: () => void;
};

export default function EpisodePanel({
    open,
    currentVideoId,
    seasons,
    loading,
    error,
    labels,
    onSelect,
    onClose,
    onRetry,
}: EpisodePanelProps) {
    const listRef = useRef<HTMLDivElement>(null);
    const closeRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (open) {
            closeRef.current?.focus();
        }
    }, [open]);

    useEffect(() => {
        if (!open || loading || error) {
            return;
        }

        // Solo desplazamos la lista, sin mover la página o el video.
        const list = listRef.current;
        const selected = list?.querySelector<HTMLElement>(
            '[aria-current="true"]',
        );

        if (list && selected) {
            const listBox = list.getBoundingClientRect();
            const selectedBox = selected.getBoundingClientRect();

            list.scrollTop +=
                selectedBox.top -
                listBox.top -
                (list.clientHeight - selectedBox.height) / 2;
        }
    }, [open, loading, error, seasons, currentVideoId]);

    return (
        <aside
            id="streamix-episode-panel"
            className="streamix-episode-panel"
            aria-label={labels.title}
            aria-hidden={!open}
            inert={!open}
            onKeyDown={(event) => {
                if (event.key === "Escape") {
                    event.stopPropagation();
                    onClose();
                }
            }}
        >
            <header className="streamix-episode-panel-header">
                <h2>{labels.title}</h2>

                <button
                    ref={closeRef}
                    type="button"
                    className="streamix-episode-panel-close"
                    aria-label={labels.close}
                    title={labels.close}
                    onClick={onClose}
                >
                    <svg
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                    >
                        <path d="m6 6 12 12M18 6 6 18" />
                    </svg>
                </button>
            </header>

            <div
                ref={listRef}
                className="streamix-episode-panel-body"
                aria-busy={loading}
            >
                {loading && <p role="status">{labels.loading}</p>}

                {error && (
                    <div role="alert">
                        <p>{labels.error}</p>
                        <button type="button" onClick={onRetry}>
                            {labels.retry}
                        </button>
                    </div>
                )}

                {!loading &&
                    !error &&
                    seasons.map((season) => (
                        <section
                            key={season.id}
                            className="streamix-episode-panel-season"
                        >
                            <h3>{season.name}</h3>

                            {season.episodes.length === 0 && (
                                <p>{labels.empty}</p>
                            )}

                            <ol>
                                {season.episodes.map((episode) => {
                                    const selected =
                                        episode.publicId === currentVideoId;

                                    return (
                                        <li key={episode.publicId}>
                                            <button
                                                type="button"
                                                className="streamix-panel-episode"
                                                aria-current={
                                                    selected
                                                        ? "true"
                                                        : undefined
                                                }
                                                disabled={
                                                    !episode.playbackReady
                                                }
                                                title={
                                                    episode.playbackReady
                                                        ? episode.title
                                                        : labels.unavailable
                                                }
                                                onClick={() =>
                                                    onSelect(episode.publicId)
                                                }
                                            >
                                                <span className="streamix-panel-thumbnail">
                                                    {episode.thumbnail && (
                                                        <img
                                                            src={
                                                                episode.thumbnail
                                                            }
                                                            alt=""
                                                            loading="lazy"
                                                        />
                                                    )}

                                                    <span>
                                                        {formatDuration(
                                                            episode.duration,
                                                        )}
                                                    </span>
                                                </span>

                                                <span className="streamix-panel-episode-copy">
                                                    <strong>
                                                        {episode.title}
                                                    </strong>

                                                    {selected && (
                                                        <small>
                                                            {labels.current}
                                                        </small>
                                                    )}
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ol>
                        </section>
                    ))}
            </div>
        </aside>
    );
}

function formatDuration(seconds: number): string {
    const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;

    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const remaining = String(total % 60).padStart(2, "0");

    return hours > 0
        ? `${hours}:${String(minutes).padStart(2, "0")}:${remaining}`
        : `${minutes}:${remaining}`;
}