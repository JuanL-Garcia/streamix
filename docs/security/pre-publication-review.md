# Revisión previa a la publicación de Streamix

> Contexto histórico: este informe corresponde al repositorio privado anterior. Sus referencias y pull requests no se trasladaron a Streamix. El estado del repositorio nuevo se documenta en [la revisión inicial](streamix-initial-review.md).

Fecha: 2026-11-17. Estado: inventario terminado; correcciones pendientes.

## Alcance y límites

Se revisó el árbol de trabajo actual (archivos versionados y nuevos no ignorados) y los 22 commits alcanzables desde las referencias locales de Git, después de actualizar las referencias remotas. El repositorio no es superficial. Los cambios locales existentes se conservaron.

Se completó git fetch --all --tags mediante autenticación SSH el 2026-11-17. origin/main avanzó a 2a05c6b, un commit de merge adicional; su árbol difiere de origin/feature/next-api-work (2eb2c96). Su árbol coincide con el del padre 00814433, que ya formaba parte de la revisión local. Se repitió Gitleaks sobre las referencias actualizadas; se mantuvieron las 68 detecciones y no hubo detecciones en el nuevo commit. La revisión no cubre referencias eliminadas del remoto, otros clones, copias de seguridad, artefactos de CI ni adjuntos de GitHub.

Se utilizó Gitleaks 8.30.1 con redacción completa para el árbol actual y el historial, y una revisión complementaria de configuración, correos, respaldos SQL y metadatos de Git. El escáner produjo 4 detecciones en el árbol actual y 68 en el historial; son detecciones repetidas y candidatas, no 72 credenciales distintas. La revisión complementaria detectó elementos adicionales.

Los valores sensibles se compararon en memoria y no se incluyen aquí. Una coincidencia con los archivos locales confirma que el valor sigue configurado, pero no verifica que el proveedor lo acepte ni que un servicio esté usando esa variable en este momento. No se hicieron pruebas de acceso con esas credenciales.

## Hallazgos priorizados

| Prioridad | Ubicación | Evidencia y riesgo | Corrección propuesta |
| --- | --- | --- | --- |
| Crítica antes de publicar | Historial de symfony/.env; ejemplo 17b94aca, línea 47 | DSN SMTP con usuario y contraseña sin indicadores de ejemplo. La contraseña coincide con la configuración local. El archivo actual ya no contiene ese DSN. | Revocar y reemplazar la credencial del proveedor de correo; guardar la nueva únicamente en configuración local ignorada. Retirar la antigua de todo el historial que se vaya a publicar. No basta con que desaparezca de la última versión. |
| Alta | docker-compose.yml:111 e historial de ese archivo y symfony/.env | Una clave de publicación Mercure está escrita en un comentario y coincide con la configuración local. Históricamente también hubo claves incrustadas en la configuración. Referencias de introducción detectadas: 17b94aca, 56085e5a y a448c396. | Generar nuevas claves de Mercure, actualizar la configuración local de los servicios que las comparten, retirar el comentario y limpiar los valores históricos. Comprobar después publicación y suscripción autenticadas. |
| Alta | symfony/.env:68, JWT_PASSPHRASE | Frase de paso JWT versionada que coincide con la configuración local. No se encontraron archivos de claves privadas JWT actualmente versionados ni cabeceras de claves privadas en la revisión complementaria de texto. La frase de paso sola no equivale a poseer la clave privada. | Sustituir el literal por configuración de ejemplo y cambiar la frase de paso de la clave privada local de forma coordinada. Considerar un nuevo par de claves si la clave privada pudo haberse compartido por otra vía; eso invalidaría los tokens firmados con la anterior. Limpiar el valor histórico. |
| Alta | Historial: symfony/seeders/sql/current_data_seed.sql y current_full_snapshot.sql | Ambos contienen correos personales y hashes de contraseñas. En la versión a448c396 se encontraron 2 hashes bcrypt en cada archivo; el respaldo completo contiene 29 JWT, todos vencidos al revisar su fecha exp, y varios incluyen correo en sus claims. Los archivos ya no existen en el árbol actual, pero siguen recuperables desde Git. | Excluir ambos respaldos de todo el historial público. Revisar y cambiar las contraseñas correspondientes si siguen utilizándose o se reutilizaron. Mantener solo el inicializador mínimo actual. Los tokens vencidos siguen exponiendo información, aunque ya no autoricen acceso por su vencimiento. |
| Media | symfony/.env.dev:3, APP_SECRET | Secreto fijo de desarrollo presente en el árbol y en el historial. No coincide con los valores locales comparados, pero el archivo puede actuar como configuración por defecto. | Usar un valor inequívocamente de ejemplo y generar un secreto propio durante la instalación; comprobar que ninguna instalación use el valor publicado como secreto real. |
| Media, privacidad | symfony/tests/Api/ApiSmokeTest.php:52, 100, 171, 176 y 194 | Correo personal incrustado en pruebas y presente en el historial. | Sustituir por una identidad ficticia bajo example.com y revisar si las credenciales de esas pruebas corresponden a una cuenta real. Eliminar también las apariciones históricas que no se quieran publicar. |
| Baja, privacidad | Metadatos de autor de Git | Hay 2 direcciones de autor diferentes en los commits locales. No se incluyen sus valores en este documento. | Decidir qué identidad se desea publicar. Si se conserva el historial, revisar autor y committer y usar una dirección noreply en los commits futuros cuando corresponda. |

