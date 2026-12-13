# Sincronización de reproducción en React

## Implementación

- `frontend/src/features/playback/sync/PlaybackLive.ts`: SSE privado por usuario, autorización por API, renovación de cookie antes de caducar, reconexión con espera progresiva, recuperación por API, validación del origen/canal y comparación decimal con `BigInt`.
- `PlaybackSyncProvider.tsx`: conserva la conexión al renovar credenciales y la cierra al salir/cambiar de cuenta; montado en `AppRoutes`.
- `ProgressWriter.ts`: guardados ordenados por sesión/secuencia, reintentos idempotentes, cambios pendientes agrupados y salida con `keepalive` solo si hay trabajo sin confirmar.
- `CatalogPlayer.tsx`: restauración inicial, IDs persistentes de pistas y conservación de la reproducción activa ante eventos remotos. Una revisión remota posterior recibida en pausa invalida reintentos locales anteriores.
- `HomePage.tsx`: actualización de Continuar viendo mediante la API, sin introducir tarjetas SSE sin validar publicación/permisos y descartando respuestas atrasadas.

No requiere migraciones ni reiniciar workers. El proxy de desarrollo ya incluye `/.well-known/mercure`; el servidor desplegado debe servir ese endpoint en el mismo origen y mantener habilitado el publicador outbox existente.

## Pruebas automatizadas

Desde `frontend`:

```sh
npx vitest run src/features/playback/sync src/features/home/components src/app/AppRoutes.preferences.test.tsx
npx playwright test e2e/playback-sync.spec.ts e2e/player-navigation.spec.ts
npm run build
```

Los tests de sincronización cubren revisiones mayores que `Number.MAX_SAFE_INTEGER`, duplicados, eventos atrasados o de otro usuario, URL/canal inesperados, renovación, reconexión, fallos temporales de recuperación, GET atrasado frente a SSE, logout/cambio de cuenta, renovación de credenciales sin reconstrucción, reintentos con la misma secuencia, saltos hacia atrás, persistencia de pistas y cierre pausado sin sobrescritura.

La prueba de Chromium abre dos pestañas, utiliza `EventSource` nativo con respuestas SSE y API simuladas, verifica Continuar viendo y mantiene la posición del reproductor pausado tras otra revisión remota. La decodificación de media y el hub/outbox real no forman parte de este fixture. Las pruebas de navegación existentes verifican también controles, fullscreen y selección de capítulos en español e inglés.

## Verificación con la instalación real

1. Iniciar sesión con el mismo usuario en dos navegadores; abrir el catálogo en uno y reproducir un video en el otro.
2. Adelantar o retroceder, pausar y comprobar que Continuar viendo cambia sin recargar. Abrir el video en otra pestaña debe recuperar el último avance.
3. Dejar una pestaña pausada, guardar otra posición desde el otro dispositivo y cerrar la pestaña pausada. Comprobar que su posición antigua no sustituye el nuevo avance.
4. Interrumpir y restaurar la red: la conexión debe reautorizarse y recuperar el estado actual por API. Renovar credenciales no debe volver a reproducir un video pausado.
5. Cerrar sesión: debe desaparecer la conexión SSE y no reconectarse con el usuario anterior.

La actualización remota afecta al avance guardado y al catálogo, nunca fuerza un salto, reproducción ni pausa en el video que ya está abierto. No se usa el máximo histórico: una acción local posterior puede disminuir el avance guardado.
