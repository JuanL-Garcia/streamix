# Limpieza de seguridad del repositorio

> Contexto histórico: este informe corresponde al repositorio privado anterior. Sus referencias y pull requests no se trasladaron a Streamix. El estado del repositorio nuevo se documenta en [la revisión inicial](streamix-initial-review.md).

Fecha de preparación: 17 de noviembre de 2026.

## Cambios

- Los archivos versionados usan marcadores para APP_SECRET de desarrollo y JWT_PASSPHRASE.
- Se retiró el comentario con la clave Mercure y se sustituyó la identidad personal del smoke test por una cuenta ficticia.
- Se preparó una reescritura de todas las ramas para eliminar los respaldos SQL de usuarios, hashes y tokens, además de reemplazar los secretos históricos identificados.
- Las nuevas claves Mercure, APP_SECRET y la frase de paso JWT se guardan únicamente en archivos locales ignorados.
- La clave privada JWT fue cifrada de nuevo conservando su clave pública. Los tokens JWT no cambian de firma por este procedimiento.
- APP_SECRET cambia las firmas dependientes de ese secreto: los enlaces de verificación anteriores pueden requerir reenvío.
- La carpeta .streamix-private queda excluida de Git; contiene respaldo, herramientas e informes locales con acceso restringido. Nunca debe publicarse ni añadirse con git add -f.

## Validación

Las comprobaciones locales confirmaron que la nueva frase de paso abre la clave privada y la anterior ya no, que PHP puede leerla, que el contenedor Symfony es válido, que la interfaz responde y que la API mantiene su protección sin autenticación.

El codificador JWT de la aplicación firmó y verificó un token sintético correctamente. Esto comprueba la firma; no crea ni sustituye una sesión de usuario.

La suscripción Mercure acepta la clave nueva y rechaza firmas incorrectas. El análisis inicial de la copia saneada solo señaló literales ficticios de pruebas en AccountPage.test.tsx y RegionalizationTest.php.

La revisión del último commit y del historial preparado se ejecuta antes de actualizar las referencias remotas. El respaldo original permanece privado para recuperación.

## Credencial SMTP: intervención del propietario

La credencial de correo expuesta debe revocarse en el proveedor. Para Gmail, eliminar la contraseña de aplicación anterior y generar una nueva; actualizar MAILER_DSN únicamente en symfony/.env.local. No compartirla por chat ni incluirla en Git.

La eliminación de la contraseña del historial no la revoca. El propietario confirmó la revocación de la contraseña anterior. Se comprobó que la nueva contraseña local es diferente y que el transporte SMTP autentica correctamente, sin enviar ningún mensaje. El DSN se conserva codificado y entre comillas en el archivo local ignorado.

## Después de reescribir las referencias remotas

Los identificadores de los commits históricos cambian. Otros clones deben volver a clonarse o sincronizarse cuidadosamente con las referencias saneadas; no deben fusionar ni subir ramas con el historial anterior.

Las referencias internas de pull requests, cachés y copias externas no se eliminan al actualizar las ramas. Si contienen datos que aún requieren retirada, solicitar la limpieza correspondiente a GitHub Support y eliminar las copias bajo control del propietario. La rotación de las credenciales mitiga su uso desde esas copias.

La revocación SMTP fue confirmada por el propietario; antes de publicar el repositorio, revisar también las posibles copias y referencias internas de GitHub. Los respaldos locales de seguridad conservan datos antiguos deliberadamente y deben protegerse.

## Alcance de las referencias saneadas

La copia de publicación excluye referencias internas de herramientas locales (refs/agents y refs/codex). Solo se actualizan las tres ramas del proyecto con una operación atómica y comprobación de sus valores anteriores. No se eliminan ramas ni se modifican referencias internas de pull requests.
