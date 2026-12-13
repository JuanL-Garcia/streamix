<?php

declare(strict_types = 1);

namespace App\Command;

use App\Service\HlsOutputInspector;
use App\Service\MediaDeliveryStorage;
use App\Service\MediaPlaybackStorage;
use Doctrine\DBAL\Connection;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(
    name: 'app:media:hls-metadata',
    description: 'Completa metadatos HLS de salidas publicadas.'
)]
final class RefreshHlsMetadataCommand extends Command
{
    public function __construct(
        private readonly Connection $connection,
        private readonly MediaDeliveryStorage $storage,
        private readonly MediaPlaybackStorage $playback,
        private readonly HlsOutputInspector $inspector,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addArgument(
            'sourcePublicId',
            InputArgument::REQUIRED,
            'UUID de la fuente publicada'
        );
    }

    protected function execute(
        InputInterface $input,
        OutputInterface $output,
    ): int {
        $io = new SymfonyStyle($input, $output);
        $sourcePublicId = strtolower(
            (string) $input->getArgument('sourcePublicId')
        );

        try {
            $count = $this->playback->withSourceLock(
                $sourcePublicId,
                false,
                function () use ($sourcePublicId, $io): int {
                    return $this->refresh($sourcePublicId, $io);
                }
            );
        } catch (\Throwable $exception) {
            $io->error($exception->getMessage());

            return Command::FAILURE;
        }

        $io->success(sprintf(
            'Metadatos actualizados: %d trabajos.',
            $count
        ));

        return Command::SUCCESS;
    }

    private function refresh(
        string $sourcePublicId,
        SymfonyStyle $io,
    ): int {
        $jobs = $this->connection->fetchAllAssociative(
            "SELECT
                j.id,
                j.public_id,
                j.stage,
                j.input_metadata,
                j.output_metadata
             FROM media_job j
             JOIN video_source s
               ON s.public_id = j.source_public_id
             JOIN video v
               ON v.id = s.video_id
              AND v.public_id = j.video_public_id
              AND v.current_source_id = s.id
             LEFT JOIN video_track t
               ON t.id = j.track_id
              AND t.source_id = s.id
              AND t.video_id = v.id
             WHERE s.public_id = ?
               AND s.status = 'ready'
               AND j.status = 'succeeded'
               AND (
                   (
                       j.stage = 'prepare_video'
                       AND j.track_id IS NULL
                       AND s.playback_storage_key =
                           JSON_UNQUOTE(JSON_EXTRACT(
                               j.output_metadata,
                               '$.playbackStorageKey'
                           ))
                   )
                   OR
                   (
                       j.stage IN ('prepare_audio', 'prepare_subtitle')
                       AND t.processing_status = 'ready'
                       AND t.origin IN ('embedded', 'external')
                       AND j.stage = CONCAT('prepare_', t.type)
                       AND t.playback_storage_key =
                           JSON_UNQUOTE(JSON_EXTRACT(
                               j.output_metadata,
                               '$.playbackStorageKey'
                           ))
                   )
               )
             ORDER BY j.id",
            [$sourcePublicId]
        );

        if ($jobs === []) {
            throw new \RuntimeException(
                'No hay salidas publicadas para esta fuente.'
            );
        }

        $count = 0;

        foreach ($jobs as $job) {
            $io->writeln('Verificando '.$job['public_id']);

            $old = json_decode(
                $job['output_metadata'],
                true,
                64,
                JSON_THROW_ON_ERROR
            );

            $input = json_decode(
                $job['input_metadata'],
                true,
                64,
                JSON_THROW_ON_ERROR
            );

            $type = match ($job['stage']) {
                'prepare_video' => 'video',
                'prepare_audio' => 'audio',
                'prepare_subtitle' => 'subtitle',
            };

            $key = $old['playbackStorageKey'];

            $outputId = $this->storage->outputId(
                $sourcePublicId,
                $key,
                $type
            );

            if (explode('/', $key)[1] !== $job['public_id']) {
                throw new \RuntimeException('media.output_job_mismatch');
            }

            $file = $this->storage->resolve(
                $sourcePublicId,
                $key,
                $type,
                $outputId,
                $type === 'subtitle' ? 'track.vtt' : 'index.m3u8'
            );

            $verified = $this->inspector->inspect(
                dirname($file['path']),
                $type,
                $input,
                static function (): void {
                    // No hay claim: el comando usa bloqueo de almacenamiento.
                }
            );

            $new = [
                ...$old,
                ...$verified,
                'playbackStorageKey' => $key,
            ];

            // Evita sobrescribir un resultado que cambió durante la inspección.
            $affected = $this->connection->executeStatement(
                "UPDATE media_job
                 SET output_metadata = ?,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?
                   AND status = 'succeeded'
                   AND output_metadata = CAST(? AS JSON)",
                [
                    json_encode($new, JSON_THROW_ON_ERROR),
                    $job['id'],
                    $job['output_metadata'],
                ]
            );

            if ($affected !== 1) {
                throw new \RuntimeException(
                    'El trabajo cambió durante la inspección; repite el comando.'
                );
            }

            ++$count;
        }

        return $count;
    }
}