**Elige tu idioma / Choose your language:** [Español](playback.md) · [English](../en/api/playback.md)

# Sesiones, progreso y eventos privados

[Índice](../../README.md) · [Operación](../operations/media.md) · [Validación](../testing/media-playback.md)

## Rutas

Todas requieren autenticación. El usuario se obtiene del JWT; no se acepta un userId para escribir progreso ajeno.

| Método | Ruta | Éxito |
|---|---|---|
| POST | /api/me/playback-sessions | 201 |
| PUT | /api/me/playback-sessions/{sessionPublicId}/progress | 200 |
| GET | /api/me/videos/{videoPublicId}/progress | 200 |
| POST | /api/me/playback-subscription | 200 |

Las respuestas usan el sobre code/message/timestamp/data y Cache-Control privado, no-store.

## Crear una sesión

```json
{
  "videoPublicId": "UUID_DEL_VIDEO",
  "deviceId": "pc-sala"
}
```

Se requiere un UUID v4 y un deviceId de 1 a 128 caracteres alfanuméricos o . _ : -. El video debe ser visible y tener una fuente activa ready con salida registrada. Un original uploaded/probed todavía produce 409 playback.not_ready.

El resultado incluye sessionPublicId. Crear una sesión no excluye a otro dispositivo ni reinicia su progreso.

## Guardar progreso

```json
{
  "sourcePublicId": "UUID_DE_LA_FUENTE_ACTIVA",
  "sequence": 1,
  "positionSeconds": 120,
  "completed": false,
  "audioTrackId": null,
  "subtitleTrackId": null,
  "subtitlesEnabled": true,
  "endSession": false
}
```

- sourcePublicId, sequence, positionSeconds y completed son obligatorios.
- sequence es un entero entre 1 y 9007199254740991, creciente dentro de cada sesión; se permiten saltos.
- positionSeconds es entero no negativo, hasta 2147483647 y limitado por la duración conocida.
- Preferencias omitidas conservan selecciones válidas; null elimina una selección explícita.
- Las pistas seleccionadas deben estar disponibles, ser del tipo correcto y pertenecer a la fuente activa.
- endSession=true guarda la última posición y cierra esa sesión.

Ambos dispositivos pueden guardar. Una actualización válida posterior puede disminuir la posición: no se calcula el máximo. Los guardados concurrentes se serializan mediante bloqueos en MySQL; revision expresa el orden aplicado, no un reloj enviado por el dispositivo.

La transacción bloquea el progreso, valida sesión y secuencia, guarda posición/preferencias, incrementa revision e inserta el evento outbox. Si falla, revierte todo. Una secuencia igual o anterior devuelve applied=false y el estado actual sin incrementar revision ni emitir otro evento. Una secuencia nueva en sesión cerrada se rechaza; el reenvío de su último guardado sigue siendo idempotente.

Una fuente sustituida produce 409 playback.source_changed cuando el cliente guarda con su UUID antiguo. Una sesión ajena se presenta como inexistente (404).

## Consultar estado

GET devuelve videoPublicId, sourcePublicId, positionSeconds, completed, revision, lastSessionPublicId, updatedAt y preferences. revision se serializa como cadena decimal. Antes del primer progreso devuelve posición 0 y revisión "0"; esta consulta no requiere que el video esté listo para reproducir.

## Mercure

POST /api/me/playback-subscription no recibe un canal arbitrario. Calcula urn:user:{id}:playback para el usuario autenticado y establece una cookie mercureAuthorization:

- HttpOnly, SameSite=Strict y path=/.well-known/mercure.
- Secure cuando la petición es HTTPS.
- Caducidad de 300 segundos; la respuesta indica renewAfterSeconds=240.
- Permiso de suscripción únicamente al canal propio y sin permisos de publicación.

La respuesta contiene hubUrl, topic, expiresAt y renewAfterSeconds. El cliente recibe el canal real; no debe copiar un ID de ejemplo.

```bash
curl --request POST \
  "http://localhost/api/me/playback-subscription" \
  --header "Authorization: Bearer $TOKEN" \
  --cookie-jar /tmp/streaming-mercure.cookies

# Sustituir por data.topic de la respuesta:
TOPIC='urn:user:ID_REAL:playback'
curl --include --no-buffer \
  --cookie /tmp/streaming-mercure.cookies \
  --get --data-urlencode "topic=$TOPIC" \
  "http://localhost/.well-known/mercure"
```

HTTP 200 y text/event-stream confirman apertura, no entrega de un evento. Guardar progreso desde otra terminal debe producir playback.progress_updated. El evento lleva eventId, eventType y data; data contiene userId, progressId, sessionPublicId, sequence, sessionEnded y state.

Outbox publica con private=true después del commit, con ID estable urn:uuid:{eventId}. Una entrega ambigua puede repetirse: no se promete entrega exactamente una vez.

## Integración con React

El consumidor React está integrado en `frontend/src/features/playback/sync/`. `PlaybackSyncProvider` mantiene una conexión privada por pestaña autenticada, compartida por el reproductor y el catálogo. Implementa:

1. Comparar revision por video usando BigInt, no Number.
2. Ignorar eventos con revisión menor o igual a la aplicada.
3. Incorporar también las revisiones devueltas por los guardados.
4. Consultar la API al abrir o recuperar la conexión; no depender solo del historial SSE.
5. Evitar que una respuesta de consulta atrasada sustituya una revisión superior.
6. Renovar la cookie, reabrir SSE y cerrar conexiones/timers al cerrar sesión o cambiar de usuario. Volver a la pestaña o recuperar la red también fuerza recuperación.
7. Actualizar "seguir viendo" sin forzar automáticamente un salto del reproductor activo.

`CatalogPlayer` restaura la revisión más reciente antes de iniciar el video. Una actualización remota posterior no cambia su posición, pausa ni selección activa de pistas. Las preferencias de audio/subtítulos se restauran al abrir el video; se guardan los IDs de la base de datos validados contra el descriptor, no los índices de HLS.

`ProgressWriter` conserva la secuencia y el payload al reintentar un fallo ambiguo, agrupa cambios todavía no enviados y acepta avances hacia atrás. Cerrar una pestaña pausada sin cambios no vuelve a enviar su posición. Si recibe una revisión remota posterior estando pausada, descarta guardados pendientes/reintentos obsoletos; una nueva interacción local puede volver a guardar. La salida intenta enviar solo cambios sin confirmar mediante `keepalive`; no garantiza entrega si el navegador o la red interrumpen la petición.

El catálogo vuelve a consultar la API ante eventos nuevos o reconexión, conservando las reglas de publicación y contenido +18 del backend. Una respuesta iniciada antes de un evento posterior se descarta. La información visible se conserva si una actualización de fondo falla.

Ver [pruebas de sincronización React](../testing/playback-react-sync.md).

El cierre de sesión de la API no revoca instantáneamente un JWT del hub ya emitido; su caducidad y el cierre del cliente forman parte del ciclo de la suscripción.
