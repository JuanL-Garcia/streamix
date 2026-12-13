**Language / Idioma:** [English](login.md) · [Español](../../api/login.md)

# Technical specification: login API

[Installation guide](../../../README.en.md) · [Full contract](authentication.md)

Revision: October 12, 2026. Describes implementation behavior rather than historical controller comments.

## Route and security

POST /api/login receives Content-Type: application/json. The route is defined in config/routes/streaming_app/auth.yaml and mounted under /api.

```yaml
login:
    pattern: ^/api/login$
    stateless: true
    security: false
```

json_login is disabled. LoginController validates credentials and email verification; the api firewall protects later requests through JWT.

## Request and validation

```http
POST /api/login
Content-Type: application/json
Accept-Language: es
```

```json
{"email":"usuario@example.test","password":"ClaveDePrueba123!"}
```

For English, use Accept-Language: en. A JSON object and nonempty string email and password are required. The email is trimmed, must be valid, and is limited to 180 bytes. The password is unchanged; registration's minimum length is not enforced at login.

The user is looked up and the password checked before reading isVerified. Success delegates to UserSessionTokenService.

Optional recorded headers: X-Device-Name, X-Device-Type, X-Device-Id, X-Platform, X-App-Version, and X-Client-Timezone. IP comes from Request::getClientIp(); User-Agent comes from its header.

## Responses

```json
{
  "token": "<jwt>",
  "expires_in": 3600,
  "session": {"id": 123, "expiresAt": "2026-10-12T12:00:00-06:00"}
}
```

HTTP 200. Values are illustrative. The controller response includes Cache-Control: no-store.

| HTTP | code | Condition |
| --- | --- | --- |
| 415 | UNSUPPORTED_MEDIA_TYPE | Unsupported Content-Type |
| 400 | INVALID_JSON | Malformed JSON |
| 400 | INVALID_REQUEST | Non-object body or missing, empty, or incorrectly typed credentials |
| 400 | INVALID_EMAIL | Invalid email format or length |
| 401 | INVALID_CREDENTIALS | Unknown user or incorrect password |
| 403 | EMAIL_NOT_VERIFIED | Valid credentials, unverified account |

Error format:

```json
{"code":"INVALID_CREDENTIALS","message":"El correo o la contraseña son incorrectos.","error":"El correo o la contraseña son incorrectos."}
```

```json
{"code":"INVALID_CREDENTIALS","message":"The email or password is incorrect.","error":"The email or password is incorrect."}
```

code is language independent. message and error contain the same translated text from the messages domain. Rejected requests return no token.

## Sessions and JWT

- With two or more unexpired active sessions, previous ones are deactivated when another is created. No confirmation or 409 is requested for this limit.
- UserSession is inserted with provisional token pending to obtain its ID, then the JWT is saved.
- JWT and session expiresAt have a 3600-second lifetime.
- The JWT uses email as the identity claim and includes sid.
- Protected routes receive Authorization: Bearer <jwt>.
- ActiveSessionJwtSubscriber validates sid, activity, expiration, and email identity; it updates lastActivity.
- Renewal requires a token that is still valid; updating lastActivity does not extend expiresAt.
- Logout deactivates the session. Browser token storage does not bypass server checks.

## Flow

```mermaid
flowchart TD
    A["POST /api/login"] --> B{"Valid Content-Type and JSON"}
    B -- No --> C["415 or 400"]
    B -- Yes --> D{"Valid fields and email"}
    D -- No --> E["400"]
    D -- Yes --> F{"Valid user and password"}
    F -- No --> G["401 INVALID_CREDENTIALS"]
    F -- Yes --> H{"Email verified"}
    H -- No --> I["403 EMAIL_NOT_VERIFIED"]
    H -- Yes --> J["Create session; deactivate previous ones if two are active"]
    J --> K["Issue JWT with sid"]
    K --> L["200: token, expires_in, session"]
```

## Validation and references

[Authentication evidence — Spanish](../../testing/authentication.md) distinguishes user-reported tests from checks executed by the agent. This specification is not itself an automated test suite.

Sources: LoginController, UserSessionTokenService, ActiveSessionJwtSubscriber, auth.yaml, security.yaml, and lexik_jwt_authentication.yaml under symfony/.
