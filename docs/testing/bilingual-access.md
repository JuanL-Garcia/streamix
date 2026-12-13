# Validación del flujo de acceso bilingüe

Fecha: 16 de octubre de 2026. Tarjeta 7.

## Entorno y reproducción

Requisitos: Docker Compose, Node/npm de Ubuntu mediante nvm y las dependencias de frontend/package-lock.json. No se requieren usuarios ni contraseñas personales. Ejecutar en Ubuntu/WSL:

```bash
cd ~/streaming-app/frontend
source ~/.nvm/nvm.sh
nvm use default
npm ci
npx playwright install --with-deps chromium
npm run test:e2e
```

La instalación del navegador y sus bibliotecas se necesita una vez por equipo. En Ubuntu puede pedir permisos para instalar paquetes del sistema. El comando test:e2e inicia un proyecto Docker independiente, prepara claves JWT de prueba, comprueba la conexión real a streaming_test, aplica migraciones pendientes, limpia únicamente los contadores/contextos de ese proyecto, comprueba tipos, ejecuta Playwright y verifica PHPUnit, YAML, contenedor y sintaxis del router de pruebas. Al finalizar detiene sus servicios incluso si falla una prueba. No elimina volúmenes; las siguientes ejecuciones generan cuentas únicas y reutilizan la base aislada. Las trazas y capturas pueden contener datos de prueba: se excluyen de Git.

Puertos locales reservados:

| Servicio | Dirección |
| --- | --- |
| Vite de pruebas | http://localhost:15173 |
| Symfony de pruebas | http://127.0.0.1:18081 |
| Buzón Mailpit | http://127.0.0.1:18025 |

El servidor Vite lo administra Playwright y rechaza reutilizar otro proceso en el puerto. El proxy habitual de desarrollo en 5173 no cambia. Mailpit recibe por SMTP dentro de Docker y no está configurado para entregar a Internet. La API y el buzón publican sólo en loopback. Redis, MySQL y Mercure no publican puertos en este proyecto.

Configuración: compose.auth-e2e.yaml complementa compose.regression.yaml usando exclusivamente el nombre streamapp-auth-e2e. Sus volúmenes streamapp-auth-e2e_regression_mysql y streamapp-auth-e2e_regression_var son independientes de desarrollo y de streamapp-regression. El router tests/Support/auth-e2e-router.php exige AUTH_E2E=1, APP_ENV=test y REGRESSION_INFRASTRUCTURE=1; el endpoint de salud comprueba streaming_test y host mysql. Playwright valida ese marcador antes de crear cuentas. Este router no forma parte de las rutas de la aplicación.

Para detener manualmente los servicios si el proceso fue terminado a la fuerza, desde la raíz:

```bash
docker compose -p streamapp-auth-e2e -f compose.regression.yaml -f compose.auth-e2e.yaml stop
```

No ejecutar pruebas de este bloque contra la base streaming ni cambiar los puertos/proxy para apuntar a desarrollo.

## Pruebas permanentes

frontend/e2e/auth.spec.ts utiliza Chromium, React, el cliente HTTP, Symfony, MySQL y SMTP reales. No intercepta ni simula las respuestas del recorrido. Las cuentas se generan con UUID y direcciones example.test.

- Dos recorridos completos, español e inglés: registro desde el formulario (201), pantalla pendiente, recepción del correo y comprobación de asunto/idioma, duplicado (409), contraseña incorrecta (401), cuenta pendiente (403), correo censurado y reenvío explícito (202).
- Lectura del enlace desde el HTML recibido por SMTP, validación en Symfony y redirección a success. Sin autenticación automática. Login, inicio ROLE_USER, restauración al recargar, renovación real del token, persistencia de interfaceLocale mediante PATCH, nueva recarga y logout. Los tokens inicial y renovado reciben 401 después del logout. Las preferencias de audio/subtítulos se conservan en null y subtitlesEnabled en false.
- Enlace ya utilizado produce already_verified; manipular la URL firmada produce invalid. El caso de firma válida pero vencida tiene cobertura criptográfica independiente en VerificationSignedLinkTest.php; el navegador revisa la presentación expired.
- Cuota real: tres reenvíos admitidos y cuarto 429 con Retry-After, botón bloqueado y ningún correo adicional en Mailpit.
- Ocho casos de presentación/teclado: es/en a 320×640, 390×844, 768×1024 y 1366×768; ocho pantallas por combinación (64 capturas). Login, registro, pendiente, contexto ausente y resultados success/already_verified/invalid/expired. Sin desbordamiento horizontal; un main, encabezado visible, controles con etiquetas asociadas y todos los controles habilitados alcanzables con Tab en orden DOM. Se comprueban Shift+Tab, foco visible y Enter para alternar contraseña sin enviar. Movimiento reducido emulado.
- Inicio autenticado revisado a 320, 768 y 1366 px en ambos idiomas; enlace para saltar al contenido enfoca main.
- Error ya visible se traduce al cambiar idioma; desconexión mediante el modo offline de Chromium conserva el formulario y muestra error de red. No se simula una respuesta de API.
- Navegador con fr-FR usa respaldo español; una elección posterior de inglés sobrevive a la recarga.

