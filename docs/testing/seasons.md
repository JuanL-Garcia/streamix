# Pruebas de Seasons

[Contrato de API](../api/seasons.md) · [Índice](../../README.md)

## Cobertura permanente

| Archivo en symfony/tests/Api | Escenarios |
|---|---|
| SeasonDeletionPreviewTest.php | Permisos, conteos 0/1/3, es/en, fallback independiente, errores, no-store, ausencia de escrituras, poster largo y cascada |
| SeasonIntegrityTest.php | Slugs por serie/idioma, estabilidad, colisiones, longitud, 409 traducidos, ausencia de cambios parciales, movimiento y rollback |
| RegionalizationTest.php | Catálogo localizado y preferencias de reproducción independientes |

SeasonIntegrityTest contiene testSlugsAndLocalizedConflicts y testMovementAndDeletionRollback. Sus fixtures usan identificadores propios; tearDown retira el trigger y registros temporales aunque el EntityManager se cierre por un fallo.

El rollback se provoca con un trigger BEFORE INSERT sobre series_tag_aggregated limitado a la serie destino del test. Se comparan 12 tablas, se verifica la reversión del primer agregado reconstruido y se confirma recuperación 200 al retirar el fallo.

## Preparación y ejecución

Usar MySQL 8 y una BD aislada terminada en _test con Version20260926000000 aplicada, incluidos ambos triggers. schema:create por sí solo no basta. La prueba comprueba nombre de BD y triggers antes de preparar fixtures. La cuenta de pruebas necesita permiso CREATE/DROP TRIGGER.

Ejecutar sin escrituras externas ni pruebas paralelas sobre la misma BD: las comparaciones de rollback abarcan tablas completas. No usar los seeds históricos de mayo. Se puede preparar una copia vacía del esquema actual de streaming con sus triggers y sin datos. Las migraciones históricas desde una BD vacía siguen pendientes de validación.

Desde la raíz del proyecto, con la BD de pruebas actualizada:

```bash
docker compose exec -T -e APP_ENV=test -e DATABASE_URL='mysql://root:root@mysql:3306/streaming_regionalization?serverVersion=8.0.32&charset=utf8mb4' php php bin/phpunit
```

Doctrine agrega _test (y TEST_TOKEN si está configurado). Sin TEST_TOKEN, comprobar que la conexión efectiva sea streaming_regionalization_test. No ejecutar la nueva prueba contra una copia anterior a la migración.

Para integridad solamente, añadir tests/Api/SeasonIntegrityTest.php; para la vista previa, tests/Api/SeasonDeletionPreviewTest.php.

## Resultado registrado

**13 pruebas y 389 verificaciones, sin fallos** en una BD temporal con esquema y triggers actuales, sin datos de desarrollo. La BD temporal se eliminó al terminar.

| Operación | HTTP comprobado |
|---|---:|
| Mismo nombre en distintas series | 200 |
| Slugs localizados, fallback y sufijo por colisión | 200 |
| Renombrar/mover conservando slug | 200 |
| Número, nombre o slug ocupado | 409 |
| Movimiento con conflicto de cascada MySQL 1761 | 409 |
| Slug explícito mayor de 255 caracteres | 400 |
| Fallo intencional del agregado en movimiento/borrado | 500 |
| Reintento tras retirar fallo | 200 |
| Consultar temporada eliminada | 404 |

Las verificaciones temporales anteriores de permisos generales, filtros y paginación conservan su carácter manual; no se afirma cobertura dedicada permanente para todos esos escenarios. La confirmación visual del frontend queda fuera de estas pruebas de API.
