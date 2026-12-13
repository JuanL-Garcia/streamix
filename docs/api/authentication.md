**Elige tu idioma / Choose your language:** [Español](authentication.md) · [English](../en/api/authentication.md)

# Contrato de autenticación para React

[Volver al README](../../README.md) · [Detalle de login](login.md) · [Evidencia de pruebas](../testing/authentication.md)

Revisión: 16 de octubre de 2026. Contrato integrado con React para login, registro, sesión, idiomas y verificación. No contiene credenciales reales. La validación conjunta se documenta en [flujo bilingüe](../testing/bilingual-access.md).

## Endpoints

Las rutas de autenticación se montan con el prefijo `/api`.

| Método y ruta | Acceso | Entrada | Respuesta correcta |
| --- | --- | --- | --- |
| POST /api/login | Público | email, password | 200: token, expires_in, session |
| POST /api/register | Público | email, username, password, interfaceLocale opcional | 201: code, message |
| GET /api/me | Bearer | Sin body | 200: usuario y preferencias |
| PATCH /api/me/preferences | Bearer | Preferencias que se desea cambiar | 200: mismo formato de /me |
| POST /api/session/refresh | Bearer válido | Sin body | 200: token, expires_in, session |
| POST /api/logout | Bearer válido | Sin body | 204: sin cuerpo |
| GET /api/verify-email | Público | URL firmada generada por Symfony | JSON 200/400 o redirección HTML 303 |
| POST /api/verify-email/resend | Contexto temporal tras credenciales correctas | contextToken | 202: respuesta genérica |

Las peticiones POST de login, registro y reenvío requieren `Content-Type: application/json`. El frontend debe usar rutas relativas mediante el proxy de desarrollo y el mismo origen en producción.

## Login y sesión

```http
POST /api/login
Content-Type: application/json
Accept-Language: es
```

```json
{"email":"usuario@example.test","password":"ClaveDePrueba123!"}
```

Respuesta ilustrativa; los valores de token, id y fecha se generan en cada sesión:

```json
{
  "token": "<jwt>",
  "expires_in": 3600,
  "session": {"id": 123, "expiresAt": "2026-10-12T12:00:00-06:00"}
}
```

Para inglés se envía el mismo body y `Accept-Language: en`. No se comprueba verificación del correo hasta haber validado las credenciales. Una cuenta sin verificar recibe 403 y no obtiene una sesión.

| Condición | HTTP | code del controlador |
| --- | --- | --- |
| Content-Type incompatible | 415 | UNSUPPORTED_MEDIA_TYPE |
| JSON malformado | 400 | INVALID_JSON |
| Body distinto de objeto; campos ausentes, vacíos o de tipo incorrecto | 400 | INVALID_REQUEST |
| Email inválido o mayor de 180 bytes | 400 | INVALID_EMAIL |
| Usuario inexistente o contraseña incorrecta | 401 | INVALID_CREDENTIALS |
| Correo no verificado | 403 | EMAIL_NOT_VERIFIED |

Ejemplos abreviados de error es/en (el 403 actual incluye además verification con los datos censurados y contexto temporal descritos en Reenvío):

```json
{"code":"EMAIL_NOT_VERIFIED","message":"Debes verificar tu correo electrónico antes de iniciar sesión.","error":"Debes verificar tu correo electrónico antes de iniciar sesión."}
```

```json
{"code":"EMAIL_NOT_VERIFIED","message":"You must verify your email address before signing in.","error":"You must verify your email address before signing in."}
```

El JWT incluye el claim de email y `sid`. El suscriptor de sesión comprueba sesión activa, vencimiento y coincidencia de usuario; actualizar lastActivity no amplía por sí solo expiresAt. Al crear una sesión con dos sesiones activas no vencidas, se desactivan las sesiones anteriores automáticamente. No existe un flujo de confirmación 409 por límite de sesiones.

### Almacenamiento y restauración acordados para React

- Guardar el token en sessionStorage, sin contraseñas. Conserva la sesión al recargar en la misma pestaña; no implementa persistencia de «Recordarme». El token es accesible a JavaScript.
- Al arrancar, mantener estado «comprobando sesión» y consultar GET /api/me con el token.
- Un 401 descarta la sesión local y solicita login; un fallo de red no equivale a credenciales inválidas.
- Symfony sigue comprobando permisos en todas las solicitudes.
- La restauración y AuthProvider están integrados en React; ver [sesión frontend](../frontend-session.md) y [pruebas reales](../testing/frontend-session-real.md).

### Renovación y logout

POST /api/session/refresh exige JWT y sesión todavía válidos: no recupera un JWT vencido. Devuelve el mismo formato exitoso que login, con una nueva vigencia de 3600 segundos. React debe reemplazar el token y programar la renovación antes de vencer; la renovación antigua no constituye un refresh token independiente.