La renovación espera al siguiente segundo respecto al iat: renovar dos JWT con las mismas claims dentro del mismo segundo puede dar el mismo texto firmado. No se modifica el reloj del servidor ni la duración del JWT para esta comprobación.

## Comprobaciones complementarias

```bash
cd frontend
npm run lint
npm run test:run
npm run build
npm run test:e2e:typecheck
```

La suite Vitest incluye exclusivamente src/**/*.test.{ts,tsx}; las pruebas E2E se ejecutan aparte. El test histórico optativo con credenciales personales continúa omitido en la suite habitual y no es necesario para esta aceptación.

Symfony puede verificarse dentro del proyecto de pruebas antes de detenerlo:

```bash
docker compose -p streamapp-auth-e2e -f compose.regression.yaml -f compose.auth-e2e.yaml exec -T php php vendor/bin/phpunit --cache-directory var/phpunit tests/Unit
docker compose -p streamapp-auth-e2e -f compose.regression.yaml -f compose.auth-e2e.yaml exec -T php php bin/console lint:yaml config translations
docker compose -p streamapp-auth-e2e -f compose.regression.yaml -f compose.auth-e2e.yaml exec -T php php bin/console lint:container
```

## Revisión visual y resultados

Se revisaron las capturas de las 64 combinaciones y capturas originales de registro a 320 px, login tablet, resultado desktop, cuenta pendiente y bloqueo por cuota. Tarjetas, jerarquía, botones y textos resultan legibles; los mensajes largos se ajustan y no se detectó desbordamiento horizontal. En 320 px algunos placeholders largos se recortan dentro del campo nativo; sus etiquetas accesibles se conservan completas. Los formularios altos requieren desplazamiento vertical, previsto para ese tamaño. No se cambió el diseño del producto para estas pruebas.

Resultados: 13 pruebas Playwright correctas, 207 pruebas Vitest correctas y 1 integración personal optativa omitida; 47 pruebas PHPUnit correctas con 366 aserciones. Lint, build, tipos E2E, 46 YAML, contenedor, sintaxis PHP y configuración Compose correctos; enlaces locales de la documentación comprobados. Las incidencias de preparación (bibliotecas Chromium ausentes, ruta relativa en limpieza y precisión de segundos del JWT en la aserción) se corrigieron. La caché de PHPUnit se dirige al volumen writable var/phpunit para evitar escrituras en el código montado sólo en lectura. Reporte navegable en frontend/playwright-report/index.html; capturas en frontend/test-results. Estos directorios se regeneran y están ignorados por Git. Las capturas se revisan visualmente, sin comparación automática contra imágenes patrón.

## Documentación relacionada y límites

- [Arranque y estructura](../frontend.md).
- [Contrato de autenticación](../api/authentication.md).
- [Extender idiomas](../i18n.md).
- [Sesión](../frontend-session.md).
- [Registro](registration.md).
- [Verificación, contextos y límites](email-verification.md).

La cobertura de expiración natural, concurrencia, timeout y respuestas tardías se conserva en Vitest/PHPUnit con relojes o dependencias controladas. Los roles administrativos se cubren en esas pruebas y en la evidencia histórica de sesión; las cuentas nuevas E2E sólo tienen ROLE_USER. Chromium con viewports no sustituye dispositivos físicos, Safari/Firefox, lectores de pantalla ni certificación WCAG. Quedan fuera producción, Smart TV, mando, rendimiento en hardware modesto, catálogo, reproductor y páginas legales. No se enviaron correos a destinatarios reales ni se usaron cuentas personales. Las pruebas y documentación quedan en el árbol de trabajo; esta actividad no hace commit ni push.
