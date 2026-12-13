# Validación real del flujo de sesión

Fecha: 2026-10-15. Entorno local: frontend Vite en localhost:5173, proxy `/api` a Symfony en localhost:80.

No se guardaron contraseñas ni JWT en archivos del proyecto. Se utilizaron exclusivamente las credenciales proporcionadas por el usuario para esta validación.

## Navegador

- Login real correcto y consulta `/api/me` completada.
- Cuenta con ROLE_ADMIN y ROLE_USER: redirección a `/admin`.
- Cambio de español a inglés desde el selector autenticado.
- Recarga de página: restauración de sesión e inglés desde la cuenta.
- Restauración del idioma original español.
- Logout desde el frontend y retorno al login.
- Intento posterior de abrir `/admin`: redirección al login.

## API real a través del proxy Vite

Se verificaron login 200, `/api/me` 200, PATCH con únicamente interfaceLocale y persistencia en una consulta posterior. Audio, subtítulos e indicador de subtítulos conservaron sus valores. Se restauró la preferencia original.

`POST /api/session/refresh` devolvió 200, un JWT diferente y la misma sesión. El token renovado autenticó la misma cuenta. Logout devolvió 204; tanto el JWT original como el renovado obtuvieron 401 después. Renovar la sesión cerrada también devolvió 401.

Las sesiones creadas por las comprobaciones fueron cerradas. No se modificaron roles, contraseñas ni configuración del servidor.

## Integración automática real de React

Se conserva `frontend/src/features/auth/context/AuthProvider.real.test.tsx`, con un caso optativo que utiliza authApi, httpClient, AuthProvider y fetch reales; no simula solicitudes ni respuestas de Symfony.

El test entra al margen de renovación acortando únicamente el vencimiento del candidato local almacenado en su entorno jsdom a 59 segundos. No modifica reloj, JWT, vencimiento ni configuración de Symfony. Así comprueba la renovación automática sin esperar una hora. Después verifica persistencia del token nuevo, identidad y roles, consulta mediante privateRequest y revocación remota real. Un privateRequest posterior recibe 401 y deja el proveedor anónimo con almacenamiento limpio.

Resultado de la ejecución explícita: 1 prueba correcta. Esta prueba se omite por defecto en la suite habitual para evitar conexiones o cambios de sesión involuntarios.

Ejecutar desde frontend en Ubuntu con Vite y Symfony disponibles:

```bash
read -r -p 'Usuario de prueba: ' STREAMIX_REAL_API_EMAIL
read -r -s -p 'Contraseña de prueba: ' STREAMIX_REAL_API_PASSWORD
export STREAMIX_REAL_API_EMAIL STREAMIX_REAL_API_PASSWORD
STREAMIX_REAL_API=1 npm run test:run -- src/features/auth/context/AuthProvider.real.test.tsx
unset STREAMIX_REAL_API_EMAIL STREAMIX_REAL_API_PASSWORD
```

Origen opcional: STREAMIX_REAL_API_ORIGIN; por defecto http://localhost:5173. Las credenciales se reciben por entorno y no deben almacenarse en archivos versionados.

## Límites

Solo se proporcionó una cuenta con roles ADMIN y USER. Los accesos de una cuenta exclusivamente ROLE_USER y de ROLE_SUPER_USER siguen cubiertos por las pruebas simuladas; requieren cuentas adicionales para repetirlos contra el backend real. No se esperó el vencimiento natural de una hora ni se provocaron fallos reales de red. Las condiciones de concurrencia, timeout y respuesta tardía siguen respaldadas por las pruebas automáticas simuladas.
