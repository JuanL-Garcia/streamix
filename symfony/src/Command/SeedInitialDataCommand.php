<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\Tag;
use App\Entity\User;
use App\Service\ContentTranslationService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Question\Question;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

#[AsCommand(name: 'app:seed:initial', description: 'Carga las etiquetas iniciales y crea el primer superusuario.')]
final class SeedInitialDataCommand extends Command
{
    private const TAGS = [
        ['Acción', 'Action'],
        ['Terror', 'Horror'],
        ['Romance', 'Romance'],
        ['Ciencia ficción', 'Science Fiction'],
        ['Comedia', 'Comedy'],
        ['Drama', 'Drama'],
        ['Suspenso', 'Thriller'],
        ['Documental', 'Documentary'],
        ['Película', 'Movie'],
        ['Serie', 'Series'],
        ['Animación', 'Animation'],
        ['Aventura', 'Adventure'],
        ['Policial', 'Crime'],
        ['Histórico', 'Historical'],
        ['Fantasía', 'Fantasy'],
        ['Misterio', 'Mystery'],
        ['Musical', 'Musical'],
        ['Biográfico', 'Biographical'],
    ];

    public function __construct(
        private readonly EntityManagerInterface $entityManager,
        private readonly ContentTranslationService $translations,
        private readonly UserPasswordHasherInterface $passwordHasher,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addOption('email', null, InputOption::VALUE_REQUIRED, 'Correo del primer superusuario.', 'test@test.com')
            ->addOption('username', null, InputOption::VALUE_REQUIRED, 'Nombre del primer superusuario.', 'Usuario')
            ->addOption('ask-password', null, InputOption::VALUE_NONE, 'Solicita una contraseña personalizada sin mostrarla.');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $email = trim($input->getOption('email'));
        $username = trim($input->getOption('username'));
        if (strlen($email) > 180 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $io->error('Indica un correo válido de hasta 180 caracteres.');
            return self::INVALID;
        }
        if ($username === '' || mb_strlen($username, 'UTF-8') > 100) {
            $io->error('Indica un nombre de 1 a 100 caracteres.');
            return self::INVALID;
        }

        $password = 'Super_User999';
        if ($input->getOption('ask-password')) {
            $question = (new Question('Contraseña del primer superusuario'))
                ->setHidden(true)
                ->setHiddenFallback(false)
                ->setTrimmable(false)
                ->setNormalizer(static fn (?string $value): ?string => $value === null ? null : rtrim($value, "
"));
            $password = $io->askQuestion($question);
        }
        if (!is_string($password) || mb_strlen($password, 'UTF-8') < 8
            || strlen($password) > 72 || str_contains($password, "\0")) {
            $io->error('La contraseña debe tener al menos 8 caracteres, ocupar hasta 72 bytes y no contener bytes nulos.');
            return self::INVALID;
        }

        $db = $this->entityManager->getConnection();
        // Serialize seed runs for this database, including runs with different email addresses.
        $lock = 'streamix:seed:'.hash('sha1', (string) $db->fetchOne('SELECT DATABASE()'));
        if ((int) $db->fetchOne('SELECT GET_LOCK(?, 10)', [$lock]) !== 1) {
            $io->error('La inicialización ya se está ejecutando. Inténtalo de nuevo.');
            return self::FAILURE;
        }

        try {
            $hasSuperUser = (bool) $db->fetchOne(
                "SELECT 1 FROM user WHERE JSON_CONTAINS(roles, JSON_QUOTE('ROLE_SUPER_USER')) LIMIT 1"
            );

            if (!$hasSuperUser && $this->entityManager->getRepository(User::class)->findOneBy(['email' => $email])) {
                $io->error('Ese correo ya pertenece a una cuenta. Indica otro con --email.');
                return self::FAILURE;
            }

            $this->entityManager->wrapInTransaction(function () use ($hasSuperUser, $email, $username, $password): void {
                $this->seedTags();

                if (!$hasSuperUser) {
                    $now = new \DateTimeImmutable();
                    $user = (new User())
                        ->setUsername($username)
                        ->setEmail($email)
                        ->setRoles(['ROLE_SUPER_USER'])
                        ->setIsVerified(true)
                        ->setInterfaceLocale('en')
                        ->setCreatedAt($now)
                        ->setUpdatedAt($now);
                    $user->setPassword($this->passwordHasher->hashPassword($user, $password));
                    $this->entityManager->persist($user);
                }
            });
        } finally {
            $db->fetchOne('SELECT RELEASE_LOCK(?)', [$lock]);
        }

        $io->success($hasSuperUser
            ? 'Etiquetas iniciales disponibles. Se conservó el superusuario existente.'
            : 'Etiquetas iniciales disponibles. Se creó el primer superusuario verificado.');

        return self::SUCCESS;
    }

    private function seedTags(): void
    {
        $tags = $this->entityManager->getRepository(Tag::class);
        foreach (self::TAGS as [$spanish, $english]) {
            $code = $this->translations->slugify($spanish);
            $tag = $tags->findOneBy(['code' => $code]) ?? (new Tag())->setCode($code);
            $locales = $tag->getAvailableLocales();
            foreach (['es' => $spanish, 'en' => $english] as $locale => $name) {
                if (!in_array($locale, $locales, true)) {
                    $this->translations->upsert($tag, ['locale' => $locale, 'name' => $name]);
                }
            }
            $this->entityManager->persist($tag);
        }
    }
}
