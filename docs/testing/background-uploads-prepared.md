# Subidas en segundo plano: integración aplicada

Integración aplicada el 29 de octubre de 2026 después de que el usuario confirmó que la película ya estaba en análisis. El parche se comprobó contra los archivos actuales antes de aplicarlo. No se reiniciaron Vite, Nginx, PHP ni workers. El parche y el manifiesto conservados documentan la preparación original; no deben aplicarse otra vez.

## Diagnóstico observado

- El modal espera el POST del archivo y bloquea su cierre; su AbortController se cancela al desmontarlo.
- El frontend ya usa solicitudes asíncronas; el problema del modal se resuelve desacoplando la vida de la transferencia de la ruta y del editor.
- Al comprobarlo, Vite respondió `/admin` en aproximadamente 0.08 s, y la API respondió 401 sin token en aproximadamente 0.09 s. MySQL no mostraba consultas bloqueadas. Eso no reproduce ni descarta el bloqueo de una segunda pestaña autenticada durante toda la transferencia.
- Nginx guarda el cuerpo de la subida en un temporal. Después, PHP mueve el archivo y calcula SHA-256 antes del 201. Esa espera de confirmación no se distingue hoy de la transferencia. No se cambió este flujo del servidor en el parche.

## Cambios preparados

- Cola global dentro de AuthProvider, independiente de rutas y modales, aislada por identidad de cuenta.
- Una transferencia activa por pestaña; demás archivos en cola, sin cargarlos completos en memoria JavaScript.
- Modal cierra al guardar los metadatos y encolar el File; no emite el antiguo aviso de subida exitosa antes del 201.
- Panel global es/en con progreso de bytes, espera de confirmación, éxito, error, cancelación local y reintento manual. El procesamiento posterior sigue siendo trabajo del backend.
- Transporte XHR para multipart con progreso; el resto sigue usando fetch. Se conserva privateRequest para Bearer, abortos y 401.
- Aviso antes de recargar/cerrar pestaña cuando hay transferencias pendientes. Logout termina las solicitudes y libera las referencias a archivos.
- Solo se confirma éxito tras validar el 201 y el identificador de video devuelto. Una cancelación o un error de red no demuestra que el servidor haya descartado el archivo; la interfaz indica revisar el video antes de repetir la operación.

## Evidencia

Compilación y ESLint correctos en la copia. 43 pruebas seleccionadas de cola, navegación, transporte, cliente HTTP y rutas protegidas pasaron. La prueba de navegador `background-upload.spec.ts` sube un archivo sintético con respuesta retenida, comprueba que el modal cierra y el dashboard abre mientras sigue pendiente, y solo muestra éxito al liberar el 201.

`git apply --check docs/patches/background-uploads.patch` pasó. El manifiesto registra que los tres archivos existentes a modificar siguen iguales a la copia inicial; los ocho archivos nuevos no existen en el frontend activo.

## Validación de la integración

Compilación y ESLint correctos en el frontend integrado. Pasaron las 43 pruebas seleccionadas y el recorrido Playwright que mantiene una subida simulada pendiente mientras abre el dashboard. La prueba no usa archivos de varios GB ni acredita que se haya resuelto la causa del bloqueo original en una segunda pestaña autenticada; queda verificar ese escenario durante una subida real controlada.

## Límites

Esto permite navegar en la misma SPA con la pestaña abierta; no continúa si se cierra el navegador ni agrega subidas por fragmentos, persistencia de File en disco, reanudación después de red/recarga o coordinación entre pestañas. El JWT con que empieza una transferencia puede vencer antes de que PHP procese un archivo muy grande; el refresco del token no cambia las cabeceras ya enviadas. El parche no modifica esa limitación ni garantiza acelerar disco o red. No se borró contenido ni temporales de subidas.

## Incidente de pantalla en blanco y recuperación

Tras integrar, el Vite activo en 5173 sirvió AppRoutes.tsx como módulo vacío aunque el archivo tenía 3981 bytes y exportaba su componente correctamente. Chromium reportó: `The requested module ... AppRoutes.tsx ... does not provide an export named default`.

Se invalidaron los siete módulos afectados mediante `touch` nativo en WSL, sin cambiar su contenido ni reiniciar servicios. Luego se verificó el propio Vite activo: el login volvió a renderizar y un navegador aislado con sesión/API simuladas abrió `/admin`, mostró «Bienvenido al panel» y no registró errores JavaScript.

La causa observada es una transformación vacía retenida por el watcher durante las escrituras desde Windows/UNC. En adelante, evitar reescrituras con truncado de módulos activos; preferir escrituras atómicas desde Linux y verificar el servidor de desarrollo activo, además de la compilación y el servidor aislado de pruebas.
