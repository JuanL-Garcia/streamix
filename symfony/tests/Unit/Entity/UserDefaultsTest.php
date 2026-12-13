<?php

declare(strict_types=1);

namespace App\Tests\Unit\Entity;

use App\Entity\User;
use PHPUnit\Framework\TestCase;

final class UserDefaultsTest extends TestCase
{
    public function testNewUserHasNeutralPreferencesAndUserRole(): void
    {
        $user = new User();
        self::assertNull($user->getTheme());
        self::assertNull($user->getPreferredAudioLocale());
        self::assertNull($user->getPreferredSubtitleLocale());
        self::assertFalse($user->isSubtitlesEnabled());
        self::assertSame(['ROLE_USER'], $user->getRoles());
    }
}