Las referencias de commits anteriores son ejemplos verificables; no representan todas las apariciones del mismo valor. La limpieza deberá abarcar todas las referencias destinadas a publicación.

## Detecciones que requieren un tratamiento diferente

- Las contraseñas de frontend/src/features/account/AccountPage.test.tsx:73 y symfony/tests/Api/RegionalizationTest.php:22 son literales de pruebas detectados por Gitleaks. No se deben clasificar automáticamente como credenciales de producción ni sustituirlas por secretos reales.
- compose.regression.yaml y symfony/.env.test contienen configuración de pruebas. Sus valores deben ser exclusivos del entorno de pruebas.
- El usuario inicial con rol super_user y credenciales conocidas es una decisión explícita del proyecto. No es una filtración accidental, pero la instalación debe exigir o explicar claramente el cambio de correo y contraseña antes de compartir acceso. Sus credenciales no deben reutilizarse para cuentas reales.
- Los ejemplos CHANGE_THIS y las referencias a variables de entorno no son secretos por sí mismos.
- El registro docs/api-test-results-20260528_001437.txt ya utiliza redacción para el token detectado por la revisión textual actual; no se identificó un JWT completo en esa versión del archivo.
- Los correos usados para comprobar el enmascaramiento en symfony/tests/Unit/Service/EmailMaskerTest.php deben conservarse como datos ficticios.

## Orden de corrección

1. Mantener el repositorio privado hasta resolver los hallazgos críticos y altos.
2. Revocar la credencial SMTP histórica y reemplazar los secretos que coinciden con la configuración local. Coordinar los cambios con los servicios que dependen de ellos y comprobar correo, autenticación y Mercure. No publicar los nuevos valores.
3. Corregir el árbol actual: retirar el comentario con la clave Mercure, sacar la frase de paso JWT versionada, revisar APP_SECRET y anonimizar las pruebas con datos personales.
4. Elegir la forma de publicación: sanear el historial existente con respaldo privado previo y coordinación de clones, o crear un repositorio público nuevo desde una copia limpia. No se ejecutó ninguna de estas alternativas.
5. Repetir el análisis sobre todas las referencias que efectivamente se publicarán y sobre el árbol final; verificar además que archivos locales, claves privadas, respaldos y medios sigan ignorados.
6. Validar una instalación limpia y publicar únicamente después de revisar el resultado.

## Acciones realizadas en esta revisión

Se generó este inventario y se actualizaron las referencias remotas mediante fetch. No se modificó la aplicación, no se reiniciaron servicios, no se revocaron credenciales y no se reescribió el historial. No se hizo commit ni push. Los informes técnicos temporales del escáner no se añadieron al repositorio.


## Ejecución de la limpieza — 17 de noviembre de 2026

Se retiraron del árbol los secretos literales de configuración y el comentario Mercure; la identidad del smoke test ahora es ficticia. Las claves Mercure y APP_SECRET locales fueron reemplazadas y la clave privada JWT se cifró con una frase de paso nueva, conservando su clave pública.

La verificación local confirmó firma JWT correcta con el codificador de la aplicación, apertura de la clave privada con la nueva frase de paso, rechazo de la anterior, suscripción Mercure autorizada con la clave nueva y rechazo de firmas incorrectas. La interfaz respondió HTTP 200 y la API protegida HTTP 401 sin sesión.

Se preparó una copia saneada de todas las ramas, excluyendo los dos respaldos SQL y reemplazando los secretos históricos identificados. El análisis de esa copia solo señaló contraseñas ficticias de pruebas. El propietario confirmó que revocó la contraseña SMTP anterior. La nueva credencial es diferente y superó la autenticación SMTP sin enviar mensajes.

La actualización de las referencias remotas y las posibles copias internas de GitHub se comprueban por separado; este informe no certifica la eliminación de cachés o referencias de pull requests.
