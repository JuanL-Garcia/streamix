# Pruebas de Series y regionalización

Registro consolidado el 26 de septiembre de 2026. [Contrato de Series](../api/series.md).

## Pruebas automatizadas existentes

| Archivo en symfony/tests | Cobertura |
|---|---|
| Api/ApiSmokeTest.php | Login, autenticación, listado de series, renovación e invalidación de sesiones |
| Api/RegionalizationTest.php | Catálogo localizado y preferencias de reproducción independientes |
| Api/SeriesDeletionPreviewTest.php | Roles, conteos, temporadas vacías, mensajes/plurales es/en, variantes de idioma, errores y ausencia de escrituras de contenido |
| TranslationTest.php | Fallback de traducciones, normalización/rechazo de locales y separación de preferencias |

Última ejecución completa registrada durante este trabajo: **10 pruebas y 184 verificaciones, sin fallos**. Esta cifra es evidencia de esa ejecución, no una nueva ejecución al editar esta documentación.

### Ejecutar la suite

Desde la raíz del proyecto, en Bash/WSL, con contenedores activos y la BD de pruebas ya preparada con el esquema actual:

```bash
docker compose exec -T -e APP_ENV=test -e DATABASE_URL='mysql://root:root@mysql:3306/streaming_regionalization?serverVersion=8.0.32&charset=utf8mb4' php php bin/phpunit
```

Para la vista previa, añadir `tests/Api/SeriesDeletionPreviewTest.php` al comando.

Doctrine agrega `_test` al nombre de DATABASE_URL en entorno test (y TEST_TOKEN si se configura). Sin TEST_TOKEN, el destino debe ser `streaming_regionalization_test`; no poner `_test` dos veces. Antes de preparar fixtures o inyectar fallos, comprobar el nombre de la conexión con `SELECT DATABASE()` y detenerse si no coincide. La suite crea/modifica usuarios y sesiones: usar una base aislada. Los seeds SQL de mayo no son compatibles con el esquema actual.

## Escenarios manuales ejecutados

Estas verificaciones se hicieron mediante scripts temporales y no forman parte de la suite persistida. Los códigos reflejan las ejecuciones registradas durante el trabajo; no deben interpretarse como cobertura automática permanente.

| Test | Esperado | Obtenido |
|---|---:|---:|
| PATCH poster omitido, null o URL válida | 200 | 200 |
| PATCH poster inválido, sin cambiar el anterior | 400 | 400 |
| Listado con match all/any, códigos/slugs y orden por título/fecha | 200 | 200 |
| Páginas vacías, filtros sin coincidencias y totales sin duplicados | 200 | 200 |
| PATCH etiquetas omitidas, vacías, reemplazo y repetidas | 200 | 200 |
| PATCH etiqueta inexistente sin persistir otros cambios | 400 | 400 |
| CRUD sin autenticación | 401 | 401 |
| Lectura de serie publicada como usuario normal | 200 | 200 |
| Lectura de serie no publicada como usuario normal | 404 | 404 |
| Escritura como usuario normal | 403 | 403 |
| CRUD autorizado como administrador/superusuario | 200 | 200 |
| Operación sobre serie inexistente como administrador | 404 | 404 |
| Eliminar serie con contenido y registros dependientes | 200 | 200 |
| Consultar serie después de eliminarla | 404 | 404 |
| Crear con ageRating omitido/null (guarda 13) o válido | 200 | 200 |
| Crear con ageRating 12, sin insertar | 400 | 400 |
| Actualizar ageRating omitido/null, conservando clasificación | 200 | 200 |
| Crear con fallo controlado del agregado | 500 | 500 |
| Actualizar con fallo controlado del agregado | 500 | 500 |
| Crear/actualizar al retirar el fallo | 200 | 200 |

Las pruebas de permisos y visibilidad incluyeron 34 solicitudes y comprobaron también totales y ausencia de mutaciones tras rechazos.

La prueba de cascada incluyó 1 serie, 2 temporadas, 3 videos, 6 pistas, 3 registros de progreso y 3 preferencias por video, además de traducciones y asociaciones. Se verificó su eliminación y la conservación de usuarios/etiquetas compartidas.

## Procedimiento de rollback verificado

1. Confirmar conexión a `streaming_regionalization_test`; crear etiquetas temporales y una serie base.
2. Capturar el estado de `series`, `series_translation`, `series_tag` y `series_tag_aggregated`.
3. Crear un trigger temporal BEFORE INSERT sobre `series_tag_aggregated`, restringido al ID de una etiqueta de prueba, que genere `SIGNAL SQLSTATE '45000'`.
4. Intentar POST con esa etiqueta: esperar 500 y comparar las cuatro tablas con el estado previo; no debe quedar una serie parcial.
5. Intentar PATCH de título, descripción, poster, clasificación, publicación, traducciones y etiquetas: esperar 500 y confirmar que todo conserva el estado anterior. También debe restaurarse el agregado eliminado antes del INSERT fallido.
6. Retirar el trigger y repetir POST/PATCH: esperar 200 y comprobar persistencia y agregados.
7. En un bloque de limpieza `finally`, retirar el trigger si aún existe y eliminar únicamente los registros temporales creados.

Resultado: comparaciones exactas satisfactorias en ambas operaciones; recuperación normal confirmada y trigger/datos temporales retirados. Los 500 fueron fallos intencionales, no defectos nuevos. No se modificó la BD de desarrollo.

## Alcance del cierre

SeriesController queda validado para el alcance acordado. Queda pendiente integrar el modal de confirmación en el frontend y, como mejora de regresión, convertir los escenarios manuales de poster, etiquetas, permisos, cascada y rollback en pruebas persistidas. No se validó eliminación física de archivos ni reconstrucción completa desde migraciones históricas en una BD vacía.

## Ampliación de cobertura de temporadas

Las regresiones de Seasons están en [pruebas de temporadas](seasons.md). La suite posterior pasó con 13 pruebas y 389 verificaciones. Los resultados manuales de Series anteriores mantienen su carácter histórico.
