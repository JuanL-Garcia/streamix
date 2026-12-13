# Validación de instalación limpia de la beta

Fecha de comprobación · 24 de noviembre de 2026.

## Método y aislamiento

Se preparó una copia de los archivos versionados y de los archivos nuevos no ignorados del directorio de trabajo, incorporando los cambios pendientes de la beta. Esta comprobación corresponde a esa copia local; no certifica todavía una descarga de la rama remota main. No se copiaron credenciales locales, claves RSA, medios personales, vendor/ ni node_modules/.

Se siguió el manual principal usando sus plantillas y comandos. La configuración de Symfony se obtuvo del bloque de ejemplo del manual, sustituyendo los valores indicados por claves nuevas y un buzón SMTP local Mailpit. No se utilizaron credenciales SMTP reales ni se enviaron correos a proveedores externos.

La infraestructura procede del Compose principal, incluido el perfil media. Para ejecutarla en paralelo se quitaron los nombres fijos de contenedor y se utilizaron un proyecto Compose, red, volúmenes, carpeta de medios y puertos propios. El frontend de prueba usó un puerto y un destino de proxy distintos para apuntar exclusivamente al backend aislado. No se reiniciaron servicios de la instalación habitual.

## Instalación y configuración

| Comprobación | Resultado |
| --- | --- |
| Copia desde los archivos del proyecto sin dependencias ni configuración privada | Correcta. |
| Plantillas raíz y frontend, y ejemplo de configuración Symfony | Utilizables con los valores de la prueba. |
| Construcción de las imágenes PHP y Mercure | Correcta desde los Dockerfiles del proyecto. |
| Entorno PHP recién construido | PHP 8.3.37 con FFmpeg 8.1.3; requisitos Composer satisfechos. |
| Composer desde el archivo de bloqueo | 137 paquetes instalados sin actualizar versiones. |
| Frontend desde el archivo de bloqueo | npm ci con Node.js 24.21.0; 0 vulnerabilidades reportadas en esa ejecución. |
| Compilación del frontend | Correcta; conserva el aviso de fragmentos mayores de 500 kB. |
| Generación de claves RSA | Correcta con contraseña exclusiva de la prueba. |
| Scripts post-install de Composer | Correctos tras reintentar una descarga de jsDelivr que agotó el tiempo de espera. |
| Estructura de medios | media-init creó uploads, originals, work y playback y terminó con código 0. |
| Migraciones sobre base vacía | 21 migraciones aplicadas; 0 pendientes. |
| Doctrine | Mapeo válido y esquema sincronizado. |
| Repetición de migraciones | Sin cambios pendientes. |
| Seeder inicial | 18 etiquetas disponibles y superusuario verificado. |
| Repetición del seeder | Conservó el superusuario existente. |
| Transportes | media_probe, media_process y failed preparados. |
| Validación de configuración | Contenedor Symfony, YAML y metadatos Composer correctos. |
| Limpieza de medios | Barrido dry-run sin errores. |

La descarga de Composer y la preparación inicial se adelantaron con la imagen PHP disponible mientras terminaba la construcción nueva. Después se utilizaron la imagen nueva y sus workers para el recorrido multimedia, y se repitieron creación de una segunda base vacía, migraciones, validación y dos ejecuciones del seeder con esa imagen. Ambas bases pertenecían exclusivamente a la infraestructura temporal.

## Recorrido funcional

| Comprobación | Resultado |
| --- | --- |
| Acceso del superusuario inicial | Correcto con la cuenta creada por el seeder. |
| Cambio de contraseña inicial | Aplicado; acceso posterior con la contraseña nueva. |
| Cambio de correo del administrador | Mensaje al correo nuevo, verificación y acceso correctos. |
| Registro de un usuario normal | Correcto. |
| Reenvío de verificación | Correcto mediante contexto emitido tras validar credenciales. |
| SMTP y remitente configurado | Mailpit recibió los mensajes con el remitente de prueba. |
| Enlaces de verificación | Firmas válidas al abrirlos a través del proxy de la interfaz. |
| Series, temporada y episodio | Creados mediante la API real con traducciones en español e inglés. |
| Portadas de serie y temporada | Carga y descarga correctas. |
| Carga del video original | Multipart aceptado desde la API real. |
| Análisis y preparación | Video, extracción de audio y preparación de audio finalizados. |
| Miniatura | Generada y descargada correctamente. |
| Publicación | Serie sin publicar inaccesible al usuario; temporada sin publicar excluida del detalle; acceso al episodio tras publicar ambos. |
| Clasificación NC-17 | Oculta para el usuario sin preferencia; accesible al habilitarla; administración conserva acceso. |
| Entrega HLS | Manifiesto y segmento accesibles con sesión; acceso anónimo rechazado. |
| Subtítulo externo | Carga, procesamiento y entrega WebVTT correctos. |
| Login desde la interfaz | Correcto en Chromium con la cuenta de usuario. |
| Catálogo y detalle | Contenido, imágenes y episodio visibles desde la interfaz real. |
| Reproducción | Chromium decodificó el video HLS de 640 × 360 y avanzó la reproducción. |
| Pausa y desplazamiento | Se mantuvo pausado después de desplazarlo al segundo 9 y esperar el tiempo de la información superpuesta. |
| Progreso | El servidor guardó el segundo 9, sin marcar finalizado; apareció Continuar viendo al salir. |
| Diseño adaptable | Sin desbordamiento horizontal a 390 × 844, 1024 × 768 y 768 × 1024; capturas de teléfono y tablet revisadas. |
| Páginas informativas | Términos, privacidad, Acerca de y Esta versión cargaron correctamente. |
| Errores JavaScript | Ninguno detectado durante el recorrido del navegador. |
| Acceso desde Windows a WSL | HTTP 200 en la interfaz temporal mediante localhost. |

Se utilizó únicamente un video sintético de 24 segundos con imagen y audio generados por FFmpeg, una portada de color y un subtítulo de prueba. No se usaron series o películas personales.

## Incidencias y límites

- La primera ejecución de importmap:install agotó el tiempo de espera al descargar módulos desde jsDelivr. Repetir composer run-script post-install-cmd terminó correctamente. El manual incluye ahora el paso de recuperación.
- La compilación conserva el aviso conocido de fragmentos JavaScript mayores de 500 kB; no impidió la instalación ni la reproducción.
- Los tamaños de teléfono y tablet se comprobaron en Chromium. Esto no sustituye una prueba en Safari/iPadOS ni confirma su implementación de pantalla completa.
- Se comprobó el proxy mediante una dirección de loopback diferente de localhost y el acceso desde el anfitrión Windows. La conectividad desde otro dispositivo físico por Wi-Fi, el firewall y los reenvíos de WSL siguen requiriendo una prueba en la red del instalador.
- El correo se verificó con SMTP local. No se certificó la entrega mediante Gmail u otro proveedor externo.
- Se probó el directorio de trabajo con los cambios pendientes. La descarga pública, el contenido final de main y una etiqueta de publicación deben comprobarse después de integrar esos cambios.
- Esta prueba cubre instalación y funciones esenciales; no es una auditoría completa de seguridad ni de todos los formatos multimedia.

Los servicios, volúmenes, claves y archivos de aplicación temporales se retiran al terminar. El informe no incluye credenciales, tokens, enlaces de verificación firmados ni contenido de respaldos privados.

[Guía de instalación](../../README.md) · [Installation guide](../../README.en.md) · [Validación anterior](installation.md) · [Índice técnico](../architecture.md)
