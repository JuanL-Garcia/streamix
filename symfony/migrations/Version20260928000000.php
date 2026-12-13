<?php
declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Platforms\AbstractMySQLPlatform;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Añade UUID públicos a videos existentes y exige su unicidad.
 * Ejecutar con respaldo y sin escrituras concurrentes: el DDL MySQL no es transaccional.
 * No modifica IDs internos, relaciones, traducciones ni slugs.
 */
final class Version20260928000000 extends AbstractMigration
{
    /** Describe el cambio de persistencia. */
    public function getDescription(): string
    {
        return 'Add immutable public UUID v4 identifiers to videos';
    }

    /** MySQL realiza commits implícitos al modificar el esquema. */
    public function isTransactional(): bool
    {
        return false;
    }

    /** Completa los videos existentes antes de imponer NOT NULL y UNIQUE. */
    public function up(Schema $schema): void
    {
        $this->abortIf(
            !($this->connection->getDatabasePlatform() instanceof AbstractMySQLPlatform),
            'This migration requires MySQL.'
        );
        $this->abortIf($schema->getTable('video')->hasColumn('public_id'),
            'public_id already exists; inspect migration state before retrying.');

        $this->addSql('ALTER TABLE video ADD public_id CHAR(36) DEFAULT NULL');

        // La migración conserva su propio generador para no depender de la entidad futura.
        foreach ($this->connection->iterateColumn('SELECT id FROM video ORDER BY id') as $id) {
            $this->addSql('UPDATE video SET public_id = ? WHERE id = ?', [self::uuidV4(), $id]);
        }

        $this->addSql('ALTER TABLE video
            MODIFY public_id CHAR(36) NOT NULL,
            ADD UNIQUE INDEX uniq_video_public_id (public_id)');
    }

    /** Retira los UUID públicos; conservar un respaldo si ya se han compartido enlaces. */
    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE video DROP INDEX uniq_video_public_id, DROP COLUMN public_id');
    }

    /** Genera UUID v4 criptográficamente aleatorios para el backfill. */
    private static function uuidV4(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        $hex = bin2hex($bytes);

        return substr($hex, 0, 8).'-'.substr($hex, 8, 4).'-'.substr($hex, 12, 4)
            .'-'.substr($hex, 16, 4).'-'.substr($hex, 20, 12);
    }
}
