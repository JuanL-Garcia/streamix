**Elige tu idioma / Choose your language:** [Español](media.md) · [English](../en/operations/media.md)

# Operación del procesamiento multimedia

[Índice](../../README.md) · [Fuentes y pistas](../api/media.md) · [Progreso](../api/playback.md)

## Almacenamiento y configuración

El `.env` raíz define `MEDIA_STORAGE_PATH`, la carpeta del anfitrión montada en `/var/media`. Debe existir y permitir escritura al UID/GID `1000:1000`. `media-init` crea `uploads`, `originals`, `work` y `playback`. Sigue la [guía principal](../../README.md#3-elegir-la-carpeta-de-almacenamiento). Los archivos existentes se incorporan mediante la carga desde la aplicación.

Los servicios usan MEDIA_UPLOADS_DIR, MEDIA_ORIGINALS_DIR, MEDIA_PLAYBACK_DIR y MEDIA_WORK_DIR para separar cargas, originales, salidas y trabajo temporal. PHP y los workers que procesan archivos deben compartir el almacenamiento y sus permisos. FFmpeg y ffprobe están instalados en la imagen PHP; los procesos usan límites de tiempo y rutas administradas.

Docker Compose lee el .env de la raíz. Symfony usa sus variables de entorno y symfony/.env, con overrides locales. Las claves reales deben quedar fuera del commit:

- MERCURE_PUBLISHER_JWT_KEY del hub debe coincidir con MERCURE_JWT_SECRET de Symfony.
- MERCURE_SUBSCRIBER_JWT_KEY del hub debe coincidir con MERCURE_SUBSCRIBER_JWT_SECRET que recibe PHP.
- MERCURE_URL=http://mercure/.well-known/mercure es la dirección interna.
- MERCURE_PUBLIC_URL=http://localhost:5173/.well-known/mercure usa el proxy Nginx para la suscripción con cookie.

Nginx expone /.well-known/mercure sin buffering ni caché y resuelve el nombre mercure con el DNS de Docker. El hub validado durante las pruebas fue Mercure 0.23.2; comprobar compatibilidad antes de actualizar su imagen.

## Colas y workers

| Componente | Función |
|---|---|
| Redis / media_probe | Transporte de análisis ffprobe |
| Redis / media_process | Extracción, preparación y limpieza |
| outbox-worker | Entrega eventos confirmados a Messenger o Mercure |
| media-worker | Consumidor de análisis definido en Compose |
| media-process-worker | Consumidor persistente de extracción, conversión y limpieza |
| app:media-jobs:recover | Recuperación de reclamos multimedia vencidos |

Ambos transportes media_probe y media_process incluyen options.lazy=true. Así una caída de Redis no impide construir OutboxDispatcher; el fallo al enviar puede registrarse como pendiente y reintentarse. Redis no es la fuente de verdad del progreso: este permanece en MySQL.

Desde la raíz del proyecto:

```bash
docker compose up -d

docker compose exec php php bin/console messenger:setup-transports media_probe
docker compose exec php php bin/console messenger:setup-transports media_process
docker compose exec php php bin/console messenger:setup-transports failed

docker compose --profile media up -d
```

setup-transports recibe un transporte por invocación.

Compose incluye un consumidor persistente `media-process-worker` con nombre Redis propio y depuración desactivada. Para una ejecución adicional en primer plano, usar un nombre distinto:

```bash
docker compose exec -e MESSENGER_CONSUMER_NAME=media-process-manual php \
  php -d memory_limit=256M bin/console messenger:consume media_process \
  --no-debug --time-limit=3600 --memory-limit=192M -vv
```

El consumidor en primer plano termina al cerrar la terminal o llegar a sus límites; no equivale a un servicio persistente. No asumir que media-worker consume ambas colas: revisar su command en Compose. Cada consumidor concurrente de Redis necesita un nombre propio.

El outbox-worker ejecuta app:outbox:dispatch en modo watch. Para un lote manual:

```bash
docker compose exec php php bin/console app:outbox:dispatch --limit=20 --no-debug
```

El servicio persistente usa `APP_DEBUG=0` y `--no-debug`. La depuración de Doctrine conserva consultas y trazas en memoria; en el bucle de sondeo termina agotando la memoria incluso sin eventos pendientes. Se conserva el límite de PHP y la renovación del proceso cada hora o cada 10 000 eventos. Después de cambiar Compose, aplicar la configuración con `docker compose up -d --no-deps outbox-worker`; un simple `restart` no actualiza el comando ni las variables del contenedor.

## Análisis y recuperación

```bash
docker compose exec php php bin/console app:video-source:probe "$SOURCE_ID"
docker compose exec php php bin/console app:video-source:probe "$SOURCE_ID" --force
docker compose exec php php bin/console app:media-jobs:recover
```

--force solicita un nuevo análisis; no vuelve reproducible el original inmediatamente. recover atiende trabajos running cuyo reclamo venció; su ejecución periódica debe gestionarse explícitamente, no se presupone un scheduler instalado.

Outbox usa pending/processing/delivered/failed, reclamos con vencimiento y reintentos con espera para errores transitorios. Un payload inválido queda failed. delivered significa aceptación por el destino, no que un dispositivo lo haya mostrado ni que un trabajo multimedia haya terminado.

MediaJob separa extract_audio, prepare_video, prepare_audio, prepare_subtitle y cleanup_source. Guarda intentos, generación, disponibilidad para reintento y resultado; las salidas solo se publican después de verificarlas.

## Migraciones

- Version20260929000000: persistencia de fuentes, pistas, progreso, sesiones y outbox.
- Version20261005000000: media_job.
- Version20261005000001: processing_generation y disponibilidad/índice de reintentos.

En una instalación nueva, sigue los pasos para [crear el esquema en una base vacía](../../README.md#8-crear-el-esquema-desde-cero). Si media_job ya se creó manualmente en una instalación existente, verifica su equivalencia antes de registrar la migración correspondiente.

```bash
docker compose exec php php bin/console doctrine:migrations:status
docker compose exec php php bin/console doctrine:schema:validate
docker compose exec php php bin/console doctrine:schema:validate --env=test
docker compose exec php php bin/console lint:container
```

No reemplazar este procedimiento por schema:update --force.

## Diagnóstico

- 502 en SSE: comprobar docker compose ps y logs de nginx/mercure. Un publisher JWT ausente impide arrancar el hub.
- outbox-worker reiniciándose: comprobar sus variables, incluyendo MEDIA_PROCESS_DSN.
- 409 al crear sesión: verificar fuente activa ready y su salida.
- Eventos pendientes: revisar status, attempts, available_at y last_error en outbox_event.
- Pistas pending: comprobar consumidor de media_process y estado de media_job.
- Tras cambios de configuración, reiniciar/recrear los workers correspondientes para que carguen los valores nuevos.


## Retención automática del almacenamiento

El perfil `media` incorpora `media-maintenance`. Ejecuta `app:media:prune --watch` al arrancar y después cada 24 horas. Es independiente de los workers de análisis/conversión y libera la conexión a MySQL mientras espera para evitar conexiones caducadas.

Reglas:

- Después de confirmar los procesos, eliminar sus directorios `work/{source}/{job}`. Conservar los registros exitosos para historial/deduplicación.
- Limpiar únicamente fuentes sin trabajos `pending`, `running` o `retry`, ni claims/leases registrados. Un bloqueo exclusivo no bloqueante también protege procesos que siguen trabajando aunque su lease haya vencido.
- Mantener el audio extraído mientras una preparación no completada lo necesite. Esto incluye el plazo de reintento de un fallo reciente.
- Fallidos terminales: conservarlos al menos 24 horas desde `finished_at`. En el siguiente barrido elegible se eliminan su trabajo, sus salidas de reproducción sin referencia publicada y finalmente su registro `media_job`. Un fallo sin fecha de finalización no se considera vencido.
- No depurar `cleanup_source`: contiene la autorización/claves necesarias para completar la retirada de contenido. Sus fallos requieren recuperación, no eliminación del registro.
- Conservar originales, subtítulos originales, fuentes, videos, pistas, pósteres, miniaturas y salidas publicadas. La retirada explícita de contenido sigue usando `cleanup_source`.
- Una limpieza fallida mantiene el registro y se registra para reintentarse. Puede haber borrado parcial de temporales antes del fallo: el reintento es idempotente. Un error de limpieza no transforma una conversión confirmada en fallo.

La ventana de reintento manual termina cuando se depura el registro fallido. Los trabajos `pending/running/retry` no caducan por esta política. Si una fuente está ocupada se pospone; la limpieza se reintenta al terminar sus procesos o en el próximo barrido. Según la hora del barrido, un fallo normalmente se elimina entre 24 y 48 horas después de finalizar, siempre que no tenga dependencias ni trabajos activos.

Inspección sin borrar archivos ni registros:

```bash
docker compose exec -e APP_CACHE_DIR=/tmp/streamix-maintenance-inspect php php bin/console app:media:prune --dry-run --no-debug
```

Activar únicamente el mantenimiento, sin reiniciar los workers existentes:

```bash
docker compose up -d --build --no-deps media-maintenance
docker compose logs --tail=30 media-maintenance
```

El comando también puede ejecutarse una sola vez, sin `--watch`, si se programa externamente. No es necesario combinar ambos mecanismos. `--dry-run` toma bloqueos de coordinación pero no elimina datos.

`APP_CACHE_DIR=/tmp/streamix-maintenance-cache` aísla la caché del servicio de las usadas por workers activos. No limpiar sus cachés ni interrumpir una conversión para activar mantenimiento. Los workers ya cargados conservan su código hasta su renovación normal; el servicio diario también recoge su trabajo completado. Al desplegar código nuevo, recrear solo `media-maintenance` para cargarlo.

Las rutas y bind mounts deben coincidir en PHP, workers y mantenimiento. La limpieza rechaza raíces superpuestas, enlaces simbólicos y directorios fuera del par UUID fuente/trabajo. En volúmenes Windows usa listas completas de nombres (`scandir`) antes de borrar: los iteradores de directorio del bind mount pueden omitir entradas.

Ver [pruebas de retención](../testing/media-retention.md).
