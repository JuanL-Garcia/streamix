# Estadísticas reales del dashboard

Actualizado: 18 de octubre de 2026.

## Conteos y alcance

`GET /api/admin/dashboard` requiere `ROLE_ADMIN` o `ROLE_SUPER_USER` y responde con `Cache-Control: private, no-store`.

```json
{
  "data": {
    "totals": { "users": 10, "titles": 4, "seasons": 7, "videos": 25 },
    "distribution": [
      { "ageRating": 0, "count": 1 },
      { "ageRating": 7, "count": 0 },
      { "ageRating": 13, "count": 3 },
      { "ageRating": 17, "count": 0 },
      { "ageRating": 18, "count": 0 }
    ]
  }
}
```

El ejemplo omite los metadatos habituales del sobre API.

- Usuarios: filas de `user`, de todos los roles y estados de verificación.
- Series / películas: filas de `series`. El modelo actual no distingue películas con un tipo independiente.
- Temporadas: filas de `season`.
- Contenido total: filas de `video`, sin multiplicar por fuentes, versiones, pistas ni trabajos de conversión.
- Distribución: títulos de `series` por clasificación de edad (G, PG, PG-13, R y NC-17). Si existen valores fuera del catálogo, se agrupan en Sin clasificación / Unrated. Los grupos suman el total de títulos.

Incluye registros publicados y no publicados. Los conteos y la agrupación se leen en una transacción. No requiere migración ni dependencias nuevas.

## Interfaz

Las cuatro tarjetas presentan cifras formateadas por idioma. El resumen se consulta al entrar, al volver a hacer visible la pestaña y al pulsar Actualizar resumen. No tiene el sondeo cada cinco segundos de la cola de procesamiento.

Durante la carga inicial se muestra un marcador sin inventar cifras. Cero se muestra como un valor válido. Los errores permiten reintentar; una actualización fallida conserva los últimos datos de esa cuenta y muestra un aviso. Cambiar de cuenta no expone sus cifras anteriores.

La gráfica usa SVG estático sin librerías ni animaciones pesadas y tiene leyenda con cantidades y porcentajes accesibles. El estado vacío solo aparece cuando la API confirma cero títulos. Los textos y formatos de cifras cambian entre español e inglés.

## Comprobaciones conservadas

```bash
cd frontend
npm run lint
npm run build
npm run test:run
npm run test:e2e:typecheck
npx playwright test e2e/dashboard-data.spec.ts e2e/processing-notifications.spec.ts
cd ..
docker compose exec php php bin/phpunit tests/Api/DashboardTest.php
docker compose exec php php bin/console lint:yaml config/routes.yaml
docker compose exec php php bin/console lint:container
```

La prueba de integración usa MySQL aislado (`_test`) y fixtures propios. Comprueba permisos, registros no publicados, varios originales por video sin duplicar conteos y suma por edades. Las pruebas frontend cubren cantidades reales, cero, carga, validación de respuesta, idiomas, fallos y reintento. Playwright comprueba 320, 768 y 1366 px, gráfica, actualización y conservación de cifras ante errores, además de las notificaciones de la cola.
