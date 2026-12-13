**Elige tu idioma / Choose your language:** [Español](login.md) · [English](../en/api/login.md)

# Especificación técnica: login API

[Volver al README](../../README.md) · [Contrato completo](authentication.md)

Revisión: 12 de octubre de 2026. Describe el código actual, no los comentarios históricos del controlador.

## Ruta y seguridad

POST /api/login recibe Content-Type: application/json. La ruta se define en config/routes/streaming_app/auth.yaml y se monta con prefijo /api.

```yaml
login:
    pattern: ^/api/login$
    stateless: true
    security: false
```

json_login está deshabilitado. LoginController valida las credenciales y la verificación del correo; el firewall api protege las solicitudes posteriores mediante JWT.

## Solicitud y validaciones

```http
POST /api/login
Content-Type: application/json
Accept-Language: es
```

```json
{"email":"usuario@example.test","password":"ClaveDePrueba123!"}
```

Para inglés, usar Accept-Language: en. Se exige un objeto JSON, email y password de tipo string y no vacíos. El correo se recorta, debe ser válido y tener máximo 180 bytes. La contraseña no se modifica y no se impone aquí la longitud mínima del registro.

Se busca el usuario y se comprueba la contraseña. Solo después se consulta isVerified. El éxito delega en UserSessionTokenService.

Headers opcionales registrados: X-Device-Name, X-Device-Type, X-Device-Id, X-Platform, X-App-Version y X-Client-Timezone. IP se obtiene de Request::getClientIp(); User-Agent del encabezado correspondiente.

## Respuestas

```json
{
  "token": "<jwt>",
  "expires_in": 3600,
  "session": {"id": 123, "expiresAt": "2026-10-12T12:00:00-06:00"}
}
```

HTTP 200. Los valores son ilustrativos. La respuesta del controlador lleva Cache-Control: no-store.

| HTTP | code | Condición |
| --- | --- | --- |
| 415 | UNSUPPORTED_MEDIA_TYPE | Content-Type incompatible |
| 400 | INVALID_JSON | JSON malformado |
| 400 | INVALID_REQUEST | Body no objeto o credenciales ausentes/vacías/de tipo incorrecto |
| 400 | INVALID_EMAIL | Formato o longitud de email inválidos |
| 401 | INVALID_CREDENTIALS | Usuario inexistente o contraseña incorrecta |
| 403 | EMAIL_NOT_VERIFIED | Credenciales válidas, cuenta sin verificar |

Formato de error:

```json
{"code":"INVALID_CREDENTIALS","message":"El correo o la contraseña son incorrectos.","error":"El correo o la contraseña son incorrectos."}
```

```json
{"code":"INVALID_CREDENTIALS","message":"The email or password is incorrect.","error":"The email or password is incorrect."}
```

code es independiente del idioma. message y error contienen el mismo mensaje traducido en el dominio messages. No se devuelve token en los rechazos.

## Sesiones y JWT

- Con dos o más sesiones activas no vencidas, se desactivan las anteriores al crear otra sesión. No se solicita confirmación y no se devuelve 409 por ese límite.
- Se inserta UserSession con token provisional pending para obtener su id y luego se guarda el JWT.
- JWT y expiresAt de la sesión tienen vigencia de 3600 segundos.
- El JWT usa email como claim de identificación e incluye sid.
- Las rutas protegidas reciben Authorization: Bearer <jwt>.
- ActiveSessionJwtSubscriber valida sid, actividad, vencimiento y coincidencia de email; actualiza lastActivity.
- Renovar exige un token todavía válido; tocar lastActivity no renueva expiresAt.
- Logout inactiva la sesión. Guardar el token en el navegador no evita la comprobación del servidor.

## Flujo

```mermaid
flowchart TD
    A["POST /api/login"] --> B{"Content-Type y JSON válidos"}
    B -- No --> C["415 o 400"]
    B -- Sí --> D{"Campos y correo válidos"}
    D -- No --> E["400"]
    D -- Sí --> F{"Usuario y contraseña válidos"}
    F -- No --> G["401 INVALID_CREDENTIALS"]
    F -- Sí --> H{"Correo verificado"}
    H -- No --> I["403 EMAIL_NOT_VERIFIED"]
    H -- Sí --> J["Crear sesión; desactivar previas si hay dos activas"]
    J --> K["Emitir JWT con sid"]
    K --> L["200: token, expires_in, session"]
```

## Validación y referencias

[La evidencia de autenticación](../testing/authentication.md) distingue pruebas reportadas por el usuario de comprobaciones ejecutadas por el agente. No se debe interpretar este documento como una suite automática.

Fuentes: LoginController, UserSessionTokenService, ActiveSessionJwtSubscriber, auth.yaml, security.yaml y lexik_jwt_authentication.yaml, bajo symfony/.
