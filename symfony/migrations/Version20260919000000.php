<?php
declare(strict_types=1);
namespace DoctrineMigrations;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20260919000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Complete content translations and separate interface locale from playback preferences';
    }
    public function isTransactional(): bool { return false; }
    public function up(Schema $schema): void
    {
        // Historical content was authored in Spanish. Never overwrite existing translations.
        $this->abortIf(!($this->connection->getDatabasePlatform() instanceof \Doctrine\DBAL\Platforms\AbstractMySQLPlatform), 'MySQL is required.');
        // Refuse to discard legacy text if another environment has diverged.
        foreach ([
            "SELECT COUNT(*) FROM series s JOIN series_translation t ON t.series_id=s.id AND t.locale='es' WHERE NOT (BINARY s.title <=> BINARY t.title) OR NOT (BINARY s.description <=> BINARY t.description)",
            "SELECT COUNT(*) FROM tag s JOIN tag_translation t ON t.tag_id=s.id AND t.locale='es' WHERE NOT (BINARY s.name <=> BINARY t.name) OR NOT (BINARY s.slug <=> BINARY t.slug)",
        ] as $query) {
            $this->abortIf((int) $this->connection->fetchOne($query) > 0, 'Legacy texts differ from Spanish translations; reconcile before migrating.');
        }
        $this->addSql('CREATE TABLE video_translation (id INT AUTO_INCREMENT NOT NULL, locale VARCHAR(35) NOT NULL, title VARCHAR(255) NOT NULL, description LONGTEXT DEFAULT NULL, slug VARCHAR(255) NOT NULL, video_id INT NOT NULL, INDEX IDX_96EBF4CE29C1004E (video_id), INDEX idx_video_translation_locale (locale), UNIQUE INDEX uniq_video_translation_locale (video_id, locale), UNIQUE INDEX uniq_video_translation_slug_locale (locale, slug), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci`;');
        $this->addSql('CREATE TABLE season_translation (id INT AUTO_INCREMENT NOT NULL, locale VARCHAR(35) NOT NULL, name VARCHAR(120) NOT NULL, description LONGTEXT DEFAULT NULL, slug VARCHAR(255) NOT NULL, season_id INT NOT NULL, INDEX IDX_FCEB4DE94EC001D1 (season_id), INDEX idx_season_translation_locale (locale), UNIQUE INDEX uniq_season_translation_locale (season_id, locale), UNIQUE INDEX uniq_season_translation_slug_locale (locale, slug), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci`;');
        $this->addSql('ALTER TABLE video_translation ADD CONSTRAINT FK_96EBF4CE29C1004E FOREIGN KEY (video_id) REFERENCES video (id) ON DELETE CASCADE;');
        $this->addSql('ALTER TABLE season_translation ADD CONSTRAINT FK_FCEB4DE94EC001D1 FOREIGN KEY (season_id) REFERENCES season (id) ON DELETE CASCADE;');
        $this->addSql('INSERT INTO season_translation (season_id, locale, name, description, slug) SELECT id, \'es\', name, description, CONCAT(\'season_\', id) FROM season');
        $this->addSql('INSERT INTO video_translation (video_id, locale, title, description, slug) SELECT id, \'es\', title, description, CONCAT(\'video_\', id) FROM video');
        $this->addSql('INSERT INTO series_translation (series_id, locale, title, description, slug) SELECT s.id, \'es\', s.title, s.description, CONCAT(\'series_\', s.id) FROM series s WHERE NOT EXISTS (SELECT 1 FROM series_translation t WHERE t.series_id=s.id AND t.locale=\'es\')');
        $this->addSql('INSERT INTO tag_translation (tag_id, locale, name, slug) SELECT t.id, \'es\', t.name, t.slug FROM tag t WHERE NOT EXISTS (SELECT 1 FROM tag_translation x WHERE x.tag_id=t.id AND x.locale=\'es\')');
        $this->addSql('UPDATE tag SET code=slug WHERE code IS NULL OR TRIM(code)=\'\'');
        $this->addSql('ALTER TABLE video DROP title, DROP description;');
        $this->addSql('ALTER TABLE video_track CHANGE locale locale VARCHAR(35) NOT NULL, CHANGE created_at created_at DATETIME NOT NULL, CHANGE updated_at updated_at DATETIME NOT NULL;');
        $this->addSql('ALTER TABLE tag_translation CHANGE locale locale VARCHAR(35) NOT NULL;');
        $this->addSql('ALTER TABLE tag_translation RENAME INDEX idx_8ad5fc9fbad26311 TO IDX_A8A03F8FBAD26311;');
        $this->addSql('ALTER TABLE series DROP title, DROP description;');
        $this->addSql('ALTER TABLE user_video_preference CHANGE updated_at updated_at DATETIME NOT NULL;');
        $this->addSql('ALTER TABLE user_video_preference RENAME INDEX idx_5f1bbd8d9776d6b8 TO IDX_A0DBEA38D18815B5;');
        $this->addSql('ALTER TABLE user_video_preference RENAME INDEX idx_5f1bbd8da8e9120c TO IDX_A0DBEA3817B40E12;');
        $this->addSql('DROP INDEX UNIQ_389B783989D9B62 ON tag;');
        $this->addSql('ALTER TABLE tag DROP name, DROP slug, CHANGE code code VARCHAR(100) NOT NULL;');
        $this->addSql('ALTER TABLE user CHANGE language interface_locale VARCHAR(35) NOT NULL, CHANGE preferred_audio_locale preferred_audio_locale VARCHAR(35) DEFAULT NULL, CHANGE preferred_subtitle_locale preferred_subtitle_locale VARCHAR(35) DEFAULT NULL, CHANGE subtitles_enabled subtitles_enabled TINYINT NOT NULL;');
        $this->addSql('ALTER TABLE season DROP name, DROP description;');
        $this->addSql('ALTER TABLE series_translation CHANGE locale locale VARCHAR(35) NOT NULL;');
        $this->addSql('ALTER TABLE series_translation RENAME INDEX idx_49df12555278319c TO IDX_317539E35278319C;');
    }
    public function down(Schema $schema): void
    {
        $this->throwIrreversibleMigrationException('Restore the pre-migration backup: dropping translated content would lose data.');
    }
}
