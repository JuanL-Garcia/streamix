<?php

namespace App\Service;

use Doctrine\ORM\EntityManagerInterface;
use App\Entity\Series;

class SeriesTagAggregatorService
{
    public function __construct(private EntityManagerInterface $em) {}

    public function rebuildForSeries(Series $series): void
    {
        $conn = $this->em->getConnection();
        $seriesId = $series->getId();

        // 1) Limpia lo actual de esa serie
        $conn->executeStatement(
            'DELETE FROM series_tag_aggregated WHERE series_id = :id',
            ['id' => $seriesId]
        );

        // 2) Inserta tags propios de la serie (evita duplicados)
        $conn->executeStatement(
            'INSERT IGNORE INTO series_tag_aggregated (series_id, tag_id)
             SELECT series_id, tag_id
             FROM series_tag
             WHERE series_id = :id',
            ['id' => $seriesId]
        );

        // 3) Inserta tags heredados de videos (evita duplicados)
        $conn->executeStatement(
            'INSERT IGNORE INTO series_tag_aggregated (series_id, tag_id)
             SELECT se.series_id, vt.tag_id
             FROM video_tag vt
             INNER JOIN video v ON v.id = vt.video_id
             INNER JOIN season se ON se.id = v.season_id
             WHERE se.series_id = :id',
            ['id' => $seriesId]
        );
    }
}