import type { PauseInfo } from "../../../../packages/player/src/PauseInfoOverlay";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import CatalogPlayer from "../../home/components/CatalogPlayer";
import { useAuth } from "../../auth/hooks/useAuth";
import { useI18n } from "../../../i18n/useI18n";
import { posterUrl } from "../../home/catalog";
import type { EpisodePreview } from "../../../../packages/player/src/PlayerControls";
import EpisodePanel from "../../../../packages/player/src/EpisodePanel";
import { useWatchFullscreen } from "./useWatchFullscreen";
import "./WatchPage.css";

type Episode = {
    publicId: string;
    episodeNumber: number;
    seasonNumber: number;
    seasonName: string | null;
    title: string | null;
    thumbnail: string | null;
    duration: number;
};
type Navigation = { pauseInfo?: PauseInfo; nowPlaying?: { seriesTitle: string | null; seasonNumber: number; episodeNumber: number; episodeTitle: string | null; isMovie: boolean }; seriesId?: number; previous: Episode | null; next: Episode | null };

type EpisodeList = {
    seasons: {
        id: number;
        seasonNumber: number;
        name: string | null;
        episodes: {
            publicId: string;
            episodeNumber: number;
            title: string | null;
            thumbnail: string | null;
            duration: number;
            playbackReady: boolean;
        }[];
    }[];
};

