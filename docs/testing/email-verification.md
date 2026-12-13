# Verificación de correo y reenvío contextual: pruebas

Fecha: 2026-10-16. Tarjeta 6.

## Alcance y archivos permanentes

- AppRoutes.verification.test.tsx: 20 casos del recorrido login correcto/incorrecto, cuenta sin verificar, presentación censurada sin sesión, reenvío explícito, 410, Retry-After/429, traducción, timeout, vencimiento y respuesta tardía, abandono del flujo, acceso sin contexto y todos los resultados de enlace en es/en.
- readPendingVerification.test.ts: 11 casos de lectura y validación de estructura, token y vigencia.
- authApi.test.ts: adaptado al payload contextToken y ampliado para comprobar la conservación del contexto 403 a través de httpClient/ApiError. El reenvío no envía Authorization.
- LoginForm.auth.test.tsx: adaptado a MemoryRouter porque LoginForm utiliza navegación.
- EmailMaskerTest.php: 7 casos de direcciones largas, medianas, cortas, proveedores cortos, terminación compuesta y entrada inválida.
- PendingVerificationContextTest.php: 8 casos de emisión, almacenamiento con clave derivada del token, resolución, invalidación por vencimiento/verificación/cambio de correo o contraseña/eliminación, tokens desconocidos y rechazo de emisión para cuenta verificada.
- VerificationFlowTest.php: 13 casos de login (401/403/200) y reenvío contextual con dependencia de correo simulada: válido, malformado, desconocido, cuenta verificada, campos adicionales, límites IP/correo y fallo de transporte. El correo conserva el idioma de cuenta aunque la solicitud use otro idioma.

Las rutas del frontend se encuentran bajo frontend/src; los tests PHP, bajo symfony/tests/Unit.

## Corrección detectada

Las pruebas de EmailMasker encontraron dos índices incorrectos: para direcciones largas se tomaba solo el último carácter y para medianas se repetía el último carácter en ambos extremos. Se corrigió a primeros tres/últimos tres para nueve o más caracteres y primero/último para cinco a ocho, conservando las reglas acordadas de privacidad.

## Resultados y reproducción

Frontend:

```bash
cd frontend
npm run lint
npm run test:run
npm run build
```

Symfony, desde la raíz:

```bash
docker compose exec -T php php vendor/bin/phpunit tests/Unit
docker compose exec -T php php bin/console lint:yaml config translations
docker compose exec -T php php bin/console lint:container
docker compose exec -T php php -l src/Service/EmailMasker.php
docker compose exec -T php php -l src/Service/PendingVerificationContext.php
docker compose exec -T php php -l src/Controller/Auth/LoginController.php
docker compose exec -T php php -l src/Controller/Auth/ResendVerificationController.php
```

Frontend: 207 pruebas correctas en 19 archivos, 1 integración real omitida por defecto; lint sin errores ni advertencias y build correcto. Symfony: 47 tests correctos, 366 aserciones. Los 46 archivos YAML y el contenedor de servicios pasaron las comprobaciones; los cuatro archivos PHP tienen sintaxis correcta.

## Verificaciones de cierre

- VerificationSignedLinkTest.php: 16 casos con el helper y la firma criptográfica reales, para success, already_verified, invalid y expired, en es/en y respuestas HTML/JSON. El enlace vencido se firma con una vigencia negativa exclusivamente en la instancia de prueba; primero se comprueba que la firma es válida. No se altera la configuración del servidor. Un enlace vencido o manipulado no verifica la cuenta ni llama a flush. La navegación devuelve 303 al resultado y la API devuelve 400 para expired/invalid.
- VerificationFlowTest.php: dos casos adicionales consumen secuencialmente los limitadores reales, leyendo rate_limiter.yaml. Los primeros tres reenvíos se aceptan y el cuarto devuelve 429; emitir un contexto nuevo no reinicia la cuota de cuenta. Las primeras diez solicitudes con contexto inválido consumen la cuota IP y la undécima devuelve 429. Se verifica Retry-After positivo y de hasta 900 segundos, sin envío tras el rechazo.
- AppRoutes.verification.test.tsx comprueba con reloj simulado que el botón sigue deshabilitado antes del plazo indicado por Retry-After y se habilita al cumplirlo, sin reenvío automático.
- El usuario confirmó las comprobaciones manuales de los puntos 1 y 2 (recorrido y resultados de enlaces). Los casos pendientes de vencimiento y límites se verificaron automáticamente con componentes reales aislados; no se presentan como una nueva prueba manual de navegador.

## Aislamiento y seguimiento

Estas pruebas no crean cuentas, modifican MySQL ni envían correos reales. La firma y los limitadores son reales; el repositorio, EntityManager y envío se simulan, y los contadores usan memoria aislada. React usa API simulada y reloj controlado para el plazo. La integración real de sesión sigue omitida por defecto. No se esperaron 15 minutos ni se alteraron cuotas de usuarios. La evidencia de cierre se registra en Trello; no se crea commit ni se hace push en esta actividad.
