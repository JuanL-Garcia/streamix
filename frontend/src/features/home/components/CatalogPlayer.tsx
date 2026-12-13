import { usePlaybackSync } from '../../playback/sync/PlaybackSyncContext';
import type { PlaybackState } from '../../playback/sync/PlaybackLive';
import { ProgressWriter } from '../../playback/sync/ProgressWriter';
import type { ProgressSnapshot } from '../../playback/sync/ProgressWriter';
import PauseInfoOverlay from "../../../../packages/player/src/PauseInfoOverlay";
import type { PauseInfo } from "../../../../packages/player/src/PauseInfoOverlay";
import NextEpisodePreview from "../../../../packages/player/src/NextEpisodePreview";
import SegmentSkipButton from "../../../../packages/player/src/SegmentSkipButton";
import type { VideoSegments } from "../../../../packages/player/src/SegmentSkipButton";
import PlayerTopBar from "../../../../packages/player/src/PlayerTopBar";
import PlayerControls from "../../../../packages/player/src/PlayerControls";
import type { EpisodePreview } from "../../../../packages/player/src/PlayerControls";
import HtmlVideoPlayer from "../../../../packages/player/src/HtmlVideoPlayer";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useAuth } from "../../auth/hooks/useAuth";
import { useI18n } from "../../../i18n/useI18n";
import Button from "../../../shared/components/Button";
import type Hls from "hls.js";
import type { TrackOption } from "../../../../packages/player/src/TrackSelector";
import useAutoHideControls from "../../../../packages/player/src/useAutoHideControls";
import PlayerLoading from "../../../../packages/player/src/PlayerLoading";

type Track = { id: number; locale: string; label: string; isDefault: boolean };
type Media = {
    segments?: VideoSegments;
    masterUrl: string;
    sourcePublicId: string;
    audioTracks: Track[];
    subtitleTracks: Track[];
};
type Playback = {
    lastSequence?: number;
    sessionPublicId: string;
    sourcePublicId: string;
    state: { positionSeconds: number; completed: boolean } & Partial<PlaybackState>;
};

const VOLUME_KEY = 'streamix.player.volume'

