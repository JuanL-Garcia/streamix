<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Platforms\AbstractMySQLPlatform;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * En una BD donde media_job se creó manualmente, verificar primero el esquema
 * con Doctrine y registrar esta versión como aplicada, sin recrear la tabla.
 */
final class Version20261005000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Add durable media processing and cleanup jobs without content foreign keys';
    }

    public function isTransactional(): bool
    {
        return false;
    }

    public function up(Schema $schema): void
    {
        $this->abortIf(
            !($this->connection->getDatabasePlatform() instanceof AbstractMySQLPlatform),
            'MySQL required.'
        );
        $this->abortIf(
            $schema->hasTable('media_job'),
            'media_job already exists. Validate its mapping before registering this migration as executed.'
        );

        $this->addSql(<<<'SQL'
            CREATE TABLE media_job (
                id BIGINT AUTO_INCREMENT NOT NULL,
                public_id CHAR(36) NOT NULL,
                source_public_id CHAR(36) NOT NULL,
                video_public_id CHAR(36) NOT NULL,
                track_id INT DEFAULT NULL,
                stage VARCHAR(30) NOT NULL,
                status VARCHAR(20) DEFAULT 'pending' NOT NULL,
                input_metadata JSON NOT NULL,
                output_metadata JSON DEFAULT NULL,
                deduplication_key VARCHAR(190) NOT NULL,
                attempts INT DEFAULT 0 NOT NULL,
                claim_token CHAR(36) DEFAULT NULL,
                locked_until DATETIME DEFAULT NULL,
                heartbeat_at DATETIME DEFAULT NULL,
                error_code VARCHAR(120) DEFAULT NULL,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL,
                finished_at DATETIME DEFAULT NULL,
                UNIQUE INDEX uniq_media_job_public (public_id),
                UNIQUE INDEX uniq_media_job_deduplication (deduplication_key),
                INDEX idx_media_job_pending (status, locked_until),
                INDEX idx_media_job_source (source_public_id, status),
                PRIMARY KEY (id)
            ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci ENGINE = InnoDB
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->abortIf(
            !($this->connection->getDatabasePlatform() instanceof AbstractMySQLPlatform),
            'MySQL required.'
        );
        $this->abortIf(
            (int) $this->connection->fetchOne('SELECT COUNT(*) FROM media_job') > 0,
            'Refusing to discard media jobs. Reconcile operational data before rollback.'
        );

        $this->addSql('DROP TABLE media_job');
    }
}
