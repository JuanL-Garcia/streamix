<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20260515233000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Add localized translations for series and tags';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE series_translation (id INT AUTO_INCREMENT NOT NULL, series_id INT NOT NULL, locale VARCHAR(10) NOT NULL, title VARCHAR(255) NOT NULL, description LONGTEXT DEFAULT NULL, slug VARCHAR(255) NOT NULL, INDEX IDX_49DF12555278319C (series_id), INDEX idx_series_translation_locale (locale), UNIQUE INDEX uniq_series_translation_locale (series_id, locale), UNIQUE INDEX uniq_series_translation_slug_locale (locale, slug), PRIMARY KEY(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');
        $this->addSql('CREATE TABLE tag_translation (id INT AUTO_INCREMENT NOT NULL, tag_id INT NOT NULL, locale VARCHAR(10) NOT NULL, name VARCHAR(100) NOT NULL, slug VARCHAR(100) NOT NULL, INDEX IDX_8AD5FC9FBAD26311 (tag_id), INDEX idx_tag_translation_locale (locale), UNIQUE INDEX uniq_tag_translation_locale (tag_id, locale), UNIQUE INDEX uniq_tag_translation_slug_locale (locale, slug), PRIMARY KEY(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');
        $this->addSql('ALTER TABLE series_translation ADD CONSTRAINT FK_49DF12555278319C FOREIGN KEY (series_id) REFERENCES series (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE tag_translation ADD CONSTRAINT FK_8AD5FC9FBAD26311 FOREIGN KEY (tag_id) REFERENCES tag (id) ON DELETE CASCADE');

        $this->addSql("INSERT INTO series_translation (series_id, locale, title, description, slug) SELECT id, 'es', title, description, CONCAT('series_', id) FROM series");
        $this->addSql("INSERT INTO tag_translation (tag_id, locale, name, slug) SELECT id, 'es', name, slug FROM tag");
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE series_translation DROP FOREIGN KEY FK_49DF12555278319C');
        $this->addSql('ALTER TABLE tag_translation DROP FOREIGN KEY FK_8AD5FC9FBAD26311');
        $this->addSql('DROP TABLE series_translation');
        $this->addSql('DROP TABLE tag_translation');
    }
}
