**Elige tu idioma / Choose your language:** [Español](README.md) · [English](../../docs/en/seeding.md)

# Datos iniciales de Streamix

Desde la raíz del proyecto y con las migraciones aplicadas, ejecuta el comando de inicialización.

```bash
docker compose exec php php bin/console app:seed:initial
```

El comando carga 18 etiquetas con traducciones al español e inglés. Crea un superusuario verificado si la base aún no tiene uno.

| Campo | Valor inicial |
| --- | --- |
| Nombre | Usuario |
| Correo | test@test.com |
| Contraseña | `Super_User999` |
| Rol | `ROLE_SUPER_USER` |
| Idioma de la interfaz | Inglés |

Para elegir las credenciales antes de crear la cuenta, usa las siguientes opciones. La terminal solicitará la contraseña sin mostrarla.

```bash
docker compose exec php php bin/console app:seed:initial --email=admin@example.com --username=Administrador --ask-password
```

Si usas las credenciales iniciales, cambia el correo y la contraseña desde **Administrar cuenta** después de iniciar sesión. El cambio de correo requiere verificar la dirección nueva.

Puedes ejecutar el comando de nuevo. Conserva el superusuario existente y las traducciones ya guardadas. Si aún falta el superusuario y el correo solicitado ya pertenece a otra cuenta, usa un correo distinto.
