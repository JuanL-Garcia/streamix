<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20260515224946 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Add client device metadata to user sessions';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE user_session ADD device_id VARCHAR(100) DEFAULT NULL, ADD platform VARCHAR(50) DEFAULT NULL, ADD app_version VARCHAR(50) DEFAULT NULL, ADD client_timezone VARCHAR(100) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE user_session DROP device_id, DROP platform, DROP app_version, DROP client_timezone');
    }
}
