<?php
declare(strict_types=1);
namespace DoctrineMigrations;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20260430180305 extends AbstractMigration
{
    public function getDescription(): string { return 'Create previously manual series tag tables or normalize legacy index names'; }
    public function isTransactional(): bool { return false; }
    public function up(Schema $schema): void
    {
        foreach ([
            'series_tag' => ['91B6784E', ['fk_series_tag_tag' => 'IDX_91B6784EBAD26311']],
            'series_tag_aggregated' => ['6FD7D68D', [
                'idx_sta_series' => 'IDX_6FD7D68D5278319C',
                'idx_sta_tag' => 'IDX_6FD7D68DBAD26311',
            ]],
        ] as $table => [$hash, $renames]) {
            if (!$schema->hasTable($table)) {
                $this->addSql("CREATE TABLE $table (series_id INT NOT NULL, tag_id INT NOT NULL,
                    INDEX IDX_{$hash}5278319C (series_id), INDEX IDX_{$hash}BAD26311 (tag_id),
                    PRIMARY KEY (series_id, tag_id)) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
                $this->addSql("ALTER TABLE $table ADD CONSTRAINT FK_{$hash}5278319C
                    FOREIGN KEY (series_id) REFERENCES series (id) ON DELETE CASCADE,
                    ADD CONSTRAINT FK_{$hash}BAD26311 FOREIGN KEY (tag_id) REFERENCES tag (id) ON DELETE CASCADE");
                continue;
            }
            foreach ($renames as $old => $new) {
                if ($schema->getTable($table)->hasIndex($old) && !$schema->getTable($table)->hasIndex($new)) {
                    $this->addSql("ALTER TABLE $table RENAME INDEX $old TO $new");
                }
            }
        }
    }
    public function down(Schema $schema): void
    {
        $this->throwIrreversibleMigrationException('Preserve series tags: these tables may predate the migration.');
    }
}
