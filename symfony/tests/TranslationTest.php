<?php
namespace App\Tests;
use App\Entity\{Series, Season, Video, Tag, User};
use App\Service\{ContentTranslationService, TranslationLocale};
use PHPUnit\Framework\TestCase;

final class TranslationTest extends TestCase
{
    public function testFallbackAndLocaleNormalization(): void
    {
        $service = new ContentTranslationService();
        foreach ([new Series(), new Season(), new Video(), new Tag()] as $entity) {
            $field = $entity instanceof Season || $entity instanceof Tag ? 'name' : 'title';
            foreach (['fr', 'en', 'es'] as $locale) $service->upsert($entity, ['locale' => $locale, $field => 'Text '.$locale]);
            self::assertSame('en', $entity->getTranslation('EN_us', 'es')->getLocale());
            self::assertSame('es', $entity->getTranslation('de', 'es')->getLocale());
            self::assertSame('en', $entity->getTranslation('de', 'ja')->getLocale());
        }
        $user = (new User())->setPreferredAudioLocale('ja')->setInterfaceLocale('en');
        self::assertSame('ja', $user->getPreferredAudioLocale());
    }
    public function testInvalidLocaleIsRejected(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        TranslationLocale::normalize('../../en');
    }
}
