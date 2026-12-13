# Validación de medios, progreso y Mercure

[Índice](../../README.md) · [Fuentes](../api/media.md) · [Progreso](../api/playback.md)

## Resultados y alcance

Validación realizada durante el cierre de los puntos 9 y 10 en octubre de 2026:

- Suite permanente: 20 pruebas y 630 aserciones, correctas.
- Contenedor Symfony: lint:container correcto.
- Esquema de streaming_test: mapping y BD sincronizados.
- Hub instalado: Mercure 0.23.2.
- Arnés temporal: 38 comprobaciones correctas después de corregir el propio arnés. Incluyó una variante Redis con conexión diferida.
- Tras aplicar lazy=true en el proyecto, tres comprobaciones específicas adicionales pasaron con los servicios configurados reales: arranque con Redis inaccesible, persistencia del reintento y entrega al recuperar la conexión.

Las 38 comprobaciones y las tres adicionales se ejecutaron mediante PHP temporal, no se añadieron a symfony/tests. Ejecutar PHPUnit no reproduce por sí solo toda esta cobertura. Convertir estos escenarios en regresiones permanentes sigue pendiente.

## Casos comprobados

- Dos sesiones activas, posición posterior menor aceptada y revisión incremental.
- Guardados en procesos concurrentes sin pérdida de revisiones.
- Reenvíos concurrentes aplicados una sola vez; secuencias antiguas sin escrituras.
- Preferencias preservadas, sustituidas o eliminadas; rechazo de pistas incompatibles.
- Sesiones ajenas ocultas, cierre de sesión y reenvío del último guardado.
- Duración, fuente sustituida, validación DTO/JSON y permisos HTTP.
- Fallo de inserción outbox que revierte posición, preferencias, revisión y secuencia.
- Un evento por actualización aplicada y rechazo de publicación dentro de transacción.
- Cookie de suscripción, canal propio, caducidad y ausencia de permiso para publicar.
- Conexión SSE real mediante Nginx y recepción del evento privado después de guardar.
- Otro usuario no recibe ese evento privado; JWT vencido y publicación con JWT de suscripción rechazados.
- Fallo de conexión a Mercure: evento pendiente, reintento y entrega posterior.
- Redis inaccesible: prueba inicial detectó conexión anticipada; lazy=true corrigió el arranque y permitió gestionar el fallo al enviar.
- Entrega recuperada a un stream Redis aislado.
- Reclamo outbox vencido permite reentregar conservando el identificador del evento.
- API devuelve el progreso vigente después de guardados durante una desconexión.
- Planificación duplicada reutiliza el trabajo; un reclamo activo impide apropiación duplicada.
- Publicación de un trabajo antiguo no activa una fuente anterior cuando existe un original nuevo.

## Método y límites

Las escrituras de prueba se limitaron a streaming_test, comprobando su nombre antes de insertar. Se usaron usuarios y contenido temporales, un trigger acotado para rollback y un stream Redis con nombre único; se limpiaron al terminar.

Los fallos de red se provocaron con un destino local que rechaza conexiones, sin detener Redis/Mercure de desarrollo. Esto comprueba manejo de indisponibilidad y recuperación, pero no equivale a probar pérdida de disco, corrupción, caída eléctrica ni todas las ventanas de entrega ambigua.

La prueba de reemplazo ejercitó coordinador/publicación con salidas de prueba; no volvió a transcodificar un video completo. La deduplicación visual por revision, renovación de cookie y recuperación automática del frontend aún no pueden validarse porque ese consumidor no está implementado.

## Repetir comprobaciones permanentes

Con streaming_test preparada y la configuración de entorno test apuntando a ella:

```bash
docker compose exec php php bin/console doctrine:query:sql "SELECT DATABASE()" --env=test
docker compose exec php php bin/phpunit
docker compose exec php php bin/console lint:container
docker compose exec php php bin/console doctrine:schema:validate --env=test
```

No cambiar la configuración de tests para apuntar a streaming. Ver también [pruebas de videos](videos.md).

## Datos de demostración en desarrollo

Se cargaron directamente en streaming, no mediante un seeder versionado:

| Serie | Traducción inglesa | Temporadas | Videos por temporada |
|---|---|---:|---:|
| Crónicas del horizonte (prueba) | Horizon Chronicles (demo) | 3 | 7 |
| Sabores del camino (prueba) | Flavors of the Journey (demo) | 2 | 3 |

Total: 27 videos y 8 etiquetas bilingües; títulos/descripciones/slugs en es/en y agregados de etiquetas reconstruidos. Series y temporadas publicadas. Las rutas de video son ejemplos bajo /demo/, sin archivos ni fuentes reproducibles. Los IDs son propios de esa BD y no son constantes del proyecto.

Estos registros no se incluyen al hacer commit ni push; su carga no sustituye un seeder reproducible.
