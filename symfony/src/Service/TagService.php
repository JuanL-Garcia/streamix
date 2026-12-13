<?php

/** Gestiona la búsqueda y los datos de etiquetas que necesitan los flujos del catálogo. */

namespace App\Service;
use App\Entity\Tag;
use App\Repository\TagRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use App\Exception\ConflictException;

class TagService
{
    public function __construct(
        private EntityManagerInterface $entity_manager,
        private TagRepository $repository,
        private ContentTranslationService $translations,
    ) {}
    public function create(
        string $name,
        array $translations = [],
        string $defaultLocale = 'es',
        ?string $code = null,
    ): Tag {
        $tag = new Tag();
        $this->setCode($tag, $code ?? $this->slugify($name));
        $this->translations->applyRequest(
            $tag,
            ['name' => $name, 'translations' => $translations],
            $defaultLocale,
        );
        $this->entity_manager->persist($tag);
        $this->entity_manager->flush();
        return $tag;
    }
    public function update(
        Tag $tag,
        ?string $name = null,
        ?array $translations = null,
        string $defaultLocale = 'es',
        ?string $code = null,
    ): Tag {
        if ($code !== null) {
            $this->setCode($tag, $code);
        }
        $payload = [];
        if ($name !== null) {
            $payload['name'] = $name;
        }
        if ($translations !== null) {
            $payload['translations'] = $translations;
        }
        $this->translations->applyRequest($tag, $payload, $defaultLocale);
        $tag->setUpdatedAt(new \DateTimeImmutable());
        $this->entity_manager->flush();
        return $tag;
    }
    public function slugify(string $text): string
    {
        return $this->translations->slugify($text);
    }
    private function setCode(Tag $tag, string $code): void
    {
        $code = trim($code);
        if (!preg_match('/^[a-z0-9][a-z0-9_-]{0,99}$/D', $code)) {
            throw new BadRequestHttpException('Invalid tag code.');
        }
        $existing = $this->repository->findOneBy(['code' => $code]);
        if ($existing && $existing !== $tag) {
            throw new ConflictException();
        }
        $tag->setCode($code);
    }
}
