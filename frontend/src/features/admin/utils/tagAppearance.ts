/** Normaliza la apariencia de las etiquetas para compartir colores y estilos entre pantallas. */
const palette = [
  'bg-blue-600 text-white',
  'bg-violet-600 text-white',
  'bg-emerald-600 text-white',
  'bg-pink-700 text-white',
  'bg-amber-600 text-white',
  'bg-rose-600 text-white',
]
const icons = {
  tag: 'M3 3h8l10 10-8 8L3 11z M7 7h.01',
  action: 'm13 2-9 12h7l-1 8 10-13h-7z',
  adventure: 'm12 3 9 18-9-5-9 5z M12 3v13',
  comedy: 'M3 4h18v8a9 9 0 0 1-18 0z M7 9h2 M15 9h2 M7 13q5 7 10 0',
  drama: 'M3 4h18v16H3z M7 4v16 M17 4v16 M3 9h4 M17 9h4 M3 15h4 M17 15h4',
  fantasy: 'm12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3z',
  science: 'M8 3h8 M10 3v6L4 20h16L14 9V3 M7 15h10',
  mystery: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l7 7',
  romance: 'M12 21 3 12C-3 3 8 0 12 7c4-7 15-4 9 5z',
  horror: 'M5 21V10a7 7 0 0 1 14 0v11l-3-2-4 2-4-2z M9 10h.01 M15 10h.01',
}
const known: Record<string, { icon: keyof typeof icons; color: number }> = {
  accion: { icon: 'action', color: 5 },
  action: { icon: 'action', color: 5 },
  aventura: { icon: 'adventure', color: 1 },
  adventure: { icon: 'adventure', color: 1 },
  comedia: { icon: 'comedy', color: 3 },
  comedy: { icon: 'comedy', color: 3 },
  drama: { icon: 'drama', color: 1 },
  fantasia: { icon: 'fantasy', color: 2 },
  fantasy: { icon: 'fantasy', color: 2 },
  'ciencia-ficcion': { icon: 'science', color: 0 },
  'science-fiction': { icon: 'science', color: 0 },
  misterio: { icon: 'mystery', color: 4 },
  mystery: { icon: 'mystery', color: 4 },
  romance: { icon: 'romance', color: 3 },
  terror: { icon: 'horror', color: 5 },
  horror: { icon: 'horror', color: 5 },
}
export function getTagAppearance(slug: string) {
  let hash = 0
  for (const character of slug) hash = (hash * 31 + character.codePointAt(0)!) >>> 0
  const appearance = known[slug]
  return {
    path: icons[appearance?.icon ?? 'tag'],
    color: palette[appearance?.color ?? hash % palette.length],
  }
}
