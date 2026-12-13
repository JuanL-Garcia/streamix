import NextEpisodePreview from "./NextEpisodePreview";
import WaveProgress from "./WaveProgress";
import "./PlayerControls.css";
import TrackSelector from "./TrackSelector";
import type { TrackOption } from "./TrackSelector";

export type PlayerControlLabels = {
    previousEpisode: string;
    nextEpisode: string;
    unmute: string;
    mute: string;
    volume: string;
    audio: string;
    subtitles: string;
    subtitlesOff: string;
    noTracks: string;
    episodes: string;
    elapsed: string;
    remaining: string;
    total: string;
    seekPreview: string;
};

export type PlayerControlsProps = {
    labels: PlayerControlLabels;
    visible?: boolean;
    nowPlayingText?: string;
    nowPlayingLabel?: string;
    suppressNextPreview?: boolean;
    playing: boolean;
    onTogglePlayback: () => void;
    playLabel: string;
    pauseLabel: string;
    controlsLabel: string;
    disabled?: boolean;
    currentTime?: number;
    duration?: number;
    onSeek?: (seconds: number) => void;
    progressLabel?: string;
    volume: number;
    muted: boolean;
    onVolumeChange: (volume: number) => void;
    onToggleMute: () => void;

    audioOptions: TrackOption[];
    selectedAudioId: number;
    subtitleOptions: TrackOption[];
    selectedSubtitleId: number;
    onAudioSelect: (id: number) => void;
    onSubtitleSelect: (id: number) => void;

    previousEpisode: EpisodePreview | null;
    nextEpisode: EpisodePreview | null;
    onPreviousEpisode: () => void;
    onNextEpisode: () => void;

    episodesOpen?: boolean;
    onToggleEpisodes?: () => void;
};

export type EpisodePreview = {
    publicId: string;
    thumbnail: string | null;
    seasonLabel: string;
    title: string;
    duration: number; // duración en segundos
};

