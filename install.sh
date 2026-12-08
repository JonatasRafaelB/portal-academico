#!/usr/bin/env bash
# =============================================================================
# install.sh — instala a aplicação Escola em Docker de forma totalmente
# automatizada (macOS / Linux).
#
#   1. Verifica o Docker
#   2. Cria o .env (com segredos aleatórios) se não existir, preservando
#      valores já existentes em re-execuções
#   3. Builda a imagem e sobe os containers (app + postgres + backup)
#   4. Aguarda o app ficar saudável e cria o primeiro backup
#
# Uso:
#   ./install.sh                        # modo interativo
#   ./install.sh --non-interactive      # sem prompts (padrões sensatos)
#   ./install.sh --public-url https://… # URL pública (proxy/Cloudflare)
#   ./install.sh --port 3000            # porta publicada da aplicação
# =============================================================================
set -euo pipefail

NON_INTERACTIVE=0
PUBLIC_URL=""
PORT=3000

while [[ $# -gt 0 ]]; do
  case "$1" in
    --non-interactive) NON_INTERACTIVE=1; shift ;;
    --public-url) PUBLIC_URL="${2:?--public-url requer um valor}"; shift 2 ;;
    --port) PORT="${2:?--port requer um valor}"; shift 2 ;;
    *) echo "[install] ERRO: opção desconhecida: $1" >&2; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

write_step() { echo; echo "[install] $*"; }
write_ok()   { echo "[install] $*"; }
write_err()  { echo "[install] ERRO: $*" >&2; }

# ---------------------------------------------------------------------------
# 0. Limpeza do workspace
#    O build em Docker é totalmente autocontido: o `npm ci` roda dentro do
#    container a partir do lockfile, e o .dockerignore já exclui
#    node_modules/.next do contexto de build. Esses diretórios no host nunca
#    são usados pela instalação nem pelas atualizações (e podem ocupar
#    centenas de MB). Remove-se para manter a pasta limpa. A falha em remover
#    não impede a instalação — apenas avisa.
# ---------------------------------------------------------------------------
write_step "Preparando o workspace..."
for dir in node_modules .next; do
  if [[ -d "$SCRIPT_DIR/$dir" ]]; then
    rm -rf "$SCRIPT_DIR/$dir" 2>/dev/null || true
    if [[ -d "$SCRIPT_DIR/$dir" ]]; then
      write_ok "Aviso: $dir não pôde ser removido (a instalação continua)."
    else
      write_ok "Removido $dir (artefato de build, não usado pelo Docker)."
    fi
  fi
done

# ---------------------------------------------------------------------------
# 1. Docker deve estar instalado e o daemon rodando
# ---------------------------------------------------------------------------
write_step "Verificando Docker..."
if ! docker info >/dev/null 2>&1; then
  write_err "Docker não encontrado ou daemon desligado."
  write_err "Instale o Docker (https://docs.docker.com/get-docker/) e tente novamente."
  exit 1
fi
if ! docker compose version >/dev/null 2>&1; then
  write_err "Docker Compose não está disponível."
  exit 1
fi
write_ok "Docker disponível."

# ---------------------------------------------------------------------------
# 2. Porta da aplicação
# ---------------------------------------------------------------------------
port_in_use=0
if (exec 3<>"/dev/tcp/127.0.0.1/${PORT}") 2>/dev/null; then
  exec 3>&- 3<&-
  port_in_use=1
fi

if [[ $port_in_use -eq 1 ]]; then
  if [[ $NON_INTERACTIVE -eq 1 ]]; then
    write_err "A porta $PORT já está em uso (possivelmente um servidor de desenvolvimento). Liberar a porta e executar novamente."
    exit 1
  fi
  echo "[install] A porta $PORT já está em uso."
  read -r -p "Continuar mesmo assim? (s/n) " answer
  if [[ "$answer" != "s" && "$answer" != "S" ]]; then
    write_ok "Instalação cancelada."
    exit 0
  fi
fi

# ---------------------------------------------------------------------------
# 3. Geração do .env (preserva valores existentes)
# ---------------------------------------------------------------------------
ENV_FILE="$SCRIPT_DIR/.env"

get_env_var() {
  local file="$1" key="$2" line
  [[ -f "$file" ]] || return 1
  line=$(grep -E "^${key}=" "$file" | head -n 1) || return 1
  echo "${line#*=}"
}

set_env_var() {
  local file="$1" key="$2" value="$3"
  if [[ -f "$file" ]] && grep -qE "^${key}=" "$file"; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$file"
  else
    echo "${key}=${value}" >> "$file"
  fi
}

random_secret() {
  # Hex encoding (0-9a-f): always URL-safe, so the secret can be embedded in
  # the DATABASE_URL without special characters breaking the connection string.
  head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'
}