export default function WatchPage() {
    const { videoId } = useParams();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const { privateRequest } = useAuth();
    const { t, locale } = useI18n();
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState<{
        key: string;
        data: Navigation | null;
        error: boolean;
    } | null>(null);
    const key = `${videoId}|${locale}|${attempt}`;

    const watchRef = useRef<HTMLElement>(null);
    const seriesRef = useRef<number | null>(null);
    const { fullscreen, fullscreenSupported, fullscreenError, toggleFullscreen, exitFullscreen } = useWatchFullscreen(watchRef);
    const [autoNext, setAutoNext] = useState(() => {
        try { return localStorage.getItem("streamix.player.autoNext") !== "false"; } catch { return true; }
    });
    function changeAutoNext(enabled: boolean) {
        setAutoNext(enabled);
        try { localStorage.setItem("streamix.player.autoNext", String(enabled)); } catch { /* Playback still works. */ }
    }
    function goBack() {
        exitFullscreen();
        const seriesId = (result?.key === key ? result.data?.seriesId : null) ?? seriesRef.current;
        if (seriesId) navigate("/series/" + seriesId);
        else if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
        else navigate("/");
    }


    const [panelVideoId, setPanelVideoId] = useState<string | null>(null);
    const [panelAttempt, setPanelAttempt] = useState(0);

    const [panelResult, setPanelResult] = useState<{
        key: string;
        data: EpisodeList | null;
        error: boolean;
    } | null>(null);

    const episodesOpen = Boolean(videoId && panelVideoId === videoId);
    const panelKey = `${videoId}|${locale}|${panelAttempt}`;

    const panelCurrent = panelResult?.key === panelKey ? panelResult : null;

    function closeEpisodes() {
        setPanelVideoId(null);

        requestAnimationFrame(() => {
            watchRef.current
                ?.querySelector<HTMLButtonElement>(
                    ".streamix-player-episodes-list",
                )
                ?.focus();
        });
    }

    function selectEpisode(id: string) {
        closeEpisodes();

        // Seleccionar el actual solo cierra el panel.
        if (id !== videoId) {
            navigate("/watch/" + encodeURIComponent(id));
        }
    }

    useEffect(() => {
        if (!videoId) return;
        const controller = new AbortController();
        void privateRequest<Navigation>(
            `/api/me/catalog/videos/${encodeURIComponent(videoId)}/navigation?locale=${locale}`,
            {
                signal: controller.signal,
            },
        )
            .then((response) => {
                if (
                    !response.data ||
                    !("previous" in response.data) ||
                    !("next" in response.data)
                )
                    throw new Error("Invalid navigation");
                if (!controller.signal.aborted) {
                    if (response.data.seriesId) seriesRef.current = response.data.seriesId;
                    setResult({ key, data: response.data, error: false });
                }
            })
            .catch(() => {
                if (!controller.signal.aborted)
                    setResult({ key, data: null, error: true });
            });
        return () => controller.abort();
    }, [videoId, locale, attempt, key, privateRequest]);

    const current = result?.key === key ? result : null;
    const preview = (
        episode: Episode | null | undefined,
    ): EpisodePreview | null =>
        episode
            ? {
                  publicId: episode.publicId,
                  thumbnail: posterUrl(episode.thumbnail) ?? null,
                  seasonLabel:
                      episode.seasonName?.trim() ||
                      `${t("catalog.season")} ${episode.seasonNumber}`,
                  title:
                      episode.title?.trim() ||
                      `${t("catalog.episode")} ${episode.episodeNumber}`,
                  duration: episode.duration,
              }
            : null;
    const title = t("catalog.playerTitle");
    const watching = current?.data?.nowPlaying;
    const episodeCode = watching ? t("catalog.playerEpisodeCode")
        .replace("{season}", String(watching.seasonNumber)).replace("{episode}", String(watching.episodeNumber)) : "";
    const nowPlayingText = watching?.seriesTitle?.trim() ? [watching.seriesTitle.trim(),
        ...(!watching.isMovie ? [episodeCode, watching.episodeTitle?.trim()] : []),
    ].filter(Boolean).join(" · ") : undefined;

    useEffect(() => {
        if (!episodesOpen || !videoId) return;

        const controller = new AbortController();

        void privateRequest<EpisodeList>(
            `/api/me/catalog/videos/${encodeURIComponent(videoId)}/navigation` +
                `?locale=${locale}&includeEpisodes=1`,
            { signal: controller.signal },
        )
            .then((response) => {
                if (!Array.isArray(response.data?.seasons)) {
                    throw new Error("Invalid episode list");
                }

                if (!controller.signal.aborted) {
                    setPanelResult({
                        key: panelKey,
                        data: response.data,
                        error: false,
                    });
                }
            })
            .catch(() => {
                if (!controller.signal.aborted) {
                    setPanelResult({
                        key: panelKey,
                        data: null,
                        error: true,
                    });
                }
            });

        return () => controller.abort();
    }, [episodesOpen, videoId, locale, panelKey, privateRequest]);

    return (
        <main
            ref={watchRef}
            aria-label={title}
            data-video-id={videoId}
            data-panel-open={episodesOpen}
            className="streamix-watch"
        >
            <h1 className="sr-only">{title}</h1>
            {fullscreenError && <p role="alert" className="absolute left-6 top-24 z-50 rounded-lg bg-black/90 p-3 text-white">{t("catalog.playerFullscreenError")}</p>}

            <div className="streamix-watch-video">
                {videoId && (
                    <CatalogPlayer
                        key={videoId}
                        publicId={videoId}
                        nowPlayingText={nowPlayingText}
                        pauseInfo={current?.data?.pauseInfo}
                        onBack={goBack}
                        autoNext={autoNext}
                        onAutoNextChange={changeAutoNext}
                        fullscreen={fullscreen}
                        fullscreenSupported={fullscreenSupported}
                        onToggleFullscreen={toggleFullscreen}
                        onPlaybackEnded={() => {
                            const next = current?.data?.next;
                            if (autoNext && next) {
                                setPanelVideoId(null);
                                navigate("/watch/" + encodeURIComponent(next.publicId) + "?restart=1");
                            }
                        }}
                        previousEpisode={preview(current?.data?.previous)}
                        nextEpisode={preview(current?.data?.next)}
                        onEpisodeSelect={selectEpisode}
                        episodesOpen={episodesOpen}
                        onToggleEpisodes={() => {
                            if (episodesOpen) {
                                closeEpisodes();
                            } else {
                                setPanelVideoId(videoId);
                            }
                        }}
                        startFromBeginning={params.get("restart") === "1"}
                        autoPlay
                        fullPage
                    />
                )}

                {current?.error && (
                    <div
                        role="status"
                        className="absolute right-6 bottom-36 z-10 rounded-lg bg-black/80 p-3 text-sm text-white"
                    >
                        <p>{t("catalog.navigationError")}</p>

                        <button
                            type="button"
                            className="mt-2 text-streamix-accent"
                            onClick={() => setAttempt((value) => value + 1)}
                        >
                            {t("catalog.retry")}
                        </button>
                    </div>
                )}
            </div>

            <div className="streamix-watch-sidebar">
                <EpisodePanel
                    open={episodesOpen}
                    currentVideoId={videoId ?? ""}
                    loading={episodesOpen && !panelCurrent}
                    error={panelCurrent?.error ?? false}
                    seasons={(panelCurrent?.data?.seasons ?? []).map(
                        (season) => ({
                            id: season.id,
                            name:
                                season.name?.trim() ||
                                `${t("catalog.season")} ${season.seasonNumber}`,
                            episodes: season.episodes.map((episode) => ({
                                publicId: episode.publicId,
                                title:
                                    episode.title?.trim() ||
                                    `${t("catalog.episode")} ${episode.episodeNumber}`,
                                thumbnail: posterUrl(episode.thumbnail) ?? null,
                                duration: episode.duration,
                                playbackReady: episode.playbackReady,
                            })),
                        }),
                    )}
                    labels={{
                        title: t("catalog.episodes"),
                        close: t("catalog.close"),
                        loading: t("catalog.episodeListLoading"),
                        error: t("catalog.episodeListError"),
                        retry: t("catalog.retry"),
                        empty: t("catalog.noEpisodes"),
                        current: t("catalog.currentEpisode"),
                        unavailable: t("catalog.unavailable"),
                    }}
                    onClose={closeEpisodes}
                    onSelect={selectEpisode}
                    onRetry={() => setPanelAttempt((value) => value + 1)}
                />
            </div>
        </main>
    );
}
