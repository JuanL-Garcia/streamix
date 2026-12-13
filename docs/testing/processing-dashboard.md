# Cola de procesamiento y notificaciones

Actualizado: 17 de octubre de 2026.

## Comportamiento

- El dashboard consulta `GET /api/admin/processing?locale=es&page=1&limit=20`.
- Acceso exclusivo a `ROLE_ADMIN` y `ROLE_SUPER_USER`; respuesta privada sin caché.
- Combina análisis de `video_source` y trabajos durables de `media_job`. Conserva los estados existentes, sin porcentajes estimados.
- Muestra tareas activas y resultados de las últimas 24 horas, primero las activas, con paginación. Incluye la fuente publicada y la última carga de cada video.
- Actualiza cada cinco segundos mientras el dashboard está visible. Suspende consultas con la pestaña oculta y vuelve a consultar al recuperarla. No modifica los workers ni las suscripciones Mercure de reproducción.
- Los cambios de estado detectados en la página visible generan un aviso. La primera consulta no genera avisos. El sondeo puede omitir estados intermedios que duren menos de cinco segundos.
- Los errores de consulta conservan la última lista disponible y permiten reintentar.

## Avisos de guardado

Los guardados completos de serie y temporada y la subida de un episodio muestran avisos flotantes, sustituyendo los recuadros de éxito dentro del formulario. Los errores permanecen junto al formulario para permitir su corrección.

- Escritorio desde 1280 px: esquina inferior derecha.
- Móvil y tablet: parte superior centrada, con márgenes laterales.
- Desaparición automática a los tres segundos; pausa al consultar con mouse o foco y cierre manual accesible.
- Máximo tres avisos simultáneos, textos en español e inglés y limpieza al cambiar de cuenta o cerrar sesión.
- El éxito se anuncia después de completar también la subida del póster, cuando corresponda.

## Pruebas conservadas

```bash
cd frontend
npm run lint
npm run test:run
npm run build
npx playwright test e2e/processing-notifications.spec.ts e2e/series-workspace.spec.ts e2e/series-editor.spec.ts
cd ..
docker compose exec php php bin/phpunit tests/Api/ProcessingQueueTest.php
```

Playwright comprueba actualización de estados, enlace al editor, posición y desaparición del aviso en 390, 768 y 1366 px y los guardados de serie, temporada y episodio. La prueba PHP usa MySQL de pruebas y verifica permisos, paginación, exclusión de resultados antiguos, trabajos sin contenido asociado y ausencia de rutas privadas.

## Estadísticas del resumen

Las cuatro tarjetas y la distribución por edad ya están conectadas. Consulta [Estadísticas reales del dashboard](dashboard-statistics.md) para alcance, actualización y pruebas.

## Reintento manual

Disponible para tareas de preparación fallidas compatibles. Consulta [contrato, límites y pruebas de reintento](processing-retry.md). La cola muestra idioma y codec de la pista. Los subtítulos DVD basados en imágenes requieren otro tratamiento; el reintento no realiza OCR.

## Progreso y resumen global

El dashboard ahora ofrece barras de avance por tarea, fechas y diagnóstico del worker, además de resumen de cumplimiento y conteos globales. Consulta [reglas de ventana temporal, conteo lógico y pruebas](processing-progress.md). El sondeo sigue siendo cada cinco segundos y no utiliza Mercure.
