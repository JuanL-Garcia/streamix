# Validación del contrato de autenticación

[Volver al README](../../README.md) · [Contrato](../api/authentication.md)

Registro documental: 12 de octubre de 2026. Las comprobaciones siguientes corresponden a esta conversación y al código revisado. No se agregó una suite permanente de autenticación.

## Comprobaciones reportadas por el usuario

El usuario confirmó resultados correctos para validaciones de login y registro, logout y rechazo posterior del token, envío/verificación del correo y presentación de la plantilla en su cliente. Son comprobaciones reportadas; no se atribuyen al arnés ejecutado por el agente.

La pantalla React se revisó en código y pasó npm run lint y npm run build usando Node de Ubuntu cargado mediante nvm. Eso no constituye una prueba visual automática ni valida navegación completa de extremo a extremo.

## Entorno usado por el agente

- Compose aislado: -p streamapp-regression -f compose.regression.yaml.
- APP_ENV=test; conexión confirmada con SELECT DATABASE(): streaming_test.
- MAILER_DSN=null://null: captura de mensajes mediante eventos de Mailer, sin entrega real.
- FRONTEND_URL=http://localhost:5173.
- Usuarios de fixtures con direcciones example.test; limpieza al finalizar.
- Código del arnés ejecutado por stdin, sin editar el código de aplicación ni crear tests versionados.
- Contenedores aislados detenidos al finalizar; base de desarrollo y cuentas reales no utilizadas.

La generación de un enlace vencido se hizo reduciendo temporalmente lifetime del helper dentro del proceso de prueba, firmando el enlace y restaurando el valor. No se alteró expires después de firmar.

## Resultados ejecutados

| Escenario | Evidencia |
| --- | --- |
| Firma alterada, es/en | 400, result invalid |
| Enlace firmado realmente vencido, es/en | 400, result expired |
| Rechazos no activan la cuenta, es/en | Correcto |
| Reenvío a cuenta pendiente, es/en | 202 y mensaje capturado |
| Plantilla renderizada, es/en | HTML con botón VML y texto traducido |
| Navegación HTML, es/en | 303; destino React con success y locale |
| Persistencia de verificación, es/en | is_verified=1 consultado directamente en BD |
| Repetición de enlace válido, es/en | 200, already_verified |
| Reenvío a cuenta verificada, es/en | 202 sin nuevo correo |
| Dirección inexistente | 202 genérico sin nuevo correo |
| id como arreglo | 400, invalid |
| Límite por dirección | 429 y Retry-After positivo |
| Límite por IP, tras corrección | Diez solicitudes 202; undécima 429, RATE_LIMITED y Retry-After positivo |

El bloque principal terminó con 23 comprobaciones satisfactorias y un fallo real del límite por IP. La causa fue $time() en lugar de time() en ResendVerificationController. Tras la corrección se repitió específicamente el límite por IP: pasó y Retry-After fue 90 segundos en esa ejecución. El valor es dinámico y no debe fijarse como expectativa.

Dos lecturas iniciales del estado del usuario usaron objetos Doctrine desactualizados; se reemplazó esa comprobación por consultas directas a BD, que confirmaron la persistencia es/en. Una lectura inicial del contexto del correo tampoco era válida después del renderizado; se verificó el HTML final capturado. Estos fueron ajustes del arnés, no defectos adicionales de la aplicación.

## Reproducibilidad

El arnés fue temporal y no está guardado. Estos comandos validan configuración, pero no reproducen por sí solos los escenarios HTTP anteriores:

```bash
docker compose -p streamapp-regression -f compose.regression.yaml up -d php
docker compose -p streamapp-regression -f compose.regression.yaml exec -T \
  -e MAILER_DSN=null://null -e FRONTEND_URL=http://localhost:5173 \
  php php bin/console doctrine:query:sql 'SELECT DATABASE()'
```

Confirmar streaming_test antes de preparar fixtures. Ejecutar los futuros tests de autenticación únicamente sobre ese entorno, con correo capturado, firma real, limpieza y límites independientes. No reutilizar contadores de desarrollo.

```bash
docker compose -p streamapp-regression -f compose.regression.yaml stop
```

No usar comandos de borrado de volúmenes ni vaciar tablas de desarrollo para estos escenarios.

## Límites y seguimiento

- No se validó entrega a servidores de correo reales ni apariencia automática en Outlook.
- El HTML con VML capturado no demuestra renderizado idéntico en todos los clientes.
- No se automatizó navegador → correo → redirección → login.
- No se repitió toda la suite después de corregir time(); solo el escenario fallido.
- No se probaron fallos de transporte del reenvío ni concurrencia del correo duplicado con este arnés.
- Falta convertir los escenarios en regresiones permanentes y estandarizar errores del firewall/renovación/preferencias.
- HLS nativo, Recordarme y entrega durable del correo siguen como ajustes identificados en el contrato.

La tarjeta de revisión del contrato puede evaluarse con documentación y evidencia de este alcance; no equivale a completar las tarjetas de integración React.
