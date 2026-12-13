/** Muestra el símbolo de Streamix mientras el reproductor espera datos para continuar. */
import './PlayerLoading.css'

type PlayerLoadingProps = {
  label: string
}

export default function PlayerLoading({ label }: PlayerLoadingProps) {
  return (
    <div className="streamix-player-loading" role="status">
      <svg
        className="streamix-player-loading-icon"
        viewBox="0 0 80 88"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M15 55V17c0-7 5-10 11-7l43 25c7 4 7 10 0 14L26 75c-6 4-11 0-11-7"
          stroke="currentColor"
          strokeWidth="11"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <span className="streamix-player-loading-label">{label}</span>
    </div>
  )
}
