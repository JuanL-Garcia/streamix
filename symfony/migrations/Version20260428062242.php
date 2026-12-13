<?php
declare(strict_types=1);
namespace DoctrineMigrations;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Replaces a duplicate initial snapshot with its actual incremental delta. */
final class Version20260428062242 extends AbstractMigration
{
    public function getDescription(): string { return 'Remove obsolete scalar user role; preserve existing tables and roles JSON'; }
    public function isTransactional(): bool { return false; }
    public function up(Schema $schema): void
    {
        if ($schema->getTable('user')->hasColumn('role')) {
            $this->abortIf((int) $this->connection->fetchOne(
                "SELECT COUNT(*) FROM user WHERE TRIM(role) <> '' AND NOT JSON_CONTAINS(roles, JSON_QUOTE(role))"
            ) > 0, 'Legacy user.role is not represented in user.roles; reconcile before migrating.');
            $this->addSql('ALTER TABLE user DROP role');
        }
    }
    public function down(Schema $schema): void
    {
        $this->throwIrreversibleMigrationException('The obsolete scalar role cannot be reconstructed from multiple roles.');
    }
}
