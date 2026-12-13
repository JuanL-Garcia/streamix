/** Muestra una etiqueta con su apariencia compartida y su acción cuando corresponde. */
import { getTagAppearance } from '../utils/tagAppearance'
export default function TagBadge({ slug, name }: { slug: string; name?: string }) {
  const appearance = getTagAppearance(slug)
  return (
    <span
      className={
        'inline-flex max-w-full items-center gap-2 rounded-lg px-2 py-1 text-xs font-semibold ' +
        appearance.color
      }
    >
      <svg
        aria-hidden="true"
        className="size-4 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={appearance.path} />
      </svg>
      {name && <span className="break-words [overflow-wrap:anywhere]">{name}</span>}
    </span>
  )
}
