<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Platforms\AbstractMySQLPlatform;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Impide episodios duplicados por temporada sin modificar videos existentes. */
final class Version20260928000001 extends AbstractMigration
{
    /** Describe la restricción incorporada. */
    public function getDescription(): string
    {
        return 'Enforce unique episode numbers per season';
    }

    /** MySQL realiza commits implícitos al modificar el esquema. */
    public function isTransactional(): bool
    {
        return false;
    }

    /** Comprueba duplicados antes del DDL; ejecutar sin escrituras concurrentes. */
    public function up(Schema $schema): void
    {
        $this->abortIf(
            !($this->connection->getDatabasePlatform() instanceof AbstractMySQLPlatform),
            'This migration requires MySQL.'
        );

        $duplicates = $this->connection->fetchAllAssociative(
            'SELECT season_id, episode_number, COUNT(*) AS occurrences
             FROM video
             GROUP BY season_id, episode_number
             HAVING COUNT(*) > 1
             ORDER BY season_id, episode_number
             LIMIT 20'
        );

        $this->abortIf(
            $duplicates !== [],
            'Duplicate episode numbers within a season; reconcile first: '
                .json_encode($duplicates, JSON_THROW_ON_ERROR)
        );

        $this->addSql('ALTER TABLE video
            ADD UNIQUE INDEX uniq_video_season_episode (season_id, episode_number)');
    }

    /** Retira únicamente el índice, conservando los videos. */
    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE video DROP INDEX uniq_video_season_episode');
    }
}
