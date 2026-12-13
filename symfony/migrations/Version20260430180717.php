<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20260430180717 extends AbstractMigration
{
    public function getDescription(): string
    {
        return '';
    }

    public function up(Schema $schema): void
    {
        // this up() migration is auto-generated, please modify it to your needs
        //$this->addSql('ALTER TABLE series_tag RENAME INDEX fk_series_tag_tag TO IDX_91B6784EBAD26311');
        //$this->addSql('ALTER TABLE series_tag_aggregated RENAME INDEX idx_sta_series TO IDX_6FD7D68D5278319C');
        //$this->addSql('ALTER TABLE series_tag_aggregated RENAME INDEX idx_sta_tag TO IDX_6FD7D68DBAD26311');
        $this->addSql('ALTER TABLE tag ADD slug VARCHAR(100) DEFAULT NULL');
        $this->addSql("UPDATE tag SET slug = CONCAT('tag_', id)");
        $this->addSql('ALTER TABLE tag MODIFY slug VARCHAR(100) NOT NULL');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_389B783989D9B62 ON tag (slug)');
    }

    public function down(Schema $schema): void
    {
        // this down() migration is auto-generated, please modify it to your needs
        ////$this->addSql('ALTER TABLE series_tag RENAME INDEX idx_91b6784ebad26311 TO FK_series_tag_tag');
        //$this->addSql('ALTER TABLE series_tag_aggregated RENAME INDEX idx_6fd7d68d5278319c TO idx_sta_series');
        //$this->addSql('ALTER TABLE series_tag_aggregated RENAME INDEX idx_6fd7d68dbad26311 TO idx_sta_tag');
        $this->addSql('DROP INDEX UNIQ_389B783989D9B62 ON tag');
        $this->addSql('ALTER TABLE tag DROP slug');
    }
}
