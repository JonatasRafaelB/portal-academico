# Portal Acadêmico

> Gestão de notas e frequência escolar — aplicação web com **Next.js**, **PostgreSQL** e **Prisma**.

O Portal Acadêmico é um sistema web para o gerenciamento acadêmico de uma escola: registro e consulta de **notas bimestrais** e **frequência** dos alunos, com controle de acesso por **papéis** (Professor, Coordenador e Administrador).

![Dashboard do Portal Acadêmico](public/docs/screenshots/02-dashboard-professor.png)

---

## Stack técnica

| Componente | Tecnologia |
|---|---|
| Framework | Next.js 16 (App Router) |
| Linguagem | TypeScript |
| UI / CSS | Tailwind CSS 4 + componentes customizados |
| ORM | Prisma 7 |
| Banco de dados | PostgreSQL 16 |
| Autenticação | NextAuth 4 (estratégia JWT) |
| Exportação | ExcelJS (planilhas `.xlsx`) |

---

## Papéis e permissões

O sistema autentica por e-mail/senha e usa **papéis** que determinam o que cada usuário pode ver e fazer. Todas as rotas de API já retornam dados **escopados pelo papel** do usuário autenticado.

| Papel | E-mail (demo) | Permissões |
|---|---|---|
| **Professor** (`USER`) | professor@escola.com | Dashboard e notas/frequência apenas das turmas que leciona |
| **Coordenador** (`COORDINATOR`) | coordenador@escola.com | Dashboard e notas/frequência de todas as turmas + Console administrativo (sem Configurações/Auditoria) |
| **Administrador** (`ADMINISTRATOR`) | admin@escola.com | Console administrativo completo (incluindo Configurações e Auditoria) |
| **Aluno** (`USER`) | aluno@escola.com | Dashboard/frequência do próprio histórico |

O escopo de cada usuário é definido pelos papéis e pelas atribuições no console administrativo (ex.: um professor só vê as turmas que leciona; um aluno vê apenas o próprio histórico).

---

## Funcionalidades

As telas principais abaixo (capturadas em tema escuro, o padrão detectado na máquina). O aplicativo também suporta tema claro via preferência do sistema (`prefers-color-scheme`).

### 1. Login

Tela de acesso por e-mail e senha, protegida por NextAuth + token CSRF.

![Tela de login](public/docs/screenshots/01-login.png)

### 2. Dashboard

Visão geral: número de turmas acessíveis, alunos matriculados, notas, frequência e aprovação, com gráficos por bimestre.

**Professor** (escopo da turma 1A):

![Dashboard do professor](public/docs/screenshots/02-dashboard-professor.png)

**Coordenador** (todas as turmas):

![Dashboard do coordenador](public/docs/screenshots/07-dashboard-coordinator.png)

### 3. Notas

Registro de notas por aluno e avaliação, com exportação em `.xlsx`.

![Tela de notas](public/docs/screenshots/03-grades.png)

Diálogo para adicionar uma nova nota:

![Diálogo de nova nota](public/docs/screenshots/04-grades-new-grade-dialog.png)

### 4. Médias

Média de cada aluno em todas as disciplinas da turma: média por disciplina (com a fórmula da nota de recuperação), média geral e status por aluno (Aprovado / Recuperação / Reprovado / Em andamento).

### 5. Frequência

Registro de presença por aluno, turma, bimestre e data, com status de frequência (Regular / Atenção / Crítico).

![Tela de frequência](public/docs/screenshots/06-attendance.png)

### 6. Console administrativo

Gerenciamento da estrutura escolar: anos letivos, bimestres, turmas, disciplinas, atribuições de professores, matrículas e usuários.

**Coordenador** (sem Configurações e Auditoria):

![Console do coordenador](public/docs/screenshots/08-admin-coordinator.png)

**Administrador** (com Configurações e Auditoria):

![Console do administrador](public/docs/screenshots/09-admin-administrator.png)

---

## Instalação

> **A única dependência é o Docker.** Node.js, npm, PostgreSQL e as dependências do projeto são tudo instalado dentro das imagens — nada precisa estar instalado na sua máquina.

### Pré-requisitos

