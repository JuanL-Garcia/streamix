<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20260522000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Prepare localized tags and add video tracks and playback preferences';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE tag ADD code VARCHAR(100) DEFAULT NULL');
        $this->addSql('UPDATE tag SET code = slug WHERE code IS NULL');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_389B78377153098 ON tag (code)');

        $this->addSql('ALTER TABLE `user` ADD preferred_audio_locale VARCHAR(10) DEFAULT NULL, ADD preferred_subtitle_locale VARCHAR(10) DEFAULT NULL, ADD subtitles_enabled TINYINT(1) DEFAULT 1 NOT NULL');

        $this->addSql('CREATE TABLE video_track (id INT AUTO_INCREMENT NOT NULL, video_id INT NOT NULL, type VARCHAR(20) NOT NULL, locale VARCHAR(10) NOT NULL, label VARCHAR(120) NOT NULL, codec VARCHAR(50) DEFAULT NULL, is_default TINYINT(1) NOT NULL, is_forced TINYINT(1) NOT NULL, track_index INT DEFAULT NULL, created_at DATETIME NOT NULL COMMENT \'(DC2Type:datetime_immutable)\', updated_at DATETIME NOT NULL COMMENT \'(DC2Type:datetime_immutable)\', INDEX idx_video_track_video (video_id), INDEX idx_video_track_locale (locale), PRIMARY KEY(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');
        $this->addSql('CREATE TABLE user_video_preference (id INT AUTO_INCREMENT NOT NULL, user_id INT NOT NULL, video_id INT NOT NULL, audio_track_id INT DEFAULT NULL, subtitle_track_id INT DEFAULT NULL, subtitles_enabled TINYINT(1) NOT NULL, updated_at DATETIME NOT NULL COMMENT \'(DC2Type:datetime_immutable)\', INDEX idx_user_video_preference_user (user_id), INDEX idx_user_video_preference_video (video_id), INDEX IDX_5F1BBD8D9776D6B8 (audio_track_id), INDEX IDX_5F1BBD8DA8E9120C (subtitle_track_id), UNIQUE INDEX uniq_user_video_preference (user_id, video_id), PRIMARY KEY(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');

        $this->addSql('ALTER TABLE video_track ADD CONSTRAINT FK_50C2F4DB29C1004E FOREIGN KEY (video_id) REFERENCES video (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE user_video_preference ADD CONSTRAINT FK_5F1BBD8DA76ED395 FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE user_video_preference ADD CONSTRAINT FK_5F1BBD8D29C1004E FOREIGN KEY (video_id) REFERENCES video (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE user_video_preference ADD CONSTRAINT FK_5F1BBD8D9776D6B8 FOREIGN KEY (audio_track_id) REFERENCES video_track (id) ON DELETE SET NULL');
        $this->addSql('ALTER TABLE user_video_preference ADD CONSTRAINT FK_5F1BBD8DA8E9120C FOREIGN KEY (subtitle_track_id) REFERENCES video_track (id) ON DELETE SET NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE user_video_preference DROP FOREIGN KEY FK_5F1BBD8DA76ED395');
        $this->addSql('ALTER TABLE user_video_preference DROP FOREIGN KEY FK_5F1BBD8D29C1004E');
        $this->addSql('ALTER TABLE user_video_preference DROP FOREIGN KEY FK_5F1BBD8D9776D6B8');
        $this->addSql('ALTER TABLE user_video_preference DROP FOREIGN KEY FK_5F1BBD8DA8E9120C');
        $this->addSql('ALTER TABLE video_track DROP FOREIGN KEY FK_50C2F4DB29C1004E');
        $this->addSql('DROP TABLE user_video_preference');
        $this->addSql('DROP TABLE video_track');
        $this->addSql('ALTER TABLE `user` DROP preferred_audio_locale, DROP preferred_subtitle_locale, DROP subtitles_enabled');
        $this->addSql('DROP INDEX UNIQ_389B78377153098 ON tag');
        $this->addSql('ALTER TABLE tag DROP code');
    }
}
