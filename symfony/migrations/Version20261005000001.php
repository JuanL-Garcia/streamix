<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Platforms\AbstractMySQLPlatform;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261005000001 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Add processing generation and media job retry availability';
    }

    public function isTransactional(): bool
    {
        return false;
    }

    public function up(Schema $schema): void
    {
        $this->abortIf(
            !($this->connection->getDatabasePlatform()
                instanceof AbstractMySQLPlatform),
            'MySQL required.'
        );

        $this->addSql(
            'ALTER TABLE video_source
             ADD processing_generation CHAR(36) DEFAULT NULL'
        );

        $this->addSql(
            'ALTER TABLE media_job
             ADD available_at DATETIME DEFAULT NULL'
        );

        $this->addSql(
            'CREATE INDEX idx_media_job_available
             ON media_job (status, available_at)'
        );
    }

    public function down(Schema $schema): void
    {
        $this->abortIf(
            (int) $this->connection->fetchOne(
                'SELECT COUNT(*)
                 FROM video_source
                 WHERE processing_generation IS NOT NULL'
            ) > 0,
            'Processing generations must be reconciled before rollback.'
        );

        $this->abortIf(
            (int) $this->connection->fetchOne(
                'SELECT COUNT(*) FROM media_job'
            ) > 0,
            'Media jobs must be reconciled before rollback.'
        );

        $this->addSql(
            'DROP INDEX idx_media_job_available ON media_job'
        );
        $this->addSql(
            'ALTER TABLE media_job DROP available_at'
        );
        $this->addSql(
            'ALTER TABLE video_source DROP processing_generation'
        );
    }
}