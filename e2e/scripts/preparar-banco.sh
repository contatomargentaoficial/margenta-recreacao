#!/usr/bin/env bash
# Monta o banco de TESTE (Supabase local em Docker) do zero, na mesma ordem
# em que as migrações foram rodadas em produção.
# Uso: bash e2e/scripts/preparar-banco.sh   (depois de `supabase start --workdir e2e`)
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
CONTAINER="${E2E_DB_CONTAINER:-supabase_db_margenta-e2e}"
MIG="$RAIZ/supabase/migrations"

# Ordem dos pré-requisitos (cada arquivo diz o seu no cabeçalho).
ORDEM=(
  "20261212_auth.sql"
  "20261212_rls.sql"
  "20261212_talentos.sql"
  "20261212_assinaturas.sql"
  "20261212_escala_real.sql"
)

rodar() {
  echo "==> $(basename "$1")"
  docker exec -i "$CONTAINER" psql -q -U postgres -d postgres -v ON_ERROR_STOP=1 < "$1"
}

rodar "$RAIZ/supabase/schema.sql"

declare -A feito=()
for f in "${ORDEM[@]}"; do
  rodar "$MIG/$f"
  feito["$f"]=1
done

# Migrações novas (ainda fora da lista) entram em ordem de nome.
for caminho in $(ls "$MIG"/*.sql | sort); do
  f="$(basename "$caminho")"
  if [[ -z "${feito[$f]:-}" ]]; then
    rodar "$caminho"
  fi
done

# PostgREST relê o esquema para enxergar tabelas e funções novas.
echo "NOTIFY pgrst, 'reload schema';" | docker exec -i "$CONTAINER" psql -q -U postgres -d postgres
echo "Banco de teste pronto."
