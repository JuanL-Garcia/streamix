**Elige tu idioma / Choose your language:** [Español](frontend.md) · [English](en/frontend.md)

# Base del frontend Streamix

[Volver al README](../README.md) · [Validación](testing/frontend.md) · [Contrato de autenticación](api/authentication.md)

Revisión de la beta: 12 de diciembre de 2026. Incluye catálogo, administración, reproductor y páginas informativas actuales.

## Tecnología y estructura

React 19, TypeScript 6, Vite 8, React Router 8 y Tailwind CSS 4. Vitest, jsdom y Testing Library se usan para pruebas, no como dependencias del producto en ejecución.

```text
frontend/
  packages/player/src/  Componentes y estilos reutilizables del reproductor
  src/
    app/                Proveedores y definición de rutas
    features/
      auth/             Acceso y verificación de correo
      admin/            Administración del catálogo y procesos
      home/             Catálogo y detalle de series
      account/          Preferencias y sesiones activas
      playback/         Página de reproducción y sincronización
      uploads/          Cola conservada durante la navegación
      info/             Acerca de, versión, términos y privacidad
    shared/             Clientes API, componentes, marcos y configuración pública
    i18n/               Mensajes y formatos tipados en español e inglés
    styles/             Estilos compartidos de movimiento
    main.tsx            Entrada de React
```

La página de resultado todavía está directamente en features/auth; su traslado a pages puede hacerse después actualizando imports. CatalogLayout y AdminLayout proporcionan los marcos del catálogo y de administración; AppLayout sigue siendo un marco compartido.

## Arranque en Ubuntu/WSL

Usar Node y npm de Ubuntu mediante nvm; no el npm bajo /mnt/c/Program Files. Versión utilizada en la validación: Node 24.21.0.

```bash
cd ~/streamix/frontend
source ~/.nvm/nvm.sh
nvm use default
npm ci
npm run dev
```

npm ci instala las versiones de package-lock.json. Vite usa http://localhost:5173 con strictPort: true. Si el puerto está ocupado, detener la otra instancia conocida con Ctrl+C antes de arrancar; no cambiarlo sin actualizar FRONTEND_URL en Symfony.

| Comando | Uso |
| --- | --- |
| npm run dev | Desarrollo |
| npm run lint | ESLint |
| npm run test | Vitest en modo interactivo |
| npm run test:run | Ejecutar la suite una vez |
| npm run build | TypeScript y compilación a dist |
| npm run test:e2e | Flujo completo aislado con Chromium, Symfony, MySQL y Mailpit |
| npm run preview | Vista previa local de dist; no servidor de producción |

build regenera dist y archivos de caché de compilación. No modifica el código fuente.

## Rutas y proveedores

AppProviders monta I18nProvider, BrowserRouter y AuthProvider. AppRoutes define:

| Ruta | Comportamiento actual |
| --- | --- |
| /login | Login conectado a Symfony; redirige al inicio correspondiente si existe sesión |
| /register | Registro; disponible para invitados |
| /verify-email/pending | Instrucciones para revisar el correo |
| /verify-email/unverified | Contexto temporal y confirmación explícita de reenvío |
| /verify-email | Resultado mediante result y locale |
| / | Inicio privado de usuario; administradores van a /admin |
| /admin | Inicio privado para ROLE_ADMIN y ROLE_SUPER_USER |
| /account | Cuenta, preferencias y sesiones activas |
| /series/:seriesId | Detalle, temporadas y episodios |
| /watch/:videoId | Reproductor a página completa |
| /admin/series | Listado administrativo de series |
| /admin/series/new | Creación de series |
| /admin/series/:seriesId/edit | Edición de serie, temporadas y episodios |
| /admin/tags | Administración de etiquetas |
| /about | Información pública de la plataforma |
| /release-notes | Funciones y pendientes de la versión |
| /terminos | Términos públicos en el idioma seleccionado |
| /privacidad | Privacidad y contacto de la instalación |
| Cualquier otra | Página no encontrada |

Las páginas usan Link y la pantalla de resultado useSearchParams. AuthProvider valida la sesión con /api/me, restaura al recargar, renueva tokens y gestiona logout. RequireAuth y RequireAdmin protegen la navegación sin sustituir permisos del backend. Ver [sesión y roles](frontend-session.md).

Los parámetros del resultado no conceden acceso. Symfony valida el enlace firmado y redirige; ver el contrato de autenticación.

## Conexión con Symfony

vite.config.ts configura proxies hacia http://localhost:

- /api: API Symfony.
- /uploads: portadas y miniaturas.
- /.well-known/mercure: hub mediante Nginx.

La base backend debe estar activa. Un GET sin token a /api/series produce 401, tanto directamente como pasando por Vite; esto confirma el transporte, no una sesión autenticada.

El proxy server de Vite solo funciona en desarrollo. npm run preview y el build no proporcionan automáticamente ese proxy. En producción, Nginx debe separar API, Mercure y rutas multimedia de la entrega estática del frontend, y entregar index.html para rutas SPA como /login o /verify-email. La configuración de producción todavía no se ha implementado ni validado.

