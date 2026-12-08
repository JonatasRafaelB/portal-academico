# =============================================================================
# install.ps1 — instala a aplicação Escola em Docker de forma totalmente
# automatizada (Windows / PowerShell).
#
#   1. Verifica o Docker
#   2. Cria o .env (com segredos aleatórios) se não existir, preservando
#      valores já existentes em re-execuções
#   3. Builda a imagem e sobe os containers (app + postgres + backup)
#   4. Aguarda o app ficar saudável e cria o primeiro backup
#
# Uso:
#   .\install.ps1                            # modo interativo
#   .\install.ps1 -NonInteractive            # sem prompts (padrões sensatos)
#   .\install.ps1 -PublicUrl https://...     # URL pública (proxy/Cloudflare)
#   .\install.ps1 -Port 3000                 # porta publicada da aplicação
# =============================================================================
param(
    [switch]$NonInteractive,
    [string]$PublicUrl = "",
    [int]$Port = 3000
)

# "Continue" (not "Stop"): with Stop, PowerShell 5.1 throws NativeCommandError
# on ANY native command with a non-zero exit code, which would abort the script
# on expected failures (e.g. `docker inspect` when no container exists yet).
# We check $LASTEXITCODE explicitly after every Docker command instead.
$ErrorActionPreference = "Continue"
$SCRIPT_DIR = $PSScriptRoot
Set-Location $SCRIPT_DIR

function Write-Step([string]$Message) {
    Write-Host "`n[install] $Message" -ForegroundColor Cyan
}
function Write-Ok([string]$Message) {
    Write-Host "[install] $Message" -ForegroundColor Green
}
function Write-Err([string]$Message) {
    Write-Host "[install] ERRO: $Message" -ForegroundColor Red
}

# ---------------------------------------------------------------------------
# 0. Limpeza do workspace
#    O build em Docker é totalmente autocontido: o `npm ci` roda dentro do
#    container a partir do lockfile, e o .dockerignore já exclui
#    node_modules/.next do contexto de build. Esses diretórios no host nunca
#    são usados pela instalação nem pelas atualizações (e podem ocupar
#    centenas de MB). Remove-se para manter a pasta limpa. A falha em remover
#    não impede a instalação — apenas avisa.
# ---------------------------------------------------------------------------
Write-Step "Preparando o workspace..."
foreach ($dir in @("node_modules", ".next")) {
    $path = Join-Path $SCRIPT_DIR $dir
    if (Test-Path $path) {
        Remove-Item -LiteralPath $path -Recurse -Force -ErrorAction SilentlyContinue
        if (Test-Path $path) {
            Write-Ok "Aviso: $dir não pôde ser removido (a instalação continua)."
        } else {
            Write-Ok "Removido $dir (artefato de build, não usado pelo Docker)."
        }
    }
}

# ---------------------------------------------------------------------------
# 1. Docker deve estar instalado e o daemon rodando
# ---------------------------------------------------------------------------
Write-Step "Verificando Docker..."
try {
    docker info 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "O daemon do Docker não está respondendo." }
} catch {
    Write-Err "Docker não encontrado ou daemon desligado."
    exit 1
}
if (-not (docker compose version 2>$null)) {
    Write-Err "Docker Compose não está disponível."
    exit 1
}
Write-Ok "Docker disponível."

# ---------------------------------------------------------------------------
# 2. Porta da aplicação
# ---------------------------------------------------------------------------
function Test-Port([int]$p) {
    try {
        $c = New-Object Net.Sockets.TcpClient
        $c.Connect("127.0.0.1", $p)
        $c.Close()
        return $true
    } catch {
        return $false
    }
}

if (Test-Port $Port) {
    if ($NonInteractive) {
        Write-Err "A porta $Port já está em uso (possivelmente um servidor de desenvolvimento). Liberar a porta e executar novamente."
        exit 1
    }
    Write-Host "[install] A porta $Port já está em uso."
    $answer = Read-Host "Continuar mesmo assim? (s/n)"
    if ($answer -ne "s" -and $answer -ne "S") {
        Write-Ok "Instalação cancelada."
        exit 0
    }
}

