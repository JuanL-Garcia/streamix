<?php

/** Declara la restricción de unicidad que aplica el validador de slugs de etiquetas. */

namespace App\Validator\Tags;

use Symfony\Component\Validator\Constraint;

#[\Attribute]
class UniqueTagSlug extends Constraint
{
    public string $message = 'tag.slug.unique';
}