POST /api/logout desactiva únicamente la sesión indicada por sid, devuelve 204 y expira la cookie mercureAuthorization. Un token de esa sesión se rechaza posteriormente. React debe limpiar el estado local, cerrar reproductor, EventSource y temporizadores. Un fallo de red no confirma la revocación en el servidor. Repetir logout con un token ya cerrado puede devolver 401 desde el firewall.

## Registro

Español:

```http
POST /api/register
Content-Type: application/json
Accept-Language: es
```

```json
{"username":"demo_es","email":"demo-es@example.test","password":"ClaveDePrueba123!","interfaceLocale":"es"}
```

```json
{"code":"REGISTRATION_PENDING_VERIFICATION","message":"Usuario registrado. Revisa tu correo para verificar la cuenta."}
```

Inglés: usar otra cuenta de prueba y `Accept-Language: en`:

```json
{"username":"demo_en","email":"demo-en@example.test","password":"ClaveDePrueba123!","interfaceLocale":"en"}
```

```json
{"code":"REGISTRATION_PENDING_VERIFICATION","message":"User registered. Check your email to verify the account."}
```

Reglas: email válido y máximo 180 bytes; username no vacío y máximo 100 caracteres; contraseña de al menos 8 caracteres, máximo 72 bytes y sin carácter nulo. Se recortan espacios exteriores de email y username, no de password. Confirmar contraseña pertenece al formulario de React y no se envía como requisito del backend.

El idioma se obtiene de interfaceLocale, del campo antiguo language o del idioma de la solicitud cuando ambos se omiten. Un valor explícito inválido se rechaza. El servicio central resuelve es-MX a es y en-US a en; otros idiomas se rechazan mientras no estén habilitados.

| Condición | HTTP | code |
| --- | --- | --- |
| Content-Type incompatible | 415 | UNSUPPORTED_MEDIA_TYPE |
| JSON malformado | 400 | INVALID_JSON |
| Body distinto de objeto | 400 | INVALID_REQUEST |
| Campos o idioma inválidos | 422 | VALIDATION_ERROR |
| Correo duplicado | 409 | EMAIL_ALREADY_REGISTERED |

Los errores incluyen code, message, error y errors como objeto con mensajes por campo. No incluyen contraseñas.

```json
{"code":"VALIDATION_ERROR","message":"Revisa los campos del formulario.","error":"Revisa los campos del formulario.","errors":{"interfaceLocale":"Selecciona un idioma de interfaz disponible."}}
```

La cuenta se guarda antes de enviar el correo. Un fallo de transporte puede dejar una cuenta pendiente aunque la solicitud no termine con éxito; el reenvío permite volver a solicitar el enlace. El registro no autentica automáticamente.

## Usuario actual y preferencias

GET /api/me con `Authorization: Bearer <jwt>` devuelve:

```json
{
  "id": 123,
  "email": "usuario@example.test",
  "roles": ["ROLE_USER"],
  "preferences": {
    "interfaceLocale": "es",
    "preferredAudioLocale": null,
    "preferredSubtitleLocale": null,
    "subtitlesEnabled": true
  },
  "createdAt": "2026-10-12 11:00:00"
}
```

createdAt actualmente no incluye zona horaria; no debe interpretarse como un instante UTC garantizado.

PATCH /api/me/preferences recibe solo los campos a cambiar. Ejemplos:

```json
{"interfaceLocale":"es"}
```

```json
{"interfaceLocale":"en"}
```

Otros campos: preferredAudioLocale y preferredSubtitleLocale admiten null o un idioma normalizado; subtitlesEnabled exige booleano. Campos desconocidos, tipos inválidos o idiomas malformados se rechazan. Un idioma de interfaz no habilitado devuelve 422 con UNSUPPORTED_INTERFACE_LOCALE. La respuesta correcta es el usuario actualizado.

## Idiomas y extensión

Antes del login: elección guardada, idioma compatible del navegador y respaldo español. Después: aplicar preferences.interfaceLocale de /me y guardar cambios mediante PATCH. Accept-Language determina los mensajes públicos; el suscriptor usa la preferencia de la cuenta en solicitudes autenticadas. El correo se genera con la preferencia guardada.

Para agregar un idioma:
1. Ampliar app.supported_interface_locales en services.yaml.
2. Agregar traducciones del backend, correo y recursos del frontend.
3. Ampliar supportedLocales en frontend/src/i18n/locales.ts y sus textos tipados.
4. Comprobar variantes regionales, fallback, lang, dirección y formatos Intl.

La selección y persistencia de idioma en la pantalla de resultado ya existen. Login, registro y reenvío utilizan el proveedor global y errores mediante claves traducibles. Interfaz, audio y subtítulos mantienen preferencias independientes.

## Verificación por correo

El mensaje conserva la URL absoluta firmada generada por Symfony. No cambiar host, ruta ni parámetros antes de validarla. No construir enlaces inventando id, token, expires o signature.