**Windows** — instale o [Docker Desktop](https://www.docker.com/products/docker-desktop/).

**macOS** — instale o [Docker Desktop](https://www.docker.com/products/docker-desktop/).

**Linux**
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

### Passo a passo

**1. Obter o repositório**

```bash
git clone <url-do-repositorio>
cd portal-acadêmico
```

**2. Rodar o instalador (1 comando)**

**Windows (PowerShell):**
```powershell
.\install.ps1 -NonInteractive
```

**macOS / Linux:**
```bash
./install.sh --non-interactive
```

O instalador faz automaticamente:

1. Cria o `.env` com segredos aleatórios (`POSTGRES_PASSWORD`, `NEXTAUTH_SECRET`, `DATABASE_URL`) — em re-execuções, os valores existentes são **preservados**.
2. Builda a imagem de produção (build multi-stage, Next.js `standalone`).
3. Sobe os containers: aplicação + PostgreSQL + backup (apenas a porta 3000 é exposta; o banco fica só na rede Docker).
4. Aguarda a aplicação ficar saudável.
5. Cria o primeiro backup.

> Para usar atrás de proxy/Cloudflare, informe a URL pública:
> `.\install.ps1 -NonInteractive -PublicUrl https://seu-dominio.com`

**3. Complete o assistente de configuração (onboarding)**

Na primeira execução o banco está vazio e o portal mostra automaticamente um assistente em <http://localhost:3000>:

1. **Criar o administrador** — defina o nome, e-mail e senha do usuário administrador.
2. **Definir os dados da escola** — importe um relatório do **SigEduc** (arquivo `.xlsx`) ou digite os dados básicos manualmente (ano letivo, turmas e disciplinas; os 4 bimestres são criados automaticamente).
3. **Entrar no sistema** — use as credenciais criadas para acessar o portal.

> O assistente só aparece quando não existe ano letivo ativo. Após concluí-lo, o portal redireciona normalmente para o login.

### Atualização e manutenção

- **Atualizar:** `.\update.ps1` (Windows) / `./update.sh` — backup prévio opcional, build, migrações pendentes e restart. Dados, `.env` e backups são preservados.
- **Gerenciar:** `.\manage.ps1 <start|stop|restart|logs|health|status|backup|list-backups|restore>` (Windows) / `./manage.sh` (Linux/macOS).
- **Backups:** diários (intervalo e retenção configuráveis em `.env`), no volume `backup_data`.

Detalhes completos em [INSTALL.md](INSTALL.md).

---

## Contas e usuários

O **administrador** é criado durante o assistente de configuração (onboarding) — não há contas pré-definidas no banco. Depois, você pode criar os demais usuários (professores, coordenadores e alunos) pelo console administrativo.

---

---

## Estrutura do projeto

```
app/
  page.tsx                  # Dashboard (redireciona /login se não autenticado)
  login/page.tsx            # Tela de login
  onboarding/page.tsx       # Assistente de configuração (primeira execução)
  grades/page.tsx           # Notas
  averages/page.tsx         # Médias
  attendance/page.tsx       # Frequência
  admin/page.tsx            # Console administrativo
  api/                      # Handlers de API (auth, notas, médias, frequência, etc.)
auth/                       # Configuração do NextAuth + helpers de sessão
components/                 # Componentes de UI (dashboard, grades, averages, attendance, admin)
lib/                        # Prisma client, escopo por papel, senha, auditoria, importação SigEduc
prisma/
  schema.prisma             # Schema Prisma (gera em generated/prisma)
  migrations/               # Migrações
```

---

## Scripts do package.json

| Comando | Ação |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção |
| `npm run start` | Rodar o build de produção |
| `npm run lint` | Linter (ESLint) |

---

## Observações

- **Tema:** o aplicativo suporta tema claro e escuro conforme a preferência do sistema (`prefers-color-scheme`). As telas capturadas aqui estão em tema escuro.
- **Volumes persistem:** os dados do PostgreSQL persistem no volume `pg_data` e os backups no volume `backup_data` (definidos em `docker-compose.yml`). **Nunca delete esses volumes** — eles contêm todos os dados e backups. Prefira `.\manage.ps1` (ou `./manage.sh`) para gerenciar.
- **Reiniciar:** `.\manage.ps1 restart` (ou `./manage.sh restart`).
- **Resetar o banco (voltar ao estado de primeira execução):** apaga o volume `pg_data`. ⚠️ **Isso apaga todos os dados e backups** — só faça se aceitar a perda: `docker compose down` → `docker volume rm pg_data` → `docker compose up -d` (as migrações são reaplicadas no startup).
