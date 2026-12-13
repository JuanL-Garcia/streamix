<?php

declare(strict_types=1);

namespace App\Service;

final class HlsMasterPlaylistBuilder
{
    /**
     * @param list<array{
     *     id: int,
     *     locale: string,
     *     label: ?string,
     *     isDefault: bool,
     *     url: string,
     *     peakBandwidth: int
     * }> $audioTracks
     *
     * @param list<array{
     *     id: int,
     *     locale: string,
     *     label: ?string,
     *     isDefault: bool,
     *     isForced: bool,
     *     playlistUrl: string,
     *     peakBandwidth: int
     * }> $subtitleTracks
     */
    public function build(
        string $videoUrl,
        int $videoPeakBandwidth,
        array $audioTracks,
        array $subtitleTracks,
    ): string {
        $this->assertBandwidth($videoPeakBandwidth);

        $videoUrl = $this->uri($videoUrl);

        $lines = [
            '#EXTM3U',
            '#EXT-X-VERSION:3',
        ];

        $defaultAudioId = $this->defaultId(
            $audioTracks,
            true
        );

        $defaultSubtitleId = $this->defaultId(
            $subtitleTracks,
            false
        );

        $audioPeak = 0;
        $subtitlePeak = 0;

        foreach ($audioTracks as $track) {
            $this->assertBandwidth(
                $track['peakBandwidth']
            );

            $audioPeak = max(
                $audioPeak,
                $track['peakBandwidth']
            );

            $isDefault = $track['id'] === $defaultAudioId;

            $attributes = [
                'TYPE=AUDIO',
                'GROUP-ID="audio"',
                'NAME='.$this->quoted(
                    $this->name($track, 'Audio')
                ),
                'LANGUAGE='.$this->quoted(
                    $this->language($track['locale'])
                ),
                'DEFAULT='.($isDefault ? 'YES' : 'NO'),
                'AUTOSELECT='.($isDefault ? 'YES' : 'NO'),
                'URI='.$this->quoted(
                    $this->uri($track['url'])
                ),
            ];

            $lines[] = '#EXT-X-MEDIA:'.implode(
                ',',
                $attributes
            );
        }

        foreach ($subtitleTracks as $track) {
            $this->assertBandwidth(
                $track['peakBandwidth']
            );

            $subtitlePeak = max(
                $subtitlePeak,
                $track['peakBandwidth']
            );

            $isDefault = $track['id'] === $defaultSubtitleId;

            $attributes = [
                'TYPE=SUBTITLES',
                'GROUP-ID="subtitles"',
                'NAME='.$this->quoted(
                    $this->name($track, 'Subtitles')
                ),
                'LANGUAGE='.$this->quoted(
                    $this->language($track['locale'])
                ),
                'DEFAULT='.($isDefault ? 'YES' : 'NO'),
/*                'AUTOSELECT='.(
                    $isDefault || $track['isForced']
                        ? 'YES'
                        : 'NO'
                ),
*/
                'AUTOSELECT='.($isDefault ? 'YES' : 'NO'),
                'FORCED='.(
                    $track['isForced'] ? 'YES' : 'NO'
                ),
                'URI='.$this->quoted(
                    $this->uri($track['playlistUrl'])
                ),
            ];

            $lines[] = '#EXT-X-MEDIA:'.implode(
                ',',
                $attributes
            );
        }

        $bandwidth = $videoPeakBandwidth
            + $audioPeak
            + $subtitlePeak;

        $variant = [
            'BANDWIDTH='.$bandwidth,
        ];

        if ($audioTracks !== []) {
            $variant[] = 'AUDIO="audio"';
        }

        if ($subtitleTracks !== []) {
            $variant[] = 'SUBTITLES="subtitles"';
        }

        $lines[] = '#EXT-X-STREAM-INF:'.implode(
            ',',
            $variant
        );

        $lines[] = $videoUrl;

        return implode("\n", $lines)."\n";
    }

    private function defaultId(
        array $tracks,
        bool $fallbackToFirst,
    ): ?int {
        foreach ($tracks as $track) {
            if ($track['isDefault']) {
                return $track['id'];
            }
        }

        return $fallbackToFirst && $tracks !== []
            ? $tracks[0]['id']
            : null;
    }

    private function name(array $track, string $fallback): string
    {
        $label = trim((string) ($track['label'] ?? ''));

        if ($label === '') {
            $label = $fallback;
        }

        // El ID evita nombres repetidos dentro del mismo grupo.
        return $label.' ['.$track['id'].']';
    }

    private function language(string $locale): string
    {
        if (preg_match(
            '/\A[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*\z/',
            $locale
        ) !== 1) {
            return 'und';
        }

        return $locale;
    }

    private function uri(string $uri): string
    {
        // Solamente URLs locales de nuestra entrega protegida.
        if (
            !str_starts_with($uri, '/api/media/')
            || preg_match('/[\x00-\x20\x7F"\\\\]/', $uri)
        ) {
            throw new \InvalidArgumentException(
                'Invalid protected media URL.'
            );
        }

        return $uri;
    }

    private function quoted(string $value): string
    {
        if (!mb_check_encoding($value, 'UTF-8')) {
            throw new \InvalidArgumentException(
                'Invalid HLS text encoding.'
            );
        }

        // Las cadenas HLS no usan el escape JSON para comillas.
        $value = preg_replace(
            '/[\x00-\x1F\x7F]/u',
            ' ',
            $value
        );

        $value = str_replace(
            ['"', '\\'],
            ["'", '/'],
            $value
        );

        return '"'.trim($value).'"';
    }

    private function assertBandwidth(int $bandwidth): void
    {
        if ($bandwidth <= 0) {
            throw new \InvalidArgumentException(
                'Bandwidth must be positive.'
            );
        }
    }
}