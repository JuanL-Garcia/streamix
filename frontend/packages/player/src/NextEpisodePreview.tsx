/** Presenta los datos del siguiente episodio y conserva su salida visual durante el desvanecimiento. */
import type { EpisodePreview } from './PlayerControls'

type Props = { episode: EpisodePreview; label: string; countdownLabel?: string }
export default function NextEpisodePreview({ episode, label, countdownLabel }: Props) {
  return (
    <aside
      className="streamix-next-preview"
      data-automatic={Boolean(countdownLabel)}
      aria-hidden={countdownLabel ? undefined : true}
    >
      {countdownLabel && <div className="streamix-next-countdown">{countdownLabel}</div>}
      <div className="streamix-next-preview-image">
        {episode.thumbnail && <img src={episode.thumbnail} alt="" />}
        <span>{formatDuration(episode.duration)}</span>
      </div>
      <div className="streamix-next-preview-copy">
        <span>{label}</span>
        <small>{episode.seasonLabel}</small>
        <strong>{episode.title}</strong>
      </div>
    </aside>
  )
}

function formatDuration(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const remaining = String(total % 60).padStart(2, '0')

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${remaining}`
    : `${minutes}:${remaining}`
}
