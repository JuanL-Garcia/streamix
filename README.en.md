**Choose your language / Elige tu idioma:** [English](README.en.md) · [Español](README.md)

# Streamix

Streamix turns your collection of shows and movies into a streaming platform for your home. Upload files from your browser, organize them into seasons and episodes, publish them, and play them on devices on your local network. Each user keeps their own progress and preferences.

This is the main installation and configuration guide for the beta. Internal documentation is available in the [technical index](docs/en/architecture.md). The [installation validation record](docs/testing/installation-beta-2026-11-24.md) is preserved in Spanish.

## Contents

- [Current features](#current-features)
- [Beta status and compatibility](#beta-status-and-compatibility)
- [Technologies and decisions](#technologies-and-decisions)
- [Infrastructure](#infrastructure)
- [Docker containers](#docker-containers)
- [Step-by-step installation](#step-by-step-installation)
- [Access from other devices](#access-from-other-devices)
- [Daily use and backups](#daily-use-and-backups)
- [Troubleshooting](#troubleshooting)
- [Technical documentation](#technical-documentation)

## Current features

### Catalog and playback

- Home page with a banner featuring the three published shows with the most recent publication changes, **Continue watching** with arrows and circular navigation, and a paginated catalog below the filters.
- Search by title or description, filter by tags and age rating, sort results, and browse genres.
- Show details with seasons, episodes, and descriptions in Spanish and English.
- HLS player with custom controls, interactive seeking, time displays, volume, audio, and subtitles.
- Previous and next episodes, next-episode preview, and a side panel organized by season.
- Configurable continuous playback, enabled by default, and a next-episode countdown.
- Skip intro and credits when their time ranges have been recorded.
- Controls that hide after inactivity and content information after three seconds on pause.
- Fullscreen and layouts for desktops, phones, and tablets, subject to browser capabilities.
- Saved progress synchronized across devices on the same account through private events.

A movie is represented as a show with one season and one episode. Recommendations, custom themes, and My list are planned features.

### Accounts and administration

- Registration, login, email verification, session renewal, and sign-out.
- `ROLE_USER`, `ROLE_ADMIN`, and `ROLE_SUPER_USER` roles. Registration creates regular user accounts.
- Management of email, password, interface language, audio, subtitles, and adult-content visibility.
- Active sessions and sign-out on other devices.
- Spanish and English interface. Volume and continuous-playback preferences remain in the browser.
- `NC-17` content hidden from the personal catalog unless the user enables it. Administration manages all age ratings.
- Dashboard with statistics and media-job monitoring.
- Management of shows, seasons, episodes, translations, tags, artwork, and publication.
- Upload progress and a background queue within the open browser tab.
- File analysis, track detection and editing, and external subtitles.
- HLS preparation and thumbnail generation with FFmpeg.
- Retrying eligible failures, cleaning completed working files, and removing eligible failed jobs at least 24 hours old.

Closing or reloading the tab interrupts pending transfers. Originals and published outputs continue to consume storage after temporary-file cleanup.

## Beta status and compatibility

Version 0.1.0-beta.1 is functional for daily local-network use according to the owner's report for the week preceding December 12, 2026: content uploads and playback on a Motorola Edge 30 Fusion, an Acer Nitro 5 PC, and a sixth-generation iPad, plus phone screen mirroring to a 43-inch LG Smart TV. This real-world use complements automated tests; it does not certify every browser, media format, or device. See the [record and its limitations (Spanish)](docs/testing/real-world-beta.md).

The LG built-in browser on webOS 4.x displayed a blank screen and is not considered compatible with the current configuration. Screen mirroring uses the device operating system and is different from running the TV browser. Direct AirPlay video playback is not yet integrated.

The interface still runs through Vite; serving the compiled frontend directly from Docker/Nginx remains pending. This beta is intended for a local network, not for exposing the development configuration to the Internet.

## Technologies and decisions

Exact versions are recorded in the Composer and npm lockfiles.

| Technology | Purpose and reason |
| --- | --- |
| React 19 and TypeScript | Interface, administration, and player components. Static types help check API contracts. |
| React Router 8 | Navigation and routes protected by session and role. |
| Vite 8 | Serves the local interface, builds it, and brings the API, images, and Mercure together through proxies. |
| Tailwind CSS 4 and custom CSS | Screen layouts and custom player controls. |
| PHP 8.3 and Symfony 7.4 | API, authentication, validation, and process coordination in Docker. |
| Doctrine ORM and Migrations | Persistence and schema evolution for new and existing installations. |
| MySQL 8 | Catalog, accounts, translations, progress, and durable job and event records. |
| JWT and LexikJWTAuthenticationBundle | API authentication associated with user sessions. |
| Symfony Mailer | Verification messages through the SMTP server chosen by the installer. |
| Preparation fails on damaged input | FFmpeg stops conversion on errors (`-xerror`). Retrying the same input does not repair corrupt frames; check the original. |
| Symfony Messenger and Redis | Queues for analysis and preparation outside web requests. |
| FFmpeg and ffprobe | Media inspection, preparation, and thumbnails. Included in the PHP image. |
| HLS and hls.js | Manifest and segment playback with track selection in supported browsers. |
| Mercure and SSE | Private progress updates without continuous API polling. |
| Nginx | HTTP entry point for the backend and images, with PHP-FPM and Mercure proxies. |
| Docker Compose | Defines services, networking, volumes, and mounts for a reproducible environment. |
| PHPUnit, Vitest, and Playwright | Backend, component, and browser-workflow verification. |

## Infrastructure

The frontend runs **outside Docker** with Node.js. This local deployment keeps Vite running on the server. Its proxies expose the API, artwork, and Mercure through the frontend origin.

```mermaid
flowchart TB
    Browser["Desktop, phone, or tablet browser"]
    Vite["Host · React + Vite<br/>port 5173"]
    SMTP["Configured SMTP server"]
    Media["Selected folder · /var/media<br/>uploads · originals · work · playback"]
    Artwork["Project · symfony/public/uploads<br/>posters · thumbnails"]
    MySQLVolume["mysql_data volume"]
    RedisVolume["redis_data volume"]

    subgraph Docker["Docker Compose"]
        Nginx["nginx · HTTP 80"]
        PHP["php · Symfony / PHP-FPM 9000"]
        MySQL[("mysql · catalog, progress,<br/>jobs and outbox")]
        Redis[("redis · queues and processing progress")]
        Mercure["mercure · private events"]
        Outbox["outbox-worker"]
        Probe["media-worker · ffprobe"]
        Process["media-process-worker · FFmpeg"]
        Maintenance["media-maintenance · cleanup"]
        Init["media-init · folder initialization"]
        PMA["phpmyadmin · HTTP 8080"]
    end

    Browser --> Vite
    Vite -->|"API, artwork, and SSE"| Nginx
    Nginx -->|"API and authorized media"| PHP
    Nginx -->|"SSE"| Mercure
    Nginx --> Artwork
    PHP --> MySQL
    PHP --> Redis
    PHP --> SMTP
    PHP --> Media
    PHP --> Artwork
    Outbox -->|"reads committed events"| MySQL
    Outbox -->|"jobs"| Redis
    Outbox -->|"progress"| Mercure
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

Services that communicate with one another use `app-network`. `media-init` only needs the media mount and does not participate in inter-service communication.

MySQL holds durable state. The outbox records events inside transactions, and `outbox-worker` delivers them after commit. Workers save their results before publishing playable content.

## Docker containers

Use the service names in this table in Compose commands.

| Service | Responsibility | Activation |
| --- | --- | --- |
| `nginx` | Backend on port 80, API routing to PHP-FPM, images, and Mercure proxy. | Normal startup. |
| `php` | Symfony through PHP-FPM, plus Composer, migration, and maintenance commands. | Normal startup. |
| `mysql` | Catalog, account, playback, and processing data in `mysql_data`. | Normal startup. |
| `phpmyadmin` | Visual MySQL administration on port 8080. | Normal startup. |
| `mercure` | Private SSE events. Also exposes port 3000, although the frontend uses the proxy. | Normal startup. |
| `redis` | Messenger queues and temporary processing progress. Persists in `redis_data`. | Normal startup. |
| `media-init` | Creates the four media folders and checks permissions. Exits after completing its task. | Dependency of PHP and media services. |
| `media-worker` | Consumes `media_probe` and analyzes originals with ffprobe. | `media` profile. |
| `media-process-worker` | Consumes `media_process` to prepare, convert, and retire media. | `media` profile. |
| `media-maintenance` | Cleans eligible working files and failures at startup and every 24 hours. | `media` profile. |
| `outbox-worker` | Delivers MySQL events to Redis and Mercure with retries. | Normal startup. |

`compose.regression.yaml` and `compose.auth-e2e.yaml` define separate test environments.

## Step-by-step installation

### 1. Prepare your machine

Run the commands in Bash on Linux or Ubuntu under WSL 2. On Windows, use the Ubuntu terminal, enable Docker Desktop integration with that distribution, and use Linux containers. See the [official Docker Desktop installation guide](https://docs.docker.com/desktop/setup/install/windows-install/).

You need:

- Git.
- Docker Engine with the Compose plugin, or Docker Desktop with Compose.
- Node.js **24.x** and npm in the environment where you run `frontend/`. This release line meets the current dependency requirements. [Official Node.js downloads](https://nodejs.org/en/download).
- OpenSSL to generate secrets.
- An SMTP server or account for verification messages.

```bash
git --version
docker version
docker compose version
node --version
npm --version
openssl version
```

Allow enough space for originals, prepared outputs, and temporary working files. Several representations of a file may coexist during conversion. Processing time depends on the file, codecs, and hardware.

Ports `80`, `8080`, `3000`, and `5173` must be available. PHP, MySQL, and Redis communicate through Docker's internal network.

### 2. Download Streamix

The main installation branch is `main`.

```bash
git clone --branch main https://github.com/JuanL-Garcia/streamix.git
cd streamix
```

While the repository is private, GitHub requires an authorized account. Under WSL 2, keep the source inside Linux, for example in `~/streamix`.

The following steps start at the repository root unless they explicitly enter `frontend/`.

### 3. Choose the storage folder

Create the main folder and copy the template.

```bash
mkdir -p storage
cp .env.example .env
```

Edit the root `.env` and choose `MEDIA_STORAGE_PATH`.

```dotenv
MEDIA_STORAGE_PATH=./storage
```

You can use an absolute Linux path such as `/srv/streamix` or a Windows drive available in WSL such as `/mnt/d/streamix`. Create the selected folder first. The mount reports an error if the path does not exist.

Containers use UID/GID `1000:1000`. The folder must allow that identity to create and modify files. If a newly created Linux folder needs ownership assigned to that user, replace the example path below with your chosen path.

```bash
sudo chown 1000:1000 /srv/streamix
```

`media-init` creates the internal structure at startup.

```text
selected-folder/
├── uploads/     temporary uploads
├── originals/   original sources and retained inputs
├── work/        temporary analysis and preparation work
└── playback/    prepared playback outputs
```

Posters and thumbnails currently live in `symfony/public/uploads/posters/` and `symfony/public/uploads/thumbnails/`. Back them up together with the media and database.

Changing `MEDIA_STORAGE_PATH` changes the mount. Moving an existing installation requires transferring its files while its processes are stopped.

### 4. Configure Docker and generate secrets

The root `.env` configures **Docker Compose**. Fill in the three template settings, which have Spanish and English comments.

| Setting | Value |
| --- | --- |
| `MEDIA_STORAGE_PATH` | Main folder created in the previous step. |
| `MERCURE_PUBLISHER_JWT_KEY` | Random key for publishing events. |
| `MERCURE_SUBSCRIBER_JWT_SECRET` | A different random key for private subscriptions. |

Generate a fresh value with this command each time you need a secret. You need four distinct values: the two Mercure keys, `APP_SECRET`, and `JWT_PASSPHRASE`.

```bash
openssl rand -hex 32
```

### 5. Configure Symfony

Create `symfony/.env.local` with the following configuration and replace the marked values. This file overrides the base values in `symfony/.env`.

```dotenv
APP_ENV=dev
APP_DEBUG=0
APP_SECRET=REPLACE_WITH_A_RANDOM_SECRET
APP_DEFAULT_LOCALE=es

DATABASE_URL="mysql://root:root@mysql:3306/streaming?serverVersion=8.0&charset=utf8mb4"

FRONTEND_URL=http://localhost:5173
APP_PUBLIC_URL=http://localhost:5173
DEFAULT_URI=http://localhost:5173

JWT_SECRET_KEY=%kernel.project_dir%/config/jwt/private.pem
JWT_PUBLIC_KEY=%kernel.project_dir%/config/jwt/public.pem
JWT_PASSPHRASE=REPLACE_WITH_ANOTHER_RANDOM_SECRET

MERCURE_URL=http://mercure/.well-known/mercure
MERCURE_PUBLIC_URL=http://localhost:5173/.well-known/mercure
MERCURE_JWT_SECRET=PASTE_MERCURE_PUBLISHER_JWT_KEY
MERCURE_SUBSCRIBER_JWT_SECRET=PASTE_MERCURE_SUBSCRIBER_JWT_SECRET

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

MAILER_DSN="smtp://URL_ENCODED_USER:URL_ENCODED_PASSWORD@smtp.example.com:587?require_tls=true"
MAILER_FROM="Streamix <your-email@example.com>"
```

| Setting | Controls |
| --- | --- |
| `APP_SECRET` | Symfony's internal signing secret, including verification links and contexts. |
| `APP_DEFAULT_LOCALE` | Default language. The interface supports Spanish and English. |
| `DATABASE_URL` | Database connection. `mysql` is the Docker service. |
| `FRONTEND_URL` | Interface to which the browser returns after email verification. |
| `APP_PUBLIC_URL` | Public address for posters and thumbnails. |
| `DEFAULT_URI` | Backend base URI for URLs generated by commands. |
| `JWT_SECRET_KEY`, `JWT_PUBLIC_KEY` | Paths to the RSA keys generated in step 7. |
| `JWT_PASSPHRASE` | RSA private-key passphrase. |
| `MERCURE_URL` | Internal address for publishing to the hub. |
| `MERCURE_PUBLIC_URL` | Subscription address reachable from the frontend. |
| `MERCURE_JWT_SECRET` | Matches `MERCURE_PUBLISHER_JWT_KEY` in the root `.env`. |
| `MERCURE_SUBSCRIBER_JWT_SECRET` | Matches the subscription key in the root `.env`. |
| `MEDIA_*_DIR` variables | Internal paths. Keep `/var/media/` when changing the host folder. |
| `MEDIA_PROBE_DSN`, `MEDIA_PROCESS_DSN` | Redis analysis and preparation queues. Compose also configures them in the workers. |
| `MESSENGER_TRANSPORT_DSN` | Doctrine transport for message routes that need it. |
| `MESSENGER_CONSUMER_NAME` | Consumer identity. Compose assigns a different one to each worker. |
| `FFMPEG_BINARY`, `FFPROBE_BINARY` | Executables included in the PHP image. |
| `MAILER_DSN` | SMTP server and credentials for verification messages. |
| `MAILER_FROM` | Sender name and address authorized by your provider, used for registration, resends, and email changes. |

Compose initializes MySQL with database `streaming`, user `root`, and password `root`. To customize a new installation, update `MYSQL_ROOT_PASSWORD` in `docker-compose.yml`, `DATABASE_URL`, and phpMyAdmin configuration consistently. MySQL initialization variables apply when its volume is first created.

The root `.env`, `symfony/.env.local`, and RSA keys are excluded from Git.

#### Configure email

Replace the server, port, username, and password with your provider's settings. URL-encode reserved characters in the username and password as URL components. For example, `@` becomes `%40`. The SMTP account sends messages; the superuser email identifies its Streamix account. See [Symfony SMTP configuration](https://symfony.com/doc/7.4/mailer.html#transport-setup).

Gmail supports app passwords when the account allows them. Google requires two-step verification, and some accounts have restrictions. Remove the separator spaces displayed in the app password before encoding it into the DSN. See Google's [instructions](https://support.google.com/accounts/answer/185833?hl=en) and your provider's SMTP settings.

Set `MAILER_FROM` to a name and address authorized by your provider, for example `MAILER_FROM="Streamix <your-email@gmail.com>"`. It is used for registration, resends, and email-address changes. `MAILER_DSN` continues to configure the transport.

### 6. Install dependencies and prepare folders

Prepare writable directories and build the images.

```bash
mkdir -p symfony/var symfony/config/jwt
mkdir -p symfony/public/uploads/posters symfony/public/uploads/thumbnails
mkdir -p symfony/public/bundles symfony/public/assets symfony/assets/vendor
docker compose config --quiet
docker compose build php media-init
```

Install PHP dependencies as your Linux user. `--no-deps` lets you prepare the project before starting services; `--no-scripts` postpones Symfony initialization.

```bash
docker compose run --rm --no-deps   --user "$(id -u):$(id -g)" -e COMPOSER_HOME=/tmp/composer   php composer install --no-interaction --no-scripts
```

Give the container user access to the folders it modifies.

```bash
docker compose run --rm --no-deps --user root php   chown -R 1000:1000 var config/jwt public/uploads/posters public/uploads/thumbnails   public/bundles public/assets assets/vendor
```

Composer and PHP are included in the image. Dependency and image downloads require internet access. The first build compiles PHP extensions and can take several minutes.

### 7. Start the backend and generate authentication keys

```bash
docker compose up -d mysql redis mercure
docker compose up -d php nginx
docker compose ps --all
```

`media-init` should finish with exit code `0`, and the other started services should remain running. MySQL can take time to complete its first initialization. Check its logs if it is not accepting connections yet.

```bash
docker compose logs --tail=50 mysql
```

Generate RSA keys and complete the installation scripts.

```bash
docker compose exec php php bin/console lexik:jwt:generate-keypair
docker compose exec php composer run-script post-install-cmd
```

The keys are stored in `symfony/config/jwt/` and tied to `JWT_PASSPHRASE`. Preserve them so the installation can continue validating its tokens.

### 8. Create the schema from scratch

```bash
docker compose exec php php bin/console doctrine:migrations:migrate --no-interaction
docker compose exec php php bin/console doctrine:schema:validate
docker compose exec php php bin/console doctrine:migrations:status
```

The output should confirm valid mapping, a synchronized schema, and no pending migrations. Repeating `migrate` against an up-to-date schema preserves its state.

The operational environment uses MySQL from the root `docker-compose.yml`. The recipe files `symfony/compose.yaml` and `symfony/compose.override.yaml` describe a different configuration.

### 9. Create tags and the first superuser

```bash
docker compose exec php php bin/console app:seed:initial
```

| Field | Initial value |
| --- | --- |
| Name | `Usuario` |
| Email | `test@test.com` |
| Password | `Super_User999` |
| Role | `ROLE_SUPER_USER` |
| Verification | Email verified |
| Interface | English |

You can choose credentials on the first run. The terminal prompts for the password without displaying it.

```bash
docker compose exec php php bin/console app:seed:initial   --email=admin@example.com --username=Administrator --ask-password
```

The command loads 18 tags in Spanish and English. If a superuser already exists, it preserves that account and its credentials. See the [seeder guide](docs/en/seeding.md).

### 10. Enable queues and media processing

Set up transports after applying migrations.

```bash
docker compose exec php php bin/console messenger:setup-transports media_probe
docker compose exec php php bin/console messenger:setup-transports media_process
docker compose exec php php bin/console messenger:setup-transports failed
docker compose --profile media up -d --build
docker compose --profile media ps --all
```

Startup includes `phpmyadmin`, `outbox-worker`, both media workers, and `media-maintenance`. Uploaded files can then progress from analysis to playback.

```bash
docker compose logs --tail=30 outbox-worker media-worker media-process-worker media-maintenance
```

### 11. Install and start the frontend

```bash
cd frontend
cp .env.example .env.local
npm ci
npm run dev
```

Before starting Vite, copy the public frontend template and set the installation operator's name and contact email.

In `frontend/.env.local`, set `VITE_INSTANCE_OPERATOR` and `VITE_INSTANCE_CONTACT_EMAIL`. These are public details included in the interface; never put passwords or SMTP credentials in these variables. Restart Vite and rebuild the frontend after changes.

Streamix is intended for installation and use on a local network. Anyone modifying or adapting it for Internet access is responsible for those changes and their security. It includes no external metrics, telemetry, or tracking and does not send accounts or viewing history to the developers. The only external service required in this configuration is SMTP email for account verification, subject to the provider’s terms and privacy policy. Externally hosted artwork also causes browser connections to those websites; the operator must disclose these uses and any additional integrations.

The `/terminos` and `/privacidad` pages provide base text for a self-hosted installation. Before offering access, complete the operator identity/contact, communicate actual providers and retention periods, and adapt the notice to the operation and applicable obligations. The registration checkbox is validated in the interface; the backend does not currently store versioned legal acceptance.

Open **http://localhost:5173**. Keep that terminal open while using the frontend. To run Docker commands in another terminal, return to the repository root.

| Local address | Service |
| --- | --- |
| `http://localhost:5173` | Streamix interface. |
| `http://localhost` | Symfony backend and hub proxy. |
| `http://localhost:8080` | phpMyAdmin. Server `mysql`, user `root`, initial password `root`. |
| `http://localhost:3000/.well-known/mercure` | Direct hub access for diagnostics. |

Vite proxies `/api`, `/uploads`, and `/.well-known/mercure` to the backend. This installation uses `APP_ENV=dev` with debugging disabled and Vite as the frontend server.

### 12. Verify the first installation

1. Sign in and open **Manage account** from the top-right menu.
2. Change the initial password. Changing the email address sends a verification message to the new address and signs out sessions.
3. Register a test account with an email address you can receive messages at; verify email confirmation and login.
4. In administration, create a show with translations and artwork, then add a season.
5. Upload a small video and inspect its analysis, tracks, and preparation in the processing list.
6. Publish the show and season when the episode is ready.
7. Sign in with the regular user account, find the content, and open the player.
8. Play, pause, seek, switch available tracks, and check that **Continue watching** preserves progress.

To upload a movie, use a show with one season and one episode. Publication and media preparation determine which content users can play.

## Access from other devices

Use the server's local IP address, for example `192.168.1.50`. Vite already listens on `0.0.0.0`. Update the public addresses in `symfony/.env.local`.

```dotenv
FRONTEND_URL=http://192.168.1.50:5173
APP_PUBLIC_URL=http://192.168.1.50:5173
DEFAULT_URI=http://192.168.1.50:5173
MERCURE_PUBLIC_URL=http://192.168.1.50:5173/.well-known/mercure
```

After changing configuration, restart processes once active transfers and conversions have finished.

```bash
docker compose --profile media restart php outbox-worker media-worker media-process-worker media-maintenance
```

Open **http://192.168.1.50:5173** from a device on the same network. The host must allow incoming connections on port `5173`. Links generated from the interface preserve its public host and port and open through the same proxy.

Under WSL 2, access depends on the networking mode and Windows firewall. You may need an inbound rule or port forwarding to WSL. Rules must target the environment running Vite.

Also test registration and email verification from that device. The API proxy preserves the original host and port with `changeOrigin: false`. Symfony signs and validates the address it receives: a link generated from `http://192.168.1.50:5173` returns to that origin. Keep that address reachable when opening the email. `DEFAULT_URI` supplies the public origin when a link is generated by a command.

## Daily use and backups

Start the services from the repository root after restarting your computer.

```bash
docker compose --profile media up -d
```

Start the frontend in another terminal.

```bash
cd frontend
npm run dev
```

To stop the installation, wait for uploads and conversions to finish, stop Vite with `Ctrl+C`, and run this from the root:

```bash
docker compose --profile media stop
```

Back up MySQL, the media folder, posters, thumbnails, local configuration, and RSA keys together. Keep the deployment configuration so you can restore the same paths and keys.

The `mysql_data` and `redis_data` volumes belong to the Compose project. `docker compose down --volumes` deletes them, including the database. Use `stop` for everyday shutdown.

Cleanup preserves originals and published outputs. Eligible failures are removed by the first sweep after reaching 24 hours of age, so the actual delay can be longer. See the [retention rules](docs/en/operations/media.md#automatic-storage-retention).

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Compose requires a variable | Complete the root `.env` and run `docker compose config --quiet`. |
| Media path does not exist | Create the `MEDIA_STORAGE_PATH` folder before startup. |
| `media-init` exits with an error | Check its logs and UID `1000` permissions. |
| PHP reports missing dependencies | Complete `composer install` before running `bin/console`. |
| MySQL rejects the connection | Wait for initialization and check `DATABASE_URL`. An existing volume retains its previous credentials. |
| JWT key error | Check permissions on `symfony/config/jwt/`, key paths, and `JWT_PASSPHRASE`. |
| Images do not appear | Check `APP_PUBLIC_URL`, the `/uploads` proxy, and files under `symfony/public/uploads/`. |
| Video stuck in analysis or preparation | Enable the `media` profile and inspect Redis and both workers. |
| Progress does not synchronize | Compare Mercure keys and inspect `outbox-worker` and `mercure`. |
| Email verification fails | Check SMTP, encoded credentials, the authorized sender, and the link's host. |
| Large upload fails | PHP limits each file to 20 GiB; Nginx accepts 21 GiB per multipart request. Check timeouts and free space. |
| Composer fails during importmap:install | Check connectivity to cdn.jsdelivr.net and rerun `docker compose exec php composer run-script post-install-cmd`; there is no need to delete the database or dependencies. |
| Node reports incompatibility | Use Node.js 24.x in the environment where dependencies were installed. |
| Container name or port in use | Check `docker ps` and ports. Compose assigns fixed names to several containers. |

Inspect status and logs from the root.

```bash
docker compose --profile media ps --all
docker compose logs --tail=80 php nginx
docker compose logs --tail=80 media-worker media-process-worker outbox-worker
docker compose logs --tail=80 mercure redis mysql
docker compose logs --tail=80 media-init media-maintenance
```

## License

Streamix code and documentation are distributed under the [MIT License](LICENSE), copyright 2026 JuanL-Garcia. It permits use, modification, and redistribution, including commercially, while retaining the copyright and permission notices. The software is provided without warranties, as stated in the license.

Third-party dependencies and assets retain their respective licenses. The Streamix license does not grant rights to movies, series, images, or other content uploaded to an installation.

## Technical documentation

The [technical index](docs/en/architecture.md) brings together contracts, the data model, frontend structure, and test references.

- [Media operations](docs/en/operations/media.md).
- [Sources and tracks](docs/en/api/media.md).
- [Progress and synchronization](docs/en/api/playback.md).
- [Authentication and verification](docs/en/api/authentication.md).
- [Frontend](docs/en/frontend.md).
- [Migrations and regression testing — original Spanish document](symfony/docs/streaming-regressions.md).

Historical test and audit records retain their original language and dates. Links to those records are explicitly identified in the English technical index.
