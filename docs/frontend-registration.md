**Elige tu idioma / Choose your language:** [Español](frontend-registration.md) · [English](en/frontend-registration.md)

# Registro de usuarios en React

[Volver al README](../README.md) · [Validación y evidencia](testing/registration.md) · [Contrato Symfony](api/authentication.md)

## Comportamiento

RegisterPage y RegisterForm reutilizan AuthLayout y los campos compartidos del login. El usuario proporciona nombre, correo, contraseña y confirmación; se conserva el checkbox de aceptación de términos existente. La validación local complementa la validación definitiva de Symfony.

El formulario llama a authApi.register con username, email, password e interfaceLocale. El idioma se captura del proveedor de interfaz al enviar y se utiliza también en Accept-Language. Un cambio posterior del selector no cambia la solicitud en curso. Email y nombre se recortan; la contraseña se envía sin recortar ni transformar. Confirmación y términos no se envían como parte del contrato actual.

Durante el envío se bloquean los campos y se evita una segunda petición mediante referencia síncrona. La petición se cancela al desmontar y tiene timeout de 20 segundos. No hay reintentos automáticos.

Tras una respuesta 201 validada se limpian los campos de contraseña y se navega con replace a /verify-email/pending. El registro no autentica ni guarda token. No se incluyen contraseñas en navegación, URL, localStorage o sessionStorage.

Los errores de cliente y servidor se almacenan como claves traducibles. Un 409 señala el correo duplicado; los errores 422 se asignan a los campos conocidos. Los fallos de red, respuesta inválida, timeout y errores 5xx muestran resultado incierto: el backend guarda la cuenta antes de enviar el correo y la ausencia de respuesta no garantiza que no se haya creado.

## Valores iniciales de la cuenta

Symfony impone estos valores al registrar, independientemente de los valores adicionales enviados por un cliente:

- interfaceLocale: idioma seleccionado al enviar.
- preferredAudioLocale y preferredSubtitleLocale: null.
- subtitlesEnabled: false (0 en MySQL).
- theme: null.
- roles: [ROLE_USER].
- isVerified: false hasta completar el enlace firmado.

El cambio del valor inicial de subtitlesEnabled no altera preferencias de cuentas existentes. User establece false por defecto y RegisterController asigna explícitamente los valores del alta.

## Validación y límites

La evidencia detallada está en [pruebas de registro](testing/registration.md): 175 tests frontend correctos, una integración de sesión optativa omitida por defecto, 3 tests unitarios Symfony con 63 aserciones, lint/build correctos y registro real confirmado en MySQL. El usuario confirmó correo en Gmail, verificación, pantalla de resultado, registro desde React y correo duplicado, aportando capturas.

En desarrollo, Vite debe permanecer activo en localhost:5173 para que se abra la redirección posterior a verificar el correo. Los enlaces /terminos y /privacidad requieren contenido antes de publicar el registro. Esta tarjeta no implementa reenvío desde la pantalla pendiente ni validación adicional de clientes de correo o producción.
