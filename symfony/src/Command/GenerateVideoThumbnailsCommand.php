<?php

/** Expone la generación de miniaturas desde la consola para los videos seleccionados. */

namespace App\Command;

use App\Service\VideoThumbnail;
use Doctrine\DBAL\Connection;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

#[AsCommand(
    name: 'app:videos:thumbnails',
    description: 'Genera miniaturas faltantes sin reconvertir los videos.',
)]
final class GenerateVideoThumbnailsCommand extends Command
{
    public function __construct(private Connection $db, private VideoThumbnail $thumbnails)
    {
        parent::__construct();
    }
    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $ids = $this->db
            ->fetchFirstColumn("SELECT s.public_id FROM video v JOIN video_source s ON s.video_id = v.id
            WHERE v.thumbnail IS NULL AND s.status IN ('probed','ready')
            AND (v.current_source_id = s.id OR (v.current_source_id IS NULL AND
                s.version = (SELECT MAX(latest.version) FROM video_source latest WHERE latest.video_id = v.id))) LIMIT 100");
        $failed = 0;
        foreach ($ids as $id) {
            try {
                $this->thumbnails->backfill($id);
                $output->writeln('Miniatura generada: ' . $id);
            } catch (\Throwable) {
                ++$failed;
                $output->writeln('<error>No se pudo generar: ' . $id . '</error>');
            }
        }
        return $failed ? Command::FAILURE : Command::SUCCESS;
    }
}