export default function CatalogPlayer({
    publicId,
    startFromBeginning = false,
    autoPlay = false,
    fullPage = false,
    previousEpisode = null,
    nextEpisode = null,
    onEpisodeSelect,
    episodesOpen = false,
    onToggleEpisodes,
    onBack,
    nowPlayingText,
    pauseInfo,
    autoNext = false,
    onAutoNextChange,
    fullscreen = false,
    fullscreenSupported = false,
    onToggleFullscreen,
    onPlaybackEnded,
}: {
    onBack?: () => void;
    nowPlayingText?: string;
    pauseInfo?: PauseInfo;
    autoNext?: boolean;
    onAutoNextChange?: (enabled: boolean) => void;
    fullscreen?: boolean;
    fullscreenSupported?: boolean;
    onToggleFullscreen?: () => void;
    onPlaybackEnded?: () => void;
    publicId: string;
    startFromBeginning?: boolean;
    autoPlay?: boolean;
    fullPage?: boolean;
    previousEpisode?: EpisodePreview | null;
    nextEpisode?: EpisodePreview | null;
    onEpisodeSelect?: (publicId: string) => void;
    episodesOpen?: boolean,
    onToggleEpisodes?:  () => void;
}) {
    const { state, privateRequest } = useAuth();
    const { t } = useI18n();
    const live = usePlaybackSync();
    const saveProgress = useRef<() => void>(() => {});
    const savePreferences = useRef<() => void>(() => {});
    const videoRef = useRef<HTMLVideoElement>(null);
    const skippedToEnd = useRef(false);
    const endHandled = useRef(false);
    const [error, setError] = useState(false);
    const playerRef = useRef<HTMLDivElement>(null);
    const controlsVisible = useAutoHideControls(playerRef, fullPage && !error, episodesOpen);
    const [paused, setPaused] = useState(false);
    const [playing, setPlaying] = useState(false);
    const [segments, setSegments] = useState<VideoSegments | null>(null);
    const [timeline, setTimeline] = useState({ position: 0, duration: 0 });
    const remaining = timeline.duration - timeline.position;
    const nextCountdown = fullPage && !error && autoNext && nextEpisode && timeline.duration > 0 && remaining > 0 && remaining <= 10
        ? Math.ceil(remaining) : null;
    const [progressError, setProgressError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const token = state.session?.token;
    // Renewing credentials must not recreate the media session or replay a paused video.
    const request = useEffectEvent(privateRequest);
    const currentToken = useEffectEvent(() => token);
    const localResume = useRef<{ publicId: string; position: number; playing: boolean } | null>(null);
    const audioLocale = state.user?.preferences.preferredAudioLocale;
    const subtitleLocale = state.user?.preferences.preferredSubtitleLocale;
    const subtitlesEnabled = state.user?.preferences.subtitlesEnabled ?? false;

    const [volume, setVolume] = useState(readSavedVolume)
    const [muted, setMuted] = useState(false)
    const lastVolume = useRef(volume > 0 ? volume : 1)

    const hlsRef = useRef<Hls | null>(null);

    const [audioOptions, setAudioOptions] = useState<TrackOption[]>([]);
    const [subtitleOptions, setSubtitleOptions] = useState<TrackOption[]>([]);

    const [selectedAudioId, setSelectedAudioId] = useState(-1);
    const [selectedSubtitleId, setSelectedSubtitleId] = useState(-1);

    const [loading,setLoading] = useState(true);

    function changeVolume(value: number){
        const video = videoRef.current

        if(!video)
            return

        video.volume = value
        video.muted = value === 0

        if(value > 0)
            lastVolume.current = value
    }

    function toggleMute(){
      const video = videoRef.current

      if(!video)
          return

      if(video.muted || video.volume === 0){
          video.volume = lastVolume.current || 0.5
        video.muted = false
      } else {
          lastVolume.current = video.volume
          video.muted = true
      }
    }

    function syncProgress() {
        const video = videoRef.current;
        const duration = video?.duration ?? 0;
        const position = video?.currentTime ?? 0;
        const total = Number.isFinite(duration) && duration > 0 ? duration : 0;
        setTimeline({
            duration: total,
            position: Number.isFinite(position) ? Math.min(total, Math.max(0, position)) : 0,
        });
    }

    function seekTo(seconds: number) {
        const video = videoRef.current;
        if (!video || !Number.isFinite(seconds) || !Number.isFinite(video.duration) || video.duration <= 0) return;
        if (seconds < video.duration) { skippedToEnd.current = false; endHandled.current = false; }
        video.currentTime = Math.min(video.duration, Math.max(0, seconds));
        syncProgress();
        saveProgress.current();
    }

    function skipSegment(seconds: number, kind: "intro" | "credits") {
        const video = videoRef.current;
        if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
        const finishesVideo = kind === "credits" && seconds >= video.duration;
        if (finishesVideo) skippedToEnd.current = true;
        seekTo(seconds);
        if (finishesVideo && autoNext && nextEpisode && !endHandled.current) {
            endHandled.current = true;
            onPlaybackEnded?.();
        }
    }

    function syncVolume(){
        const video = videoRef.current
        if(!video) return

        setVolume(video.volume)
        setMuted(video.muted)

        if(!video.muted && video.volume > 0){
          lastVolume.current = video.volume
        }

        try{
          localStorage.setItem(VOLUME_KEY, String(video.volume))
        }catch{
          //El volumen sigue funcionando aunque no pueda guardarse.
        }
    }

    /**
     * Funcion utilizada para seleccionar la pista de audio con el idioma deseado de un video.
     * @param id
     * @returns
     */
    function selectAudio(id: number){
      const hls = hlsRef.current;

      if(!hls || !Number.isInteger(id) || id < 0 || id>= hls.audioTracks.length){
        return;
      }

      hls.audioTrack = id;
      setSelectedAudioId(id);
      savePreferences.current();
    }

    /**
     * Funcion utilizada para seleccionar el subtítulo de un video.
     * @param id
     * @returns
     */
    function selectSubtitle(id: number){
      const hls =hlsRef.current;

      if(!hls) return;

      if(id === -1){
        hls.subtitleDisplay = false;
        hls.subtitleTrack = -1;
        setSelectedSubtitleId(-1);
        savePreferences.current();
        return;
      }

      if(!Number.isInteger(id) || id < 0 || id >= hls.subtitleTracks.length){
        return;
      }

      hls.subtitleTrack = id;
      hls.subtitleDisplay = true;
      setSelectedSubtitleId(id);
      savePreferences.current();
    }

    useEffect(() => {
      const video = videoRef.current
      if(!video) return

      const savedVolume = readSavedVolume()
      video.volume = savedVolume
      video.muted = savedVolume === 0
    }, [])

    useEffect(() => {
        const controller = new AbortController();
        const video = videoRef.current;

        let disposed = false;
        let hls: import("hls.js").default | null = null;

        /**
         * Esta función es llamada cuando el video es cargado.
         * Se encarga de inicializar el controlador de reproducción de HLS.
         */
        function syncTrackOptions(){
          if(disposed || !hls){
            return;
          }

          /**
           * establecemos los opciones de audio y subtítulo
           * en función de los datos del HLS
           */
          setAudioOptions(
            hls.audioTracks.map((track, index) => ({
              id: index,
              label: track.name || track.lang || "",
            })),
          );

          /**
           * Establecemos los opciones de subtítulo en función de los datos del HLS
           */
          setSubtitleOptions(
            hls.subtitleTracks.map((track, index) => ({
              id: index,
              label: track.name || track.lang || "",
            })),
          );

          setSelectedAudioId(hls.audioTrack);
          setSelectedSubtitleId(hls.subtitleDisplay ? hls.subtitleTrack : -1,);
        }

        let playback: Playback | null = null;
        let writer: ProgressWriter | null = null;
        let lastSave = 0;
        let resumed = false;
        let observed = '';
        let descriptor: Media | null = null;
        let sourceChanged = false;
        // HLS indices are not database IDs. Persist only IDs validated against this source.
        function trackId(track: { url?: string; attrs?: { URI?: string } } | undefined, available: Track[]) {
            const value = track?.url || track?.attrs?.URI;
            if (!value) return null;
            const url = new URL(value, window.location.origin);
            if (url.origin !== window.location.origin) return null;
            const match = url.pathname.match(/\/(?:tracks|subtitles)\/([1-9][0-9]*)\//);
            const id = match ? Number(match[1]) : null;
            return available.some(track => track.id === id) ? id : null;
        }
        const snapshot = (): ProgressSnapshot => {
            const value: ProgressSnapshot = {
                positionSeconds: Math.max(0, Math.floor(video?.currentTime || 0)),
                completed: Boolean(video?.ended || skippedToEnd.current),
            };
            return value;
        };
        const preferences = () => {
            if (!hls || !descriptor) return {};
            return {
                audioTrackId: trackId(hls.audioTracks[hls.audioTrack], descriptor.audioTracks),
                subtitleTrackId: hls.subtitleDisplay ? trackId(hls.subtitleTracks[hls.subtitleTrack], descriptor.subtitleTracks) : null,
                subtitlesEnabled: hls.subtitleDisplay && hls.subtitleTrack >= 0,
            };
        };
        const save = (withPreferences = false) => {
            if (!video || !playback || !resumed || sourceChanged) return;
            const value = snapshot();
            const key = JSON.stringify(value);
            if (key === observed && !withPreferences) return;
            observed = key;
            writer?.queue(withPreferences ? { ...value, ...preferences() } : value);
        };
        saveProgress.current = () => save();
        savePreferences.current = () => save(true);
        const unsubscribe = live?.subscribe(event => {
            if (disposed) return;
            if (event.kind === 'resync') { void live.refresh(publicId); return; }
            if (event.state.videoPublicId !== publicId || !playback) return;
            if (event.state.sourcePublicId !== playback.sourcePublicId) {
                sourceChanged = true;
                writer?.cancel();
                setError(true);
            } else if (resumed && video?.paused && event.state.lastSessionPublicId !== playback.sessionPublicId) {
                observed = JSON.stringify(snapshot());
                writer?.supersede(snapshot());
                setProgressError(false);
            }
            // Remote progress belongs to the saved state, never to the active media clock.
        });

        const onPause = () => save();
        const onSeeked = () => save();
        const onEnded = () => {
            if (video?.ended && Number.isFinite(video.duration) && video.currentTime >= video.duration - 0.25) save();
        };
        const onTime = () => {
            if (!video?.paused && resumed && Date.now() - lastSave > 10000) {
                lastSave = Date.now();
                save();
            }
        };

        const onReady = () => {
            if (!video || !playback || resumed) return;

            const restore = localResume.current?.publicId === publicId ? localResume.current : null;
            const saved = live?.get(publicId);
            const latest = saved?.sourcePublicId === playback.sourcePublicId ? saved : playback.state;
            const target = restore ? restore.position : startFromBeginning || latest.completed ? 0 : latest.positionSeconds;
            video.currentTime = Math.min(Math.max(0, target), Math.max(0, video.duration - 1));

            resumed = true;
            observed = JSON.stringify(snapshot());
            if (!startFromBeginning || restore) writer?.baseline(snapshot());
            if (startFromBeginning && !restore) observed = '';

            if (startFromBeginning && !restore) save();

            if (restore && !restore.playing) setPaused(true);
            if (restore ? restore.playing : autoPlay) void video.play().catch(() => {});
        };

        function sequenceReady() {
            if (!playback) return;
            writer = new ProgressWriter({
                request: (path, options) => request(path, options),
                sessionId: playback.sessionPublicId, sourceId: playback.sourcePublicId,
                lastSequence: playback.lastSequence ?? 0,
                canWrite: () => !sourceChanged && (!live || live.active),
                accept: value => { live?.accept(value); },
                onError: failed => { if (!disposed) setProgressError(failed); },
            });
        }
        const onPageHide = () => { if (video && !video.paused) save(); writer?.flushForExit(); };
        window.addEventListener('pagehide', onPageHide);

        async function load() {
            setPaused(false);
            skippedToEnd.current = false;
            endHandled.current = false;
            setSegments(null);
            setLoading(true);
            setError(false);
            try {
                const result = await request<{ data: Media }>(
                    "/api/media/videos/" + encodeURIComponent(publicId),
                    { signal: controller.signal },
                );
                const media = result.data?.data;
                descriptor = media ?? null;

                if (!media || !video || !currentToken()) throw new Error("Unavailable");

                const session = await request<{ data: Playback }>(
                    "/api/me/playback-sessions",
                    {
                        method: "POST",
                        signal: controller.signal,
                        body: {
                            videoPublicId: publicId,
                            deviceId: browserDeviceId(),
                        },
                    },
                );

                if (disposed) return;

                playback = session.data?.data ?? null;

                if (
                    !playback ||
                    playback.sourcePublicId !== media.sourcePublicId
                )
                    throw new Error("Unavailable");

                live?.accept(playback.state);
                const latest = live?.get(publicId);
                if (latest && latest.sourcePublicId !== playback.sourcePublicId) throw new Error('Source changed');
                sequenceReady();
                if (live) void live.refresh(publicId);
                const Hls = (await import("hls.js")).default;

                if (disposed) return;

                if (!Hls.isSupported()) throw new Error("Unsupported");

                hls = new Hls({
                    xhrSetup(xhr, url) {
                        const target = new URL(url, window.location.origin);

                        if (
                            target.origin !== window.location.origin ||
                            !target.pathname.startsWith("/api/media/")
                        )
                            throw new Error("Unexpected destination");

                        xhr.setRequestHeader(
                            "Authorization",
                            "Bearer " + currentToken(),
                        );
                    },
                });

                // Asigna la instancia de hls a hlsRef.current
                hlsRef.current = hls;
                // Escucha el evento de actualización de tracks de audio y sincroniza las opciones
                hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, syncTrackOptions);
                // Escucha el evento de cambio de track de audio y sincroniza las opciones
                hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, syncTrackOptions);
                // Escucha el evento de actualización de tracks de subtítulas y sincroniza las opciones
                hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, syncTrackOptions);
                // Escucha el evento de cambio de track de subtítulas y sincroniza las opciones
                hls.on(Hls.Events.SUBTITLE_TRACK_SWITCH, syncTrackOptions);

                // Escucha el evento cuando el manifiesto HLS se ha analizado.
                hls.on(Hls.Events.MANIFEST_PARSED, () => {
                    if (!hls) return;

                    // Busca el track de audio que coincida con el idioma de audio actual
                    const audio = hls.audioTracks.find(
                        (track) =>
                            audioLocale &&
                            track.lang?.toLowerCase().split("-")[0] ===
                                audioLocale.toLowerCase().split("-")[0],
                    );

                    if (audio) hls.audioTrack = audio.id; // Establece el track de audio si se encuentra

                    // Si las subtítulos no están habilitados, deshabilita las subtítulos
                    if (!subtitlesEnabled) {
                        hls.subtitleTrack = -1; // Deshabilita el track de subtítulos
                        hls.subtitleDisplay = false; // Oculta la visualización de subtítulos
                    } else {
                        // Busca el subtítulo preferido basado en el idioma o el valor predeterminado
                        const preferred =
                            media.subtitleTracks.find(
                                (track) => track.locale === subtitleLocale,
                            ) ??
                            media.subtitleTracks.find(
                                (track) => track.isDefault,
                            ) ??
                            media.subtitleTracks[0];
                        // Busca el subtítulo que coincida con el subtítulo preferido
                        const subtitle =
                            preferred &&
                            hls.subtitleTracks.find((track) =>
                                track.url.includes(
                                    "/subtitles/" + preferred.id + "/",
                                ),
                            );

                        if (subtitle) {
                            hls.subtitleTrack = subtitle.id; // Establece el track de subtítulos si se encuentra
                            hls.subtitleDisplay = true; // Muestra la visualización de subtítulas
                        }
                    }

                    const saved = live?.get(publicId) ?? playback?.state;
                    const prefs = saved?.preferences;
                    if (prefs) {
                        const audioIndex = hls.audioTracks.findIndex(track => prefs.audioTrackId !== null && trackId(track, media.audioTracks) === prefs.audioTrackId);
                        if (audioIndex >= 0) hls.audioTrack = audioIndex;
                        if (!prefs.subtitlesEnabled) { hls.subtitleDisplay = false; hls.subtitleTrack = -1; }
                        else {
                            const subtitleIndex = hls.subtitleTracks.findIndex(track => prefs.subtitleTrackId !== null && trackId(track, media.subtitleTracks) === prefs.subtitleTrackId);
                            if (subtitleIndex >= 0) { hls.subtitleTrack = subtitleIndex; hls.subtitleDisplay = true; }
                        }
                    }
                    syncTrackOptions();
                });

                // Escucha el evento de error en HLS
                hls.on(Hls.Events.ERROR, (_, event) => {
                    if (event.fatal && !disposed) setError(true); // Si el error es fatal y el objeto no ha sido desechado, establece el error a verdadero
                });

                video.addEventListener("loadedmetadata", onReady);
                video.addEventListener("pause", onPause);
                video.addEventListener("seeked", onSeeked);
                video.addEventListener("ended", onEnded);
                video.addEventListener("timeupdate", onTime);
                hls.loadSource(media.masterUrl);
                hls.attachMedia(video);
                setSegments(media.segments ?? null);
                setError(false);
            } catch {
                if (!disposed) setError(true);
            }
        }

        void load();
        return () => {
            if (video && resumed) {
                localResume.current = { publicId, position: video.currentTime, playing: !video.paused && !video.ended };
            }
            if (video && !video.paused) save();
            disposed = true;
            unsubscribe?.();
            window.removeEventListener('pagehide', onPageHide);
            saveProgress.current = () => {};
            savePreferences.current = () => {};
            controller.abort();
            writer?.close();
            video?.removeEventListener("loadedmetadata", onReady);
            video?.removeEventListener("pause", onPause);
            video?.removeEventListener("seeked", onSeeked);
            video?.removeEventListener("ended", onEnded);
            video?.removeEventListener("timeupdate", onTime);
            video?.pause();

            if(hlsRef.current === hls){
              hlsRef.current = null;
            }

            hls?.destroy();
            video?.removeAttribute("src");
            video?.load();
        };
    }, [
        publicId,
        live,
        audioLocale,
        subtitleLocale,
        subtitlesEnabled,
        attempt,
        startFromBeginning,
        autoPlay,
    ]);
    return (
        <div
            ref={playerRef}
            className={fullPage ? "streamix-player-surface relative h-full w-full" : "my-5"}
            data-controls-visible={controlsVisible}
            data-next-countdown={nextCountdown !== null}
            tabIndex={fullPage ? 0 : undefined}
            aria-label={fullPage ? t("catalog.playerTitle") : undefined}
        >
            <HtmlVideoPlayer
                ref = {videoRef}
                onVolumeChange = {syncVolume}
                onTimeUpdate = {syncProgress}
                onDurationChange = {syncProgress}
                onLoadedMetadata = {syncProgress}
                onSeeked={() => {
                    syncProgress();

                    const video = videoRef.current;

                    if (video) {
                        setLoading(video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA);
                    }
                }}
                aria-label = {t("catalog.play")}
                controls = {!fullPage}
                onPlay = {() => { setPlaying(true); setPaused(false); }}
                onPause={() => {
                    setPaused(true);
                    setPlaying(false);
                    setLoading(false);
                }}
                onEnded={() => {
                    const video = videoRef.current;
                    if (!video || !video.ended || !Number.isFinite(video.duration) || video.duration <= 0 || video.currentTime < video.duration - 0.25) return;
                    setPaused(false);
                    setPlaying(false);
                    setLoading(false);
                    if (!endHandled.current) { endHandled.current = true; onPlaybackEnded?.(); }
                }}
                onEmptied={() => {
                    setPaused(false);
                    setPlaying(false);
                    setTimeline({ position: 0, duration: 0 });
                    setLoading(true);
                }}

                onLoadStart={() => setLoading(true)}
                onWaiting={() => setLoading(true)}
                onSeeking={() => {
                  const video = videoRef.current;

                  if(video){
                    setLoading(video.readyState <HTMLMediaElement.HAVE_FUTURE_DATA);
                  }
                }}
                onCanPlay={() => setLoading(false)}
                onPlaying={() => {
                  setPaused(false);
                  setPlaying(true);
                  setLoading(false);
                }}

                className = {
                    fullPage ? "" : "aspect-video w-full rounded-xl bg-black"
                }
            />
            {fullPage && paused && !loading && !error && pauseInfo && timeline.duration > 0 && timeline.position < timeline.duration && (
                <PauseInfoOverlay info={pauseInfo}
                    seasonsLabel={t(pauseInfo.seasonCount === 1 ? "catalog.seasonSingular" : "catalog.seasonUnit")}
                    episodesLabel={t(pauseInfo.episodeCount === 1 ? "catalog.episodeSingular" : "catalog.episodeUnit")} />
            )}
            {loading && !error && (
                <PlayerLoading label={t("catalog.playerLoading")} />
            )}
            {nextCountdown !== null && nextEpisode && <NextEpisodePreview episode={nextEpisode} label={t("catalog.nextEpisode")}
                countdownLabel={t(nextCountdown === 1 ? "catalog.playerNextInSecond" : "catalog.playerNextInSeconds").replace("{seconds}", String(nextCountdown))} />}
            {fullPage && !error && <SegmentSkipButton segments={segments} currentTime={timeline.position} duration={timeline.duration}
                controlsVisible={controlsVisible} onSeek={skipSegment} suppressCredits={nextCountdown !== null}
                labels={{ intro: t("catalog.playerSkipIntro"), credits: t("catalog.playerSkipCredits") }} />}
            {fullPage && onBack && onAutoNextChange && onToggleFullscreen && (
                <PlayerTopBar visible={controlsVisible} autoNext={autoNext} fullscreen={fullscreen} fullscreenSupported={fullscreenSupported}
                    onBack={onBack} onAutoNextChange={onAutoNextChange} onToggleFullscreen={onToggleFullscreen}
                    labels={{ back: t("catalog.playerBack"), settings: t("catalog.playerSettings"), autoNext: t("catalog.playerAutoNext"),
                        enterFullscreen: t("catalog.playerEnterFullscreen"), exitFullscreen: t("catalog.playerExitFullscreen") }} />
            )}
            {fullPage && !error && (
                <PlayerControls
                    visible={controlsVisible}
                    nowPlayingText={nowPlayingText}
                    nowPlayingLabel={t("catalog.playerWatching")}
                    suppressNextPreview={nextCountdown !== null}
                    playing = {playing}
                    currentTime = {timeline.position}
                    duration = {timeline.duration}
                    onSeek = {seekTo}
                    progressLabel = {t("catalog.playerProgress")}
                    playLabel = {t("catalog.play")}
                    pauseLabel = {t("catalog.playerPause")}
                    controlsLabel = {t("catalog.playerControls")}
                    labels={{
                        previousEpisode: t("catalog.previousEpisode"), nextEpisode: t("catalog.nextEpisode"),
                        unmute: t("catalog.playerUnmute"), mute: t("catalog.playerMute"), volume: t("catalog.playerVolume"),
                        audio: t("catalog.playerAudio"), subtitles: t("catalog.subtitles"), subtitlesOff: t("catalog.subtitlesOff"),
                        noTracks: t("catalog.noTracks"), episodes: t("catalog.episodes"),
                        elapsed: t("catalog.playerElapsed"), remaining: t("catalog.playerRemaining"),
                        total: t("catalog.playerTotal"), seekPreview: t("catalog.playerSeekPreview"),
                    }}
                    previousEpisode={onEpisodeSelect ? previousEpisode : null}
                    nextEpisode={onEpisodeSelect ? nextEpisode : null}
                    onPreviousEpisode={() => { if (previousEpisode) onEpisodeSelect?.(previousEpisode.publicId); }}
                    onNextEpisode={() => { if (nextEpisode) onEpisodeSelect?.(nextEpisode.publicId); }}
                    onTogglePlayback = {() => {
                        const video = videoRef.current;
                        if (!video) return;
                        if (video.paused || video.ended)
                            void video.play().catch(() => {});
                        else video.pause();
                    }}
                    volume = {volume}
                    muted = {muted}
                    onVolumeChange = {changeVolume}
                    onToggleMute = {toggleMute}

                    audioOptions = {audioOptions.map((track, index) => ({ ...track, label: track.label || `${t("catalog.audio")} ${index + 1}` }))}
                    subtitleOptions = {subtitleOptions.map((track, index) => ({ ...track, label: track.label || `${t("catalog.subtitleTrack")} ${index + 1}` }))}
                    selectedAudioId = {selectedAudioId}
                    selectedSubtitleId = {selectedSubtitleId}
                    onAudioSelect = {selectAudio}
                    onSubtitleSelect = {selectSubtitle}

                    episodesOpen = {episodesOpen}
                    onToggleEpisodes = {onToggleEpisodes}
                />
            )}
            {error && (
                <div
                    role="alert"
                    className={
                        fullPage
                            ? "absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/80 p-6 text-center text-sm text-streamix-muted"
                            : "mt-3 space-y-3 text-sm text-streamix-muted"
                    }
                >
                    <p>{t("catalog.unavailable")}</p>
                    <Button
                        size="sm"
                        onClick={() => setAttempt((value) => value + 1)}
                    >
                        {t("catalog.retry")}
                    </Button>
                </div>
            )}
            {progressError && (
                <p
                    role="status"
                    className={
                        fullPage
                            ? "absolute bottom-20 left-4 right-4 text-center text-sm text-amber-300"
                            : "mt-2 text-sm text-amber-300"
                    }
                >
                    {t("catalog.progressError")}
                </p>
            )}
        </div>
    );
}

function readSavedVolume(): number{
  try{
    const saved = localStorage.getItem(VOLUME_KEY)

    if(saved === null || saved.trim() === '') return 1

    const value = Number(saved)

    return Number.isFinite(value) && value >= 0 && value <= 1 ? value : 1
  }catch{
    return 1
  }
}
function browserDeviceId(): string {
    const key = 'streamix.playback.deviceId';
    try {
        const previous = localStorage.getItem(key);
        if (previous) return previous;
        const id = crypto.randomUUID();
        localStorage.setItem(key, id);
        return id;
    } catch { return 'web-catalog'; }
}