# ---------------------------------------------------------------------------
# 3. Geração do .env (preserva valores existentes, codificação UTF-8)
# ---------------------------------------------------------------------------
$ENV_FILE = Join-Path $SCRIPT_DIR ".env"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Get-EnvVar([string]$file, [string]$key) {
    if (-not (Test-Path $file)) { return $null }
    $content = [System.IO.File]::ReadAllText($file)
    if ($content -match "(?m)^${key}=(.*)") { return $Matches[1].Trim() }
    return $null
}

function Set-EnvVar([string]$file, [string]$key, [string]$value) {
    if (Test-Path $file) {
        $content = [System.IO.File]::ReadAllText($file)
        if ($content -match "(?m)^${key}=.*") {
            $content = $content -replace "(?m)^${key}=.*", "${key}=${value}"
        } else {
            $content = $content + "`n${key}=${value}"
        }
        [System.IO.File]::WriteAllText($file, $content, $utf8NoBom)
    } else {
        [System.IO.File]::WriteAllText($file, "${key}=${value}", $utf8NoBom)
    }
}

function Get-RandomSecret {
    $bytes = New-Object byte[] 32
    # PS 5.1 (.NET 4.7.2): neither static RandomNumberGenerator::Fill nor an
    # instance Fill() exist — use GetBytes, the .NET Framework API.
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    # Hex encoding (0-9a-f): always URL-safe, so the secret can be embedded in
    # the DATABASE_URL without special characters breaking the connection string.
    -join ($bytes | ForEach-Object { $_.ToString('x2') })
}

