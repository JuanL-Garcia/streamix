<?php

/** Expone la pantalla de prueba del reproductor disponible en el entorno de desarrollo. */

declare(strict_types=1);

namespace App\Controller\Playback;

use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;

final class PlayerDemoController extends AbstractController
{
    public function index(): Response
    {
        $response = $this->render('playback/demo.html.twig');

        $response->headers->set('Cache-Control', 'private, no-store');

        $response->headers->set('Referrer-Policy', 'no-referrer');

        return $response;
    }
}
