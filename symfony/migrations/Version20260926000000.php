<?php
declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Platforms\AbstractMySQLPlatform;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Migración MySQL 8 que garantiza números únicos por serie y nombres únicos por serie e idioma.
 * Completa la pertenencia de traducciones mediante triggers y una clave foránea con actualización en cascada.
 * Requiere detener escrituras y respaldar la BD: el DDL hace commits implícitos y un fallo exige revisar
 * el estado antes de reintentar. No modifica nombres, locales ni slugs. El listener de esquema y los
 * mappings conservan las columnas derivadas; el subscriber convierte conflictos 1062/1761 en HTTP 409.
 */
final class Version20260926000000 extends AbstractMigration
{
    /**
     * Devuelve la descripción de las restricciones incorporadas por esta migración.
     * @return string
     */
    public function getDescription(): string
    {
        return 'Enforce unique season numbers and translated names per series, with database-maintained ownership';
    }

    /**
     * Indica que la migración no es transaccional porque MySQL realiza commits implícitos con DDL.
     * @return bool
     */
    public function isTransactional(): bool
    {
        return false;
    }

    /**
     * Verifica compatibilidad, duplicados y traducciones huérfanas antes de modificar el esquema.
     * Crea índices únicos, columnas derivadas, clave compuesta y triggers sin descartar contenido.
     * @param Schema $schema
     * @return void
     */
    public function up(Schema $schema): void
    {
        $this->abortIf(
            !($this->connection->getDatabasePlatform() instanceof AbstractMySQLPlatform),
            'This migration requires MySQL 8.'
        );
        $version = (string) $this->connection->fetchOne('SELECT VERSION()');
        $this->abortIf(
            stripos($version, 'MariaDB') !== false || version_compare($version, '8.0.0', '<'),
            'This migration requires MySQL 8 (utf8mb4_0900_as_ci and FOR SHARE).'
        );

        // Check all conflicts before the first DDL statement. Never choose a winner.
        $duplicates = $this->connection->fetchAllAssociative(
            'SELECT series_id, season_number, COUNT(*) AS occurrences
             FROM season GROUP BY series_id, season_number HAVING COUNT(*) > 1 LIMIT 20'
        );
        $this->abortIf($duplicates !== [], 'Duplicate season numbers; reconcile first: '.json_encode($duplicates));

        $duplicates = $this->connection->fetchAllAssociative(
            "SELECT s.series_id, t.locale,
                    LOWER(TRIM(t.name)) COLLATE utf8mb4_0900_as_ci AS normalized_name,
                    COUNT(*) AS occurrences
             FROM season_translation t JOIN season s ON s.id = t.season_id
             GROUP BY s.series_id, t.locale, normalized_name
             HAVING COUNT(*) > 1 LIMIT 20"
        );
        $this->abortIf($duplicates !== [], 'Duplicate season names per series/locale; reconcile first: '.json_encode($duplicates));
        $this->abortIf(
            (int) $this->connection->fetchOne(
                'SELECT COUNT(*) FROM season_translation t LEFT JOIN season s ON s.id=t.season_id WHERE s.id IS NULL'
            ) > 0,
            'Orphan season translations must be reconciled before migrating.'
        );

        $this->addSql('ALTER TABLE season
            ADD UNIQUE INDEX uniq_season_series_number (series_id, season_number),
            ADD UNIQUE INDEX uniq_season_id_series (id, series_id)');
        // DEFAULT 0 lets existing INSERTs omit series_id; BEFORE INSERT replaces it.
        // TRIM removes boundary spaces only; accents and internal spacing stay significant.
        $this->addSql('ALTER TABLE season_translation
            ADD series_id INT NOT NULL DEFAULT 0,
            ADD normalized_name VARCHAR(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci
                GENERATED ALWAYS AS (LOWER(TRIM(name))) STORED');
        $this->addSql('UPDATE season_translation t JOIN season s ON s.id=t.season_id SET t.series_id=s.series_id');
        $this->addSql('ALTER TABLE season_translation
            ADD UNIQUE INDEX uniq_season_name_series_locale (series_id, locale, normalized_name),
            ADD INDEX idx_season_translation_owner (season_id, series_id),
            ADD CONSTRAINT fk_season_translation_owner FOREIGN KEY (season_id, series_id)
                REFERENCES season (id, series_id) ON UPDATE CASCADE ON DELETE CASCADE');

        foreach (['INSERT' => 'bi', 'UPDATE' => 'bu'] as $event => $suffix) {
            // The parent lock serializes translation writes with season moves.
            // FK cascades do not fire child triggers: ON UPDATE CASCADE itself
            // propagates series_id and the unique index validates the destination.
            $this->addSql("CREATE TRIGGER season_translation_owner_$suffix
                BEFORE $event ON season_translation FOR EACH ROW
                BEGIN
                    DECLARE owner_series_id INT DEFAULT NULL;
                    SELECT series_id INTO owner_series_id FROM season WHERE id=NEW.season_id FOR SHARE;
                    IF owner_series_id IS NULL THEN
                        SIGNAL SQLSTATE '23000' SET MESSAGE_TEXT='Season translation requires an existing season';
                    END IF;
                    SET NEW.series_id = owner_series_id;
                END");
        }
    }

    /**
     * Retira los triggers, columnas derivadas y restricciones de esta migración.
     * Conserva temporadas, traducciones y slugs; la unicidad por serie deja de estar garantizada.
     * @param Schema $schema
     * @return void
     */
    public function down(Schema $schema): void
    {
        // Removes only these protections/derived fields; preserves all content and slugs.
        $this->addSql('DROP TRIGGER IF EXISTS season_translation_owner_bu');
        $this->addSql('DROP TRIGGER IF EXISTS season_translation_owner_bi');
        $this->addSql('ALTER TABLE season_translation
            DROP FOREIGN KEY fk_season_translation_owner,
            DROP INDEX uniq_season_name_series_locale,
            DROP INDEX idx_season_translation_owner,
            DROP COLUMN normalized_name,
            DROP COLUMN series_id');
        $this->addSql('ALTER TABLE season
            DROP INDEX uniq_season_id_series,
            DROP INDEX uniq_season_series_number');
    }
}
