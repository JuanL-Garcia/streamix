# Regresiones permanentes de streaming

Estos archivos automatizan los escenarios de la tarjeta 5. Su creación no implica
que hayan pasado: ejecutar los comandos siguientes y conservar el resultado.
No necesitan el video 1, datos personales, archivos de D: ni scripts temporales.

## Cobertura

| Archivo | Escenarios |
|---|---|
| `tests/Integration/OutboxRegressionTest.php` | Transacción requerida, rollback, entrega privada, tema incorrecto, fallo/reintento mediante dobles, mismo ID en entregas ambiguas. Archivo existente. |
| `tests/Regression/MediaJobRegressionTest.php` | Planificación y reclamo duplicados; reclamo vencido; token/generación obsoletos; original reemplazado; rollback de publicación y outbox; extracción antes de preparación. |
| `tests/Regression/VideoSourceAnalysisRegressionTest.php` | Reanálisis mantiene IDs y correcciones; duración desconocida; análisis antiguo no crea pistas ni trabajos. |
| `tests/Regression/MediaPipelineRegressionTest.php` | FFmpeg real sobre 2 segundos sintéticos con dos audios; handlers, verificación, publicación, mensajes repetidos, retirada y limpieza física. |
| `tests/Regression/MediaStorageRegressionTest.php` | Copia de 171 archivos con SHA-256, no sobrescritura, rechazo de symlinks/playlists incompletas, timeout y proceso fallido. |
| `tests/Regression/PlaybackProgressRegressionTest.php` | Dos sesiones, retroceso válido, secuencias repetidas/antiguas, cierre, revisiones, preferencias, otra cuenta/fuente, duración, rollback real del INSERT de outbox y dos procesos concurrentes. |
| `tests/Regression/PlaybackAuthorizationTest.php` | JWT de login real, rutas protegidas, propiedad de sesiones, contenido oculto, cookie privada, alcance de suscripción y ausencia de permisos de publicación. |
| `tests/Infrastructure/TransportRecoveryTest.php` | Conexión rechazada real y recuperación de entrega con Redis y Mercure aislados; recepción SSE autorizada y ausencia de filtración a otro suscriptor. |
| `tests/JavaScript/playback-sync.test.mjs` | Revisión BIGINT, eventos duplicados/atrasados, mismo payload al reintentar, cierre inactivo, keepalive, renovación/reconexión y consulta de API sin PUT. |

## Preparación recomendada: proyecto Compose independiente

Desde la raíz del repositorio, en WSL. No omitir `-p` ni `-f`: estos comandos
identifican exclusivamente el entorno de regresión.

```bash
docker compose -p streamapp-regression -f compose.regression.yaml build php mercure
docker compose -p streamapp-regression -f compose.regression.yaml up -d --wait mysql redis mercure
docker compose -p streamapp-regression -f compose.regression.yaml run --rm php php tests/Support/prepare-regression.php
docker compose -p streamapp-regression -f compose.regression.yaml run --rm php php tests/Support/create-regression-schema.php
docker compose -p streamapp-regression -f compose.regression.yaml run --rm php php bin/console doctrine:schema:validate --env=test
```

MySQL crea `streaming_test` en el volumen **streamapp-regression_regression_mysql**.
`DATABASE_URL` usa `streaming` porque Doctrine agrega `_test`. No copiar `.env.local`
ni restaurar la BD de desarrollo. Las credenciales públicas del Compose son sólo
para estos contenedores, sin puertos publicados. Las claves JWT se generan en el
volumen de pruebas; no se usan las claves de login de desarrollo.

El inicializador ejecuta el historial real de migraciones, incluyendo la FK
compuesta y los dos triggers de propiedad de traducciones de temporadas.
Las versiones se registran únicamente después de ejecutarse correctamente.

Si usaste el inicializador anterior basado en mapping, o quedó un esquema parcial,
este comando **elimina todos
los datos de la BD de regresión `streaming_test` y vuelve a crearla**. Sólo usarlo
con este Compose y sin tests ejecutándose:

```bash
docker compose -p streamapp-regression -f compose.regression.yaml run --rm php php tests/Support/create-regression-schema.php --reset
docker compose -p streamapp-regression -f compose.regression.yaml run --rm php php bin/console doctrine:schema:validate --env=test
```

El script verifica entorno, nombre de BD, host y credenciales exclusivas de este
Compose antes de permitir el reinicio. No borra los volúmenes ni las claves JWT.
Después de este inicializador, `doctrine:migrations:migrate` se puede repetir:
no debe encontrar migraciones pendientes mientras no se agreguen nuevas versiones.
Si la validación falla, revisar la diferencia antes de ejecutar las pruebas.

## Regresión del historial de migraciones

```bash
docker compose -p streamapp-regression -f compose.regression.yaml run --rm php php tests/Support/verify-migrations.php
```

Crea dos bases aleatorias adicionales dentro del MySQL aislado y elimina sólo
esas bases al terminar, incluso si falla una comprobación. No reinicia streaming_test.
Comprueba instalación vacía, actualización histórica con datos y tablas de tags
preexistentes, protección de roles, backfill de slugs, traducciones, progreso,
relaciones, UUID, triggers, schema:validate y repetición sin migraciones pendientes.
No necesita originales ni archivos de medios.

