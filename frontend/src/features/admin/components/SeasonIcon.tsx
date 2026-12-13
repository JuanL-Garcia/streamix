const paths = {
  information: 'M9 4h6v3H9z M8 5H5v16h14V5h-3 M9 12l2 2 4-4',
  poster: 'M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6 M8 8h.01',
  publication: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z',
}
export default function SeasonIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" className="size-6 shrink-0 text-streamix-accent" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}
