# Pruebas de Videos

[Contrato API](../api/videos.md) · [Índice](../../README.md)

## Cobertura permanente

| Archivo | Cobertura |
|---|---|
| symfony/tests/Api/VideosControllerTest.php | Cuatro pruebas funcionales de lectura/permisos, slugs/conflictos, numeración/filepath y movimiento/borrado/rollback |
| symfony/tests/Service/VideoTranslationServiceTest.php | Tres pruebas unitarias de formato/fallback, colisiones/longitud y estabilidad |

VideosControllerTest comprueba:

- Anónimo: 401 en listado, detalles y escrituras; usuario normal: 403 al escribir.
- Visibilidad de temporada y serie por ID y UUID; administrador y superusuario ven contenido no publicado.
- UUID v4, mayúsculas, localización, identificadores desconocidos y formato inválido.
- Filtro por temporada, orden, páginas vacías y parámetros inválidos.
- Slugs exactos y almacenados en MySQL, fallback, título localizado, en-gb, sufijo UUID y límite de longitud.
- Estabilidad al renombrar, renumerar o mover; traducción nueva con ubicación actual; slug explícito.
- Conflictos 409 de slug y episodio con mensajes es/en y ausencia de escrituras parciales.
- Números repetidos permitidos en temporadas distintas, actualización de la propia combinación y movimiento con renumeración.
- filepath vacío, espacios, tabulaciones/saltos, longitud excesiva, omitido y null; PATCH conserva la ruta con null/omisión.
- Reconstrucción de etiquetas al mover entre series y ausencia de reconstrucción dentro de la misma serie.
- Conservación de traducciones, pistas, progreso, preferencias y relaciones durante movimiento.
- Borrado de dependencias y conservación de etiquetas, serie, temporadas y videos ajenos.
- Fallo controlado en reconstrucción, restauración de 13 tablas y recuperación después de retirar el fallo.

El fallo usa un trigger BEFORE INSERT sobre series_tag_aggregated limitado a la serie del test. El trigger se retira en tearDown, incluso tras un fallo. La limpieza usa DBAL para funcionar cuando Doctrine cierra el EntityManager. Se eliminan únicamente los fixtures registrados por esta clase. Los listados se filtran por temporadas propias para no depender de datos de otras clases.

## Requisitos y ejecución

Usar una BD MySQL 8 aislada cuyo nombre termine en _test, con el esquema y triggers actuales. Requiere Version20260926000000, Version20260928000000 y Version20260928000001. La clase verifica el sufijo y ambos índices de Video antes de crear fixtures. La cuenta necesita permisos para CREATE/DROP TRIGGER.

No ejecutar con escrituras externas ni en paralelo sobre la misma BD: las comparaciones de rollback abarcan tablas completas. schema:create no instala los triggers de temporadas. No usar los seeds históricos de mayo. El [inicializador de regresión](../../symfony/docs/streaming-regressions.md#preparación-recomendada-proyecto-compose-independiente) aplica el historial completo sobre MySQL 8 vacío.

Desde la raíz, con la BD de pruebas ya preparada:

```bash
docker compose exec -T -e APP_ENV=test -e DATABASE_URL='mysql://root:root@mysql:3306/streaming_regionalization?serverVersion=8.0.32&charset=utf8mb4' php php bin/phpunit tests/Api/VideosControllerTest.php
```

Doctrine añade _test al nombre configurado. Confirmar la conexión efectiva a streaming_regionalization_test y dejar TEST_TOKEN vacío para este comando. No apuntar una BD de desarrollo con nombre terminado en _test.

Pruebas unitarias, sin BD:

```bash
docker compose exec -T php php bin/phpunit tests/Service/VideoTranslationServiceTest.php
```

Para la suite completa, usar el comando con BD aislada y omitir el argumento tests/Api/VideosControllerTest.php.

## Resultado registrado

29 de septiembre de 2026: **20 pruebas y 630 verificaciones, sin errores, fallos ni avisos** en la suite completa. Se copió solo el esquema actual de streaming, incluidas las claves foráneas y triggers, a una BD temporal vacía. Esa BD se eliminó al finalizar y no se modificaron datos de desarrollo.

El aviso anterior de PHPUnit se resolvió usando createStub() en la prueba que no verifica interacciones del repositorio. Las pruebas que comprueban el número de consultas siguen usando mocks.

La validación manual del usuario confirmó crear serie → temporada → video y consultar listados/detalles de los tres módulos. Este registro manual complementa la cobertura automatizada.

## Límites

No se simulan solicitudes simultáneas, transferencia/reproducción real de archivos ni eliminación física. No se prueban exhaustivamente valores extremos combinados de paginación. Las pruebas funcionales requieren el esquema migrado; no sustituyen pruebas de migración desde bases históricas. La ruta pública sigue siendo autenticada.

## Validación posterior de medios y progreso

La suite permanente volvió a pasar con 20 pruebas y 630 aserciones durante el cierre del backend de progreso/Mercure. La cobertura temporal adicional, incluida concurrencia y fallos de conexión, se registra en [validación de medios y progreso](media-playback.md); no está incluida automáticamente en esta suite.
