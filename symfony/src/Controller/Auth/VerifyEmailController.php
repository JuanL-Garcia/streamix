<?php

declare(strict_types = 1);

namespace App\Controller\Auth;

use App\Repository\UserRepository;
use App\Service\InterfaceLocaleResolver;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Contracts\Translation\TranslatorInterface;
use SymfonyCasts\Bundle\VerifyEmail\Exception\ExpiredSignatureException;
use SymfonyCasts\Bundle\VerifyEmail\Exception\VerifyEmailExceptionInterface;
use SymfonyCasts\Bundle\VerifyEmail\VerifyEmailHelperInterface;

final class VerifyEmailController extends AbstractController
{
    public function __construct(
        private readonly VerifyEmailHelperInterface $verifyEmailHelper,
        private readonly TranslatorInterface $translator,
        private readonly InterfaceLocaleResolver $interfaceLocales,
        private readonly string $frontendUrl,
    ) {
    }

    public function verifyUserEmail(
        Request $request,
        UserRepository $userRepository,
        EntityManagerInterface $entityManager,
    ): Response {
        $locale = $this->interfaceLocales->resolve(
            $request->getLocale(),
        ) ?? $this->interfaceLocales->getDefaultLocale();

        // Evita que id[]=... provoque un error de tipos.
        $query = $request->query->all();

        $id = filter_var(
            $query['id'] ?? null,
            FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 1]],
        );

        if ($id === false) {
            return $this->resultResponse($request, 'invalid', $locale);
        }

        $user = $userRepository->find($id);

        if ($user === null) {
            return $this->resultResponse($request, 'invalid', $locale);
        }

        try {
            // Valida la URL original: host, ruta, firma y vencimiento.
            // No reconstruimos ni modificamos la URL firmada.
            $this->verifyEmailHelper->validateEmailConfirmationFromRequest(
                $request,
                (string) $user->getId(),
                (string) $user->getEmail(),
            );
        } catch (ExpiredSignatureException) {
            return $this->resultResponse($request, 'expired', $locale);
        } catch (VerifyEmailExceptionInterface) {
            return $this->resultResponse($request, 'invalid', $locale);
        }

        // Aplicamos el idioma de la cuenta después de validar el enlace.
        $locale = $this->interfaceLocales->resolve(
            $user->getInterfaceLocale(),
        ) ?? $this->interfaceLocales->getDefaultLocale();

        // Incluso para una cuenta verificada exigimos un enlace válido.
        if ($user->isVerified()) {
            return $this->resultResponse(
                $request,
                'already_verified',
                $locale,
            );
        }

        $user->setIsVerified(true);
        $entityManager->flush();

        return $this->resultResponse($request, 'success', $locale);
    }

    private function resultResponse(
        Request $request,
        string $result,
        string $locale,
    ): Response {
        // Una navegación desde el correo solicita HTML.
        // Los clientes API pueden seguir solicitando JSON.
        if (
            in_array(
                'text/html',
                $request->getAcceptableContentTypes(),
                true,
            )
        ) {
            $query = http_build_query(
                ['result' => $result, 'locale' => $locale],
                '',
                '&',
                PHP_QUERY_RFC3986,
            );

            $response = $this->redirect(
                rtrim($this->frontendUrl, '/') . '/verify-email?' . $query,
                Response::HTTP_SEE_OTHER,
            );
        } else {
            [$code, $key, $status] = match ($result) {
                'success' => [
                    'EMAIL_VERIFIED',
                    'ok.email.verify.process',
                    200,
                ],
                'already_verified' => [
                    'EMAIL_ALREADY_VERIFIED',
                    'ok.email.verify.process',
                    200,
                ],
                'expired' => [
                    'VERIFICATION_LINK_EXPIRED',
                    'errors.link.invalid',
                    400,
                ],
                default => [
                    'VERIFICATION_LINK_INVALID',
                    'errors.link.invalid',
                    400,
                ],
            };

            $message = $this->translator->trans(
                $key,
                [],
                'messages',
                $locale,
            );

            $body = [
                'code' => $code,
                'message' => $message,
                'result' => $result,
            ];

            if ($status >= 400) {
                $body['error'] = $message;
            }

            $response = $this->json($body, $status);
        }

        $response->headers->set('Cache-Control', 'no-store');
        $response->headers->set('Referrer-Policy', 'no-referrer');

        return $response;
    }
}