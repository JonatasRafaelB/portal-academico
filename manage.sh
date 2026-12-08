#!/usr/bin/env bash
# =============================================================================
# manage.sh — comandos de gestão do deployment Docker da Escola (macOS / Linux).
#
# Uso:
#   ./manage.sh <comando> [opções]
#
#   ./manage.sh start                    # sobe os containers
#   ./manage.sh stop                     # para os containers
#   ./manage.sh restart                  # reinicia os containers
#   ./manage.sh logs                     # logs (últimos 100 linhas)
#   ./manage.sh logs --follow            # logs em tempo real
#   ./manage.sh health                   # estado dos containers + verificação HTTP
#   ./manage.sh status                   # estado dos containers
#   ./manage.sh backup                   # cria um backup manual
#   ./manage.sh list-backups             # lista os backups disponíveis
#   ./manage.sh restore --file <arquivo> # restaura um backup (com confirmação)
#
# Exemplo:
#   ./manage.sh restore --file /var/backups/escola_backup_20260101_120000.dump
# =============================================================================
set -euo pipefail

NON_INTERACTIVE=0
YES=0
FOLLOW=0
FILE=""

if [[ $# -lt 1 ]]; then
  echo "[manage] ERRO: informe um comando." >&2
  echo "Comandos disponíveis: start, stop, restart, logs, health, status, backup, list-backups, restore" >&2
  exit 1
fi

COMMAND="$1"
shift

while [[ $# -gt 0 ]]; do
  case "$1" in
    --non-interactive) NON_INTERACTIVE=1; shift ;;
    --yes) YES=1; shift ;;
    --follow) FOLLOW=1; shift ;;
    --file) FILE="${2:?--file requer um valor}"; shift 2 ;;
    *) echo "[manage] ERRO: opção desconhecida: $1" >&2; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

write_ok()  { echo "[manage] $*"; }
write_err() { echo "[manage] ERRO: $*" >&2; }

case "$COMMAND" in
  start)
    echo "[manage] Subindo os containers (docker compose up -d)..."
    exit "$(docker compose up -d)"
    ;;
  stop)
    echo "[manage] Parando os containers (docker compose stop)..."
    exit "$(docker compose stop)"
    ;;
  restart)
    echo "[manage] Reiniciando os containers (docker compose restart)..."
    exit "$(docker compose restart)"
    ;;
  logs)
    if [[ $FOLLOW -eq 1 ]]; then
      echo "[manage] Logs em tempo real (Ctrl+C para sair)..."
      docker compose logs --tail=100 --follow
    else
      echo "[manage] Últimos 100 linhas de log..."
      docker compose logs --tail=100
    fi
    ;;
  health)
    docker compose ps
    if curl -s -o /dev/null --max-time 5 "http://localhost:3000/login"; then
      write_ok "Aplicação saudável (HTTP 200)"
    else
      write_err "A aplicação não respondeu em http://localhost:3000/login"
      exit 1
    fi
    ;;
  status)
    exit "$(docker compose ps)"
    ;;
  backup)
    docker compose run --rm backup sh /scripts/backup.sh
    ;;
  list-backups)
    docker compose run --rm backup sh /scripts/list-backups.sh
    ;;
  restore)
    if [[ -z "$FILE" ]]; then
      echo "[manage] Backups disponíveis:"
      docker compose run --rm backup sh /scripts/list-backups.sh
      if [[ $NON_INTERACTIVE -eq 1 ]]; then
        write_err "O comando restore requer --file em modo não interativo."
        exit 1
      fi
      read -r -p "Informe o caminho do backup (ex.: /var/backups/escola_backup_20260101_120000.dump) " FILE
      if [[ -z "$FILE" ]]; then
        write_ok "Restore cancelado."
        exit 0
      fi
    fi

    if [[ $YES -ne 1 ]]; then
      if [[ $NON_INTERACTIVE -eq 1 ]]; then
        write_err "O comando restore requer --yes em modo não interativo."
        exit 1
      fi
      read -r -p "Digite YES para confirmar a restauração de $FILE " CONFIRM
      if [[ "$CONFIRM" != "YES" ]]; then
        write_ok "Restore cancelado."
        exit 0
      fi
    fi

    echo "[manage] Parando a aplicação..."
    docker compose stop app
    echo "[manage] Restaurando o banco de dados..."
    if ! docker compose run --rm backup sh /scripts/restore.sh "$FILE" --yes; then
      write_err "O restore falhou."
      exit 1
    fi
    echo "[manage] Restauração concluída. Subindo a aplicação..."
    docker compose up -d app
    ;;
  *)
    write_err "Comando desconhecido: $COMMAND"
    echo "Comandos disponíveis: start, stop, restart, logs, health, status, backup, list-backups, restore"
    exit 1
    ;;
esac
