<?php
namespace App\EventSubscriber;
use App\Entity\User;
use App\Service\LocaleResolver;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Contracts\Translation\LocaleAwareInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

class LocaleSubscriber implements EventSubscriberInterface
{
    public function __construct(private Security $security, private LocaleResolver $resolver, private TranslatorInterface $translator, private array $supportedLocales = ['es', 'en']) {}
    public function onKernelRequest(RequestEvent $event): void
    {
        if (!$event->isMainRequest()) return;
        $request = $event->getRequest();
        $user = $this->security->getUser();
        $locale = $user instanceof User ? $user->getInterfaceLocale() : null;
        $locale ??= $request->headers->has('Accept-Language') ? $request->getPreferredLanguage($this->supportedLocales) : null;
        $locale ??= $this->resolver->getDefaultLocale();
        $request->setLocale($locale);
        if ($this->translator instanceof LocaleAwareInterface) $this->translator->setLocale($locale);
    }
    public static function getSubscribedEvents(): array
    {
        // After the firewall authenticates the user; before controller argument resolution.
        return ['kernel.request' => ['onKernelRequest', -10]];
    }
}
