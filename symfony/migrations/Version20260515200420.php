<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20260515200420 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Add metadata fields to seasons';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE season ADD description LONGTEXT DEFAULT NULL, ADD poster VARCHAR(500) DEFAULT NULL, ADD is_published TINYINT DEFAULT 0 NOT NULL, ADD created_at DATETIME DEFAULT NULL, ADD updated_at DATETIME DEFAULT NULL');
        $this->addSql('UPDATE season SET created_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE created_at IS NULL OR updated_at IS NULL');
        $this->addSql('ALTER TABLE season CHANGE created_at created_at DATETIME NOT NULL, CHANGE updated_at updated_at DATETIME NOT NULL');
        $this->addSql('ALTER TABLE season ALTER is_published DROP DEFAULT');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE season DROP description, DROP poster, DROP is_published, DROP created_at, DROP updated_at');
    }
}
