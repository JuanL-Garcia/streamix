<?php

namespace App\EventListener;

use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\ORM\Tools\Event\GenerateSchemaEventArgs;
use Doctrine\ORM\Tools\ToolEvents;

/**
 * Listener de esquema que describe la clave foránea compuesta administrada mediante migración.
 * Evita que Doctrine proponga eliminar la restricción de pertenencia entre temporada, traducción y serie.
 */
#[AsDoctrineListener(event: ToolEvents::postGenerateSchema)]
final class SeasonTranslationSchemaListener
{
    /**
     * Añade la clave compuesta al esquema esperado de Doctrine si existen ambas tablas y falta la restricción.
     * No ejecuta ALTER TABLE ni crea los triggers; estos pertenecen a la migración.
     * @param GenerateSchemaEventArgs $event
     * @return void
     */
    public function postGenerateSchema(
        GenerateSchemaEventArgs $event
    ): void {
        $schema = $event->getSchema();

        if (
            !$schema->hasTable('season') ||
            !$schema->hasTable('season_translation')
        ) {
            return;
        }

        $table = $schema->getTable('season_translation');

        if ($table->hasForeignKey('fk_season_translation_owner')) {
            return;
        }

        $table->addForeignKeyConstraint(
            'season',
            ['season_id', 'series_id'],
            ['id', 'series_id'],
            [
                'onUpdate' => 'CASCADE',
                'onDelete' => 'CASCADE',
            ],
            'fk_season_translation_owner'
        );
    }
}
