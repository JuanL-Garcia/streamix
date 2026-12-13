<?php

namespace App\Service;

use App\Entity\User;
use App\Entity\Video;
use App\Entity\VideoTrack;
use App\Repository\UserVideoPreferenceRepository;

class VideoTrackSelectionService
{
    public function __construct(private UserVideoPreferenceRepository $preferenceRepository)
    {
    }

    public function select(Video $video, ?User $user): array
    {
        //$audioTracks = $this->tracksByType($video, VideoTrack::TYPE_AUDIO);
        //$subtitleTracks = $this->tracksByType($video, VideoTrack::TYPE_SUBTITLE);

        $audioTracks = $this->availableTracks($video, VideoTrack::TYPE_AUDIO);
        $subtitleTracks = $this->availableTracks($video, VideoTrack::TYPE_SUBTITLE);

        $selectedAudio = null;
        $selectedSubtitle = null;
        $subtitlesEnabled = $user?->isSubtitlesEnabled() ?? true;

        if ($user !== null) {
            $preference = $this->preferenceRepository->findForUserAndVideo($user, $video);

            if ($preference !== null) {
                $selectedAudio = $this->trackStillBelongsToVideo($preference->getAudioTrack(), $video, VideoTrack::TYPE_AUDIO)
                    ? $preference->getAudioTrack()
                    : null;
                $selectedSubtitle = $this->trackStillBelongsToVideo($preference->getSubtitleTrack(), $video, VideoTrack::TYPE_SUBTITLE)
                    ? $preference->getSubtitleTrack()
                    : null;
                $subtitlesEnabled = $preference->isSubtitlesEnabled();
            }

            $selectedAudio ??= $this->findByLocale($audioTracks, $user->getPreferredAudioLocale());
            $selectedSubtitle ??= $this->findByLocale($subtitleTracks, $user->getPreferredSubtitleLocale());
        }

        $selectedAudio ??= $this->defaultTrack($audioTracks);
        $selectedSubtitle ??= $this->defaultTrack($subtitleTracks);

        return [
            'audioTrack' => $selectedAudio,
            'subtitleTrack' => $subtitlesEnabled ? $selectedSubtitle : null,
            'subtitlesEnabled' => $subtitlesEnabled,
        ];
    }

    public function isAvailableForPlayBack(VideoTrack $track, Video $video): bool {

        /*
        if($track->getVideo()?->getId() !== $video->getId()){
            return false;
        }

        $source = $track->getSource();
        $currentSource = $video->getCurrentSource();

        /**
         * Compatibilidad con las pistas antiguas, que todavía no tienen fuente.
         * Una pista embedded cuya fuente fue eliminada no se vuelve legacy.
         *
        if($source === null){
            return $track->getOrigin() === 'legacy' && $currentSource === null;
        }

        return $currentSource != null &&
               $source->getVideo()?->getId() === $video->getId() &&
               $source->getId() === $currentSource->getId() &&
               $source->getStatus() === 'ready' &&
               $track->getProcessingStatus() === 'ready' &&
               trim($track->getPlaybackStorageKey() ?? '') !== '';
        */
        if (
            $video->getId() === null
            || $track->getVideo()?->getId() !== $video->getId()
        ) {
            return false;
        }

        $source = $track->getSource();
        $currentSource = $video->getCurrentSource();

        // Compatibilidad existente, limitada a pistas explícitamente legacy.
        if ($source === null) {
            return $track->getOrigin() === 'legacy'
                && $currentSource === null;
        }

        return in_array($track->getOrigin(), ['embedded', 'external'], true)
            && $source->getId() !== null
            && $currentSource !== null
            && $source->getVideo()?->getId() === $video->getId()
            && $source->getId() === $currentSource->getId()
            && $source->getStatus() === 'ready'
            && $track->getProcessingStatus() === 'ready'
            && trim($track->getPlaybackStorageKey() ?? '') !== '';
    }

    /**
     * @return VideoTrack[]
     */
    private function tracksByType(Video $video, string $type): array
    {
        /*
        return array_values(array_filter(
            $video->getTracks()->toArray(),
            fn(VideoTrack $track) => $track->getType() === $type
        ));
        */
        return array_values(array_filter(
            $video->getTracks()->toArray(),
            fn(VideoTrack $track) =>
                $track->getType() === $type
                && $this->isAvailableForPlayback($track, $video)
        ));
    }

    public function availableTracks(Video $video, string $type): array{
        $tracks = array_values(array_filter(
            $video->getTracks()->toArray(),
            fn(VideoTrack $track): bool =>
                $track->getType() === $type
                && $this->isAvailableForPlayBack($track, $video)
        ));

        usort(
            $tracks,
            static fn(VideoTrack $a, VideoTrack $b): int =>
                ((int)$a->getId()) <=> ((int)$b->getId())
        );

        return $tracks;
    }

    /**
     * @param VideoTrack[] $tracks
     */
    private function findByLocale(array $tracks, ?string $locale): ?VideoTrack
    {
        if ($locale === null) {
            return null;
        }

        foreach (TranslationLocale::candidates($locale, $locale) as $candidate) {
            foreach ($tracks as $track) {
                if ($track->getLocale() === $candidate) return $track;
            }
        }

        return null;
    }

    /**
     * @param VideoTrack[] $tracks
     */
    private function defaultTrack(array $tracks): ?VideoTrack
    {
        foreach ($tracks as $track) {
            if ($track->isDefault()) {
                return $track;
            }
        }

        return $tracks[0] ?? null;
    }

    /*
    private function trackStillBelongsToVideo(?VideoTrack $track, Video $video, string $type): bool
    {
        return $track !== null
            && $track->getVideo()?->getId() === $video->getId()
            && $track->getType() === $type;
    }
    */

    private function trackStillBelongsToVideo(
        ?VideoTrack $track,
        Video $video,
        string $type,
    ): bool {
        return $track !== null
            && $track->getType() === $type
            && $this->isAvailableForPlayback($track, $video);
    }
}
