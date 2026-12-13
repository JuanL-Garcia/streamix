# Validación del registro React y valores iniciales

Fecha: 2026-10-15. Tarjeta 5: Implementar registro de usuarios en React.

## Resultados

- Frontend: 175 pruebas correctas en 17 archivos; 1 archivo de integración real con 1 prueba omitida por defecto.
- Nuevas pruebas del formulario: 17 casos permanentes en src/features/auth/components/RegisterForm.submit.test.tsx.
- Symfony: 3 pruebas unitarias correctas, 63 aserciones.
- Lint sin errores ni advertencias. Build comprobado junto con la suite.

## Cobertura del formulario

Payload exacto con username/email recortados, contraseña sin transformar e interfaceLocale del idioma seleccionado al enviar; no se envían confirmación, rol, tema ni preferencias de reproducción. Navegación con replace a verificación pendiente, limpieza de contraseñas y ausencia de cambios en el almacenamiento de sesión.

Se comprueban ambos idiomas, selección de otro idioma durante la espera, bloqueo de campos y doble envío, validaciones locales, contraseña multibyte y carácter nulo, aceptación de términos, correo duplicado, errores 422 por campo e idioma, traducción del error visible, fallos de red/respuesta/500 con resultado incierto, timeout y desmontaje con respuesta tardía.

## Cobertura de Symfony

- tests/Unit/Entity/UserDefaultsTest.php: tema y preferencias de audio/subtítulos null, subtítulos desactivados y ROLE_USER.
- tests/Unit/Controller/RegisterControllerDefaultsTest.php: dos casos es/en que ejecutan el controlador real con repositorio, EntityManager, hasher y EmailVerifier simulados. Comprueban el usuario entregado a persist, llamada a flush, idioma del correo y destinatario, cuenta sin verificar, hash y respuesta 201 sin token ni contraseña. Los campos roles/theme/preferencias enviados por el cliente no sustituyen los valores impuestos por el controlador.

## Repetir

Desde frontend:

```bash
npm run test:run -- src/features/auth/components/RegisterForm.submit.test.tsx
npm run lint
npm run test:run
npm run build
```

Desde la raíz:

```bash
docker compose exec -T php php vendor/bin/phpunit tests/Unit
```

## Límites

Las pruebas automatizadas descritas arriba no crearon cuentas ni enviaron correos: los tests PHP verifican valores entregados a Doctrine con dependencias simuladas. La integración real se realizó después y se registra en la sección siguiente. No se modificó código de producción al documentar esta evidencia. Los enlaces de términos/privacidad siguen siendo una dependencia pendiente para publicación.

## Integración real y evidencia del usuario

### Creación y persistencia comprobadas por el agente

Se consultó MySQL antes de enviar el registro: el correo de prueba no existía. Se realizó una única petición POST /api/register con los datos autorizados y el idioma es. Symfony devolvió HTTP 201 con REGISTRATION_PENDING_VERIFICATION.

La consulta posterior a MySQL confirmó la cuenta ID 20 con:

| Campo | Valor verificado |
| --- | --- |
| Nombre | Prueba Integración |
| interface_locale | es |
| roles | ["ROLE_USER"] |
| preferred_audio_locale | NULL |
| preferred_subtitle_locale | NULL |
| subtitles_enabled | 0 |
| theme | NULL |
| is_verified | 0 antes de abrir el enlace |

Se comprobaron explícitamente los NULL mediante IS NULL para distinguirlos de cadenas vacías. La consulta no leyó contraseñas ni hashes. La cuenta se conservó para que el usuario completara la verificación; no se eliminó ni se modificó su rol.

### Correo y verificación comprobados por el usuario

El usuario confirmó la recepción del correo en Gmail y la conservación del diseño. También confirmó que al abrir el enlace la cuenta se verificó correctamente. La primera redirección a localhost:5173 mostró ERR_CONNECTION_REFUSED porque Vite estaba detenido; tras iniciarlo, el usuario confirmó que la pantalla de resultado quedó operativa. Este incidente no fue un fallo del registro ni de la verificación en Symfony.

### Registro desde React y correo duplicado

El usuario ejecutó ambos escenarios y aportó capturas en la conversación:

- Registro nuevo desde el formulario: se muestra la pantalla «Revisa tu correo», con instrucciones y enlace para volver al login.
- Correo duplicado: se mantiene el formulario y se marca el campo correo con «Ya existe una cuenta con este correo electrónico»; el aviso general también refleja el error.

Estas comprobaciones de navegador se registran como realizadas por el usuario y respaldadas por sus capturas, no como una automatización ejecutada por el agente. No se copian las capturas al repositorio ni a Trello porque contienen información de formulario; tampoco se registran credenciales en esta documentación.

## Criterios de aceptación

| Criterio de tarjeta 5 | Evidencia | Estado |
| --- | --- | --- |
| Campos y reglas del contrato, validación y errores por campo | Formulario, validación local y tests de envío | Cumplido |
| Idioma seleccionado para cuenta y correo | Tests es/en; persistencia real es y correo confirmado | Cumplido |
| Gestión de errores y bloqueo de duplicados | Tests de doble envío, 409/422/red/timeout y captura de duplicado real | Cumplido |
| Navegación a verificación pendiente | Tests con navegación REPLACE y captura real del usuario | Cumplido |
| Layout compartido y traducciones es/en | Componentes comunes, tests de idioma y capturas | Cumplido |
| Valores iniciales impuestos por Symfony | 3 tests PHP y consulta real MySQL | Cumplido |
| Correo y enlace de verificación | Confirmación del usuario en Gmail y navegador | Cumplido |

La tarjeta cumple su alcance funcional. La recepción real se verificó en Gmail y español; inglés tiene cobertura automatizada, sin afirmar revisión real del correo en inglés ni de otros clientes. Publicación de textos legales, otros clientes de correo, Smart TV y despliegue de producción quedan fuera de esta validación. No se ejecutó un nuevo registro al actualizar este documento, ni se repitieron las suites ya aprobadas por tratarse solo de documentación.