# Returns $true when $Url returns HTTP 200 within $TimeoutSec seconds.
# Uses System.Net.Http.HttpClient (not Invoke-WebRequest): the latter hangs on
# Next.js production responses (chunked transfer / keep-alive) under
# PowerShell 5.1, so it always "times out" even for a healthy app.
function Test-AppHealth([string]$Url, [int]$TimeoutSec = 5) {
    # Next.js standalone binds to 0.0.0.0 (IPv4 only). "localhost" resolves to
    # ::1 (IPv6) first on this host, and the connect to ::1 never gets a
    # response — so always force the IPv4 loopback address to avoid a hang.
    $Url = $Url -replace '^http://localhost(:)', 'http://127.0.0.1$1'
    Add-Type -AssemblyName System.Net.Http -ErrorAction SilentlyContinue
    $client = New-Object System.Net.Http.HttpClient
    try {
        $task = $client.GetAsync($Url)
        if ($task.Wait($TimeoutSec * 1000)) {
            return $task.Result.StatusCode -eq 200
        }
        return $false
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

if (Test-Path $ENV_FILE) {
    Write-Step "O .env já existe — preservando os valores existentes."
} else {
    Write-Step "Criando o .env com segredos aleatórios..."
}

# POSTGRES_PASSWORD: do .env atual, do container existente ou gerada.
$pgPassword = Get-EnvVar $ENV_FILE "POSTGRES_PASSWORD"
if (-not $pgPassword) {
    $containerEnv = docker inspect --format '{{json .Config.Env}}' escola_postgres 2>$null
    if ($containerEnv) {
        $envs = ConvertFrom-Json $containerEnv
        foreach ($e in $envs) {
            if ($e -like "POSTGRES_PASSWORD=*") {
                $pgPassword = $e.Substring("POSTGRES_PASSWORD=".Length)
            }
        }
    }
}
if (-not $pgPassword) {
    $pgPassword = Get-RandomSecret
}
Set-EnvVar $ENV_FILE "POSTGRES_PASSWORD" $pgPassword
# The password is percent-encoded for the URL so that special characters
# (e.g. the '/' or '=' of a base64 secret) never break the connection string.
# The driver decodes it back to the raw password when connecting.
Set-EnvVar $ENV_FILE "DATABASE_URL" "postgresql://escolar:$([Uri]::EscapeDataString($pgPassword))@postgres:5432/escolar_db"

$secret = Get-EnvVar $ENV_FILE "NEXTAUTH_SECRET"
if (-not $secret) { $secret = Get-RandomSecret }
Set-EnvVar $ENV_FILE "NEXTAUTH_SECRET" $secret

$publicUrl = Get-EnvVar $ENV_FILE "NEXTAUTH_URL"
if (-not $publicUrl) {
    $publicUrl = if ($PublicUrl) { $PublicUrl } else { "http://localhost:${Port}" }
}
Set-EnvVar $ENV_FILE "NEXTAUTH_URL" $publicUrl

$retention = Get-EnvVar $ENV_FILE "BACKUP_RETENTION_DAYS"
if (-not $retention) { $retention = 7 }
Set-EnvVar $ENV_FILE "BACKUP_RETENTION_DAYS" $retention

Write-Ok "Arquivo .env pronto."

# ---------------------------------------------------------------------------
# 3b. Validação do .env antes de subir (falha rápido se faltar algo essencial)
# ---------------------------------------------------------------------------
function Test-EnvFile([string]$file) {
    if (-not (Test-Path $file)) { return @{ok = $false; reason = "O arquivo .env não existe."} }
    $required = @("POSTGRES_PASSWORD", "DATABASE_URL", "NEXTAUTH_SECRET", "NEXTAUTH_URL", "BACKUP_RETENTION_DAYS")
    foreach ($k in $required) {
        $v = Get-EnvVar $file $k
        if ([string]::IsNullOrWhiteSpace($v)) {
            return @{ok = $false; reason = "A variável $k está vazia no .env."}
        }
    }
    return @{ok = $true; reason = ""}
}

$envCheck = Test-EnvFile $ENV_FILE
if (-not $envCheck.ok) {
    Write-Err "Validação do .env falhou: $($envCheck.reason)"
    exit 1
}
Write-Ok "Validação do .env ok."

# ---------------------------------------------------------------------------
# 4. Build e start
# ---------------------------------------------------------------------------
Write-Step "Buildando a imagem (docker compose build)..."
$output = docker compose build 2>&1
$code = $LASTEXITCODE
$output | Out-Host
if ($code -ne 0) {
    Write-Err "O build da imagem falhou. Confira os logs acima."
    exit 1
}

Write-Step "Sobendo os containers (docker compose up -d)..."
$output = docker compose up -d 2>&1
$code = $LASTEXITCODE
$output | Out-Host
if ($code -ne 0) {
    Write-Err "Falha ao subir os containers. Confira os logs acima."
    exit 1
}
Write-Ok "Containers subidos."

# ---------------------------------------------------------------------------
# 5. Aguardar o app ficar saudável
# ---------------------------------------------------------------------------
Write-Step "Aguardando o app ficar saudável (http://localhost:${Port}/login)..."
$healthy = $false
for ($i = 0; $i -lt 60; $i++) {
    if (Test-AppHealth "http://localhost:${Port}/login") { $healthy = $true; break }
    Start-Sleep -Seconds 2
}
if (-not $healthy) {
    Write-Err "O app não respondeu em até 120s. Verifique os logs: docker compose logs app"
    exit 1
}
Write-Ok "Aplicação saudável."

# ---------------------------------------------------------------------------
# 6. Primeiro backup
# ---------------------------------------------------------------------------
Write-Step "Criando o primeiro backup..."
$output = docker compose run --rm backup sh /scripts/backup.sh 2>&1
$code = $LASTEXITCODE
$output | Out-Host
if ($code -ne 0) {
    Write-Err "O backup inicial falhou (a aplicação continua funcionando)."
    exit 1
}
Write-Ok "Backup inicial criado."

# ---------------------------------------------------------------------------
# Resumo
# ---------------------------------------------------------------------------
Write-Step "Resumo"
Write-Ok "Aplicação: http://localhost:${Port}"
Write-Ok "Primeiro acesso: acesse a aplicação e crie o administrador no onboarding (nenhum usuário padrão)."
Write-Ok "Backups: diários, retenção de ${retention} dias (volume backup_data)."
Write-Ok "Comandos de gestão: .\manage.ps1 <start|stop|restart|logs|health|status|backup|list-backups|restore>"
Write-Ok "Atualizações: .\update.ps1 (com backup prévio opcional)."

# Success: force a clean exit code. Without this, PowerShell 5.1 derives the
# process exit code from the last native command's $LASTEXITCODE, which can be
# stale after the 2>&1 stderr merging — leaving the install reporting a
# non-zero exit even though every step succeeded.
exit 0
