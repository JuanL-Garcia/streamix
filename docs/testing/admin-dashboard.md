# Dashboard administrativo: maquetación y pruebas

Alcance: tarjeta «1. Maquetar el dashboard administrativo responsivo de Streamix».

## Implementación

AdminHomePage utiliza AdminLayout con menú lateral y un diálogo nativo para navegación móvil. La marca reutiliza StreamixMark; los recursos admin se integran con el proveedor de idiomas es/en existente. El menú de cuenta utiliza details/summary y conserva el guardado y reintento del idioma de AuthProvider. Logout conserva el flujo existente. RequireAuth y RequireAdmin siguen protegiendo /admin.

Se conservan los iconos SVG de hamburguesa y X incorporados por el usuario. Durante esta validación se añadieron aria-label traducibles a sus botones y aria-hidden a los SVG decorativos. No se cambió su presentación.

Las cuatro tarjetas son Usuarios totales, Series/películas totales, Temporadas registradas y Contenido total (videos). Muestran — con alternativa accesible mientras faltan datos. Tareas de procesamiento y distribución por clasificación de edad muestran estados vacíos; el círculo no representa porcentajes. Contenido más visto y Actividad reciente permanecen como Próximamente. Búsqueda, edición de cuenta y secciones aún no implementadas están deshabilitadas. No se agregan endpoints, conversiones, barras de progreso ni eventos.

## Cobertura permanente

### Componentes

frontend/src/features/admin/__tests__/AdminDashboard.test.tsx:

- Cuatro métricas con valores pendientes en español e inglés, sin barras porcentuales.
- Procesamiento/distribución vacíos y dos paneles Próximamente en ambos idiomas.
- Búsqueda etiquetada/deshabilitada con explicación asociada, secciones pendientes y enlace para saltar al contenido.
- Cuenta desplegable, edición pendiente, Escape y devolución del foco al summary.
- Desplazamiento por teclado dentro del desplegable y cierre al abandonarlo.
- Cambio de idioma y delegación del guardado, bloqueo durante guardado, error y reintento.
- Logout delegado y bloqueo durante cierre; aviso de sesión sólo en memoria.
- Ausencia de solicitudes privadas de métricas/tareas y de contenido privado durante estados anonymous/checking.

Las dependencias de sesión se proporcionan mediante un AuthContext de prueba. Estas pruebas no certifican llamadas reales al backend. La integración de sesión y permisos permanece cubierta por las pruebas existentes de rutas, preferencias y renovación.

### Navegador

frontend/e2e/admin-dashboard.spec.ts contiene ocho casos: es/en a320,390,768 y1366px. Utiliza Chromium real y API/sesión simuladas, exclusivamente para validar la presentación administrativa sin crear cuentas, cambiar roles ni consultar datos personales.

Comprueba ancho sin desbordamiento, cuatro tarjetas, búsqueda pendiente, diálogo móvil, nombres accesibles de botones SVG, apertura con Enter, foco inicial, recorrido de los controles con Tab/Shift+Tab, cierre con Escape/X/enlace/fondo y devolución de foco. También verifica el cierre del diálogo al cambiar a escritorio, menú fijo de escritorio, cuenta con teclado/Escape, selector y petición exclusiva de interfaceLocale, límites horizontales del desplegable, cierre al salir por Tab y logout al login. Rechaza solicitudes de API no previstas. Captura dashboard, menú móvil y cuenta por tamaño/idioma.

Los eventos y el foco del diálogo se prueban en el navegador; no se sustituye showModal/close con un mock en jsdom. El stub global de matchMedia sólo permite montar los componentes en la suite habitual y no simula el diseño responsivo.

## Reproducción

Desde frontend en Ubuntu/WSL con Node de nvm:

```bash
npm run test:run -- src/features/admin/__tests__/AdminDashboard.test.tsx
npm run lint
npm run test:run
npm run build
npm run test:e2e:typecheck
npm run test:e2e:browser -- admin-dashboard.spec.ts
```

Si Chromium no está instalado:

```bash
npx playwright install --with-deps chromium
```

Playwright administra un Vite independiente en localhost:15173 y no reutiliza procesos ajenos. La prueba administrativa no requiere iniciar Docker ni Symfony. Capturas/reporte se generan en frontend/test-results y frontend/playwright-report, excluidos de Git. El comando npm run test:e2e continúa disponible para ejecutar además el recorrido de autenticación con backend/SMTP aislados; ese recorrido tiene un alcance diferente.

## Evidencia y límites

El usuario reportó validación correcta a320,390,768 y1366px y funcionamiento de Escape. Aportó capturas de la vista móvil y del menú con hamburguesa/X. Esa evidencia se atribuye al usuario y no equivale a una prueba ejecutada por el agente.

Resultados ejecutados por el agente el 16/10/2026:

- 14 pruebas nuevas de componentes correctas.
- Suite Vitest completa: 221 correctas en 20 archivos, 1 integración personal optativa omitida.
- 8 pruebas Chromium correctas (18,2 segundos) en cuatro anchos y dos idiomas.
- Lint, build y tipos E2E correctos. Build: CSS 28,49 kB y JS 332,02 kB (gzip 6,88/101,57 kB).
- Revisión de capturas originales: menú móvil es a320px, dashboard de escritorio es a1366px y cuenta a768px. Sin problemas de distribución visibles en esas muestras; los anchos de las ocho combinaciones se comprobaron también por medidas DOM.

No se repitió en esta actividad la suite E2E histórica de 13 casos contra Symfony/MySQL/SMTP, ni PHPUnit: el cambio actual es de frontend y los ocho casos nuevos simulan explícitamente su API. El mock de navegador sólo intercepta rutas que comienzan por /api/, evitando capturar módulos TypeScript de Vite. El recorrido del diálogo no asume un salto circular inmediato desde el primer control: el navegador puede incluir sus propios controles fuera del documento al pulsar Shift+Tab. Las capturas automatizadas son evidencia de esta maquetación; no existe comparación automática con imágenes patrón. No se certifican dispositivos físicos, lectores de pantalla, Safari/Firefox, Smart TV ni cumplimiento WCAG completo. Los datos dinámicos y notificaciones de estado corresponden a tarjetas posteriores. No se crea commit ni se hace push en esta actividad.
