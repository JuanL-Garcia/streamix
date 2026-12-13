**Language / Idioma:** [English](seeding.md) · [Español](../../symfony/seeders/README.md)

# Streamix initial data

From the project root, after applying migrations:

```bash
docker compose exec php php bin/console app:seed:initial
```

This loads 18 tags with Spanish and English translations. It creates a verified superuser only if none exists.

| Field | Initial value |
| --- | --- |
| Name | Usuario |
| Email | test@test.com |
| Password | `Super_User999` |
| Role | `ROLE_SUPER_USER` |
| Interface language | English |

Choose credentials before creating the account with these options. The terminal prompts for a password without displaying it.

```bash
docker compose exec php php bin/console app:seed:initial --email=admin@example.com --username=Administrator --ask-password
```

If you use default credentials, change email and password through **Manage account** after signing in. Changing email requires verification of the new address.

The command can run again. It preserves an existing superuser and saved translations. If there is no superuser but the requested email belongs to another account, choose a different email.

[Installation guide](../../README.en.md) · [Technical index](architecture.md)
