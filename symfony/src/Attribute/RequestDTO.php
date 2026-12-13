<?php

/** Identifica los parámetros que deben construirse y validarse a partir de la solicitud. */

namespace App\Attribute;

#[\Attribute(\Attribute::TARGET_PARAMETER)]
class RequestDTO {}
