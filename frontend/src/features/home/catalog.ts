export type CatalogSeries = {
  id: number;
  title: string | null;
  description: string | null;
  poster: string | null;
  ageLabel: string | null;
  ageRating: number;
  tags: string[];
  publishedAt: string | null
}


export type ContinueItem = CatalogSeries & {
  videoPublicId: string;
  episodeNumber: number;
  seasonNumber: number;
  positionSeconds: number;
  duration: number;
  thumbnail: string | null
}


export type Catalog = {
  featured: CatalogSeries[];
  continueWatching: ContinueItem[];
  data: CatalogSeries[];
  pagination: {
    page: number;
    pages: number;
    total: number;
    limit: number
  };
  adultContentEnabled: boolean
}


export const genres = [
  'action',
  'comedy',
  'drama',
  'science-fiction',
  'horror',
  'anime',
  'documentary',
  'romance',
  'adventure'
] as const


export function posterUrl(value: string | null): string | undefined {
  if (!value){
    return undefined
  }

  // Public artwork only; never construct media URLs or attach credentials to external hosts.
  if (value.startsWith('/') && !value.startsWith('//')){
    return value
  }

  try {

    const url = new URL(value);

    if(!['http:', 'https:'].includes(url.protocol)){
      return undefined;
    }

    const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    const isArtwork = /^\/uploads\/(?:posters|thumbnails)\//.test(url.pathname);

    if(isLocal && isArtwork){
      return url.pathname + url.search;
    }

    return value;

  } catch {

    return undefined;

  }
}