Se conservan los identificadores de las migraciones históricas: las instalaciones
que ya las tienen registradas no las vuelven a ejecutar. No borrar su historial ni
marcar versiones pendientes como ejecutadas para resolver un esquema parcial.
La reparación reemplaza el snapshot duplicado de abril por su diferencia real,
crea las tablas de tags que antes se creaban manualmente y asigna slugs únicos
antes de imponer su índice. Si user.role contiene un permiso ausente en user.roles,
la migración se detiene para reconciliarlo explícitamente, sin conceder permisos
ni descartarlos automáticamente.

## Ejecutar

Lógica, MySQL, autorización, concurrencia y FFmpeg real:

```bash
docker compose -p streamapp-regression -f compose.regression.yaml run --rm php php bin/phpunit -c phpunit.streaming.xml --testsuite streaming --testdox
```

Redis y Mercure reales (el Compose activa `REGRESSION_INFRASTRUCTURE=1`):

```bash
docker compose -p streamapp-regression -f compose.regression.yaml run --rm php php bin/phpunit -c phpunit.streaming.xml --testsuite infrastructure --testdox
```

Ambas suites PHP y un informe JUnit en el volumen de pruebas:

```bash
docker compose -p streamapp-regression -f compose.regression.yaml run --rm php php bin/phpunit -c phpunit.streaming.xml --testdox --log-junit var/streaming-regressions.xml
```

Cliente JavaScript, sin instalar paquetes npm:

```bash
docker compose -p streamapp-regression -f compose.regression.yaml run --rm --no-deps javascript
```

Sólo un archivo o método, cuando falle algún caso:

```bash
docker compose -p streamapp-regression -f compose.regression.yaml run --rm php php bin/phpunit -c phpunit.streaming.xml tests/Regression/PlaybackProgressRegressionTest.php --testdox
docker compose -p streamapp-regression -f compose.regression.yaml run --rm php php bin/phpunit -c phpunit.streaming.xml --filter testConcurrentSavesSerializeWithoutLosingARevision --testdox
```

Al terminar, detener solamente los contenedores de pruebas; conservar los volúmenes:

```bash
docker compose -p streamapp-regression -f compose.regression.yaml down
```

## Aislamiento y limpieza

- Fixtures con UUID y usuarios aleatorios. Se comprueba el sufijo `_test` antes de
  escribir. La limpieza elimina sólo los registros creados por cada prueba.
- El despachador reclama eventos globalmente: las pruebas de outbox y transporte
  exigen una tabla vacía y no deben correr junto con workers ni en paralelo en la
  misma BD. Nunca limpian eventos preexistentes automáticamente.
- La concurrencia se prueba mediante dos procesos PHP y conexiones independientes.
  Ambos deben estar realmente en `LOCK WAIT` antes de liberar el bloqueo. Requiere
  permiso MySQL `PROCESS`, disponible en el MySQL aislado del Compose.
- Se crea un directorio `/tmp/streaming-regression-<aleatorio>` para cada prueba de
  archivos. Se limpia en `tearDown`, sin usar `MEDIA_*` de desarrollo. FFmpeg genera
  solamente dos segundos a 160x90, con dos tonos de audio.
- Redis usa un stream aleatorio por prueba y elimina exclusivamente ese stream y
  su cola auxiliar. Nunca usa `FLUSHDB` ni `FLUSHALL`.
- Una interrupción forzada puede impedir `tearDown`. En ese caso revisar los
  fixtures residuales en la BD aislada; no borrar datos de desarrollo para reparar
  una prueba. Evitar ejecutar varias suites simultáneamente.

## Qué significan los fallos de transporte y los límites

La prueba de infraestructura intenta entregar primero a un puerto local cerrado:
es un error real de conexión, capturado por el despachador. Después dirige el
reintento al Redis/hub aislado y verifica recepción. No apaga contenedores ni
demuestra durabilidad frente a corte eléctrico, reinicio del servidor o pérdida
del volumen. El test con dobles cubre además entrega aceptada cuya respuesta se
pierde, conservando el ID para deduplicar.

La privacidad se comprueba tanto en la cookie/claims del endpoint como en la
recepción SSE de un hub real. La prueba de ausencia de entrega a otro suscriptor
usa una ventana acotada, no una espera indefinida.

Los tests JS ejecutan el módulo real `playback-sync.js` con red y EventSource
controlados. No abren navegadores ni sustituyen la prueba visual con hls.js.
El cambio de audio/subtítulos y el orden de `loadedmetadata` mantienen la validación
manual ya realizada; el clip sintético cubre procesamiento dual audio, no su UI.

La suite general `php bin/phpunit` también descubre los nuevos tests PHP; las
pruebas de infraestructura se omiten fuera del Compose aislado. Para cerrar la
tarjeta, ejecutar **ambas suites PHP y los tests JS**, sin fallos ni omisiones en
el entorno aislado. No interpretar una omisión como una prueba aprobada.
