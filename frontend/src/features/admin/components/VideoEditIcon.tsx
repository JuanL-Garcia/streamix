export type VideoIconName = 'information' | 'segments' | 'audio' | 'subtitles' | 'edit' | 'delete' | 'upload' | 'play'
const paths: Record<VideoIconName, string> = {
  information: 'M9 4h6v3H9z M8 5H5v16h14V5h-3 M9 11h6 M9 15h6',
  segments: 'M4 5h16v14H4z M9 5v14 M15 5v14 M4 10h16',
  audio: 'M4 9h4l5-5v16l-5-5H4z M17 8a6 6 0 0 1 0 8 M20 5a10 10 0 0 1 0 14',
  subtitles: 'M4 4h16v13H9l-5 4z M8 9h1 M12 9h1 M16 9h1 M8 13h8',
  edit: 'm15 4 5 5 M4 20l5-1L21 7l-5-5L4 14z',
  delete: 'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
  upload: 'M12 16V3 M7 8l5-5 5 5 M5 13H3v8h18v-8h-2',
  play: 'm7 4 14 8-14 8z',
}
export default function VideoEditIcon({ name, className = 'size-4' }: { name: VideoIconName; className?: string }) {
  return <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}
