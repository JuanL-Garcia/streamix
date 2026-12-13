**Elige tu idioma / Choose your language:** [Español](frontend-session.md) · [English](en/frontend-session.md)

# Sesión React, rutas por rol y cierre de sesión

Actualizado: 2026-10-15.

## Navegación

La autenticación se confirma exclusivamente con la respuesta de `/api/me`; el token almacenado solo es un candidato a restauración. Durante `checking` se muestra una pantalla de espera con reintento ante problemas de conexión, sin contenido privado.

- `ROLE_USER`: inicio en `/`.
- `ROLE_ADMIN` y `ROLE_SUPER_USER`: inicio en `/admin`. Estos roles tienen prioridad cuando también está presente `ROLE_USER`.
- Login y registro redirigen al inicio correspondiente si ya existe sesión autenticada.
- Abrir `/` con una cuenta administrativa redirige a `/admin`.
- Un usuario sin rol administrativo que abre `/admin` vuelve a `/`.
- Las páginas de verificación de correo siguen siendo públicas.

`roleAccess.ts` centraliza la selección del destino. `RequireAdmin` controla la navegación administrativa. Estas comprobaciones de interfaz no sustituyen la autorización de Symfony; no se modificaron permisos del backend. La página administrativa es una base visual, todavía sin herramientas de administración.

## Logout

Ambos inicios presentan la acción traducida «Cerrar sesión». AuthProvider captura el token candidato, invalida las solicitudes anteriores, aborta la comprobación activa, elimina la sesión almacenada y borra los datos privados del estado inmediatamente. La ruta protegida devuelve al usuario a `/login`.

Después se envía `POST /api/logout` con Bearer. Un 204 confirma revocación; un 401 indica que la sesión ya no es utilizable. Ante otros errores se mantiene el cierre local y aparece un aviso traducido de que no se confirmó la revocación remota. La solicitud tiene un límite de 10 segundos mediante AbortController. El cierre no se reintenta automáticamente.

Durante la revocación se bloquean nuevos logins y comprobaciones. Las llamadas repetidas de logout no duplican la solicitud. Una respuesta anterior de `/api/me` o login no puede autenticar de nuevo después del cierre. El desmontaje aborta las solicitudes activas.

## Validación automática

Se ejecutaron correctamente:

```bash
npm run lint
npm run test:run
npm run build
```

Resultado: 158 pruebas correctas en 16 archivos, lint sin errores ni advertencias y build correcto.

`src/app/AppRoutes.protected.test.tsx` conserva 22 casos con AuthProvider real y API simulada: acceso anónimo, restauración y espera, redirección de roles administrativos (incluidos roles combinados), bloqueo de administración para usuario normal, login por rol, vencimiento al restaurar, 401, fallo de red y reintento, montaje posterior, verificación pública, logout de ambos perfiles, error remoto, logout 401 y respuesta tardía con cierre duplicado.

Para repetir ese archivo desde `frontend`:

```bash
npm run test:run -- src/app/AppRoutes.protected.test.tsx
```

## Pendientes y límites

Se ejecutaron pruebas simuladas y una integración real con Symfony, incluida revisión en navegador. La preferencia de idioma se modificó temporalmente y se restauró; las sesiones de prueba se cerraron. No se modificaron roles ni contraseñas. La evidencia y sus límites están en testing/frontend-session-real.md.

La expiración se comprueba al restaurar, al recibir `/api/me` y durante una sesión abierta. La renovación automática previa al vencimiento está integrada. El manejo centralizado de 401 está disponible para las futuras solicitudes privadas mediante privateRequest. El guardado de `interfaceLocale` mediante `PATCH /api/me/preferences` está integrado. Los siete puntos de la tarjeta 4 cumplen el criterio de aceptación; consultar la matriz de cierre al final de esta guía.

## Renovación automática

