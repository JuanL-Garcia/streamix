# Validación de instalación de Streamix

Fecha de comprobación · 11 de noviembre de 2026.

## Entorno y método

Se preparó una copia limpia de los archivos versionados del repositorio en el commit `2eb2c96`, incorporando los cambios de documentación y correo de esta tarea. La copia comenzó con `vendor/` y `node_modules/` pendientes de instalar, claves RSA pendientes de generar y volúmenes MySQL y Redis nuevos.

La infraestructura se obtuvo del Compose principal con el proyecto `streamix-install-audit`. Se adaptaron nombres de contenedor y puertos para ejecutar la prueba en paralelo. Se añadió Mailpit como receptor SMTP local. Las claves de la instalación se generaron para esta prueba.

La construcción del Dockerfile principal produjo PHP 8.3.36, Redis PHP 6.3.0 y FFmpeg. La descarga inicial de los 137 paquetes Composer se adelantó con la imagen PHP 8.3.35 disponible. Después se comprobaron los requisitos de todos los paquetes y la ejecución del backend sobre la imagen recién construida. La interfaz se instaló con `npm ci` usando Node.js 24.21.0.

La prueba usó `APP_ENV=dev` y `APP_DEBUG=0`. La carga de contenido y los cambios de cuenta pasaron por la API real. La reproducción se comprobó en Chromium mediante Playwright.

## Resultados

| Comprobación | Resultado |
| --- | --- |
| Construcción de las imágenes PHP y Mercure | Correcta. |
| Instalación de Composer y npm desde sus archivos de bloqueo | Correcta. |
| Generación de claves RSA y scripts de Composer | Correcta. |
| Creación automática de las cuatro carpetas de medios | Correcta, `media-init` finalizó con código 0. |
| Migraciones desde base vacía | 21 versiones aplicadas. |
| Validación de Doctrine | Mapeo correcto y esquema sincronizado. |
| Seeder inicial | 18 etiquetas con traducciones en español e inglés y administrador verificado con interfaz inglesa. |
| Segunda ejecución del seeder | Conservó el superusuario. |
| Preparación de los transportes | `media_probe`, `media_process` y `failed` disponibles. |
| Validación del contenedor Symfony y YAML | Correcta. |
| Compilación de React | Correcta. |
| Pruebas unitarias de autenticación y correo | 49 pruebas, 384 aserciones correctas sobre PHP 8.3.36. |
| Inspección de limpieza de medios | Barrido dry-run sin errores. |
| Registro, correo SMTP y reenvío | Correctos. |
| Remitente configurado | `Streamix beta <installer@streamix.test>` en los tres flujos de verificación. |
| Verificación mediante el proxy | Firma válida conservando la IP y el puerto públicos. |
| Series, temporadas y episodios | Creados mediante sus endpoints. |
| Portada | Carga y descarga HTTP correctas. |
| Video original | Carga multipart aceptada. |
| Análisis y preparación | Fuente lista y trabajos de video, extracción y audio finalizados correctamente. |
| Publicación y manifiesto HLS | Accesibles para el usuario verificado. |
| Reproducción en navegador | Video decodificado, pausa y desplazamiento correctos. |
| Progreso | Persistido después de salir del reproductor. |
| Cambio de correo | Nueva verificación y acceso con la dirección cambiada. |
| Cambio de contraseña | Acceso correcto con la contraseña nueva. |

Se utilizó un video sintético de 24 segundos, con imagen generada por FFmpeg y audio de prueba. La prueba recorrió Vite, Nginx, PHP-FPM, MySQL, Redis, los workers y el outbox.

## Correcciones incorporadas

- `MAILER_FROM` configura el remitente de registro, reenvío y cambio de correo desde `symfony/.env.local`. `EmailVerifier` lo aplica de forma centralizada.
- El proxy `/api` de Vite conserva el host y puerto mediante `changeOrigin: false`. Las URLs firmadas generadas desde la interfaz mantienen el origen usado por el navegador.
- La regresión del correo comprueba el remitente, destinatario, asunto, contexto e idioma. También valida la firma con una IP y puerto públicos y rechaza cambiar el host del enlace.
- El manual explica la configuración del remitente y el acceso a la verificación mediante el origen de la interfaz.

## Alcance y pendientes

El origen público de prueba fue `http://127.0.0.2:18573`. Esto comprueba una IP distinta de `localhost` y el recorrido del proxy con firma real. La conectividad a través del firewall, Wi-Fi y dispositivos físicos requiere comprobarse en la red del instalador.

Mailpit recibió los mensajes dentro del entorno aislado. La entrega por un proveedor externo depende de sus credenciales SMTP y de que autorice el remitente configurado.

Los archivos de instalación se prepararon desde el repositorio local. La autenticación de descarga de GitHub depende de los permisos de cada usuario mientras el repositorio siga privado.

La compilación informó de fragmentos JavaScript mayores de 500 kB. `npm audit` informó de 12 avisos en el árbol de dependencias, 10 moderados y 2 altos. Los paquetes con avisos altos fueron `undici` y `zod`, ambos transitivos. La revisión de dependencias queda pendiente.

El entorno temporal, sus contenedores, volúmenes y claves se retiran después de completar la comprobación.

[Guía de instalación](../../README.md) · [Índice técnico](../architecture.md)
