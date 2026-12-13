# Administración de cuenta

La ruta protegida `/account` está disponible para usuarios y administradores desde «Administrar cuenta» en el menú superior derecho. Incluye traducciones español/inglés y diseño adaptable.

- Acceso: solicita contraseña actual para cambiar correo y/o contraseña, valida confirmación y límites de contraseña (8 caracteres, 72 bytes).
- Correo: actualiza la dirección, marca la cuenta sin verificar, revoca todas las sesiones y envía el enlace firmado existente. La interfaz vuelve a la pantalla de verificación pendiente. Un error de envío revierte la transacción; no hay entrega durable.
- Contraseña: conserva la sesión actual y revoca las demás.
- Reproducción: guarda solamente audio, subtítulos y habilitación mediante PATCH `/api/me/preferences`; conserva idioma de interfaz y roles. Sincroniza el estado autenticado con la respuesta.
- Dispositivos: GET `/api/me/sessions` incluye solamente sesiones propias activas no vencidas, fecha de actividad, IP y datos de dispositivo. No expone tokens. DELETE `/api/me/sessions/{id}` exige propiedad y rechaza el dispositivo actual con 409. El JWT revocado se rechaza en la siguiente solicitud.

Nuevos endpoints: PATCH `/api/me/credentials` recibe `currentPassword` y `email` y/o `newPassword`; devuelve `requiresLogin`. Contraseña actual incorrecta devuelve 422, correo duplicado 409. Las respuestas nuevas usan `Cache-Control: private, no-store`.

Se conserva el límite de sesiones existente: un tercer inicio con dos sesiones vigentes desactiva las anteriores. Los datos del navegador pueden mostrarse como «Navegador» si el cliente no informó un nombre de dispositivo. Las preferencias representan la selección de cuenta; las pistas disponibles dependen de cada video.

## Validación

- Vitest: AccountPage, rutas protegidas, preferencias y menú administrativo y verificación de correo (79 pruebas).
- PHPUnit: AccountTest contra base `_test`, con cuentas temporales eliminadas al terminar y correo con transporte nulo (28 comprobaciones). Verifica aislamiento entre cuentas, protección de sesión actual, revocación real de JWT, preferencias, credenciales inválidas, correo duplicado, cambio de contraseña y correo pendiente de verificación.
- Playwright: `e2e/account.spec.ts`, tamaños 1366 y 390, con API simulada; navegación desde menú, guardado de preferencias y cierre remoto.
- `npm run build`, `npm run lint`, `npm run test:e2e:typecheck`, `lint:container` y `lint:yaml`.

La prueba del backend no confirma entrega SMTP real. No se modifican cuentas existentes.


## Corrección de dependencia de correo — 07/11/2026

El 500 detectado en la auditoría ocurría al resolver el argumento `EmailVerifier` de la acción de credenciales, antes de ejecutar su validación: un `MAILER_DSN` sin esquema impedía construir el transporte de correo. La primera aserción fallida era la de contraseña actual incorrecta; la prueba aún no había llegado al caso de contraseña nueva corta.

`EmailVerifier` se configura como servicio `lazy` en `config/services.yaml`. Su transporte se inicializa al enviar una confirmación de correo, no al validar o actualizar únicamente una contraseña. Se conservan la longitud mínima de 8 caracteres, el límite de 72 bytes y el rechazo de bytes nulos. No se sustituyen los errores de correo por éxito: cambiar el email aún necesita un transporte válido y conserva la reversión de la transacción ante errores de envío.

`.env.test` define `MAILER_DSN=null://null` por defecto para las pruebas API sin entrega externa. Un valor explícito del entorno, como `smtp://mailpit:1025` en `compose.auth-e2e.yaml`, conserva precedencia. No se alteró la configuración SMTP personal de desarrollo.

`AccountTest` conserva el recorrido completo de propiedad de sesiones, preferencias, credenciales, revocación y nueva verificación. Añade un recorrido con DSN de correo deliberadamente inválido: rechaza contraseñas vacías, cortas, demasiado largas, multibyte que exceden 72 bytes, con byte nulo o de tipo incorrecto con 422/INVALID_PASSWORD; verifica que no cambien la contraseña ni las sesiones. Un cambio válido funciona con ese DSN y conserva la sesión actual. Las variables de entorno y fixtures se restauran al terminar.

Validación: AccountTest completo, 2 pruebas y 66 aserciones; selección ampliada de APIs de la auditoría más regresiones de registro/verificación, 30 pruebas y 588 aserciones; AccountPage, 6 pruebas correctas. Contenedor de servicios, YAML y sintaxis PHP correctos. Base `_test`, sin cuentas reales ni envío SMTP externo. No se repitió el recorrido completo de navegador con Mailpit en esta corrección.
