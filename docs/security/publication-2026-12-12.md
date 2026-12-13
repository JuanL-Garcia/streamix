# Revisión de publicación de Streamix

> Contexto histórico: este informe corresponde al repositorio privado anterior. Sus referencias y pull requests no se trasladaron a Streamix. El estado del repositorio nuevo se documenta en [la revisión inicial](streamix-initial-review.md).

Fecha · 12 de diciembre de 2026.

## Estado

**Documentación actualizada; no completar el cambio a público hasta resolver las referencias antiguas de pull requests y publicar los cambios documentales pendientes.**

La revisión distingue las ramas de publicación, el árbol de trabajo y las referencias internas que GitHub conserva para los pull requests. Un resultado limpio sobre main no demuestra que todo lo accesible desde el repositorio esté saneado.

## Alcance y método

Se actualizaron las referencias remotas mediante la llave SSH configurada para este repositorio. Se revisaron las tres ramas main, develop y feature/next-api-work, así como los tres encabezados de pull requests que GitHub anuncia.

Se usó Gitleaks 8.30.1 con redacción completa sobre una exportación de archivos versionados y nuevos no ignorados, las ramas de publicación y una copia aislada que incluye los pull requests. El binario se comprobó contra su checksum oficial. También se compararon en memoria los cinco literales retirados durante la limpieza anterior y se revisaron rutas de archivos, configuración ignorada, imágenes propias y metadatos de autor. No se incluyen valores sensibles en este informe.

Los cambios locales de formato y comentarios existentes antes de la revisión se conservaron byte por byte.

## Resultados

| Área | Resultado |
| --- | --- |
| Rama y archivos actuales | El escáner solo señaló dos contraseñas ficticias de pruebas, ya identificadas en revisiones anteriores. |
| Secretos históricos conocidos | Ninguno de los cinco literales retirados aparece en los blobs alcanzables desde las ramas de publicación revisadas. |
| Respaldos SQL y claves privadas en las ramas | No se encontraron los respaldos retirados, archivos de claves privadas ni configuración local dentro de esas ramas. |
| Correo personal en una prueba | Se sustituyó por una identidad bajo example.com y se corrigió su resultado esperado también en el historial. |
| Metadatos locales de cuatro commits recientes | Se reemplazó la dirección local del equipo por la identidad pública noreply ya usada por el proyecto. |
| Ramas remotas saneadas | Las tres ramas se actualizaron atómicamente con comprobación de sus valores anteriores; se verificaron sus nuevos identificadores remotos. |
| Prevención en commits futuros | La identidad local de Git usa noreply; se reforzó la exclusión de configuración adicional de la raíz conservando la plantilla. |
| Recursos de imagen propios | Los dos PNG versionados fuera de temas de terceros son recursos gráficos de la interfaz; no se encontraron capturas personales en ese inventario. |
| Correos de dependencias | Los correos de autores en composer.lock pertenecen a metadatos de dependencias; no se modificaron. |
| Referencias de pull requests antiguos | **Pendiente:** refs/pull/1/head, refs/pull/2/head y refs/pull/3/head conservan historia anterior. |
| Documentación e infraestructura | Se contrastaron Compose, Nginx, Vite, rutas React, entidades y el modelo de procesamiento; se actualizaron diferencias documentales. |

El análisis conjunto de ramas y pull requests encontró 38 detecciones, frente a las dos detecciones ficticias de las ramas saneadas. Son apariciones repetidas y candidatas, no 38 credenciales distintas. Los datos de los antiguos respaldos SQL requieren revisión de privacidad incluso cuando los tokens ya vencieron y la credencial SMTP fue revocada.

## Correcciones documentales

- Los manuales español/inglés mantienen Vite fuera de Docker y no presentan el despliegue estático con Nginx como implementado.
- Los diagramas aclaran la consulta del outbox a MySQL, la tarea de inicialización de medios y la relación directa entre video y pistas.
- El frontend documenta los módulos actuales, las rutas de catálogo, cuenta, administración, reproductor y páginas legales, además del proxy de imágenes.
- La guía de operaciones alinea la URL pública de Mercure y la preparación de transportes con el manual.
- Se incorporó el [reporte de uso diario](../testing/real-world-beta.md), atribuido al propietario y con sus límites.
- Se documentaron los límites del navegador LG webOS 4.x, AirPlay directo, archivos dañados y reenvío de Windows/WSL.

## Comprobaciones finales

- 74 documentos revisados para enlaces locales: 399 destinos comprobados, ninguno inexistente.
- Los 11 servicios de Docker Compose aparecen en ambos manuales; configuración Compose válida sin iniciar ni reiniciar servicios.
- Las credenciales configuradas actualmente tampoco aparecen en la exportación pública ni en los blobs alcanzables desde las ramas publicadas.
- PHPUnit: 56 pruebas y 408 aserciones correctas, incluidos los ejemplos anonimizados del enmascarador de correo.
- ESLint y compilación del frontend correctos. Se conserva el aviso conocido de fragmentos JavaScript mayores de 500 kB.
- Los 164 archivos de código con cambios de formato y comentarios previos a esta tarea conservaron su contenido exacto.
- Los cambios de documentación y exclusiones de esta revisión permanecen pendientes de commit; deben integrarse antes de publicar.

## Acción pendiente en GitHub

Las referencias refs/pull son de solo lectura y no se eliminan con un push de las ramas. Se preparó una solicitud privada para GitHub Support que identifica los tres pull requests y los tipos de datos afectados, sin copiar credenciales ni contenido de la base.

La documentación de GitHub indica que un historial reescrito puede seguir accesible mediante pull requests y vistas en caché. Support evalúa las solicitudes sobre datos sensibles; la revocación por sí sola puede bastar para credenciales, pero no elimina los datos personales de un respaldo.

Después de la intervención de GitHub, volver a consultar las referencias anunciadas, repetir el análisis y confirmar qué objetos o vistas sensibles siguen accesibles. Cerrar un pull request no equivale a eliminar su historial.

[Procedimiento oficial de GitHub](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository).

## Copias privadas y publicación

Los respaldos, repositorios de auditoría, herramientas y resultados se conservan en .streamix-private, excluido de Git. Contienen deliberadamente material anterior para recuperación y auditoría; no deben publicarse ni añadirse con git add -f. Las referencias locales de herramientas tampoco forman parte de las ramas a publicar; no usar push --mirror desde el clon de trabajo.

Los otros clones deben volver a clonarse o sincronizarse con el historial saneado. No fusionar ramas antiguas que vuelvan a introducirlo.

Esta auditoría no cambia la visibilidad del repositorio ni sustituye una revisión completa de seguridad de la aplicación. El uso real satisfactorio acredita los recorridos indicados, no la ausencia universal de fallos.

[Manual](../../README.md) · [Índice técnico](../architecture.md) · [Limpieza anterior](history-cleanup.md)
