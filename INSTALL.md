# Guia de Instalação e Manutenção (Docker)

> Instalar, atualizar e gerenciar o Portal Acadêmico em Docker — sem Node.js, sem npm, sem PostgreSQL no host.

---

## Arquitetura do deployment

| Serviço | Imagem | Porta exposta | Volume |
|---|---|---|---|
| `app` | `escola-app:latest` (build multi-stage) | `3000` (configurável) | `releases_data` |
| `postgres` | `postgres:16-alpine` | nenhuma (só rede Docker) | `pg_data` |
| `backup` | `postgres:16-alpine` | nenhuma | `backup_data` |

- **Secrets nunca vão para a imagem**: o `.env` do host é montado em `/app/.env` (somente leitura) e lido pelo Next.js e pelo Prisma CLI.
- **Dados persistem em volumes**: `pg_data` (banco) e `backup_data` (backups) **nunca** são recriados nem apagados por instalar, atualizar ou reiniciar.
- **Migrações**: aplicadas automaticamente no startup do container (`prisma migrate deploy`, idempotente).

---

## Pré-requisitos

Somente o **Docker** (com Compose):

- **Windows**: [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- **macOS**: [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- **Linux**:
  ```bash
  # Debian/Ubuntu
  curl -fsSL https://get.docker.com | sh
  sudo systemctl start docker
  ```

Confirme:

```bash
docker --version
docker compose version
```

> **Não é necessário** instalar Node.js, npm ou PostgreSQL no host — tudo acontece dentro das imagens.

O instalador **não usa `node_modules` nem `.next` do host**: o build roda 100% dentro do Docker, a partir do `package-lock.json` (os próprios diretórios são excluídos do contexto de build pelo `.dockerignore`). Se houver `node_modules` ou `.next` na pasta do repositório — por exemplo, de um `npm install` feito por acidente — o instalador os remove para manter o workspace limpo. Eles só existem dentro da imagem.

---

## Instalação

**1. Obter o repositório**

```bash
git clone <url-do-repositorio>
cd portal-acadêmico
```

**2. Rodar o instalador**

Windows (PowerShell):

```powershell
.\install.ps1 -NonInteractive
```

macOS / Linux:

```bash
./install.sh --non-interactive
```

### Opções

| Windows | Linux/macOS | Descrição |
|---|---|---|
| `-NonInteractive` | `--non-interactive` | Sem prompts (usa padrões sensatos) |
| `-PublicUrl <url>` | `--public-url <url>` | URL pública (proxy reverso / Cloudflare) — define `NEXTAUTH_URL` |
| `-Port <n>` | `--port <n>` | Porta publicada da aplicação (padrão 3000) |

Exemplo com URL pública:

```powershell
.\install.ps1 -NonInteractive -PublicUrl https://escola.exemplo.com
```

### O que o instalador faz

1. Verifica o Docker e se a porta está livre.
2. Cria o `.env` com segredos aleatórios (`POSTGRES_PASSWORD`, `NEXTAUTH_SECRET`, `DATABASE_URL`) — **em re-execuções os valores existentes são preservados**.
3. Builda a imagem de produção (`docker compose build`).
4. Sobe os containers (`docker compose up -d`) e espera o app ficar saudável.
5. Cria o primeiro backup.

---

## Primeiro acesso (onboarding)

Na primeira execução o banco está vazio e o portal mostra automaticamente o assistente em <http://localhost:3000>:

1. **Criar o administrador** — nome, e-mail e senha.
2. **Definir os dados da escola** — importa um relatório do **SigEduc** (`.xlsx`) ou digita manualmente (ano letivo, turmas e disciplinas; os 4 bimestres são criados automaticamente).
3. **Entrar no sistema** com as credenciais criadas.

> O assistente só aparece quando não existe ano letivo ativo. Não há usuários padrão: o administrador é criado aqui.

---

## Variáveis de ambiente (`.env`)

| Variável | Origem | Descrição |
|---|---|---|
| `POSTGRES_PASSWORD` | gerado (aleatório) | Senha do usuário `escolar` no Postgres |
| `DATABASE_URL` | gerado | `postgresql://escolar:<senha>@postgres:5432/escolar_db` (sempre rede Docker) |
| `NEXTAUTH_URL` | `-PublicUrl` / `http://localhost:3000` | URL pública; use `https://…` atrás de proxy |
| `NEXTAUTH_SECRET` | gerado (aleatório) | Secret do NextAuth (JWT) |
| `BACKUP_RETENTION_DAYS` | padrão 7 | Dias de retenção dos backups |

O `.env` nunca é versionado no Git e é o único local onde segredos vivem.

---

## Atualização

```powershell
.\update.ps1          # Windows (com backup prévio)
.\update.ps1 -SkipBackup
```

```bash
./update.sh            # macOS/Linux (com backup prévio)
./update.sh --skip-backup
```

O que acontece:

1. **Backup prévio** (pule com `-SkipBackup` / `--skip-backup`).
2. Build da nova imagem.
3. `docker compose up -d` — o app reinicia e aplica **migrações pendentes** automaticamente.
4. Verificação de saúde (até 180s).

**Nunca** apaga o banco, o `.env` ou os backups. Se o build falhar, a versão atual continua em andamento.

---

## Comandos de gestão

Windows (`manage.ps1`) / macOS/Linux (`manage.sh`):

| Comando | Ação |
|---|---|
| `start` | Sobe os containers |
| `stop` | Para os containers |
| `restart` | Reinicia os containers |
| `logs` | Últimos 100 linhas de log |
| `logs -Follow` / `logs --follow` | Logs em tempo real |
| `health` | Estado dos containers + verificação HTTP em `/login` |
| `status` | `docker compose ps` |
| `backup` | Cria um backup manual |
| `list-backups` | Lista os backups disponíveis |
| `restore -File <arquivo>` | Restaurar um backup (com confirmação; `-Yes` em modo não interativo) |

Exemplos:

```powershell
.\manage.ps1 health
.\manage.ps1 restore -File /var/backups/escola_backup_20260101_120000.dump -Yes
```

```bash
./manage.sh backup
./manage.sh restore --file /var/backups/escola_backup_20260101_120000.dump --yes
```

> O restore **para a aplicação antes** e sobe de novo depois. O backup prévio recomendado é `.\manage.ps1 backup`.

---

## Backups

- **Automáticos**: a cada 24h (configurável com `BACKUP_INTERVAL_SECONDS` no serviço `backup` do compose) e o primeiro na instalação.
- **Formato**: `pg_dump -Fc` (custom format) em `/var/backups/escola_backup_<data>_<hora>.dump`.
- **Retenção**: `BACKUP_RETENTION_DAYS` dias (padrão 7), aplicado a cada backup.
- **Armazenamento**: volume `backup_data` — persiste independentemente do container.

Comandos manuais (directamente no Docker):

```bash
docker compose run --rm backup sh /scripts/backup.sh
docker compose run --rm backup sh /scripts/list-backups.sh
docker compose run --rm backup sh /scripts/restore.sh /var/backups/escola_backup_20260101_120000.dump --yes
```

> O restore exige `--yes` em modo não interativo; sem a flag, o script pede `YES` explicitamente.

---

## Atrás de proxy reverso / Cloudflare (HTTPS)

A aplicação escuta em `3000` na rede Docker. O proxy (Nginx Proxy Manager) e o Cloudflare Tunnel encaminham o tráfego para o **nome do container** `escola_app:3000`, **não** para o IP do host nem para `localhost`. Para isso funcionar, o container `app` precisa estar na mesma rede do proxy.

### Rede compartilhada (obrigatória)

O `docker-compose.yml` já declara que o serviço `app` está nas redes `escola_default` (para falar com o `postgres`) e `proxy` (compartilhada com o Nginx Proxy Manager e o cloudflared). A rede `proxy` é marcada como `external`: ela é criada pelo stack do NPM e este stack nunca a cria nem apaga.

> ⚠️ **Não** use o IP do host (ex.: `192.168.x.x:3000`) nem `localhost:3000` como alvo do proxy. O Docker Desktop (WSL2) expõe as portas publicadas apenas no loopback (`127.0.0.1`), então o IP da LAN **não** é alcançável a partir do container do NPM — isso gera 502. Use sempre o nome do container `escola_app` na rede `proxy`.

### Nginx Proxy Manager

1. Crie um **Proxy Host** com o domínio público (ex.: `mamede.rafaelb.com.br`).
2. Alvo: `escola_app` na porta `3000`.
3. Ative **Trust forwarded protocol** (em *Advanced*). O Cloudflare Tunnel entrega HTTP puro ao NPM com o header `X-Forwarded-Proto: https`; sem essa opção o NPM redireciona `http → https` em loop (301 infinito).
4. Anexe o certificado do domínio e mantenha *Force SSL* ativo (o NPM serve o TLS).

### Cloudflare Tunnel

O tunnel entrega **HTTP puro** para `escola_app:3000` (rede `proxy`). O TLS é terminado pelo NPM, não pelo app.

### `NEXTAUTH_URL`

Depois, defina `NEXTAUTH_URL` para a URL pública:

```powershell
.\install.ps1 -NonInteractive -PublicUrl https://seu-dominio.com
# ou, manualmente, edite o .env:
# NEXTAUTH_URL=https://seu-dominio.com
```

> **Importante**: `NEXTAUTH_URL` é lido no startup do container. Se você mudar o valor no `.env`, **recrie** o container para o NextAuth usar a nova URL — apenas `restart` não atualiza. Use `docker compose up -d --force-recreate app` (o instalador/atualizador já recria). Senão, o NextAuth continua usando `http://localhost:3000` e o login redireciona o navegador para o seu `localhost` (e falha).

Isso faz o NextAuth emitir cookies com `Secure` e os callbacks apontarem para `https://seu-dominio.com`. Não é necessário nenhum outro ajuste na aplicação.

---

## Solução de problemas

| Sintoma | Causa provável / solução |
|---|---|
| `docker compose build` falha | Confira os logs acima do erro; verifique `docker compose logs` após o build. |
| App não responde em `/login` | `docker compose logs app` — verifique se o Postgres subiu (`docker compose logs escola_postgres` deve mostrar `database is ready`). |
| `ECONNREFUSED` no banco | O container `postgres` está subindo; espere o healthcheck ou `docker compose up -d` de novo. |
| 502 no proxy (NPM) | O alvo do proxy aponta para o IP do host/`localhost`, que não é alcançável do container do NPM. Aponte para `escola_app:3000` e garanta que o app está na rede `proxy`. |
| 301 infinito / redirect loop para HTTPS | O NPM não confia em `X-Forwarded-Proto`. Ative *Trust forwarded protocol* no proxy host (o tunnel entrega HTTP puro). |
| Login cai no navegador para `localhost:3000` | `NEXTAUTH_URL` não é o URL público (ou o container não foi recriado após editar o `.env`). Defina `NEXTAUTH_URL=https://…` e `docker compose up -d --force-recreate app`. |
| Login falha após mudar de porta | Atualize `NEXTAUTH_URL` no `.env` para a nova porta/URL e `.\manage.ps1 restart`. |
| Migrations pendentes não aplicadas | O app aplica no startup; force com `docker compose restart app`. |
| Porta 3000 em uso | Pare o processo (dev server) ou use `-Port <n>` / `--port <n>`. |
| Reset total (apagar tudo) | ⚠️ `docker compose down` → `docker volume rm pg_data backup_data` → `docker compose up -d`. **Isso apaga todos os dados e backups.** |

---

## Referências

- `Dockerfile` — build multi-stage (deps → builder → runner).
- `docker-compose.yml` — serviços e volumes.
- `.env.example` — modelo do `.env`.
- `docker-entrypoint.sh` — startup: espera o banco, aplica migrações, sobe o servidor.
- `scripts/` — backup, listagem e restore.
