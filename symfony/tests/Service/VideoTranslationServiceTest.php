<?php

namespace App\Tests\Service;

use App\Entity\{Series, SeriesTranslation, Season, Video, VideoTranslation};
use App\Repository\VideoTranslationRepository;
use App\Service\{LocaleResolver, VideoTranslationService};
use PHPUnit\Framework\TestCase;

final class VideoTranslationServiceTest extends TestCase
{
    public function testFormatAndLocaleFallback(): void
    {
        $repository = $this->createStub(VideoTranslationRepository::class);
        $repository->method('findOneBy')->willReturn(null);

        $service = new VideoTranslationService(
            $repository,
            new LocaleResolver('es')
        );

        $video = $this->video('Dr. House');

        $service->applyRequest($video, ['title' => 'Piloto'], 'es');
        $service->applyRequest($video, ['title' => 'Pilot'], 'en');

        self::assertSame(
            'Dr-House-1-1-es',
            $video->getTranslation('es')->getSlug()
        );

        // La serie solo tiene título en español: se usa como fallback.
        self::assertSame(
            'Dr-House-1-1-en',
            $video->getTranslation('en')->getSlug()
        );
    }

    public function testCollisionAddsPublicIdWithoutExceedingLength(): void
    {
        $video = $this->video(str_repeat('House', 50));
        $lookups = [];

        $repository = $this->createMock(VideoTranslationRepository::class);
        $repository->expects(self::exactly(2))
            ->method('findOneBy')
            ->willReturnCallback(
                function (array $criteria) use (&$lookups): ?VideoTranslation {
                    $lookups[] = $criteria;

                    return count($lookups) === 1
                        ? new VideoTranslation()
                        : null;
                }
            );

        $service = new VideoTranslationService(
            $repository,
            new LocaleResolver('es')
        );

        $service->applyRequest($video, ['title' => 'Pilot'], 'en');

        $slug = $video->getTranslation('en')->getSlug();

        self::assertLessThanOrEqual(255, strlen($slug));
        self::assertStringEndsWith(
            '-1-1-en-'.$video->getPublicId(),
            $slug
        );
        self::assertSame($lookups[1]['slug'], $slug);
        self::assertSame('en', $lookups[1]['locale']);
    }

    public function testExistingSlugSurvivesMovementAndRenumbering(): void
    {
        $repository = $this->createMock(VideoTranslationRepository::class);

        // Solo debe consultar al generar el primer slug.
        $repository->expects(self::once())
            ->method('findOneBy')
            ->willReturn(null);

        $service = new VideoTranslationService(
            $repository,
            new LocaleResolver('es')
        );

        $video = $this->video('Dr. House');

        $service->applyRequest($video, ['title' => 'Piloto'], 'es');
        $originalSlug = $video->getTranslation('es')->getSlug();

        $destination = $this->video('Otra serie')->getSeason();
        $destination->setSeasonNumber(2);

        $video->setSeason($destination)->setEpisodeNumber(7);

        $service->applyRequest(
            $video,
            ['title' => 'Episodio renombrado'],
            'es'
        );

        self::assertSame(
            $originalSlug,
            $video->getTranslation('es')->getSlug()
        );
    }

    private function video(string $seriesTitle): Video
    {
        $series = new Series();

        $series->addTranslation(
            (new SeriesTranslation())
                ->setLocale('es')
                ->setTitle($seriesTitle)
                ->setSlug('fixture-series')
        );

        $season = (new Season())
            ->setSeries($series)
            ->setSeasonNumber(1);

        return (new Video())
            ->setSeason($season)
            ->setEpisodeNumber(1);
    }
}