FRONTEND_URL pertenece al backend; en desarrollo apunta a http://localhost:5173. No incluir secretos JWT, contraseñas ni claves de Mercure en variables VITE_ ni en archivos cliente.

## Cliente HTTP y adaptador de autenticación

httpClient limita destinos a rutas /api/ del mismo origen. Envía JSON, Accept-Language y Bearer opcional; preserva cookies del mismo origen; trata logout 204 sin parsear JSON. Expone ApiError con kind, status, code, fieldErrors y retryAfterSeconds.

Los errores HTTP conservan su estado aunque el servidor devuelva HTML. Los fallos de red se distinguen de 401; las cancelaciones mantienen su error original. No hay reintentos automáticos de mutaciones.

authApi define login, register, me, updatePreferences, refresh, logout y resendVerification. Comprueba estados y estructuras de respuesta. No almacena tokens, no navega ni autentica por sí mismo. El login utiliza el proveedor y el registro su adaptador. AuthProvider conecta restauración, renovación, logout y updateInterfaceLocale; las futuras APIs privadas deben usar privateRequest.

## Componentes, idiomas y efectos

AuthLayout comparte fondo estático, marca y tarjeta. AppLayout admite contenido, navegación y acciones, con enlace para saltar al contenido. FormField asocia etiqueta, ayuda y error; PasswordField conserva valor/name al alternar visibilidad; Button usa type=button por defecto y puede bloquearse durante carga.

La interfaz de autenticación y página no encontrada utilizan es/en con proveedor global, selector y mensajes mediante claves. La guía de [idiomas](i18n.md) describe prioridad, formatos, extensión e integración de cuenta. La [validación de idiomas](testing/i18n.md) conserva la evidencia histórica; el [informe bilingüe](testing/bilingual-access.md) documenta la cobertura integrada actual.

motion.css usa transiciones de color/borde de 140 ms y entrada con opacity/translateY de 200 ms. Respeta prefers-reduced-motion y data-effects=reduced. No se añadió una biblioteca de animación. Las sombras son estáticas; algunos estilos heredados todavía tienen brillo.

Tailwind 4 requiere navegadores modernos. Los tests y las vistas de escritorio no certifican compatibilidad, navegación con mando ni rendimiento en Smart TV. La adaptación futura necesita pruebas del navegador y hardware objetivo.

## Estado de aceptación

Las tarjetas 2–6 completaron base, idiomas, sesión, registro y verificación. La tarjeta 7 añade un recorrido real reproducible sin cuentas personales: [validación bilingüe](testing/bilingual-access.md), con Chromium, Symfony, MySQL y Mailpit aislados, capturas en cuatro tamaños y revisión por teclado. Vitest conserva 207 pruebas correctas y una integración personal optativa omitida; PHPUnit tiene 47 pruebas y 366 aserciones. Los comandos y límites se detallan en ese informe.

El foco entre páginas, páginas legales, catálogo/reproductor, producción y adaptación a Smart TV siguen fuera de este bloque. No se presenta la revisión básica de teclado como auditoría completa de accesibilidad.


## Dashboard administrativo

El inicio /admin incorpora layout responsivo, navegación móvil con diálogo nativo, menú de cuenta e idioma autenticado. Métricas, tareas y distribución están sin conectar; búsqueda y edición pendientes se muestran deshabilitadas. Ver [maquetación y pruebas](testing/admin-dashboard.md) para cobertura, reproducción y límites.


## Información de la plataforma y versión

El footer compartido conserva /about (Acerca de), el enlace al manual principal de GitHub, la leyenda © 2026 Streamix y el número de versión. Esta versión (/release-notes) se encuentra en los menús de perfil del catálogo y de administración, debajo de administrar cuenta y antes del selector de idioma. Ambas pantallas siguen disponibles también antes de iniciar sesión. Para usuarios autenticados, ambas pantallas conservan el encabezado y la navegación del catálogo o de administración según su rol.

La versión visible procede de frontend/package.json, mediante frontend/src/shared/config/release.ts. La beta inicial se identifica como 0.1.0-beta.1; al cambiarla, mantener sincronizado package-lock.json. No se muestra footer dentro del reproductor.

Las pantallas tienen contenido en español e inglés. Las funcionalidades disponibles y pendientes se presentan por separado; temas personalizados, recomendaciones y Mi lista siguen pendientes.

## Términos y privacidad

Las rutas públicas /terminos y /privacidad utilizan InfoLayout y recursos legal en español e inglés. El registro abre ambos documentos en otra pestaña para conservar el formulario; también están disponibles en el footer.

frontend/.env.example documenta VITE_INSTANCE_OPERATOR y VITE_INSTANCE_CONTACT_EMAIL. Estos valores son públicos y requieren reinicio de Vite o una compilación nueva. El texto describe los datos del funcionamiento estándar; cada administrador debe completar su identidad, contacto, proveedores y conservación. La aceptación de la casilla sigue siendo local al formulario; no se añadió almacenamiento de consentimiento en la API.
