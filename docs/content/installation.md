# Instalação

O Portal Acadêmico é uma aplicação web de gestão de notas e frequência escolar, construída com **Next.js 16**, **TypeScript**, **Tailwind CSS 4**, **Prisma 7** e **PostgreSQL 16**. A autenticação usa **NextAuth 4** (estratégia JWT) e as exportações em planilha usam **ExcelJS**.

| Componente | Tecnologia |
|---|---|
| Framework | Next.js 16 (App Router) |
| Linguagem | TypeScript |
| UI / CSS | Tailwind CSS 4 + componentes customizados |
| ORM | Prisma 7 |
| Banco de dados | PostgreSQL 16 |
| Autenticação | NextAuth 4 (JWT) |
| Exportação | ExcelJS (planilhas `.xlsx`) |

## Pré-requisitos

- **Node.js** 18 ou superior (recomendado: LTS 20/22)
- **npm** (vem junto com o Node.js)
- **Docker** (para rodar o PostgreSQL localmente)

### Instalar o Node.js

**Windows**

```powershell
winget install OpenJS.Node.LTS
```

ou baixe o instalador em <https://nodejs.org>.

**macOS**

```bash
brew install node
```

**Linux**

```bash
# Debian/Ubuntu
sudo apt update && sudo apt install -y nodejs npm
```

Confirme:

```bash
node -v
npm -v
```

### Instalar o Docker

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

## Passo a passo

Este fluxo é o mesmo em todos os sistemas.

### 1. Obter o repositório

```bash
git clone <url-do-repositorio>
cd portal-acadêmico
```

### 2. Instalar as dependências

```bash
npm install
```

### 3. Configurar as variáveis de ambiente

Crie o arquivo `.env` na raiz do projeto (o projeto já traz um `.env.example` para usar como modelo):

```env
DATABASE_URL=postgresql://escolar:escolar_password@127.0.0.1:5432/escolar_db
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=super_secret_dev_key_change_in_production_0123456789
```

> Em produção, troque `NEXTAUTH_SECRET` por um valor aleatório longo (ex.: `openssl rand -hex 32`).

### 4. Subir o PostgreSQL (via Docker)

```bash
docker compose up -d
```

Espere o banco ficar pronto — o log deve exibir `database is ready`:

```bash
docker logs escola_postgres
```

### 5. Aplicar as migrações do banco

```bash
npx prisma migrate deploy
```

### 6. Gerar o client do Prisma

```bash
npx prisma generate
```

### 7. Executar a aplicação

Em modo desenvolvimento:

```bash
npm run dev
```

Em modo produção:

```bash
npm run build
npm start
```

Acesse <http://localhost:3000>.

### 8. Complete o assistente de configuração (onboarding)

Na primeira execução o banco está vazio e o portal mostra automaticamente um assistente em <http://localhost:3000/onboarding>. Veja a seção [Primeiro acesso](#primeiro-acesso) para as instruções detalhadas.

> O assistente só aparece quando não existe ano letivo ativo. Após concluí-lo, o portal redireciona normalmente para o login.

## Scripts do `package.json`

| Comando | Ação |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção |
| `npm run start` | Rodar o build de produção |
| `npm run lint` | Linter (ESLint) |

## Resetando o banco

- **Reiniciar o banco:** `docker compose restart postgres`
- **Voltar ao estado de primeira execução:** `docker compose down -v` e depois `docker compose up -d` + `npx prisma migrate deploy`. Isso restaura o estado vazio em que o assistente de configuração (onboarding) é mostrado.
