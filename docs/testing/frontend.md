Actualización de tarjeta 7 (16/10/2026): este informe conserva la evidencia histórica de la tarjeta 2. Para el frontend actual, sesión, idiomas, SMTP aislado y revisión visual/teclado, consultar [flujo de acceso bilingüe](bilingual-access.md).

# Validación de la base del frontend

[Volver al README](../../README.md) · [Guía del frontend](../frontend.md)

Fecha: 14 de octubre de 2026. Tarjeta: 2, «Crear la base del frontend con React y TypeScript».

## Comprobaciones ejecutadas

Se revisó el código y se ejecutó en Ubuntu/WSL:

```bash
source ~/.nvm/nvm.sh
nvm use default
cd ~/streaming-app/frontend
npm run lint
npm run test:run
npm run build
```

Resultados:
- ESLint: correcto.
- Vitest: 5 archivos, 40 pruebas correctas.
- TypeScript y Vite: compilación correcta.
- Build: 110 módulos; CSS 22.72 kB (gzip 5.76 kB), JS 278.05 kB (gzip 87.76 kB). Son tamaños de esta ejecución, no un presupuesto de rendimiento.

| Archivo de pruebas | Casos |
| --- | ---: |
| shared/api/httpClient.test.ts | 12 |
| features/auth/api/authApi.test.ts | 10 |
| shared/layouts/AppLayout.test.tsx | 2 |
| shared/components/formComponents.test.tsx | 7 |
| app/AppRoutes.test.tsx | 9 |

Las pruebas HTTP usan fetch simulado. No crean cuentas, no envían correos ni validan integración completa con Symfony.

## Navegador real y rutas

Se inició Vite localmente y se utilizó el navegador integrado de Codex, de escritorio. Se comprobó apertura directa y recarga con el mismo encabezado visible para:

- /login: Inicia sesión.
- /register: Crea tu cuenta.
- /verify-email/pending: Revisa tu correo.
- /verify-email?result=success&locale=es: resultado correcto en español.
- /verify-email?result=already_verified&locale=en: cuenta ya verificada en inglés.
- /no-existe: página no encontrada.
- /: redirección a /login.

El enlace Regístrate cambió a /register; atrás regresó a /login y adelante restauró /register. No se utilizó un enlace de correo real ni se verificó una cuenta con estas URLs.

Se observó presentación final de login en PC, registro en smartphone y resultado caducado en tablet. Las capturas tomadas durante la transición inicial pueden mostrar opacity intermedia; la revisión final de tablet confirmó tarjeta opaca y texto legible.

## Teclado y consola

En login:
- Tab desde el correo llevó al campo password.
- El contenedor del campo mostró anillo de foco.
- Tab desde password llevó al botón Mostrar contraseña.
- El botón mostró outline sólido.
- Enter cambió type a text sin enviar el formulario.

No se observaron mensajes error/warn en el registro de consola del tab durante esta revisión. Esto no equivale a una auditoría completa de accesibilidad. Falta gestión explícita de foco/título para todas las páginas y validación con lectores de pantalla.

## Transporte hacia Symfony

GET http://localhost/api/series y GET http://localhost:5173/api/series devolvieron 401 sin token. El proxy llega al backend. No se ejecutaron mutaciones ni se usaron credenciales reales.

## Presentación responsiva: incidencia corregida

En la revisión inicial se midió documentElement.scrollWidth contra clientWidth en login, registro, verificación pendiente y resultado caducado. La tabla y mediciones siguientes son evidencia histórica anterior a la corrección.

| Viewport CSS | Resultado |
| --- | --- |
| 320 × 640 | Desbordamiento horizontal en las cuatro pantallas |
| 390 × 844 | Login: pequeño desbordamiento; otras tres sin desbordamiento |
| 768 × 1024 | Las cuatro sin desbordamiento |
| 1366 × 768 | Las cuatro sin desbordamiento |

Mediciones reproducidas:
- Login 320: clientWidth 305, scrollWidth 378.
- Registro 320: clientWidth 305, scrollWidth 365.
- Pendiente y resultado 320: clientWidth 305, scrollWidth 320.
- Login 390: clientWidth 375, scrollWidth 378.

El navegador reservó 15 px para la barra vertical en los casos indicados. No son pruebas sobre teléfonos o tablets físicos.

### Diagnóstico inicial y corrección aplicada

Antes de la corrección, AuthLayout usaba grid con tamaño mínimo automático del contenido. En login, tres botones sociales de 96 px más dos gaps de 14 px suman 316 px; con el padding de tarjeta superan el espacio disponible en pantallas pequeñas. Se observó un wrapper de 362 px fuera del viewport de 320.

Además, body tenía min-width:320px, que superaba el ancho útil de 305 px cuando la barra vertical ocupaba espacio.

Ajustes propuestos y posteriormente incorporados por el usuario:
1. Añadir min-w-0 al wrapper y tarjeta de AuthLayout, y limitar la columna grid con minmax(0,1fr) (por ejemplo grid-cols-1).
2. Añadir min-w-0 donde formularios/campos puedan mantener un mínimo intrínseco.
3. Permitir que los botones sociales reduzcan su ancho o se envuelvan: flex-wrap, o flex:1/min-width:0/max-width:96px.
4. Revisar min-width del body para evitar imponer 320 px al área útil.
5. Repetir mediciones y capturas a 320, 390, 768 y 1366 px.

El usuario confirmó que las verificaciones posteriores a los ajustes fueron correctas. Se revisó el código y se constató min-w-0 y grid-cols-1 en layout/formularios, reducción de botones sociales y eliminación del mínimo fijo del body. La revisión responsiva posterior fue reportada por el usuario; el agente no repitió las mediciones de navegador en esta actualización ni dispone de cifras nuevas. La incidencia deja de ser un pendiente de cierre. No se modificó código de la aplicación al actualizar esta documentación.

## Límites y criterio de cierre

AppLayout se validó con tests de componentes; no existe todavía una ruta autenticada donde inspeccionarlo visualmente. Movimiento reducido se revisó en código, no se emuló automáticamente en navegador.

No se probó producción, HLS nativo, rendimiento en hardware modesto, Smart TV ni interacción con mando. Faltan internacionalización completa y sesión React, previstas en tarjetas posteriores.

La incidencia responsiva fue corregida y el usuario confirmó las verificaciones posteriores. Con la evidencia automática y de navegador registrada y esa confirmación, el criterio de aceptación de la base del frontend se considera cumplido dentro del alcance de la tarjeta 2. Los límites de producción, dispositivos físicos y autenticación real permanecen como seguimiento. No se modificó Trello.

Vite fue iniciado por el agente para la comprobación; las cuentas y la BD no se modificaron.
