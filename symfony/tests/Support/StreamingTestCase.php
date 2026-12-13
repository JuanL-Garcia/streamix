<?php
declare(strict_types=1);

namespace App\Tests\Support;

use Doctrine\DBAL\Connection;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

abstract class StreamingTestCase extends KernelTestCase
{
    protected Connection $db;
    protected StreamingFixtures $fixtures;

    protected function setUp(): void
    {
        parent::setUp();
        static::bootKernel();
        self::assertSame('test', static::$kernel->getEnvironment());
        $registry = static::getContainer()->get('doctrine');
        $this->db = $registry->getConnection();
        $this->fixtures = new StreamingFixtures($this->db, $registry->getManager());
    }

    protected function tearDown(): void
    {
        try {
            if (isset($this->fixtures)) { $this->fixtures->cleanup(); }
        } finally {
            parent::tearDown();
        }
    }
}
