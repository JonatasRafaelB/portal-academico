# =============================================================================
# update.ps1 — atualiza a aplicação em Docker sem perder dados.
#
#   1. Faz um backup prévio (opcional — desative com -SkipBackup)
#   2. Builda a nova imagem
#   3. Sobe os containers (o app reinicia; migrações pendentes são aplicadas
#      automaticamente no startup)
#   4. Verifica a saúde da aplicação
#
# O banco de dados (volume pg_data), o .env e os backups (volume backup_data)
# nunca são apagados nem recriados.
#
# Uso:
#   .\update.ps1                 # com backup prévio
#   .\update.ps1 -SkipBackup     # sem backup prévio
#   .\update.ps1 -NonInteractive # sem prompts
# =============================================================================
param(
    [switch]$NonInteractive,
    [switch]$SkipBackup
)

# "Continue" (not "Stop"): with Stop, PowerShell 5.1 throws NativeCommandError
# on any native command with a non-zero exit code. We check $LASTEXITCODE
# explicitly after every Docker command instead.
$ErrorActionPreference = "Continue"
$SCRIPT_DIR = $PSScriptRoot
Set-Location $SCRIPT_DIR

function Write-Step([string]$Message) {
    Write-Host "`n[update] $Message" -ForegroundColor Cyan
}
function Write-Ok([string]$Message) {
    Write-Host "[update] $Message" -ForegroundColor Green
}
function Write-Err([string]$Message) {
    Write-Host "[update] ERRO: $Message" -ForegroundColor Red
}

# ---------------------------------------------------------------------------
# 0. Limpeza do workspace
#    O build em Docker é totalmente autocontido: o `npm ci` roda dentro do
#    container a partir do lockfile, e o .dockerignore já exclui
#    node_modules/.next do contexto de build. Esses diretórios no host nunca
#    são usados pela atualização (e podem ocupar centenas de MB). Remove-se
#    para manter a pasta limpa. A falha em remover não impede a atualização.
# ---------------------------------------------------------------------------
Write-Step "Preparando o workspace..."
foreach ($dir in @("node_modules", ".next")) {
    $path = Join-Path $SCRIPT_DIR $dir
    if (Test-Path $path) {
        Remove-Item -LiteralPath $path -Recurse -Force -ErrorAction SilentlyContinue
        if (Test-Path $path) {
            Write-Ok "Aviso: $dir não pôde ser removido (a atualização continua)."
        } else {
            Write-Ok "Removido $dir (artefato de build, não usado pelo Docker)."
        }
    }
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

# ---------------------------------------------------------------------------
# 1. Pré-requisitos
# ---------------------------------------------------------------------------
Write-Step "Verificando pré-requisitos..."
try {
    docker info 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "O daemon do Docker não está respondendo." }
} catch {
    Write-Err "Docker não encontrado ou daemon desligado."
    exit 1
}

$envFile = Join-Path $SCRIPT_DIR ".env"
if (-not (Test-Path $envFile)) {
    Write-Err "O arquivo .env não existe. Rode .\install.ps1 primeiro."
    exit 1
}
Write-Ok "Pré-requisitos ok."

# ---------------------------------------------------------------------------
# 2. Backup prévio (opcional)
# ---------------------------------------------------------------------------
if ($SkipBackup) {
    Write-Ok "Backup prévio pulado (-SkipBackup)."
} else {
    Write-Step "Criando backup prévio..."
    $output = docker compose run --rm backup sh /scripts/backup.sh 2>&1
    $code = $LASTEXITCODE
    $output | Out-Host
    if ($code -ne 0) {
        Write-Err "O backup prévio falhou — atualização cancelada (os dados continuam seguros)."
        exit 1
    }
    Write-Ok "Backup prévio criado."
}

# ---------------------------------------------------------------------------
# 3. Build da nova imagem
# ---------------------------------------------------------------------------
Write-Step "Buildando a imagem (docker compose build)..."
$output = docker compose build 2>&1
$code = $LASTEXITCODE
$output | Out-Host
if ($code -ne 0) {
    Write-Err "O build da imagem falhou. A versão atual continua em andamento."
    exit 1
}

# ---------------------------------------------------------------------------
# 4. Restart dos containers (o app reaplica migrações pendentes)
# ---------------------------------------------------------------------------
Write-Step "Sobendo os containers (docker compose up -d)..."
$output = docker compose up -d 2>&1
$code = $LASTEXITCODE
$output | Out-Host
if ($code -ne 0) {
    Write-Err "Falha ao subir os containers. A versão atual continua em andamento."
    exit 1
}
Write-Ok "Containers subidos."

# ---------------------------------------------------------------------------
# 5. Aguardar o app ficar saudável
# ---------------------------------------------------------------------------
Write-Step "Aguardando o app ficar saudável (http://localhost:3000/login)..."
$loginUrl = "http://localhost:3000/login"
$deadline = [DateTime]::Now.AddSeconds(180)
$healthy = $false
while ([DateTime]::Now -lt $deadline) {
    if (Test-AppHealth $loginUrl) { $healthy = $true; break }
    Start-Sleep -Seconds 2
}
if (-not $healthy) {
    Write-Err "O app não respondeu em até 180s. Verifique os logs: docker compose logs app"
    exit 1
}
Write-Ok "Aplicação saudável com a nova versão."

# ---------------------------------------------------------------------------
# Resumo
# ---------------------------------------------------------------------------
Write-Step "Resumo"
Write-Ok "Atualização concluída. Dados, .env e backups preservados."
Write-Ok "Aplicação: http://localhost:3000"
Write-Ok "Comandos de gestão: .\manage.ps1 <start|stop|restart|logs|health|status|backup|list-backups|restore>"

# Success: force a clean exit code (see the note in install.ps1).
exit 0
