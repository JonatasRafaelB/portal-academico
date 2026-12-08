#!/usr/bin/env bash
# =============================================================================
# update.sh — atualiza a aplicação em Docker sem perder dados (macOS / Linux).
#
#   1. Faz um backup prévio (opcional — desative com --skip-backup)
#   2. Builda a nova imagem
#   3. Sobe os containers (o app reinicia; migrações pendentes são aplicadas
#      automaticamente no startup)
#   4. Verifica a saúde da aplicação
#
# O banco de dados (volume pg_data), o .env e os backups (volume backup_data)
# nunca são apagados nem recriados.
#
# Uso:
#   ./update.sh                # com backup prévio
#   ./update.sh --skip-backup  # sem backup prévio
#   ./update.sh --non-interactive
# =============================================================================
set -euo pipefail

NON_INTERACTIVE=0
SKIP_BACKUP=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --non-interactive) NON_INTERACTIVE=1; shift ;;
    --skip-backup) SKIP_BACKUP=1; shift ;;
    *) echo "[update] ERRO: opção desconhecida: $1" >&2; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

write_step() { echo; echo "[update] $*"; }
write_ok()   { echo "[update] $*"; }
write_err()  { echo "[update] ERRO: $*" >&2; }

# ---------------------------------------------------------------------------
# 0. Limpeza do workspace
#    O build em Docker é totalmente autocontido: o `npm ci` roda dentro do
#    container a partir do lockfile, e o .dockerignore já exclui
#    node_modules/.next do contexto de build. Esses diretórios no host nunca
#    são usados pela atualização (e podem ocupar centenas de MB). Remove-se
#    para manter a pasta limpa. A falha em remover não impede a atualização.
# ---------------------------------------------------------------------------
write_step "Preparando o workspace..."
for dir in node_modules .next; do
  if [[ -d "$SCRIPT_DIR/$dir" ]]; then
    rm -rf "$SCRIPT_DIR/$dir" 2>/dev/null || true
    if [[ -d "$SCRIPT_DIR/$dir" ]]; then
      write_ok "Aviso: $dir não pôde ser removido (a atualização continua)."
    else
      write_ok "Removido $dir (artefato de build, não usado pelo Docker)."
    fi
  fi
done

# ---------------------------------------------------------------------------
# 1. Pré-requisitos
# ---------------------------------------------------------------------------
write_step "Verificando pré-requisitos..."
if ! docker info >/dev/null 2>&1; then
  write_err "Docker não encontrado ou daemon desligado."
  exit 1
fi
ENV_FILE="$SCRIPT_DIR/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  write_err "O arquivo .env não existe. Rode ./install.sh primeiro."
  exit 1
fi
write_ok "Pré-requisitos ok."

# ---------------------------------------------------------------------------
# 2. Backup prévio (opcional)
# ---------------------------------------------------------------------------
if [[ $SKIP_BACKUP -eq 1 ]]; then
  write_ok "Backup prévio pulado (--skip-backup)."
else
  write_step "Criando backup prévio..."
  if ! docker compose run --rm backup sh /scripts/backup.sh; then
    write_err "O backup prévio falhou — atualização cancelada (os dados continuam seguros)."
    exit 1
  fi
  write_ok "Backup prévio criado."
fi

# ---------------------------------------------------------------------------
# 3. Build da nova imagem
# ---------------------------------------------------------------------------
write_step "Buildando a imagem (docker compose build)..."
if ! docker compose build; then
  write_err "O build da imagem falhou. A versão atual continua em andamento."
  exit 1
fi

# ---------------------------------------------------------------------------
# 4. Restart dos containers (o app reaplica migrações pendentes)
# ---------------------------------------------------------------------------
write_step "Sobendo os containers (docker compose up -d)..."
if ! docker compose up -d; then
  write_err "Falha ao subir os containers. A versão atual continua em andamento."
  exit 1
fi
write_ok "Containers subidos."

# ---------------------------------------------------------------------------
# 5. Aguardar o app ficar saudável
# ---------------------------------------------------------------------------
write_step "Aguardando o app ficar saudável (http://localhost:3000/login)..."
healthy=0
for _ in $(seq 1 90); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:3000/login" --max-time 5 || true)"
  if [[ "$code" == "200" ]]; then healthy=1; break; fi
  sleep 2
done
if [[ $healthy -ne 1 ]]; then
  write_err "O app não respondeu em até 180s. Verifique os logs: docker compose logs app"
  exit 1
fi
write_ok "Aplicação saudável com a nova versão."

# ---------------------------------------------------------------------------
# Resumo
# ---------------------------------------------------------------------------
write_step "Resumo"
write_ok "Atualização concluída. Dados, .env e backups preservados."
write_ok "Aplicação: http://localhost:3000"
write_ok "Comandos de gestão: ./manage.sh <start|stop|restart|logs|health|status|backup|list-backups|restore>"
