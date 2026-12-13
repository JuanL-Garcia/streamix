**Elige tu idioma / Choose your language:** [Español](architecture.md) · [English](en/architecture.md)

# Arquitectura y documentación técnica de Streamix

La [guía principal](../README.md) contiene las funciones actuales, la infraestructura y la instalación. Este índice reúne los detalles internos para revisar o modificar la plataforma.

## Modelo de datos

Los textos traducidos se separan de los datos compartidos, como portadas, clasificación de edad y publicación. Los archivos se organizan en fuentes versionadas y pistas. El progreso y las sesiones pertenecen a cada usuario.

```mermaid
erDiagram
    USER ||--o{ USER_SESSION : mantiene
    USER ||--o{ PROGRESS : guarda
    USER ||--o{ PLAYBACK_SESSION : abre
    USER ||--o{ USER_VIDEO_PREFERENCE : configura
    SERIES ||--o{ SERIES_TRANSLATION : traduce
    SERIES ||--o{ SEASON : contiene
    SEASON ||--o{ SEASON_TRANSLATION : traduce
    SEASON ||--o{ VIDEO : contiene
    VIDEO ||--o{ VIDEO_TRANSLATION : traduce
    VIDEO ||--o{ VIDEO_SOURCE : versiona
    VIDEO_SOURCE ||--o{ VIDEO_TRACK : contiene
    VIDEO ||--o{ VIDEO_TRACK : incluye
    VIDEO ||--o{ PROGRESS : registra
    VIDEO ||--o{ PLAYBACK_SESSION : reproduce
    VIDEO ||--o{ USER_VIDEO_PREFERENCE : recibe
    SERIES }o--o{ TAG : clasifica
    VIDEO }o--o{ TAG : clasifica
    TAG ||--o{ TAG_TRANSLATION : traduce
    SERIES ||--o{ SERIES_TAG_AGGREGATED : agrega
    TAG ||--o{ SERIES_TAG_AGGREGATED : participa
```

`Tag.code` identifica una etiqueta. Sus traducciones contienen nombre y slug por idioma. `SeriesTagAggregated` permite filtrar series usando sus asociaciones de etiquetas. Los contratos de [regionalización](api/regionalization.md) y [series](api/series.md) describen el comportamiento.

Las clasificaciones se representan con `0` para G, `7` para PG, `13` para PG-13, `17` para R y `18` para NC-17. La visibilidad de NC-17 depende de la preferencia del usuario en el catálogo. Administración permite gestionar todas las clasificaciones.

El contenido sigue el modelo serie → temporada → episodio. El frontend identifica como película el contenido con una temporada y un episodio. La carga de temas personalizados sigue pendiente.

El diagrama muestra las relaciones principales del ORM. `video.current_source_id` selecciona la fuente activa. `media_job` y `outbox_event` conservan identificadores escalares en lugar de relaciones ORM con el contenido, para que los procesos y la limpieza diferida sobrevivan a su eliminación.

## Procesamiento y eventos

La API guarda contenido y eventos del outbox en MySQL. `outbox-worker` entrega los eventos confirmados a Messenger o Mercure. `media-worker` y `media-process-worker` consumen las colas Redis. `media_job` conserva intentos, resultados y reclamos.

