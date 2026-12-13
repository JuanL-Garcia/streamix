**Elige tu idioma / Choose your language:** [Español](README.md) · [English](README.en.md)

# Streamix

Streamix convierte tu colección de series y películas en una plataforma de streaming para tu casa. Permite cargar archivos desde el navegador, organizarlos por temporadas y episodios, publicarlos y reproducirlos desde los dispositivos de tu red local. Cada usuario conserva su avance y sus preferencias.

Esta es la guía principal de instalación y configuración de la beta. La documentación interna está en el [índice técnico](docs/architecture.md) y el recorrido comprobado está en la [validación de instalación](docs/testing/installation-beta-2026-11-24.md).

## Contenido

- [Funciones actuales](#funciones-actuales)
- [Estado y compatibilidad de la beta](#estado-y-compatibilidad-de-la-beta)
- [Tecnologías y decisiones](#tecnologías-y-decisiones)
- [Infraestructura](#infraestructura)
- [Contenedores Docker](#contenedores-docker)
- [Instalación paso a paso](#instalación-paso-a-paso)
- [Acceso desde otros dispositivos](#acceso-desde-otros-dispositivos)
- [Uso diario y respaldo](#uso-diario-y-respaldo)
- [Solución de problemas](#solución-de-problemas)
- [Documentación técnica](#documentación-técnica)

## Funciones actuales

### Catálogo y reproducción

- Inicio con un banner de las tres series publicadas con cambios de publicación más recientes, **Continuar viendo** con flechas y navegación circular y un catálogo paginado debajo de los filtros.
- Búsqueda por título o descripción, filtros por etiquetas y edad, ordenamiento y navegación por géneros.
- Detalle de series con temporadas, episodios y descripciones en español e inglés.
- Reproductor HLS con controles propios, barra de avance interactiva, tiempos, volumen, audio y subtítulos.
- Episodio anterior y siguiente, vista previa y panel lateral de episodios por temporadas.
- Reproducción continua configurable, activada inicialmente, y cuenta regresiva del siguiente episodio.
- Saltar intro y omitir créditos cuando los tiempos están registrados.
- Controles que se ocultan por inactividad e información del contenido tras tres segundos en pausa.
- Pantalla completa y adaptaciones para escritorio, teléfonos y tablets según las capacidades del navegador.
- Progreso guardado y sincronizado entre dispositivos de la misma cuenta mediante eventos privados.

Una película se representa como una serie con una temporada y un episodio. La pestaña de recomendaciones, los temas personalizados y Mi lista están pendientes.

### Cuentas y administración

- Registro, login, verificación de correo, renovación y cierre de sesión.
- Roles `ROLE_USER`, `ROLE_ADMIN` y `ROLE_SUPER_USER`. El registro crea cuentas con rol de usuario.
- Administración de correo, contraseña, idioma de interfaz, audio, subtítulos y visibilidad de contenido adulto.
- Sesiones activas y cierre de sesiones en otros dispositivos.
- Interfaz en español e inglés. El volumen y la reproducción continua se conservan en el navegador.
- Contenido `NC-17` oculto en el catálogo de usuarios que no habiliten su visualización. Administración gestiona todas las clasificaciones.
- Dashboard con estadísticas y seguimiento de trabajos multimedia.
- Gestión de series, temporadas, episodios, traducciones, etiquetas, portadas y publicación.
- Cargas con progreso y cola en segundo plano dentro de la pestaña abierta.
- Análisis de archivos, detección y edición de pistas, y subtítulos externos.
- Preparación para HLS y generación de miniaturas con FFmpeg.
- Reintento de fallos elegibles, limpieza de trabajo finalizado y depuración de fallos elegibles con al menos 24 horas de antigüedad.

Cerrar o recargar la pestaña interrumpe las transferencias pendientes. Los originales y las salidas publicadas también ocupan espacio después de limpiar los temporales.

## Estado y compatibilidad de la beta

La versión 0.1.0-beta.1 es funcional para uso diario en red local según las pruebas reportadas por el propietario durante la semana anterior al 12 de diciembre de 2026: carga de contenido y reproducción en un Motorola Edge 30 Fusion, una PC Acer Nitro 5 y un iPad de sexta generación, además de duplicación de pantalla desde el teléfono hacia una Smart TV LG de 43 pulgadas. Este uso real complementa las pruebas automatizadas; no certifica todos los navegadores, formatos o dispositivos. Consulta el [registro y sus límites](docs/testing/real-world-beta.md).

El navegador integrado de la LG con webOS 4.x mostró una pantalla blanca y no se considera compatible con la configuración actual. La duplicación de pantalla utiliza el sistema del dispositivo y es distinta del navegador de la TV. AirPlay de video directo todavía no está integrado.

La interfaz continúa ejecutándose con Vite; servir el frontend compilado directamente desde Docker/Nginx sigue pendiente. Esta beta está pensada para una red local, no para exponer la configuración de desarrollo a Internet.

## Tecnologías y decisiones

Las versiones exactas están registradas en los archivos de bloqueo de Composer y npm.

| Tecnología | Uso y motivo |
| --- | --- |
| React 19 y TypeScript | Componentes para interfaz, administración y reproductor. El tipado ayuda a comprobar los contratos con la API. |
| React Router 8 | Navegación y rutas protegidas por sesión y rol. |
| Vite 8 | Sirve la interfaz local, genera la compilación y reúne API, imágenes y Mercure mediante proxies. |
| Tailwind CSS 4 y CSS propio | Estilos de las pantallas y controles personalizados del reproductor. |
| PHP 8.3 y Symfony 7.4 | API, autenticación, validación y coordinación de procesos desde Docker. |
| Doctrine ORM y Migrations | Persistencia y evolución del esquema para instalaciones nuevas y existentes. |
| MySQL 8 | Catálogo, cuentas, traducciones, progreso y registros durables de trabajos y eventos. |
| JWT y LexikJWTAuthenticationBundle | Autenticación de la API vinculada a las sesiones. |
| Symfony Mailer | Verificaciones mediante el servidor SMTP elegido por el instalador. |
| Symfony Messenger y Redis | Colas para ejecutar análisis y preparación fuera de las solicitudes web. |
| FFmpeg y ffprobe | Inspección, preparación de medios y miniaturas. Se incluyen en la imagen PHP. |
| HLS y hls.js | Reproducción por manifiestos y segmentos con selección de pistas en navegadores compatibles. |
| Mercure y SSE | Actualizaciones privadas del progreso sin consultar continuamente la API. |
| Nginx | Entrada HTTP del backend, imágenes y proxy de PHP-FPM y Mercure. |
| Docker Compose | Define servicios, red, volúmenes y montajes para reproducir el entorno. |
| PHPUnit, Vitest y Playwright | Verifican backend, componentes y recorridos del navegador. |

## Infraestructura

La interfaz se ejecuta **fuera de Docker** con Node.js. En este despliegue local se mantiene activo Vite en el servidor. Sus proxies permiten acceder a API, imágenes y Mercure desde el origen de la interfaz.

```mermaid
flowchart TB
    Browser["Navegador de PC, teléfono o tablet"]
    Vite["Host · React + Vite<br/>puerto 5173"]
    SMTP["Servidor SMTP configurado"]
    Media["Carpeta elegida · /var/media<br/>uploads · originals · work · playback"]
    Artwork["Proyecto · symfony/public/uploads<br/>posters · thumbnails"]
    MySQLVolume["Volumen mysql_data"]
    RedisVolume["Volumen redis_data"]

    subgraph Docker["Docker Compose"]
        Nginx["nginx · HTTP 80"]
        PHP["php · Symfony / PHP-FPM 9000"]
        MySQL[("mysql · catálogo, progreso,<br/>trabajos y outbox")]
        Redis[("redis · colas y avance de procesos")]
        Mercure["mercure · eventos privados"]
        Outbox["outbox-worker"]
        Probe["media-worker · ffprobe"]
        Process["media-process-worker · FFmpeg"]
        Maintenance["media-maintenance · limpieza"]
        Init["media-init · crea carpetas"]
        PMA["phpmyadmin · HTTP 8080"]
    end

    Browser --> Vite
    Vite -->|"API, imágenes y SSE"| Nginx
    Nginx -->|"API y medios autorizados"| PHP
    Nginx -->|"SSE"| Mercure
    Nginx --> Artwork
    PHP --> MySQL
    PHP --> Redis
    PHP --> SMTP
    PHP --> Media
    PHP --> Artwork
    Outbox -->|"consulta eventos confirmados"| MySQL
    Outbox -->|"trabajos"| Redis
    Outbox -->|"progreso"| Mercure
    Redis --> Probe
    Redis --> Process
    Probe --> MySQL
    Probe --> Media
    Process --> MySQL
    Process --> Redis
    Process --> Media
    Process --> Artwork
    Maintenance --> MySQL
    Maintenance --> Media
    Init --> Media
    PMA --> MySQL
    MySQL --- MySQLVolume
    Redis --- RedisVolume
```

Los servicios que se comunican entre sí usan `app-network`. `media-init` solo necesita el montaje de medios; no participa en la comunicación entre servicios.

MySQL conserva el estado durable. El outbox registra eventos dentro de las transacciones y `outbox-worker` los entrega después de confirmarlas. Los workers guardan sus resultados antes de publicar el contenido reproducible.

## Contenedores Docker

Usa los nombres de servicio de esta tabla en los comandos de Compose.

| Servicio | Responsabilidad | Activación |
| --- | --- | --- |
| `nginx` | Backend en puerto 80, API hacia PHP-FPM, imágenes y proxy Mercure. | Inicio normal. |
| `php` | Symfony mediante PHP-FPM y comandos de Composer, migraciones y mantenimiento. | Inicio normal. |
| `mysql` | Datos de catálogo, cuentas, reproducción y procesos en `mysql_data`. | Inicio normal. |
| `phpmyadmin` | Administración visual de MySQL en puerto 8080. | Inicio normal. |
| `mercure` | Eventos privados SSE. Expone también puerto 3000, aunque la interfaz usa el proxy. | Inicio normal. |
| `redis` | Colas de Messenger y avance temporal de procesos. Persiste en `redis_data`. | Inicio normal. |
| `media-init` | Crea cuatro carpetas de medios y comprueba permisos. Termina al completar su tarea. | Dependencia de PHP y servicios multimedia. |
| `media-worker` | Consume `media_probe` y analiza originales con ffprobe. | Perfil `media`. |
| `media-process-worker` | Consume `media_process` para preparar, convertir y retirar medios. | Perfil `media`. |
| `media-maintenance` | Limpia trabajo y fallos elegibles al arrancar y cada 24 horas. | Perfil `media`. |
| `outbox-worker` | Entrega eventos MySQL a Redis y Mercure con reintentos. | Inicio normal. |

`compose.regression.yaml` y `compose.auth-e2e.yaml` definen entornos de prueba separados.

## Instalación paso a paso

### 1. Preparar el equipo

Los comandos se ejecutan en Bash desde Linux o Ubuntu en WSL 2. En Windows, usa la terminal de Ubuntu y activa la integración de Docker Desktop con esa distribución y los contenedores Linux. Consulta la [instalación oficial de Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/).

Necesitas las siguientes herramientas.

- Git.
- Docker Engine con el plugin Compose, o Docker Desktop con Compose.
- Node.js **24.x** y npm dentro del entorno donde ejecutarás `frontend/`. Esa rama satisface los requisitos actuales de las dependencias. [Descarga oficial de Node.js](https://nodejs.org/en/download).
- OpenSSL para generar las claves.
- Un servidor o una cuenta SMTP para enviar verificaciones.

```bash
git --version
docker version
docker compose version
node --version
npm --version
openssl version
```

Reserva espacio para originales, salidas preparadas y trabajo temporal. Durante una conversión pueden coexistir varias representaciones del contenido. El tiempo depende del archivo, sus códecs y el equipo.

Los puertos `80`, `8080`, `3000` y `5173` deben estar disponibles. PHP, MySQL y Redis se comunican por la red interna de Docker.

### 2. Descargar Streamix

La rama principal de instalación es `main`.

```bash
git clone --branch main https://github.com/JuanL-Garcia/streamix.git
cd streamix
```

Mientras el repositorio sea privado, GitHub solicitará una cuenta autorizada. En WSL 2, guarda el código dentro de Linux, por ejemplo en `~/streamix`.

Los pasos siguientes parten de la raíz del repositorio, salvo cuando se indique entrar en `frontend/`.

### 3. Elegir la carpeta de almacenamiento

Crea la carpeta principal y copia la plantilla.

```bash
mkdir -p storage
cp .env.example .env
```

Edita el `.env` raíz y elige `MEDIA_STORAGE_PATH`.

```dotenv
MEDIA_STORAGE_PATH=./storage
```

Puedes usar una ruta absoluta de Linux como `/srv/streamix`, o un disco Windows disponible en WSL como `/mnt/d/streamix`. Crea primero la carpeta elegida. El montaje avisa si la ruta no existe.

Los contenedores usan el UID/GID `1000:1000`. La carpeta debe permitirle crear y modificar archivos. Si una carpeta recién creada necesita asignarse a ese usuario en Linux, sustituye la ruta del ejemplo por la elegida.

```bash
sudo chown 1000:1000 /srv/streamix
```

`media-init` crea la estructura interna al arrancar.

```text
carpeta-elegida/
├── uploads/     temporales de carga
├── originals/   fuentes originales y entradas conservadas
├── work/        trabajo temporal de análisis y preparación
└── playback/    salidas de reproducción preparadas
```

Las portadas y miniaturas se almacenan actualmente en `symfony/public/uploads/posters/` y `symfony/public/uploads/thumbnails/`. Inclúyelas en el respaldo junto con los medios y la base.

Cambiar `MEDIA_STORAGE_PATH` cambia el montaje. Trasladar una instalación existente requiere transferir sus archivos con los procesos detenidos.

### 4. Configurar Docker y generar claves

El `.env` raíz configura **Docker Compose**. Completa los tres parámetros de la plantilla, que incluye comentarios en español e inglés.

| Parámetro | Valor |
| --- | --- |
| `MEDIA_STORAGE_PATH` | Carpeta principal creada en el paso anterior. |
| `MERCURE_PUBLISHER_JWT_KEY` | Clave aleatoria para publicar eventos. |
| `MERCURE_SUBSCRIBER_JWT_SECRET` | Otra clave aleatoria para suscripciones privadas. |

Genera un valor nuevo con el siguiente comando cada vez que necesites una clave. Necesitarás cuatro valores distintos para las dos claves de Mercure, `APP_SECRET` y `JWT_PASSPHRASE`.

```bash
openssl rand -hex 32
```

### 5. Configurar Symfony

Crea `symfony/.env.local` con esta configuración y sustituye los valores marcados. Este archivo sobrescribe los valores base de `symfony/.env`.

```dotenv
APP_ENV=dev
APP_DEBUG=0
APP_SECRET=REEMPLAZAR_POR_UNA_CLAVE_ALEATORIA
APP_DEFAULT_LOCALE=es

DATABASE_URL="mysql://root:root@mysql:3306/streaming?serverVersion=8.0&charset=utf8mb4"

FRONTEND_URL=http://localhost:5173
APP_PUBLIC_URL=http://localhost:5173
DEFAULT_URI=http://localhost:5173

JWT_SECRET_KEY=%kernel.project_dir%/config/jwt/private.pem
JWT_PUBLIC_KEY=%kernel.project_dir%/config/jwt/public.pem
JWT_PASSPHRASE=REEMPLAZAR_POR_OTRA_CLAVE_ALEATORIA

MERCURE_URL=http://mercure/.well-known/mercure
MERCURE_PUBLIC_URL=http://localhost:5173/.well-known/mercure
MERCURE_JWT_SECRET=PEGAR_MERCURE_PUBLISHER_JWT_KEY
MERCURE_SUBSCRIBER_JWT_SECRET=PEGAR_MERCURE_SUBSCRIBER_JWT_SECRET

MESSENGER_TRANSPORT_DSN=doctrine://default?auto_setup=0
MEDIA_PROBE_DSN=redis://redis:6379/media_probe
MEDIA_PROCESS_DSN=redis://redis:6379/media_process
MESSENGER_CONSUMER_NAME=media-producer

MEDIA_UPLOADS_DIR=/var/media/uploads
MEDIA_ORIGINALS_DIR=/var/media/originals
MEDIA_WORK_DIR=/var/media/work
MEDIA_PLAYBACK_DIR=/var/media/playback
FFMPEG_BINARY=/usr/bin/ffmpeg
FFPROBE_BINARY=/usr/bin/ffprobe

MAILER_DSN="smtp://USUARIO_URL:CLAVE_URL@smtp.example.com:587?require_tls=true"
MAILER_FROM="Streamix <tu-correo@example.com>"
```

| Parámetro | Qué controla |
| --- | --- |
| `APP_SECRET` | Firma interna de Symfony, incluidos enlaces y contextos de verificación. |
| `APP_DEFAULT_LOCALE` | Idioma predeterminado. La interfaz admite español e inglés. |
| `DATABASE_URL` | Conexión a la base. `mysql` es el servicio de Docker. |
| `FRONTEND_URL` | Interfaz a la que vuelve el navegador después de verificar el correo. |
| `APP_PUBLIC_URL` | Dirección pública de portadas y miniaturas. |
| `DEFAULT_URI` | Base del backend al generar URLs desde comandos. |
| `JWT_SECRET_KEY`, `JWT_PUBLIC_KEY` | Rutas de las claves RSA generadas en el paso 7. |
| `JWT_PASSPHRASE` | Contraseña de la clave privada RSA. |
| `MERCURE_URL` | Dirección interna para publicar en el hub. |
| `MERCURE_PUBLIC_URL` | Dirección de suscripción accesible desde la interfaz. |
| `MERCURE_JWT_SECRET` | Coincide con `MERCURE_PUBLISHER_JWT_KEY` del `.env` raíz. |
| `MERCURE_SUBSCRIBER_JWT_SECRET` | Coincide con la clave de suscripción del `.env` raíz. |
| Variables `MEDIA_*_DIR` | Rutas internas. Conserva `/var/media/` al cambiar la carpeta del host. |
| `MEDIA_PROBE_DSN`, `MEDIA_PROCESS_DSN` | Colas Redis de análisis y preparación. Compose también las configura en los workers. |
| `MESSENGER_TRANSPORT_DSN` | Transporte Doctrine para las rutas de mensajes que lo requieran. |
| `MESSENGER_CONSUMER_NAME` | Identidad del consumidor. Compose asigna una distinta a cada worker. |
| `FFMPEG_BINARY`, `FFPROBE_BINARY` | Ejecutables incluidos en la imagen PHP. |
| `MAILER_DSN` | Servidor SMTP y credenciales para las verificaciones. |
| `MAILER_FROM` | Nombre y dirección remitente autorizada por tu proveedor. Se aplica a registro, reenvío y cambio de correo. |

Compose inicializa MySQL con base `streaming`, usuario `root` y contraseña `root`. Para personalizarlo en una instalación nueva, cambia coherentemente `MYSQL_ROOT_PASSWORD` en `docker-compose.yml`, `DATABASE_URL` y la configuración de phpMyAdmin. Las variables de inicialización de MySQL se aplican al crear su volumen.

El `.env` raíz, `symfony/.env.local` y las claves RSA están excluidos de Git.

#### Configurar el correo

Sustituye servidor, puerto, usuario y contraseña por los de tu proveedor. Codifica los caracteres reservados del usuario y la contraseña como componentes de URL. Por ejemplo, `@` se escribe `%40`. La cuenta SMTP envía los mensajes y el correo del superusuario identifica su cuenta de Streamix. [Configuración SMTP de Symfony](https://symfony.com/doc/7.4/mailer.html#transport-setup).

Gmail permite contraseñas de aplicación cuando la cuenta admite esa opción. Google exige verificación en dos pasos y algunas cuentas tienen restricciones. Quita los espacios separadores de la contraseña de aplicación antes de codificarla en el DSN. Consulta sus [instrucciones](https://support.google.com/accounts/answer/185833?hl=es) y los parámetros SMTP de tu proveedor.

Configura `MAILER_FROM` con el nombre y la dirección autorizada por tu proveedor. Por ejemplo, `MAILER_FROM="Streamix <tu-correo@gmail.com>"`. Este valor se usa en los correos de registro, reenvío y cambio de dirección. El transporte SMTP sigue configurándose con `MAILER_DSN`.

### 6. Instalar dependencias y preparar carpetas

Prepara las carpetas de escritura y construye las imágenes.

```bash
mkdir -p symfony/var symfony/config/jwt
mkdir -p symfony/public/uploads/posters symfony/public/uploads/thumbnails
mkdir -p symfony/public/bundles symfony/public/assets symfony/assets/vendor
docker compose config --quiet
docker compose build php media-init
```

Instala dependencias PHP como tu usuario Linux. `--no-deps` permite preparar el proyecto antes de arrancar servicios y `--no-scripts` pospone la inicialización de Symfony.

```bash
docker compose run --rm --no-deps \
  --user "$(id -u):$(id -g)" -e COMPOSER_HOME=/tmp/composer \
  php composer install --no-interaction --no-scripts
```

Da al usuario del contenedor acceso a las carpetas que modifica.

```bash
docker compose run --rm --no-deps --user root php \
  chown -R 1000:1000 var config/jwt public/uploads/posters public/uploads/thumbnails \
  public/bundles public/assets assets/vendor
```

Composer y PHP están incluidos en la imagen. La descarga de dependencias e imágenes necesita acceso a Internet. La primera construcción compila extensiones de PHP y puede tardar varios minutos.

### 7. Iniciar el backend y generar las claves de acceso

```bash
docker compose up -d mysql redis mercure
docker compose up -d php nginx
docker compose ps --all
```

`media-init` debe terminar con código `0` y los demás servicios iniciados deben permanecer activos. MySQL puede tardar en completar su primera inicialización. Revisa sus registros si todavía no acepta conexiones.

```bash
docker compose logs --tail=50 mysql
```

Genera las claves RSA y completa los scripts de instalación.

```bash
docker compose exec php php bin/console lexik:jwt:generate-keypair
docker compose exec php composer run-script post-install-cmd
```

Las claves quedan en `symfony/config/jwt/` y están ligadas a `JWT_PASSPHRASE`. Consérvalas para que la instalación siga validando sus tokens.

### 8. Crear el esquema desde cero

```bash
docker compose exec php php bin/console doctrine:migrations:migrate --no-interaction
docker compose exec php php bin/console doctrine:schema:validate
docker compose exec php php bin/console doctrine:migrations:status
```

El resultado debe indicar que el mapeo es correcto, el esquema está sincronizado y no quedan migraciones pendientes. Repetir `migrate` sobre un esquema actualizado conserva su estado.

El entorno operativo usa MySQL del `docker-compose.yml` raíz. Los archivos de receta `symfony/compose.yaml` y `symfony/compose.override.yaml` corresponden a otra configuración.

### 9. Crear etiquetas y el primer superusuario

```bash
docker compose exec php php bin/console app:seed:initial
```

| Campo | Valor inicial |
| --- | --- |
| Nombre | `Usuario` |
| Correo | `test@test.com` |
| Contraseña | `Super_User999` |
| Rol | `ROLE_SUPER_USER` |
| Verificación | Correo verificado |
| Interfaz | Inglés |

Puedes elegir las credenciales en la primera ejecución. La terminal solicitará la contraseña de forma oculta.

```bash
docker compose exec php php bin/console app:seed:initial \
  --email=admin@example.com --username=Administrador --ask-password
```

El comando carga 18 etiquetas en español e inglés. Si ya existe un superusuario, conserva su cuenta y sus credenciales. Consulta la [guía del seeder](symfony/seeders/README.md).

### 10. Activar las colas y los procesos multimedia

Prepara los transportes después de aplicar las migraciones.

```bash
docker compose exec php php bin/console messenger:setup-transports media_probe
docker compose exec php php bin/console messenger:setup-transports media_process
docker compose exec php php bin/console messenger:setup-transports failed
docker compose --profile media up -d --build
docker compose --profile media ps --all
```

El arranque incorpora `phpmyadmin`, `outbox-worker`, ambos workers multimedia y `media-maintenance`. Los archivos cargados podrán avanzar desde el análisis hasta la reproducción.

```bash
docker compose logs --tail=30 outbox-worker media-worker media-process-worker media-maintenance
```

### 11. Instalar e iniciar la interfaz

```bash
cd frontend
cp .env.example .env.local
npm ci
npm run dev
```

Antes de iniciar Vite, copia la plantilla pública del frontend y configura el nombre y correo de contacto de quien administra esta instalación.

En `frontend/.env.local`, define `VITE_INSTANCE_OPERATOR` y `VITE_INSTANCE_CONTACT_EMAIL`. Son datos públicos que se incluyen en la interfaz; nunca pongas contraseñas ni credenciales SMTP en estas variables. Vite debe reiniciarse y la compilación debe regenerarse cuando cambien.

Streamix está pensado para instalarse y usarse en una red local. Quien lo modifique o adapte para acceso por Internet es responsable de esos cambios y de su seguridad. No incorpora métricas, telemetría ni seguimiento externos, ni envía cuentas o historial a los desarrolladores. El único servicio externo necesario en esta configuración es el correo SMTP para verificar cuentas, sujeto a los términos y la política de privacidad del proveedor. Las portadas con URLs externas también generan conexiones desde el navegador a esos sitios; la administración debe informar de estos usos y de cualquier integración adicional.

Las pantallas `/terminos` y `/privacidad` incluyen textos base para una instalación autoalojada. Antes de ofrecer acceso, completa la identidad y el contacto, comunica los proveedores y plazos reales de conservación y adapta el aviso a la operación y las obligaciones aplicables. La casilla del registro se valida en la interfaz; actualmente no se guarda en el backend una aceptación legal versionada.

Abre **http://localhost:5173**. Mantén esa terminal abierta mientras uses la interfaz. Para ejecutar comandos Docker en otra terminal, vuelve a la raíz.

| Dirección local | Servicio |
| --- | --- |
| `http://localhost:5173` | Interfaz Streamix. |
| `http://localhost` | Backend Symfony y proxy del hub. |
| `http://localhost:8080` | phpMyAdmin. Servidor `mysql`, usuario `root` y contraseña inicial `root`. |
| `http://localhost:3000/.well-known/mercure` | Hub directo para diagnóstico. |

Vite reenvía `/api`, `/uploads` y `/.well-known/mercure` al backend. Esta instalación mantiene `APP_ENV=dev` con depuración desactivada y Vite como servidor de la interfaz.

### 12. Comprobar la primera instalación

1. Inicia sesión y abre **Administrar cuenta** desde el menú superior derecho.
2. Cambia la contraseña inicial. Cambiar el correo enviará una verificación a la dirección nueva y cerrará las sesiones.
3. Registra una cuenta de prueba con un correo que puedas recibir y comprueba la verificación y el inicio de sesión.
4. Desde administración, crea una serie con traducciones y portada, y agrega una temporada.
5. Sube un video pequeño y revisa su análisis, pistas y preparación en la lista de procesos.
6. Publica la serie y la temporada cuando el episodio esté listo.
7. Entra con la cuenta de usuario, localiza el contenido y abre el reproductor.
8. Reproduce, pausa, adelanta, cambia las pistas disponibles y comprueba que **Continuar viendo** conserva el avance.

Para cargar una película, usa una serie con una temporada y un episodio. La publicación y la preparación de medios determinan qué contenido puede reproducir el usuario.

## Acceso desde otros dispositivos

Usa la IP local del servidor, por ejemplo `192.168.1.50`. Vite ya escucha en `0.0.0.0`. Actualiza las direcciones públicas de `symfony/.env.local`.

```dotenv
FRONTEND_URL=http://192.168.1.50:5173
APP_PUBLIC_URL=http://192.168.1.50:5173
DEFAULT_URI=http://192.168.1.50:5173
MERCURE_PUBLIC_URL=http://192.168.1.50:5173/.well-known/mercure
```

Después de cambiar la configuración, reinicia los procesos cuando hayan terminado las transferencias y conversiones activas.

```bash
docker compose --profile media restart php outbox-worker media-worker media-process-worker media-maintenance
```

Abre **http://192.168.1.50:5173** desde un dispositivo de la misma red. El equipo debe permitir conexiones entrantes al puerto `5173`. Los enlaces generados desde la interfaz conservan su host y puerto públicos y se abren a través del mismo proxy.

En WSL 2, el acceso depende del modo de red y del firewall de Windows. Puede requerir una regla de entrada o reenvío de puertos hacia WSL. Las reglas deben apuntar a su IP interna actual y al puerto donde ejecutas Vite. Después de reiniciar WSL o suspender el equipo, comprueba tanto la IP de destino como que Windows siga escuchando en la dirección de la red local: una regla registrada no demuestra que el reenvío esté activo.

Comprueba también el registro y la verificación desde el dispositivo. El proxy de la API conserva el host y puerto originales con `changeOrigin: false`. Symfony firma y valida la dirección que recibe, de modo que un enlace generado desde `http://192.168.1.50:5173` vuelve a ese origen. Mantén esa dirección accesible al abrir el correo. `DEFAULT_URI` proporciona el origen público cuando el enlace se genera desde un comando.

## Uso diario y respaldo

Inicia los servicios desde la raíz después de reiniciar el equipo.

```bash
docker compose --profile media up -d
```

Inicia la interfaz en otra terminal.

```bash
cd frontend
npm run dev
```

Para detener la instalación, espera a que terminen las cargas y conversiones, detén Vite con `Ctrl+C` y ejecuta desde la raíz.

```bash
docker compose --profile media stop
```

Respalda conjuntamente MySQL, la carpeta de medios, portadas, miniaturas, configuración local y claves RSA. Conserva la configuración del despliegue para restaurar las mismas rutas y claves.

Los volúmenes `mysql_data` y `redis_data` pertenecen al proyecto Compose. `docker compose down --volumes` los elimina, incluida la base. Para una parada cotidiana usa `stop`.

La limpieza conserva originales y salidas publicadas. Los fallos elegibles se depuran en el primer barrido posterior a cumplir 24 horas, por lo que el plazo real puede ser mayor. Consulta las [reglas de retención](docs/operations/media.md#retención-automática-del-almacenamiento).

## Solución de problemas

| Síntoma | Qué revisar |
| --- | --- |
| Compose exige una variable | Completa el `.env` raíz y ejecuta `docker compose config --quiet`. |
| La ruta de medios no existe | Crea la carpeta de `MEDIA_STORAGE_PATH` antes de arrancar. |
| `media-init` termina con error | Revisa sus logs y permisos del UID `1000`. |
| PHP indica que faltan dependencias | Completa `composer install` antes de ejecutar `bin/console`. |
| MySQL rechaza la conexión | Espera su inicialización y comprueba `DATABASE_URL`. El volumen existente conserva sus credenciales previas. |
| Error en las claves JWT | Revisa permisos de `symfony/config/jwt/`, rutas y `JWT_PASSPHRASE`. |
| No se muestran imágenes | Comprueba `APP_PUBLIC_URL`, el proxy `/uploads` y los archivos de `symfony/public/uploads/`. |
| Preparación falla con un archivo dañado | FFmpeg detiene la conversión al detectar errores (`-xerror`). Repetir la misma entrada no repara fotogramas corruptos; revisa el original. |
| Video detenido en análisis o preparación | Activa el perfil `media` y revisa Redis y ambos workers. |
| No se sincroniza el progreso | Compara las claves de Mercure y revisa `outbox-worker` y `mercure`. |
| Falla la verificación por correo | Revisa SMTP, credenciales codificadas, remitente autorizado y host del enlace. |
| Falla una carga grande | PHP limita cada archivo a 20 GiB y Nginx admite 21 GiB por solicitud multipart. Revisa tiempos y espacio. |
| Composer falla en importmap:install | Revisa la conexión a cdn.jsdelivr.net y repite `docker compose exec php composer run-script post-install-cmd`; no es necesario borrar la base ni las dependencias. |
| Node informa incompatibilidad | Usa Node.js 24.x en el entorno donde instalaste las dependencias. |
| Contenedor o puerto ocupado | Revisa `docker ps` y puertos. Compose asigna nombres fijos a varios contenedores. |

Consulta el estado y los registros desde la raíz.

```bash
docker compose --profile media ps --all
docker compose logs --tail=80 php nginx
docker compose logs --tail=80 media-worker media-process-worker outbox-worker
docker compose logs --tail=80 mercure redis mysql
docker compose logs --tail=80 media-init media-maintenance
```

## Licencia

El código y la documentación de Streamix se distribuyen bajo la [licencia MIT](LICENSE), con copyright de 2026 de JuanL-Garcia. Permite usar, modificar y redistribuir el software, incluso comercialmente, conservando el aviso de copyright y el texto de permiso. Se proporciona sin garantías, conforme al texto de la licencia.

Las dependencias y los recursos de terceros conservan sus respectivas licencias. La licencia de Streamix no concede derechos sobre las películas, series, imágenes u otros contenidos que se carguen en una instalación.

## Documentación técnica

El [índice técnico](docs/architecture.md) reúne los contratos, el modelo de datos, la estructura del frontend y las pruebas.

- [Operación multimedia](docs/operations/media.md).
- [Fuentes y pistas](docs/api/media.md).
- [Progreso y sincronización](docs/api/playback.md).
- [Autenticación y verificación](docs/api/authentication.md).
- [Frontend](docs/frontend.md).
- [Migraciones y regresiones](symfony/docs/streaming-regressions.md).
