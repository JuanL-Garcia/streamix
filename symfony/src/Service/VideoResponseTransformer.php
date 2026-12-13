<?php

namespace App\Service;

use App\Entity\User;
use App\Entity\Video;
use App\Entity\VideoTrack;

class VideoResponseTransformer
{
    public function __construct(private VideoTrackSelectionService $selectionService, private LocaleResolver $localeResolver)
    {
    }

    public function transform(Video $video, ?User $user = null, ?string $locale = null): array
    {
        $selection = $this->selectionService->select($video, $user);
        $locale ??= $this->localeResolver->getDefaultLocale();
        $translation = $video->getTranslation($locale, $this->localeResolver->getDefaultLocale());

        return [
            'id'               => $video->getId(),
            'publicId'         => $video->getPublicId(),
            'title'            => $translation?->getTitle(),
            'description'      => $translation?->getDescription(),
            'slug'             => $translation?->getSlug(),
            'locale'           => $locale,
            'resolvedLocale'   => $translation?->getLocale(),
            'availableLocales' => $video->getAvailableLocales(),
            'seasonId'         => $video->getSeason()?->getId(),
            'filepath'         => $video->getFilepath(),
            'duration'         => $video->getDuration(),
            'episodeNumber'    => $video->getEpisodeNumber(),
            'thumbnail'        => $video->getThumbnail(),
            'introStart' => $video->getIntroStart(), 'introEnd' => $video->getIntroEnd(),
            'creditsStart' => $video->getCreditsStart(), 'creditsEnd' => $video->getCreditsEnd(),
            'playbackReady' => $video->getCurrentSource()?->getStatus() === 'ready',
            'tracks'           => [
                'audio'        => array_map(
                    fn(VideoTrack $track) => $this->trackPayload($track),
                    $this->tracksByType($video, VideoTrack::TYPE_AUDIO)
                ),
                'subtitles' => array_map(
                    fn(VideoTrack $track) => $this->trackPayload($track),
                    $this->tracksByType($video, VideoTrack::TYPE_SUBTITLE)
                ),
            ],
            'selectedTracks'       => [
                'audioTrackId'     => $selection['audioTrack']?->getId(),
                'subtitleTrackId'  => $selection['subtitleTrack']?->getId(),
                'subtitlesEnabled' => $selection['subtitlesEnabled'],
            ],
            'createdAt'        => $video->getCreatedAt()?->format('Y-m-d H:i:s'),
            'updatedAt'        => $video->getUpdatedAt()?->format('Y-m-d H:i:s'),
        ];
    }

    private function trackPayload(VideoTrack $track): array
    {
        return [
            'id'             => $track->getId(),
            'type'           => $track->getType(),
            'locale'         => $track->getLocale(),
            'label'          => $track->getLabel(),
            'codec'          => $track->getCodec(),
            'isDefault'      => $track->isDefault(),
            'isForced'       => $track->isForced(),
            'trackIndex'     => $track->getTrackIndex(),
            'sourcePublicId' => $track->getSource()?->getPublicId(),
            'origin'         => $track->getOrigin(),
        ];
    }

    /**
     * @return VideoTrack[]
     */
    private function tracksByType(Video $video, string $type): array
    {
        return $this->selectionService->availableTracks($video, $type);
        /*
        return array_values(array_filter(
            $video->getTracks()->toArray(),
            fn(VideoTrack $track) => $track->getType() === $type
        ));
        */
        /*
        return array_values(array_filter(
            $video->getTracks()->toArray(),
            fn(VideoTrack $track) =>
                $track->getType() === $type
                && $this->selectionService->isAvailableForPlayback($track, $video)
        ));
        */
    }
}