`useSessionRenewal` programa `POST /api/session/refresh` 60 segundos antes del vencimiento. Solo existe una solicitud de renovación activa por pestaña; se conserva usuario, roles y ruta al reemplazar el token. El token actualizado se guarda en sessionStorage; si falla la escritura, se utiliza en memoria y se muestra el aviso correspondiente.

Se reintentan errores de red, HTTP 429 y 5xx con espera mínima de 15 segundos y respetando Retry-After. Cada solicitud tiene timeout de 10 segundos. Un temporizador independiente termina la sesión al vencer el token actual, aunque la renovación siga pendiente. Los errores definitivos (incluidos 401, 403 y respuesta inválida) terminan la sesión local con el mensaje traducido de sesión expirada.

Al recuperar foco, conexión o visibilidad se comprueba el vencimiento real. Cambiar idioma no reinicia una renovación; la siguiente solicitud utiliza el idioma vigente. Desmontar, cerrar sesión o cambiar el token cancela el ciclo anterior. Las respuestas tardías no pueden restaurar una sesión cerrada. No se añade coordinación entre pestañas ni reintento automático de otras mutaciones.

Pruebas permanentes añadidas:

- `src/features/auth/hooks/useSessionRenewal.test.tsx`: 12 casos de programación, Bearer, concurrencia, 401/403, red, Retry-After, timeout, vencimiento, foco, idioma, limpieza y siguiente ciclo.
- `src/app/AppRoutes.renewal.test.tsx`: 7 casos con AuthProvider y rutas reales para los tres roles, persistencia/memoria, 401, expiración abierta y logout con respuesta tardía.

Ambos archivos usan reloj simulado y API simulada. No constituyen una validación real contra Symfony.

Desde frontend pueden repetirse con:

```bash
npm run test:run -- src/features/auth/hooks/useSessionRenewal.test.tsx src/app/AppRoutes.renewal.test.tsx
```

## Idioma de la cuenta autenticada

Los selectores de los inicios de usuario y administración aplican el idioma inmediatamente y llaman a `authApi.updateInterfaceLocale`. El PATCH envía exclusivamente `{ interfaceLocale }`; no envía audio, subtítulos ni otros campos. Al confirmar la respuesta, AuthProvider actualiza solo esa propiedad del usuario actual, conservando roles y las demás preferencias. Se comprueban el identificador de cuenta y el idioma devuelto.

El selector queda deshabilitado mientras se guarda para evitar escrituras concurrentes. Logout permanece disponible. Los errores se almacenan como claves de traducción; se conserva el idioma local y se ofrece reintento manual con el idioma seleccionado. Una restauración posterior aplicará el idioma que finalmente tenga guardado el servidor.

Hay timeout de 10 segundos. Logout, expiración, recomprobación de sesión y desmontaje abortan el guardado e invalidan sus respuestas. Un 401 del token vigente termina la sesión; si durante el PATCH se renovó el token, un rechazo del token anterior muestra el aviso sin descartar la sesión renovada. No se reintenta automáticamente la escritura.

Las páginas públicas conservan su selector local y no envían preferencias de cuenta.

Pruebas permanentes: `src/app/AppRoutes.preferences.test.tsx` incluye 12 casos de páginas públicas, ambos perfiles, aplicación inmediata, bloqueo temporal, conservación de roles/audio/subtítulos, error y reintento, traducción del error visible, timeout, logout tardío, 401, convivencia con renovación y rechazo de respuesta de otra cuenta. `authApi.test.ts` verifica cuerpo exacto, endpoint, método y cabeceras. Estas pruebas usan API simulada; la persistencia real del idioma se comprobó además en navegador y API, según testing/frontend-session-real.md.

```bash
npm run test:run -- src/app/AppRoutes.preferences.test.tsx src/features/auth/api/authApi.test.ts
```

## Solicitudes privadas y respuestas 401

