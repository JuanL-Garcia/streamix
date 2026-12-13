<?php
namespace App\Controller\Auth;

/*
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use App\Repository\UserRepository;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Contracts\Translation\TranslatorInterface;
use App\Service\UserSessionTokenService;
*/
use App\Repository\UserRepository;
use App\Service\UserSessionTokenService;
use App\Service\PendingVerificationContext;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * Controlador encargado de manejar el login de los usuarios, validando sus credenciales y generando un token de autenticacion.
 * Ademas, maneja el control de sesiones activas, permitiendo al usuario cerrar sesiones anteriores si se ha alcanzado el limite de sesiones activas.
 * El limite de sesiones activas se establece en 2, si el usuario tiene 2 o mas sesiones activas, se le pregunta si desea cerrar las sesiones anteriores,
 * si el usuario decide cerrar las sesiones anteriores, se inactivan todas las sesiones activas del usuario y se genera una nueva sesion con el nuevo token de autenticacion,
 * si el usuario decide no cerrar las sesiones anteriores, se devuelve un error 409 Conflict indicando que se ha alcanzado el limite de sesiones activas.
 * Ademas, valida que el email del usuario este confirmado, si el email no esta confirmado, se devuelve un error 403 Forbidden indicando que el email no ha sido verificado.
 * Y por ultimo, valida que las credenciales del usuario sean correctas, si las credenciales no son correctas, se devuelve un error 401 Unauthorized indicando
 * que las credenciales son invalidas.
 *
 */

class LoginController extends AbstractController
{
    public function __construct(private TranslatorInterface $translator)
    {
    }

    /**
     * Funcion que valida el login del usuario, recibe un email y password,
     * valida que el email exista en la base de datos y que el password sea correcto,
     * si es correcto devuelve un token de autenticacion,
     * si no es correcto devuelve un error 401 Unauthorized.
     *
     * Ademas, valida que el email este confirmado, si no esta confirmado devuelve un error 403 Forbidden.
     * Y por ultimo, valida el numero de sesiones activas, si el usuario tiene mas de 2 sesiones activas,
     *
     * @param Request $request
     * @param UserRepository $userRepository
     * @param UserPasswordHasherInterface $userPasswordHasher
     * @return JsonResponse
     *
     */
    public function login(
        Request $request,
        UserRepository $userRepository,
        UserPasswordHasherInterface $userPasswordHasher,
        UserSessionTokenService $sessionTokenService,
        PendingVerificationContext $verificationContext,
    ): JsonResponse
    {
        // El contrato del endpoint exige un cuerpo JSON
        if($request->getContentTypeFormat() !== 'json'){
            return $this->errorResponse(
                $request,
                'UNSUPPORTED_MEDIA_TYPE',
                'auth.login.errors.content_type',
                415,
            );
        }

        try{
            // Decodificamos como objeto para distinguir {} de [].
            $data = json_decode(
                $request->getContent(),
                false,
                512,
                JSON_THROW_ON_ERROR,
            );
        } catch(\JsonException){
            return $this->errorResponse($request, 'INVALID_JSON', 'auth.login.errors.invalid_json', 400);
        }

        if(!$data instanceof \stdClass){
            return $this->errorResponse(
                $request, 'INVALID_REQUEST', 'auth.login.errors.invalid_body', 400,
            );
        }

        $email = $data->email ?? null;
        $password = $data->password ?? null;

        if (
            !is_string($email)
            || !is_string($password)
            || trim($email) === ''
            || $password === ''
        ) {
            return $this->errorResponse(
                $request,
                'INVALID_REQUEST',
                'auth.login.errors.required_credentials',
                400,
            );
        }

        // Solo quitamos espacios exteriores del correo.
        // La contraseña se conserva exactamente como fue enviada.
        $email = trim($email);

        if (
            strlen($email) > 180
            || filter_var($email, FILTER_VALIDATE_EMAIL) === false
        ) {
            return $this->errorResponse(
                $request,
                'INVALID_EMAIL',
                'auth.login.errors.invalid_email',
                400,
            );
        }

        $user = $userRepository->findOneBy([
            'email' => $email,
        ]);

        if (
            $user === null
            || !$userPasswordHasher->isPasswordValid($user, $password)
        ) {
            return $this->errorResponse(
                $request,
                'INVALID_CREDENTIALS',
                'auth.login.errors.invalid_credentials',
                401,
            );
        }

        // Comprobamos la verificación después de validar la contraseña.
        if (!$user->isVerified()) {
            $message = $this->translator->trans(
                'auth.login.errors.email_not_verified',
                [],
                'messages',
                $request->getLocale(),
            );

            return $this->json(
                [
                    'code' => 'EMAIL_NOT_VERIFIED',
                    'message' => $message,
                    'error' => $message,
                    'verification' => $verificationContext->issue($user),
                ],
                403,
                [
                    'Cache-Control' => 'no-store',
                    'Referrer-Policy' => 'no-referrer',
                ],
            );
        }

        $response = $this->json(
            $sessionTokenService->createLoginSession($user, $request),
        );

        $response->headers->set('Cache-Control', 'no-store');

        return $response;

        /*
        //Obtiene credenciales de acceso del cuerpo de la solicitud
        $data = json_decode($request->getContent(), true);
        $locale = $request->getLocale();

        $email = $data['email'] ?? null;
        $password = $data['password'] ?? null;

        if(!$email || !$password){
            return $this->json(['error' => $this->translator->trans('errors.invalid.request', [], 'messages', $locale)], 400);
        }

        //Busca el usuario por email
        $user = $userRepository->findOneBy(['email' => $email]);

        if(!$user){
            return $this->json(['error' => $this->translator->trans('errors.invalid.credentials', [], 'messages', $locale)], 401);
        }

        //valida la contraseña
        if(!$userPasswordHasher->isPasswordValid($user, $password)){
            return $this->json(['error' => $this->translator->trans('errors.invalid.credentials', [], 'messages', $locale)], 401);
        }

        //verifica que el email este confirmado
        if(!$user->isVerified()){
            return $this->json(['error' => $this->translator->trans('errors.email.not.verified', [], 'messages', $locale)], 403);
        }

        return $this->json($sessionTokenService->createLoginSession($user, $request));
        */
    }

    private function errorResponse(
        Request $request,
        string $code,
        string $translationKey,
        int $status,
    ): JsonResponse {
        $message = $this->translator->trans(
            $translationKey,
            [],
            'messages',
            $request->getLocale(),
        );

        return $this->json(
            [
                'code' => $code,
                'message' => $message,

                // Conserva compatibilidad con clientes que leen "error".
                'error' => $message,
            ],
            $status,
            [
                'Cache-Control' => 'no-store',
            ],
        );
    }
}
