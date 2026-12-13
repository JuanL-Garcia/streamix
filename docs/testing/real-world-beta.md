# Uso diario de la beta de Streamix

Fecha del reporte · 12 de diciembre de 2026.

## Procedencia

El propietario informó que durante la última semana utilizó la plataforma para cargar contenido y reproducir videos sin problemas en los recorridos descritos abajo. Es evidencia de uso real comunicada por el propietario, complementaria a la [instalación limpia](installation-beta-2026-11-24.md) y las pruebas automatizadas. No se inventaron mediciones de rendimiento, horas de uso, volúmenes de carga, versiones de navegador ni formatos que no fueron proporcionados.

## Dispositivos y recorridos reportados

| Entorno | Recorrido | Resultado informado |
| --- | --- | --- |
| Motorola Edge 30 Fusion | Acceso y reproducción desde la red local | Funcional en uso diario. |
| PC Acer Nitro 5 | Uso de la plataforma y reproducción | Funcional en uso diario. |
| iPad de sexta generación | Acceso y reproducción | Funcional en uso diario. |
| Smart TV LG de 43 pulgadas | Duplicación de pantalla desde el Edge 30 Fusion | Imagen y audio funcionales según el reporte. |

La duplicación de pantalla depende del sistema del dispositivo y del televisor. No significa que Streamix disponga de una aplicación nativa para TV, Chromecast o AirPlay de video directo.

## Límites conocidos

- El navegador integrado de la LG 43UM7310PUA con webOS 4.x mostró una pantalla blanca. La configuración actual de Vite y los estilos modernos no se consideran validados en ese navegador.
- La duplicación desde el iPad llegó a funcionar, pero conserva su proporción de pantalla y puede dejar franjas en la TV. No equivale a transmisión directa del video mediante AirPlay.
- La beta continúa sirviendo el frontend con Vite fuera de Docker. La entrega estática compilada mediante Nginx sigue pendiente.
- El diagnóstico anterior de un episodio concreto identificó fotogramas corruptos en el original. FFmpeg detiene la preparación con la política estricta actual; no se presenta este caso como un fallo general de reproducción ni se garantiza reparar archivos dañados.
- Esta experiencia no certifica todos los navegadores, resoluciones, códecs o dispositivos. La reproducción, la conectividad de WSL y la capacidad de procesamiento dependen de cada instalación.

## Conclusión de alcance

Se puede describir Streamix 0.1.0-beta.1 como una beta funcional para uso diario en red local, con los dispositivos y límites indicados. No constituye una certificación de compatibilidad universal ni un despliegue preparado para exposición pública en Internet.

[Manual de instalación](../../README.md) · [Installation guide](../../README.en.md)