# Percent-encode a string for use inside a URL (e.g. a password in a
# DATABASE_URL). Only unreserved characters are left as-is; everything else is
# encoded as %XX. The driver decodes this back to the raw password on connect.
url_encode() {
  local s="$1" out="" i c code
  for ((i = 0; i < ${#s}; i++)); do
    c="${s:$i:1}"
    case "$c" in
      [A-Za-z0-9_.~\-]) out+="$c" ;;
      *) code=$(printf '%d' "'$c"); out+=$(printf '%%%02X' "$code") ;;
    esac
  done
  printf '%s' "$out"
}

if [[ -f "$ENV_FILE" ]]; then
  write_step "O .env já existe — preservando os valores existentes."
else
  write_step "Criando o .env com segredos aleatórios..."
fi

# POSTGRES_PASSWORD: do .env atual, do container existente ou gerado.
pg_password="$(get_env_var "$ENV_FILE" "POSTGRES_PASSWORD" || true)"
if [[ -z "$pg_password" ]]; then
  container_env="$(docker inspect --format '{{json .Config.Env}}' escola_postgres 2>/dev/null || true)"
  if [[ -n "$container_env" ]]; then
    pg_password="$(echo "$container_env" | tr ',' '\n' | grep '^"POSTGRES_PASSWORD=' | head -n 1 \
      | sed 's/^"POSTGRES_PASSWORD=//' | sed 's/"$//')"
  fi
fi
if [[ -z "$pg_password" ]]; then
  pg_password="$(random_secret)"
fi
set_env_var "$ENV_FILE" "POSTGRES_PASSWORD" "$pg_password"
# The password is percent-encoded for the URL so that special characters
# (e.g. the '/' or '=' of a base64 secret) never break the connection string.
set_env_var "$ENV_FILE" "DATABASE_URL" "postgresql://escolar:$(url_encode "$pg_password")@postgres:5432/escolar_db"

secret="$(get_env_var "$ENV_FILE" "NEXTAUTH_SECRET" || true)"
if [[ -z "$secret" ]]; then secret="$(random_secret)"; fi
set_env_var "$ENV_FILE" "NEXTAUTH_SECRET" "$secret"

public_url="$(get_env_var "$ENV_FILE" "NEXTAUTH_URL" || true)"
if [[ -z "$public_url" ]]; then
  public_url="${PUBLIC_URL:-http://localhost:${PORT}}"
fi
set_env_var "$ENV_FILE" "NEXTAUTH_URL" "$public_url"

retention="$(get_env_var "$ENV_FILE" "BACKUP_RETENTION_DAYS" || true)"
if [[ -z "$retention" ]]; then retention=7; fi
set_env_var "$ENV_FILE" "BACKUP_RETENTION_DAYS" "$retention"

write_ok "Arquivo .env pronto."

# ---------------------------------------------------------------------------
# 4. Build e start
# ---------------------------------------------------------------------------
write_step "Buildando a imagem (docker compose build)..."
if ! docker compose build; then
  write_err "O build da imagem falhou. Confira os logs acima."
  exit 1
fi

write_step "Sobendo os containers (docker compose up -d)..."
if ! docker compose up -d; then
  write_err "Falha ao subir os containers. Confira os logs acima."
  exit 1
fi
write_ok "Containers subidos."

# ---------------------------------------------------------------------------
# 5. Aguardar o app ficar saudável
# ---------------------------------------------------------------------------
write_step "Aguardando o app ficar saudável (http://localhost:${PORT}/login)..."
healthy=0
for _ in $(seq 1 60); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:${PORT}/login" --max-time 5 || true)"
  if [[ "$code" == "200" ]]; then healthy=1; break; fi
  sleep 2
done
if [[ $healthy -ne 1 ]]; then
  write_err "O app não respondeu em até 120s. Verifique os logs: docker compose logs app"
  exit 1
fi
write_ok "Aplicação saudável."

# ---------------------------------------------------------------------------
# 6. Primeiro backup
# ---------------------------------------------------------------------------
write_step "Criando o primeiro backup..."
if ! docker compose run --rm backup sh /scripts/backup.sh; then
  write_err "O backup inicial falhou (a aplicação continua funcionando)."
  exit 1
fi
write_ok "Backup inicial criado."

# ---------------------------------------------------------------------------
# Resumo
# ---------------------------------------------------------------------------
write_step "Resumo"
write_ok "Aplicação: http://localhost:${PORT}"
write_ok "Primeiro acesso: acesse a aplicação e crie o administrador no onboarding (nenhum usuário padrão)."
write_ok "Backups: diários, retenção de ${retention} dias (volume backup_data)."
write_ok "Comandos de gestão: ./manage.sh <start|stop|restart|logs|health|status|backup|list-backups|restore>"
write_ok "Atualizações: ./update.sh (com backup prévio opcional)."