`useAuth().privateRequest<T>(path, options)` coloca el Bearer e idioma vigentes y devuelve HttpResult<T>. Las opciones permiten método, body y AbortSignal del consumidor. El cliente HTTP conserva la restricción a `/api/` del mismo origen.

Un 401 del token vigente termina la sesión local y cancela las otras llamadas privadas; se devuelve el ApiError al consumidor. Un 401 de un token reemplazado durante la solicitud conserva la sesión renovada y devuelve el error sin reintentar. Los 403 y fallos de red conservan la sesión. No hay reintentos automáticos de GET ni mutaciones.

Logout, expiración, recomprobación de sesión y desmontaje cancelan las solicitudes registradas. Se descartan respuestas de otra generación de sesión, aun cuando el transporte no respete la cancelación. La señal del consumidor conserva su motivo y no cancela otras llamadas.

Esta gestión se aplica a las APIs futuras que utilicen privateRequest. Las llamadas directas a fetch/httpRequest y los flujos especializados de authApi no quedan interceptados; restauración, renovación, preferencias y logout mantienen sus controles específicos.

Pruebas permanentes: `src/features/auth/context/AuthProvider.privateRequest.test.tsx` conserva 15 casos de cabeceras y respuesta tipada, estado anónimo, 401 vigente/antiguo, cancelación de otras llamadas, 403, red, logout y respuesta tardía, cancelación del consumidor/señal previa, desmontaje, POST/PATCH sin reintentos, función retenida de otra sesión y recomprobación. Estos 15 casos simulan fetch y authApi. El 401 real y la limpieza del estado también se validaron por separado con AuthProvider.real.test.tsx.

```bash
npm run test:run -- src/features/auth/context/AuthProvider.privateRequest.test.tsx
```


## Evidencia contra Symfony real

Se completó la validación local de navegador, API y AuthProvider contra Symfony. Consultar [el informe de integración real](testing/frontend-session-real.md) para resultados, reproducción y límites. La suite habitual conserva 158 pruebas simuladas; la prueba real se habilita explícitamente y se omite por defecto. Esta evidencia posterior complementa las validaciones simuladas descritas en las secciones anteriores.


## Matriz de aceptación de la tarjeta 4

| Punto | Evidencia | Resultado |
| --- | --- | --- |
| 1. Estado y almacenamiento | AuthContext/AuthProvider/useAuth, sessionStorage.test.ts; no se guardan contraseñas | Cumplido |
| 2. Restauración | AuthProvider.test.tsx, AppRoutes.protected.test.tsx y recarga real del navegador | Cumplido |
| 3. Login real y errores | LoginForm.auth.test.tsx, mapAuthError.test.ts, login real y retirada de Recordarme | Cumplido |
| 4. Rutas protegidas | RequireAuth/GuestOnly/RequireAdmin, inicios por rol y pruebas permanentes | Cumplido |
| 5. Ciclo de sesión | useSessionRenewal.test.tsx, AppRoutes.renewal.test.tsx, logout y renovación reales | Cumplido |
| 6. Idioma autenticado | AppRoutes.preferences.test.tsx, body exacto en authApi.test.ts y persistencia real | Cumplido |
| 7. Validación y documentación | 158 pruebas habituales, 1 prueba real optativa ejecutada correctamente, lint/build correctos e informe real | Cumplido |

El punto 6 refleja la decisión posterior del usuario: aplicar inmediatamente el idioma local, guardar solo interfaceLocale y mostrar error traducible con reintento si falla. No se espera la confirmación remota para actualizar la interfaz. El selector se bloquea mientras guarda para evitar escrituras simultáneas.

La cuenta real dispone de ROLE_ADMIN y ROLE_USER; usuario exclusivo y ROLE_SUPER_USER tienen cobertura simulada. No se crearon ni alteraron cuentas para ampliar esa validación. Las pruebas de Smart TV, producción, catálogo y reproductor pertenecen a trabajo posterior. El cierre funcional no implica commit, push ni despliegue.
