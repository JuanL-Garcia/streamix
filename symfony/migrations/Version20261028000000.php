<?php

declare(strict_types=1);
namespace DoctrineMigrations;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261028000000 extends AbstractMigration
{
    public function getDescription(): string { return 'Opt-in NC-17 visibility per user, disabled by default'; }
    public function isTransactional(): bool { return false; }
    public function up(Schema $schema): void { $this->addSql('ALTER TABLE user ADD adult_content_enabled TINYINT(1) DEFAULT 0 NOT NULL'); }
    public function down(Schema $schema): void { $this->addSql('ALTER TABLE user DROP adult_content_enabled'); }
}