/** First custom control. The host synchronizes state from the media element. */
export default function PlayerControls({
    labels,
    visible = true,
    nowPlayingText,
    nowPlayingLabel,
    suppressNextPreview = false,
    playing,
    onTogglePlayback,
    playLabel,
    pauseLabel,
    controlsLabel,
    volume,
    muted,
    onVolumeChange,
    onToggleMute,
    disabled = false,
    currentTime = 0,
    duration = 0,
    onSeek,
    progressLabel,

    audioOptions,
    subtitleOptions,
    selectedAudioId,
    selectedSubtitleId,
    onAudioSelect,
    onSubtitleSelect,

    previousEpisode,
    nextEpisode,
    onPreviousEpisode,
    onNextEpisode,

    episodesOpen = false,
    onToggleEpisodes,

}: PlayerControlsProps) {
    const label = playing ? pauseLabel : playLabel;
    const volumeIcon =
        muted || volume === 0 ? "mute" : volume < 0.5 ? "low" : "high";

    return (
        <div
            className="streamix-player-controls"
            data-visible={visible}
            aria-hidden={!visible}
            inert={!visible}
            role="group"
            aria-label={controlsLabel}
        >
            <WaveProgress
                playing={playing}
                disabled={disabled}
                currentTime={currentTime}
                duration={duration}
                onSeek={onSeek}
                label={progressLabel ?? controlsLabel}
                labels={labels}
            />
            <div className="streamix-player-buttons">
                <div className="streamix-controls-left">
                    {/* Boton Play/Pause */}
                    <button
                        type="button"
                        className="streamix-player-play-pause"
                        aria-label={label}
                        title={label}
                        disabled={disabled}
                        onClick={onTogglePlayback}
                    >
                        <svg
                            aria-hidden="true"
                            viewBox="0 0 24 24"
                            width="28"
                            height="28"
                            fill="currentColor"
                        >
                            {playing ? (
                                <>
                                    <rect
                                        x="6"
                                        y="4"
                                        width="4"
                                        height="16"
                                        rx="1"
                                    />
                                    <rect
                                        x="14"
                                        y="4"
                                        width="4"
                                        height="16"
                                        rx="1"
                                    />
                                </>
                            ) : (
                                <path d="M7 3.8a.8.8 0 0 1 1.2-.7l13 8.2a.8.8 0 0 1 0 1.4l-13 8.2a.8.8 0 0 1-1.2-.7Z" />
                            )}
                        </svg>
                    </button>

                    <button
                        type="button"
                        className="streamix-player-prev"
                        aria-label={labels.previousEpisode}
                        title={labels.previousEpisode}
                        disabled={disabled || !previousEpisode}
                        onClick={onPreviousEpisode}
                    >
                        <svg
                            width="24"
                            height="24"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        >
                            <polyline points="15 18 9 12 15 6" />
                        </svg>
                    </button>

                    <button
                        type="button"
                        className="streamix-player-next"
                        aria-label={labels.nextEpisode}
                        title={labels.nextEpisode}
                        disabled={disabled || !nextEpisode}
                        onClick={onNextEpisode}
                    >
                        <svg
                            width="24"
                            height="24"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        >
                            <polyline points="9 18 15 12 9 6" />
                        </svg>
                    </button>

                    <div className="volume-wrapper">
                        <button
                            type="button"
                            id="mute"
                            disabled={disabled}
                            className="nav-btn"
                            onClick={onToggleMute}
                            aria-label={
                                muted || volume === 0
                                    ? labels.unmute
                                    : labels.mute
                            }
                        >
                            {/*Volumen alto*/}
                            {volumeIcon === "high" && (
                                <svg
                                    id="vol-high"
                                    width="24"
                                    height="24"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                >
                                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                                </svg>
                            )}
                            {/*volumen bajo*/}
                            {volumeIcon === "low" && (
                                <svg
                                    id="vol-low"
                                    width="24"
                                    height="24"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                >
                                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                                </svg>
                            )}
                            {/*Mute*/}
                            {volumeIcon === "mute" && (
                                <svg
                                    id="vol-mute"
                                    width="24"
                                    height="24"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                >
                                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                                    <line x1="23" y1="9" x2="17" y2="15" />
                                    <line x1="17" y1="9" x2="23" y2="15" />
                                </svg>
                            )}
                        </button>
                        <input
                            type="range"
                            id="volume"
                            min="0"
                            max="1"
                            step="0.05"
                            value={muted ? 0 : volume}
                            aria-label={labels.volume}
                            disabled={disabled}
                            onChange={(event) =>
                                onVolumeChange(
                                    event.currentTarget.valueAsNumber,
                                )
                            }
                            className="volume-bar"
                        />
                    </div>
                </div>

                {nowPlayingText && <p className="streamix-now-playing" title={`${nowPlayingLabel ?? ""} ${nowPlayingText}`}>
                    {nowPlayingLabel && <span>{nowPlayingLabel} </span>}
                    <strong>{nowPlayingText}</strong>
                </p>}
                <div className="streamix-controls-right">
                    <TrackSelector
                        label={labels.audio}
                        buttonClassName="streamix-player-audio-selector"
                        options={audioOptions}
                        emptyLabel={labels.noTracks}
                        selectedId={selectedAudioId}
                        onSelect={onAudioSelect}
                        disabled={disabled}
                    >
                        <svg
                            xmlns="http://w3.org"
                            viewBox="0 0 24 24"
                            width="24"
                            height="24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="video-audio-track-icon"
                        >
                            <path
                                d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38
                                   0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"
                            />
                            <path d="M9 13v-2" />
                            <path d="M12 15V9" />
                            <path d="M15 13v-2" />
                        </svg>
                    </TrackSelector>

                    <TrackSelector
                        label={labels.subtitles}
                        buttonClassName="streamix-player-subtitles-selector"
                        options={[
                            { id: -1, label: labels.subtitlesOff },
                            ...subtitleOptions,
                        ]}
                        emptyLabel={labels.noTracks}
                        selectedId={selectedSubtitleId}
                        onSelect={onSubtitleSelect}
                        disabled={disabled}
                    >
                        <svg
                            xmlns="http://w3.org"
                            viewBox="0 0 24 24"
                            width="24"
                            height="24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="video-cc-icon"
                        >
                            <rect
                                x="3"
                                y="4"
                                width="18"
                                height="16"
                                rx="2"
                                ry="2"
                            />
                            <line x1="7" y1="10" x2="17" y2="10" />
                            <line x1="7" y1="14" x2="13" y2="14" />
                        </svg>
                    </TrackSelector>

                    <button
                        type="button"
                        className="streamix-player-episodes-list"
                        aria-label={labels.episodes}
                        title={labels.episodes}
                        aria-expanded={episodesOpen}
                        aria-controls="streamix-episode-panel"
                        disabled={disabled || !onToggleEpisodes}
                        onClick={onToggleEpisodes}
                    >
                        <svg
                            xmlns="http://w3.org"
                            viewBox="0 0 24 24"
                            width="24"
                            height="24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="video-episodes-icon"
                        >
                            <line x1="10" y1="6" x2="21" y2="6" />
                            <line x1="10" y1="12" x2="21" y2="12" />
                            <line x1="10" y1="18" x2="21" y2="18" />
                            <polygon
                                points="4,5 7,6.5 4,8"
                                fill="currentColor"
                            />
                            <polygon
                                points="4,11 7,12.5 4,14"
                                fill="currentColor"
                            />
                            <polygon
                                points="4,17 7,18.5 4,20"
                                fill="currentColor"
                            />
                        </svg>
                    </button>
                </div>
            </div>

            {/*Carga el preview del siguiente episodio cuando el mpuse se
            posiciona sobre el botón */}
            {nextEpisode && !disabled && !suppressNextPreview && (
                <NextEpisodePreview episode={nextEpisode} label={labels.nextEpisode} />
            )}
        </div>
    );
}