- Navegación con Accept: text/html: 303 hacia FRONTEND_URL/verify-email?result=...&locale=...
- Cliente con Accept: application/json: JSON con code, message y result; en errores también error.
- El servidor valida la firma incluso si la cuenta ya estaba verificada.
- La redirección no transporta el token ni la firma; usa un destino configurado, no uno elegido por el solicitante.
- Los parámetros de presentación de React no conceden acceso ni autentican.

| result | HTTP JSON | code |
| --- | --- | --- |
| success | 200 | EMAIL_VERIFIED |
| already_verified | 200 | EMAIL_ALREADY_VERIFIED |
| invalid | 400 | VERIFICATION_LINK_INVALID |
| expired | 400 | VERIFICATION_LINK_EXPIRED |

Ejemplo JSON es/en para éxito:

```json
{"code":"EMAIL_VERIFIED","message":"Correo verificado correctamente.","result":"success"}
```

```json
{"code":"EMAIL_VERIFIED","message":"Email verified successfully.","result":"success"}
```

Redirecciones ilustrativas:

```text
http://localhost:5173/verify-email?result=success&locale=es
http://localhost:5173/verify-email?result=success&locale=en
```

FRONTEND_URL se configura en Symfony; localhost:5173 solo corresponde al desarrollo. El despliegue debe servir directamente /verify-email y soportar su recarga.

## Reenvío

Contrato actualizado el 16/10/2026. Tras comprobar credenciales correctas, una cuenta pendiente recibe 403 EMAIL_NOT_VERIFIED con verification: status (unverified), username, maskedEmail, contextToken (64 caracteres hexadecimales) y expiresIn (600 segundos). No se emite sesión. Credenciales incorrectas siguen dando 401 sin datos de cuenta.

React conserva el contexto exclusivamente en memoria, solicita confirmación y envía:

```http
POST /api/verify-email/resend
Content-Type: application/json
```

```json
{"contextToken":"<contexto temporal recibido del login>"}
```

No se admite email ni Authorization. 202 VERIFICATION_RESEND_REQUESTED confirma la solicitud, no la entrega. El correo usa el idioma guardado de la cuenta; Accept-Language determina los mensajes de respuesta. El token expira y se invalida si cambian correo, contraseña o estado de verificación. Un contexto inválido o no utilizable devuelve 410 VERIFICATION_CONTEXT_INVALID y requiere volver al login.

Límites: 10 solicitudes por IP y 3 por cuenta en ventana deslizante de 15 minutos. El contador de correo usa el hash de la dirección normalizada; un contexto nuevo no reinicia la cuota. La cuota IP incluye solicitudes inválidas. 429 RATE_LIMITED incluye Retry-After en segundos positivos. React respeta ese plazo, no reenvía automáticamente y descarta el contexto si vence antes.

Otros rechazos: 415 UNSUPPORTED_MEDIA_TYPE y 400 INVALID_JSON/INVALID_REQUEST. Los fallos de transporte se registran manteniendo 202 genérico; no hay entrega durable implementada. Respuestas sin caché y con Referrer-Policy: no-referrer.

Pruebas permanentes y evidencia: [verificación y reenvío](../testing/email-verification.md).

## HLS y Mercure

El reproductor React basado en hls.js configura Bearer en sus loaders y limita las solicitudes a rutas autorizadas del backend, incluyendo manifiestos, segmentos y subtítulos. La reproducción HLS nativa requiere un transporte adicional antes de habilitarla; no se debe colocar el JWT en URLs como sustituto.

POST /api/me/playback-subscription exige Bearer y emite cookie HttpOnly mercureAuthorization, path /.well-known/mercure y SameSite=Strict; Secure bajo HTTPS. Devuelve datos de suscripción dentro de data, incluyendo hubUrl, topic, expiresAt y renewAfterSeconds (240). Su JWT dura 300 segundos. La cookie del hub no autentica la API. Un JWT ya emitido al hub puede seguir válido hasta vencer aunque la sesión de API haya cerrado.

## Ajustes identificados y límites del alcance

- Unificar códigos y mensajes de errores del firewall con los controladores: actualmente no garantizan el mismo formato.
- Traducir y estandarizar errores fijos de SessionRefreshController y MeController; algunos errores de JSON/locales los produce el framework.
- Incorporar entrega durable y reintentos de correo; el envío actual es síncrono.
- Compartir almacenamiento y bloqueo de limitadores antes de operar varias instancias; probar proxies e IP del cliente.
- Definir autenticación para HLS nativo y comportamiento de «Recordarme».
- Proveedores, formularios, restauración, renovación y rutas protegidas ya están integrados en React; ver la documentación de sesión.
- El flujo de correo tiene pruebas permanentes: PHPUnit para firma/contextos/límites y Playwright con SMTP capturado en Mailpit para registro, reenvío y activación.

Estos pendientes se identifican como parte del contrato; no se presentan como funcionalidades ya implementadas.
