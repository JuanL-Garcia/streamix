<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Platforms\AbstractMySQLPlatform;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Prepara procesamiento de medios y progreso concurrente entre dispositivos.
 * No infiere originales desde filepath ni elimina o fusiona datos existentes.
 * MySQL hace commits implícitos con DDL: ejecutar sin escrituras concurrentes.
 */
final class Version20260929000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Add video sources, processing metadata, durable outbox and concurrent playback persistence';
    }

    public function isTransactional(): bool
    {
        return false;
    }

    public function up(Schema $schema): void
    {
        $this->abortIf(!($this->connection->getDatabasePlatform() instanceof AbstractMySQLPlatform), 'MySQL required.');
        foreach (['video_source', 'playback_session', 'outbox_event'] as $table) {
            $this->abortIf($schema->hasTable($table), 'New table already exists; inspect partial migration: '.$table);
        }
        $duplicates = $this->connection->fetchAllAssociative(
            'SELECT user_id, video_id, COUNT(*) AS occurrences FROM progress
             GROUP BY user_id, video_id HAVING COUNT(*) > 1 LIMIT 20'
        );
        $this->abortIf($duplicates !== [], 'Duplicate progress; reconcile explicitly before migrating: '.json_encode($duplicates));
        $this->addSql('CREATE TABLE video_source (id INT AUTO_INCREMENT NOT NULL, public_id CHAR(36) NOT NULL, version INT NOT NULL, storage_key VARCHAR(500) NOT NULL, original_filename VARCHAR(255) NOT NULL, size_bytes BIGINT DEFAULT NULL, sha256 CHAR(64) DEFAULT NULL, status VARCHAR(20) DEFAULT \'uploaded\' NOT NULL, probe_metadata JSON DEFAULT NULL, duration_seconds DOUBLE PRECISION DEFAULT NULL, playback_storage_key VARCHAR(500) DEFAULT NULL, error_code VARCHAR(120) DEFAULT NULL, attempts INT DEFAULT 0 NOT NULL, claim_token CHAR(36) DEFAULT NULL, locked_until DATETIME DEFAULT NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL, video_id INT NOT NULL, INDEX IDX_67DDDFBE29C1004E (video_id), INDEX idx_video_source_work (status, locked_until), UNIQUE INDEX uniq_video_source_public (public_id), UNIQUE INDEX uniq_video_source_version (video_id, version), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci`');
        $this->addSql('CREATE TABLE outbox_event (id INT AUTO_INCREMENT NOT NULL, public_id CHAR(36) NOT NULL, event_type VARCHAR(120) NOT NULL, destination VARCHAR(20) DEFAULT \'messenger\' NOT NULL, aggregate_id VARCHAR(128) DEFAULT NULL, topic VARCHAR(500) DEFAULT NULL, payload JSON NOT NULL, deduplication_key VARCHAR(190) DEFAULT NULL, status VARCHAR(20) DEFAULT \'pending\' NOT NULL, attempts INT DEFAULT 0 NOT NULL, claim_token CHAR(36) DEFAULT NULL, locked_until DATETIME DEFAULT NULL, available_at DATETIME NOT NULL, processed_at DATETIME DEFAULT NULL, last_error LONGTEXT DEFAULT NULL, created_at DATETIME NOT NULL, INDEX idx_outbox_pending (status, available_at, id), INDEX idx_outbox_claim (status, locked_until), UNIQUE INDEX uniq_outbox_public (public_id), UNIQUE INDEX uniq_outbox_deduplication (deduplication_key), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci`');
        $this->addSql('CREATE TABLE playback_session (id INT AUTO_INCREMENT NOT NULL, public_id CHAR(36) NOT NULL, device_id VARCHAR(128) NOT NULL, last_sequence BIGINT DEFAULT 0 NOT NULL, started_at DATETIME NOT NULL, last_seen_at DATETIME NOT NULL, ended_at DATETIME DEFAULT NULL, user_id INT NOT NULL, video_id INT NOT NULL, INDEX IDX_685EFCDDA76ED395 (user_id), INDEX IDX_685EFCDD29C1004E (video_id), INDEX idx_playback_session_owner (user_id, video_id, last_seen_at), UNIQUE INDEX uniq_playback_session_public (public_id), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci`');
        $this->addSql('ALTER TABLE video_source ADD CONSTRAINT FK_67DDDFBE29C1004E FOREIGN KEY (video_id) REFERENCES video (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE playback_session ADD CONSTRAINT FK_685EFCDDA76ED395 FOREIGN KEY (user_id) REFERENCES user (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE playback_session ADD CONSTRAINT FK_685EFCDD29C1004E FOREIGN KEY (video_id) REFERENCES video (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE video ADD current_source_id INT DEFAULT NULL');
        $this->addSql('ALTER TABLE video ADD CONSTRAINT FK_7CC7DA2C4E1AADCD FOREIGN KEY (current_source_id) REFERENCES video_source (id) ON DELETE SET NULL');
        $this->addSql('CREATE INDEX IDX_7CC7DA2C4E1AADCD ON video (current_source_id)');
        $this->addSql('ALTER TABLE video_track ADD origin VARCHAR(20) DEFAULT \'legacy\' NOT NULL, ADD processing_status VARCHAR(20) DEFAULT \'pending\' NOT NULL, ADD original_storage_key VARCHAR(500) DEFAULT NULL, ADD playback_storage_key VARCHAR(500) DEFAULT NULL, ADD detected_language VARCHAR(35) DEFAULT NULL, ADD detected_label VARCHAR(255) DEFAULT NULL, ADD source_default TINYINT DEFAULT 0 NOT NULL, ADD source_forced TINYINT DEFAULT 0 NOT NULL, ADD channels INT DEFAULT NULL, ADD channel_layout VARCHAR(120) DEFAULT NULL, ADD sample_rate INT DEFAULT NULL, ADD metadata_overrides JSON DEFAULT NULL, ADD processing_error VARCHAR(120) DEFAULT NULL, ADD source_id INT DEFAULT NULL');
        $this->addSql('ALTER TABLE video_track ADD CONSTRAINT FK_5981F104953C1C61 FOREIGN KEY (source_id) REFERENCES video_source (id) ON DELETE SET NULL');
        $this->addSql('CREATE INDEX IDX_5981F104953C1C61 ON video_track (source_id)');
        $this->addSql('CREATE UNIQUE INDEX uniq_video_track_source_stream ON video_track (source_id, track_index)');
        $this->addSql('ALTER TABLE progress ADD revision BIGINT DEFAULT 0 NOT NULL, ADD last_session_id INT DEFAULT NULL');
        $this->addSql('ALTER TABLE progress ADD CONSTRAINT FK_2201F246884B8635 FOREIGN KEY (last_session_id) REFERENCES playback_session (id) ON DELETE SET NULL');
        $this->addSql('CREATE INDEX IDX_2201F246884B8635 ON progress (last_session_id)');
        $this->addSql('CREATE INDEX idx_progress_continue ON progress (user_id, completed, updated_at)');
        $this->addSql('CREATE UNIQUE INDEX uniq_progress_user_video ON progress (user_id, video_id)');
    }

    /** Reversible solo mientras los campos y tablas nuevos no contengan información operativa. */
    public function down(Schema $schema): void
    {
        foreach (['video_source', 'playback_session', 'outbox_event'] as $table) {
            $this->abortIf((int) $this->connection->fetchOne('SELECT COUNT(*) FROM '.$table) > 0,
                'Refusing to discard operational data in '.$table.'. Export/reconcile explicitly first.');
        }
        $this->abortIf((int) $this->connection->fetchOne('SELECT COUNT(*) FROM progress WHERE revision <> 0 OR last_session_id IS NOT NULL') > 0,
            'Refusing to discard playback revisions.');
        $this->abortIf((int) $this->connection->fetchOne("SELECT COUNT(*) FROM video_track WHERE origin <> 'legacy' OR processing_status <> 'pending'
            OR source_id IS NOT NULL OR original_storage_key IS NOT NULL OR playback_storage_key IS NOT NULL
            OR detected_language IS NOT NULL OR detected_label IS NOT NULL OR source_default <> 0 OR source_forced <> 0
            OR channels IS NOT NULL OR channel_layout IS NOT NULL OR sample_rate IS NOT NULL
            OR metadata_overrides IS NOT NULL OR processing_error IS NOT NULL") > 0, 'Refusing to discard track processing metadata.');
        $this->addSql('ALTER TABLE video_source DROP FOREIGN KEY FK_67DDDFBE29C1004E');
        $this->addSql('ALTER TABLE playback_session DROP FOREIGN KEY FK_685EFCDDA76ED395');
        $this->addSql('ALTER TABLE playback_session DROP FOREIGN KEY FK_685EFCDD29C1004E');
        $this->addSql('ALTER TABLE progress DROP FOREIGN KEY FK_2201F246884B8635');
        $this->addSql('DROP INDEX IDX_2201F246884B8635 ON progress');
        $this->addSql('DROP INDEX idx_progress_continue ON progress');
        $this->addSql('DROP INDEX uniq_progress_user_video ON progress');
        $this->addSql('ALTER TABLE progress DROP revision, DROP last_session_id');
        $this->addSql('ALTER TABLE video DROP FOREIGN KEY FK_7CC7DA2C4E1AADCD');
        $this->addSql('DROP INDEX IDX_7CC7DA2C4E1AADCD ON video');
        $this->addSql('ALTER TABLE video DROP current_source_id');
        $this->addSql('ALTER TABLE video_track DROP FOREIGN KEY FK_5981F104953C1C61');
        $this->addSql('DROP INDEX IDX_5981F104953C1C61 ON video_track');
        $this->addSql('DROP INDEX uniq_video_track_source_stream ON video_track');
        $this->addSql('ALTER TABLE video_track DROP origin, DROP processing_status, DROP original_storage_key, DROP playback_storage_key, DROP detected_language, DROP detected_label, DROP source_default, DROP source_forced, DROP channels, DROP channel_layout, DROP sample_rate, DROP metadata_overrides, DROP processing_error, DROP source_id');
        $this->addSql('DROP TABLE video_source');
        $this->addSql('DROP TABLE outbox_event');
        $this->addSql('DROP TABLE playback_session');
    }
}
