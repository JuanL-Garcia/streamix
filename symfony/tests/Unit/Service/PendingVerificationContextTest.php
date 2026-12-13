<?php
declare(strict_types=1);
namespace App\Tests\Unit\Service;
use App\Entity\User;
use App\Repository\UserRepository;
use App\Service\EmailMasker;
use App\Service\PendingVerificationContext;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
final class PendingVerificationContextTest extends TestCase
{
    private function user(): User
    {
        $user = (new User())->setUsername('Demo')->setEmail('demo@example.test')->setPassword('test-hash')->setIsVerified(false);
        (new \ReflectionProperty(User::class, 'id'))->setValue($user, 42);
        return $user;
    }
    public function testIssueStoresOnlyHashedTokenAndResolvesPendingAccount(): void
    {
        $user = $this->user();
        $cache = new ArrayAdapter();
        $repo = $this->createStub(UserRepository::class);
        $repo->method('find')->willReturn($user);
        $service = new PendingVerificationContext($cache, new EmailMasker(), $repo);
        $data = $service->issue($user);
        self::assertMatchesRegularExpression('/^[a-f0-9]{64}$/', $data['contextToken']);
        self::assertSame(600, $data['expiresIn']);
        self::assertSame('unverified', $data['status']);
        self::assertSame('d***@exa***.test', $data['maskedEmail']);
        $stored = $cache->getItem('pending_verification_'.hash('sha256', $data['contextToken']))->get();
        self::assertSame(42, $stored['userId']);
        self::assertStringNotContainsString($data['contextToken'], json_encode($stored));
        self::assertStringNotContainsString('demo@example.test', json_encode($stored));
        self::assertStringNotContainsString('test-hash', json_encode($stored));
        self::assertSame($user, $service->resolvePendingAccount($data['contextToken']));
        self::assertNotSame($data['contextToken'], $service->issue($user)['contextToken']);
    }
    public static function invalidations(): iterable
    {
        yield ['expired']; yield ['verified']; yield ['email']; yield ['password']; yield ['deleted'];
    }
    #[DataProvider('invalidations')]
    public function testInvalidatesContext(string $reason): void
    {
        $user = $this->user();
        $cache = new ArrayAdapter();
        $repo = $this->createStub(UserRepository::class);
        $repo->method('find')->willReturn($reason === 'deleted' ? null : $user);
        $service = new PendingVerificationContext($cache, new EmailMasker(), $repo);
        $token = $service->issue($user)['contextToken'];
        if ($reason === 'verified') $user->setIsVerified(true);
        if ($reason === 'email') $user->setEmail('changed@example.test');
        if ($reason === 'password') $user->setPassword('changed-hash');
        $key = 'pending_verification_'.hash('sha256', $token);
        if ($reason === 'expired') {
            $item = $cache->getItem($key);
            $value = $item->get(); $value['expiresAt'] = time() - 1;
            $item->set($value); $cache->save($item);
        }
        self::assertNull($service->resolvePendingAccount($token));
        self::assertFalse($cache->hasItem($key));
    }
    public function testRejectsUnknownAndMalformedTokens(): void
    {
        $repo = $this->createMock(UserRepository::class);
        $repo->expects(self::never())->method('find');
        $service = new PendingVerificationContext(new ArrayAdapter(), new EmailMasker(), $repo);
        self::assertNull($service->resolvePendingAccount('bad'));
        self::assertNull($service->resolvePendingAccount(str_repeat('a', 64)));
    }
    public function testCannotIssueForVerifiedAccount(): void
    {
        $service = new PendingVerificationContext(new ArrayAdapter(), new EmailMasker(), $this->createStub(UserRepository::class));
        $this->expectException(\LogicException::class);
        $service->issue($this->user()->setIsVerified(true));
    }
}
