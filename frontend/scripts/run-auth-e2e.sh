#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
compose=(docker compose -p streamapp-auth-e2e -f "$PWD/compose.regression.yaml" -f "$PWD/compose.auth-e2e.yaml")
# Sólo se detiene el proyecto de pruebas. Se conservan sus volúmenes para repetir.
cleanup() { "${compose[@]}" stop >/dev/null; }
trap cleanup EXIT
"${compose[@]}" up -d mysql redis mercure mailpit php
"${compose[@]}" exec -T php php tests/Support/prepare-regression.php
# La comprobación valida la conexión real a streaming_test antes de migrar.
ready=0
for ((attempt=0; attempt<30; attempt++)); do
  if curl --fail --silent http://127.0.0.1:18081/_e2e/health >/dev/null; then ready=1; break; fi
  sleep 1
done
if [[ "$ready" != 1 ]]; then echo 'El backend aislado no está disponible.' >&2; exit 1; fi
"${compose[@]}" exec -T php php bin/console doctrine:migrations:migrate --env=test --no-interaction --quiet
# Contadores y contextos exclusivamente del volumen streamapp-auth-e2e_regression_var.
"${compose[@]}" exec -T php php bin/console cache:pool:clear cache.rate_limiter cache.pending_verification --env=test
cd frontend
npm run test:e2e:typecheck
npm run test:e2e:browser -- "$@"
"${compose[@]}" exec -T php php vendor/bin/phpunit --cache-directory var/phpunit tests/Unit
"${compose[@]}" exec -T php php bin/console lint:yaml config translations
"${compose[@]}" exec -T php php bin/console lint:container
"${compose[@]}" exec -T php php -l tests/Support/auth-e2e-router.php
