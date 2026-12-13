<?php

declare(strict_types = 1);

namespace App\Controller\Auth;

//use App\Repository\UserRepository;
use App\Service\PendingVerificationContext;
use App\Security\EmailVerifier;
use App\Service\InterfaceLocaleResolver;
use Psr\Log\LoggerInterface;
use Symfony\Bridge\Twig\Mime\TemplatedEmail;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Target;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

final class ResendVerificationController extends AbstractController
{
    public function __construct(
        private readonly TranslatorInterface $translator,
    ) {
    }

    public function __invoke(
        Request $request,
        //UserRepository $users,
        PendingVerificationContext $verificationContext,
        EmailVerifier $emailVerifier,
        InterfaceLocaleResolver $interfaceLocales,
        LoggerInterface $logger,
        #[Target('verification_resend_ip')]
        RateLimiterFactoryInterface $ipLimiter,
        #[Target('verification_resend_email')]
        RateLimiterFactoryInterface $emailLimiter,
    ): JsonResponse {
        // El límite por IP también cuenta solicitudes inválidas
        $ipLimit = $ipLimiter->create($request->getClientIp() ?? 'unknown')->consume(1);

        if(!$ipLimit->isAccepted()){
            return $this->reply(
                $request,
                'RATE_LIMITED',
                'email.resend.rate_limited',
                429,
                [
                    'Retry-After' => (string)max(1, $ipLimit->getRetryAfter()->getTimestamp() - time(),),
                ],
            );
        }

        if($request->getContentTypeFormat() !== 'json'){
            return $this->reply(
                $request,
                'UNSUPPORTED_MEDIA_TYPE',
                'auth.login.errors.content_type',
                415,
            );
        }

        try{
            $data = json_decode(
                $request->getContent(),
                false,
                512,
                JSON_THROW_ON_ERROR,
            );
        } catch(\JsonException){
            return $this->reply(
                $request,
                'INVALID_JSON',
                'auth.login.errors.invalid_json',
                400
            );
        }

        if(!$data instanceof \stdClass){
            return $this->reply(
                $request,
                'INVALID_REQUEST',
                'auth.login.errors.invalid_body',
                400,
            );
        }

        // El destinatario siempre se obtiene del contexto del servidor.
        if (
            array_diff(
                array_keys(get_object_vars($data)),
                ['contextToken'],
            ) !== []
        ) {
            return $this->reply(
                $request,
                'INVALID_REQUEST',
                'auth.login.errors.invalid_body',
                400,
            );
        }

        $contextToken = $data->contextToken ?? null;

        if (
            !is_string($contextToken)
            || preg_match('/\A[a-f0-9]{64}\z/', $contextToken) !== 1
        ) {
            return $this->reply(
                $request,
                'VERIFICATION_CONTEXT_INVALID',
                'email.resend.context_invalid',
                410,
            );
        }

        $user = $verificationContext->resolvePendingAccount(
            $contextToken,
        );

        if ($user === null) {
            return $this->reply(
                $request,
                'VERIFICATION_CONTEXT_INVALID',
                'email.resend.context_invalid',
                410,
            );
        }

        // Un contexto nuevo no reinicia el límite del correo.
        $email = (string) $user->getEmail();

        $emailLimit = $emailLimiter
            ->create(hash('sha256', strtolower($email)))
            ->consume(1);

        if (!$emailLimit->isAccepted()) {
            return $this->reply(
                $request,
                'RATE_LIMITED',
                'email.resend.rate_limited',
                429,
                [
                    'Retry-After' => (string) max(
                        1,
                        $emailLimit->getRetryAfter()->getTimestamp()
                            - time(),
                    ),
                ],
            );
        }

        if($user !== null && !$user->isVerified()){
            $locale = $interfaceLocales->resolve(
                $user->getInterfaceLocale(),
            ) ?? $interfaceLocales->getDefaultLocale();

            try{
                $emailVerifier->sendEmailConfirmation(
                    'api_verify_email',
                    $user,
                    (new TemplatedEmail())
                        ->to($user->getEmail())
                        ->subject($this->translator->trans(
                            'email.verify.subject',
                            [],
                            'messages',
                            $locale,
                        ))
                        ->htmlTemplate('registration/confirmation_email.html.twig',)
                        ->locale($locale),
                );
            } catch(TransportExceptionInterface){
                // Mantiene una respuesta genérica sin exponer la cuenta.
                $logger->error('Verification resend failed at the mail transport.',);
            }
        }

        // No confirma la entrega del mensaje en el buzón.
        // Los contextos inutilizables se rechazan antes con el mismo 410.
        return $this->reply(
            $request,
            'VERIFICATION_RESEND_REQUESTED',
            'email.resend.requested',
            202,
        );
    }

    private function reply(
        Request $request,
        string $code,
        string $key,
        int $status,
        array $headers = [],
    ): JsonResponse {
        $message = $this->translator->trans($key, [], 'messages', $request->getLocale());

        $body = ['code' => $code, 'message' => $message];

        if($status >= 400){
            $body['error'] = $message;
        }

        return $this->json($body, $status, array_merge($headers, ['Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer',],),);
    }
}