Las salidas se publican después de verificar su preparación. `media-maintenance` elimina trabajo y fallos elegibles según la [política de retención](operations/media.md#retención-automática-del-almacenamiento).

La sincronización usa un canal privado por usuario y una cookie de autorización. Las revisiones permiten descartar estados obsoletos. Consulta los contratos de [fuentes y pistas](api/media.md) y [progreso](api/playback.md).

## Seguridad y cuentas

Los roles se almacenan en `user.roles`. `ROLE_SUPER_USER` hereda administración y usuario. El registro crea `ROLE_USER` y `app:seed:initial` crea el primer superusuario verificado cuando todavía no existe uno.

La API autentica mediante JWT asociados a sesiones. Los [contratos de autenticación](api/authentication.md), la [gestión de cuenta](testing/account-management.md) y la [guía del seeder](../symfony/seeders/README.md) describen su comportamiento.

## Documentación por módulo

- [Idiomas de interfaz](i18n.md): español e inglés, formatos, errores y extensión de idiomas.
- [Validación de idiomas](testing/i18n.md): pruebas del proveedor y alcance de integración.
- [Dashboard administrativo](testing/admin-dashboard.md): alcance visual, pruebas de componentes y navegador, teclado y estados vacíos.
- [Base del frontend](frontend.md): estructura, Tailwind, rutas, conexión y comandos.
- [Validación histórica del frontend](testing/frontend.md): evidencia de la base inicial y corrección responsiva.
- [Flujo de acceso bilingüe](testing/bilingual-access.md): pruebas completas aisladas, SMTP de pruebas, teclado, capturas y reproducción.
- [Fuentes y pistas](api/media.md): carga, análisis, procesamiento y retirada de originales.
- [Sesiones y progreso](api/playback.md): guardado multidispositivo y suscripción privada a Mercure.
- [Operación multimedia](operations/media.md): almacenamiento, workers, colas y diagnóstico.
- [Validación de medios y progreso](testing/media-playback.md): pruebas permanentes, temporales y límites.
- [API de videos](api/videos.md): UUID, slugs, permisos, conflictos y eliminación transaccional.
- [Pruebas de videos](testing/videos.md): regresiones permanentes y ejecución aislada.
- [API de temporadas](api/seasons.md): CRUD, slugs estables, conflictos y eliminación.
- [Pruebas de temporadas](testing/seasons.md): regresiones permanentes y preparación de BD.
- [API de Series](api/series.md): CRUD, permisos, etiquetas, paginación y eliminación.
- [Regionalización](api/regionalization.md): modelo traducible, interfaz y reproducción.
- [Pruebas de Series](testing/series.md): cobertura automatizada y verificaciones manuales.
- [Contrato de autenticación](api/authentication.md): endpoints, ejemplos es/en, JWT, idiomas, verificación y reenvío.
- [Validación de autenticación](testing/authentication.md): evidencia de pruebas aisladas, resultados y límites.
- [API de Login](api/login.md): especificacion tecnica del endpoint `POST /api/login`, validaciones, gestion de sesiones, emision JWT y diagramas Mermaid.

## Implementaciones y validación recientes

- [Uso diario de la beta · reporte del propietario, 12 de diciembre de 2026](testing/real-world-beta.md).
- [Revisión inicial del repositorio Streamix](security/streamix-initial-review.md).
- [Revisión histórica del repositorio anterior](security/publication-2026-12-12.md).
- [Instalación limpia de la beta · 24 de noviembre de 2026](testing/installation-beta-2026-11-24.md).
- [Instalación desde un entorno vacío](testing/installation.md).

- [Gestión de cuenta](testing/account-management.md).
- [Catálogo y contenido NC-17](testing/user-catalog.md).
- [Detalle de series](testing/series-detail.md).
- [Sincronización de Mercure con React](testing/playback-react-sync.md).
- [Información del reproductor en pausa](testing/player-pause-layout.md).
- [Carga en segundo plano](testing/background-uploads-prepared.md).
- [Estadísticas](testing/dashboard-statistics.md).
- [Progreso de procesamiento](testing/processing-progress.md).
- [Reintento de procesamiento](testing/processing-retry.md).
- [Editor de temporadas](testing/season-editor-redesign.md).
- [Editor de videos](testing/video-editor.md).
- [Etiquetas](testing/tags-admin.md).
- [Retención multimedia](testing/media-retention.md).
- [Migraciones y regresiones](../symfony/docs/streaming-regressions.md).

Los documentos de pruebas registran evidencia y límites. Sus fechas y escenarios distinguen comprobaciones históricas del estado de una instalación concreta.
