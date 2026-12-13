<?php

namespace App\Controller\Auth;

use App\Entity\User;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController as ControllerAbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Security\Http\Attribute\CurrentUser;


/**
 * Controlador encargado de manejar la ruta /me, que devuelve la informacion del usuario autenticado.
 * Recibe el token de autenticacion en el header de la solicitud, valida que el token sea valido y que el usuario exista,
 * si es valido devuelve la informacion del usuario, si no es valido devuelve un error 401 Unauthorized.
 *
 */
class MeController extends ControllerAbstractController
{
    public function __construct(
        private readonly \Symfony\Contracts\Translation\TranslatorInterface $translator,
    ){
    }

    /**
     * Funcion que devuelve la informacion del usuario autenticado, recibe el token de autenticacion en el header de la solicitud,
     * valida que el token sea valido y que el usuario exista, si es valido devuelve la informacion del usuario,
     * si no es valido devuelve un error 401 Unauthorized.
     *
     * @param User|null $user
     * @return JsonResponse
     */
    public function __invoke(#[CurrentUser] ?User $user): JsonResponse {

        if(!$user){
            return $this->json(["message" => "Unauthorized"], 401);
        }

        return $this->json([
            'id' => $user->getId(),
            'email' => $user->getEmail(),
            'roles' => $user->getRoles(),
            'preferences' => [
                'interfaceLocale' => $user->getInterfaceLocale(),
                'preferredAudioLocale' => $user->getPreferredAudioLocale(),
                'preferredSubtitleLocale' => $user->getPreferredSubtitleLocale(),
                'subtitlesEnabled' => $user->isSubtitlesEnabled(),
                'adultContentEnabled' => $user->isAdultContentEnabled(),
            ],
            'createdAt' => $user->getCreatedAt()?->format('Y-m-d H:i:s')
        ]);
    }

    public function updatePreferences(
        #[CurrentUser] ?User $user,
        \Symfony\Component\HttpFoundation\Request $request,
        \App\Service\LocaleResolver $resolver,
        \Doctrine\ORM\EntityManagerInterface $em,
        \App\Service\InterfaceLocaleResolver $interfaceLocales,
    ): JsonResponse {
        if (!$user) return $this->json(['message' => 'Unauthorized'], 401);
        $data = $request->toArray();
        if (array_diff(array_keys($data), ['interfaceLocale', 'preferredAudioLocale', 'preferredSubtitleLocale', 'subtitlesEnabled', 'adultContentEnabled'])) {
            return $this->json(['message' => 'Unknown preference.'], 400);
        }
        foreach (['interfaceLocale', 'preferredAudioLocale', 'preferredSubtitleLocale'] as $field) {
            if (!array_key_exists($field, $data)) continue;
            if ($data[$field] === null && $field !== 'interfaceLocale') continue;
            if (!is_string($data[$field])) return $this->json(['message' => 'Invalid locale.'], 400);
            //$data[$field] = $resolver->normalize($data[$field]);
            if ($field === 'interfaceLocale') {
                $resolvedLocale = $interfaceLocales->resolve($data[$field]);

                if ($resolvedLocale === null) {
                    $message = $this->translator->trans(
                        'auth.register.errors.interface_locale',
                        [],
                        'messages',
                        $request->getLocale(),
                    );

                    return $this->json([
                        'code' => 'UNSUPPORTED_INTERFACE_LOCALE',
                        'message' => $message,
                        'error' => $message,
                        'errors' => [
                            'interfaceLocale' => $message,
                        ],
                    ], 422);
                }

                $data[$field] = $resolvedLocale;
            } else {
                $data[$field] = $resolver->normalize($data[$field]);
            }
        }
        if (array_key_exists('subtitlesEnabled', $data) && !is_bool($data['subtitlesEnabled'])) return $this->json(['message' => 'Invalid subtitlesEnabled.'], 400);
        if (array_key_exists('adultContentEnabled', $data) && !is_bool($data['adultContentEnabled'])) return $this->json(['message' => 'Invalid adultContentEnabled.'], 400);
        foreach ($data as $field => $value) {
            $setter = 'set'.ucfirst($field);
            $user->$setter($value);
        }
        $em->flush();
        return $this->__invoke($user);
    }
}
