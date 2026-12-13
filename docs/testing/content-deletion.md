# Eliminación administrativa de contenido

## Flujo
- Series: el botón de la lista consulta GET /api/series/{id}/deletion-preview?locale=... y muestra confirmationMessage de Symfony, que incluye seasonCount y videoCount.
- Temporadas: el botón de cada temporada consulta GET /api/seasons/{id}/deletion-preview?locale=... y muestra confirmationMessage, incluido el número de videos afectados.
- El contrato actual devuelve conteos y nombres del elemento principal; no enumera todos los elementos descendientes.
- Videos: confirmación sencilla en React, sin consulta de advertencia.
- Solo después de confirmar se envía DELETE /api/series/{id}, /api/seasons/{id} o /api/videos/{id}.
- La advertencia se vuelve a consultar al reabrir o cambiar de idioma. Una advertencia inválida o fallida bloquea la confirmación y permite reintentar.
- Cancelar no elimina nada. Durante DELETE se bloquean la confirmación repetida y el cierre.
- El error conserva el diálogo; el éxito genera una notificación y actualiza la lista. Eliminar la temporada seleccionada limpia su selección y deshabilita la subida de videos.
- Las advertencias se muestran como texto, sin insertar HTML del backend.

## Archivos
- contentDeletionApi.ts: operaciones y validación del contrato.
- DeleteContentButton.tsx: confirmación compartida con ContentModal.
- AdminSeriesPage.tsx y SeriesSeasonsPanel.tsx: acciones y actualización del contenido.
- messages/contentDeletion.ts y messages/admin.ts: español e inglés.
- __tests__/contentDeletion.test.tsx: 11 pruebas de advertencia, errores, cancelar, eliminar, idioma e identidad de respuesta.
- e2e/content-deletion.spec.ts: tres casos de navegador de series, temporadas y videos con API simulada.

## Alcance
No se cambiaron Symfony, su contrato ni la política de conservación de archivos. La eliminación utiliza la retirada y limpieza asíncrona existente del backend: la notificación de éxito confirma la eliminación del contenido, no que el worker haya terminado la limpieza física.
Las pruebas no eliminan contenido real de MySQL ni archivos de videos del usuario.

## Comprobaciones
Lint, build y TypeScript de e2e correctos. Once pruebas del nuevo componente/API correctas y ocho casos de navegador correctos (tres nuevos y cinco existentes del espacio de trabajo de series).

Suite completa: 352 pruebas correctas y 1 integración opcional omitida con --maxWorkers=2. La ejecución inicial simultánea con Playwright presentó fallos por tiempo; la repetición con concurrencia limitada pasó sin modificar pruebas existentes ni ampliar sus límites.
