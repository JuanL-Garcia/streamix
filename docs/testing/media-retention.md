# Limpieza y retención de archivos multimedia

## Alcance implementado

`MediaStorageRetention` coordina la elegibilidad con `media_job`, el bloqueo exclusivo de `MediaPlaybackStorage` y transacciones con el orden de bloqueo del coordinador. `MediaJobHandler` llama a la limpieza después de confirmar y liberar su bloqueo compartido; los fallidos se depuran solo en el barrido periódico de `PruneMediaStorageCommand`.

Las copias de trabajo exitosas se eliminan cuando la fuente está libre y ya no son necesarias como entrada de otro proceso. Los fallidos terminales conservan 24 horas de margen desde su finalización; solo después se eliminan sus archivos de trabajo, salidas sin publicar y registros. Los registros exitosos, originales, subtítulos originales, salidas publicadas, pósteres, miniaturas y autorizaciones `cleanup_source` permanecen.

No se hace una eliminación global de `uploads`, `originals`, `playback` ni de directorios huérfanos sin un registro que permita acreditar su elegibilidad. Los archivos de análisis fallido `probe_failed` pertenecen a la fuente original y tampoco se retiran automáticamente por esta política de trabajos.

## Verificación automatizada

```bash
docker compose exec php php bin/phpunit tests/Regression/MediaRetentionTest.php tests/Regression/MediaPipelineRegressionTest.php tests/Regression/MediaJobRegressionTest.php tests/Regression/MediaStorageRegressionTest.php tests/Api/ProcessingRetryTest.php
docker compose exec php php bin/console lint:container --env=test
docker compose config --quiet
```

Solo BD terminada en `_test` y archivos sintéticos. Cobertura: simulación sin borrados, idempotencia, originales/salidas publicadas conservados, audios extraídos consumidos, fallos vencidos/recientes, trabajos encolados/activos/reintentables, leases vencidos, bloqueo real mantenido por otro proceso, enlaces simbólicos, raíces superpuestas, conservación de `cleanup_source` y recorrido completo de directorios con muchos archivos.

La regresión de pipeline convierte dos segundos sintéticos con FFmpeg, dos audios y una pista no soportada; comprueba la publicación, limpieza final de trabajo, conservación del original, entregas duplicadas y retirada explícita posterior.

Prueba opcional en el mismo tipo de volumen Windows utilizado por la instalación:

```bash
docker compose exec -e STREAMIX_TEST_MEDIA_PARENT=/var/media php php bin/phpunit tests/Regression/MediaRetentionTest.php --filter testDirectorySnapshotCountsAndRemovesAllFiles
```

Crea un directorio aleatorio `streaming-regression-*` propio bajo ese padre, con 301 archivos pequeños; valida su conteo/borrado y elimina únicamente su fixture. Se mantiene la protección de BD `_test`. El resto de la suite usa `/tmp` por defecto.

## Operación

Ver la política y comandos en [operación multimedia](../operations/media.md#retención-automática-del-almacenamiento). La inspección imprime UUID de fuente/trabajo, bytes y si eliminaría el registro; el resumen muestra fuentes ocupadas y errores. `--watch` ejecuta al inicio y cada 24 horas después de finalizar el barrido. SIGTERM/SIGINT permiten terminar el trabajo de la fuente actual y cerrar ordenadamente.

Si falla una eliminación, los temporales ya borrados no se reconstruyen: permanecen los originales y la publicación vigente; el registro fallido se conserva para repetir la limpieza. Un archivo bloqueado, enlace o configuración incorrecta requiere corregir la causa y repetir el barrido. El servicio registra el fallo y continúa con otras fuentes.


## Resultado verificado — 07/11/2026

- Regresiones de retención/pipeline/jobs/almacenamiento/reintentos: 28 pruebas, 379 aserciones correctas. Lint del contenedor y configuración Compose correctos.
- Caso permanente de 301 archivos ejecutado también con `STREAMIX_TEST_MEDIA_PARENT=/var/media`: correcto en el bind mount de Windows.
- El primer intento real reveló omisiones de `FilesystemIterator` en ese volumen. Se cambió la enumeración de preflight y borrado a `scandir`; la regresión cuenta los bytes y comprueba que no queden archivos. Hubo borrado parcial de trabajo en esa primera pasada, sin eliminar registros ni originales/publicación.
- Barrido corregido completado: `CLEANUP bytes=6610815547 failedJobs=0 busySources=0 errors=0`. Son 6.61 GB adicionales; el contador no incluye los temporales ya borrados en la pasada parcial y no representa el total global liberado.
- Inspección posterior: `DRY-RUN bytes=0 failedJobs=0 busySources=0 errors=0`.
- Antes/después: 47 fuentes, 50 pistas, 48 referencias a originales y 94 a reproducción; ninguna faltante y hash de referencias idéntico. Permanecen los 148 registros exitosos.
- Los dos fallos conservados corresponden a `cleanup_source` del 19/10/2026. Requieren completar la retirada pendiente; no se perdió su autorización de limpieza. No había fallos de conversión vencidos elegibles en esta instalación; su eliminación está cubierta con fixtures.
- `media-maintenance` queda activo en modo diario. Los contenedores de PHP, análisis, conversión y outbox conservaron sus IDs; se inició/reinició únicamente mantenimiento durante la activación y corrección.
