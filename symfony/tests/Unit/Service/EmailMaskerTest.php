<?php
declare(strict_types=1);
namespace App\Tests\Unit\Service;
use App\Service\EmailMasker;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
final class EmailMaskerTest extends TestCase
{
    public static function cases(): iterable
    {
        yield ['maria.lopez@example.com', 'mar***pez@exa***.com'];
        yield ['carlos@outlook.es', 'c***s@out***.es'];
        yield ['ana@abc.mx', 'a***@ab***.mx'];
        yield ['a@a.com', '***@***.com'];
        yield ['ab@ab.com', 'a***@a***.com'];
        yield ['abcdefghi@gmail.com.mx', 'abc***ghi@gma***.com.mx'];
        yield ['invalid', '***@***'];
    }
    #[DataProvider('cases')]
    public function testMask(string $email, string $expected): void
    {
        self::assertSame($expected, (new EmailMasker())->mask($email));
    }
}
