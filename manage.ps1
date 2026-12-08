# =============================================================================
# manage.ps1 — comandos de gestão do deployment Docker da Escola.
#
# Uso:
#   .\manage.ps1 <comando> [opções]
#
#   .\manage.ps1 start                    # sobe os containers
#   .\manage.ps1 stop                     # para os containers
#   .\manage.ps1 restart                  # reinicia os containers
#   .\manage.ps1 logs                     # logs (últimos 100 linhas)
#   .\manage.ps1 logs -Follow             # logs em tempo real
#   .\manage.ps1 health                   # estado dos containers + verificação HTTP
#   .\manage.ps1 status                   # estado dos containers
#   .\manage.ps1 backup                   # cria um backup manual
#   .\manage.ps1 list-backups             # lista os backups disponíveis
#   .\manage.ps1 restore -File <arquivo>  # restaura um backup (com confirmação)
#
# Exemplo:
#   .\manage.ps1 restore -File /var/backups/escola_backup_20260101_120000.dump
# =============================================================================
param(
    [Parameter(Mandatory = $true)][string]$Command,
    [string]$File = "",
    [switch]$Yes,
    [switch]$NonInteractive,
    [switch]$Follow
)

# "Continue" (not "Stop"): with Stop, PowerShell 5.1 throws NativeCommandError
# on any native command with a non-zero exit code. We check $LASTEXITCODE
# explicitly after every Docker command instead.
$ErrorActionPreference = "Continue"
$SCRIPT_DIR = $PSScriptRoot
Set-Location $SCRIPT_DIR

function Write-Ok([string]$Message) {
    Write-Host "[manage] $Message" -ForegroundColor Green
}
function Write-Err([string]$Message) {
    Write-Host "[manage] ERRO: $Message" -ForegroundColor Red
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

$command = $Command.ToLower()

switch ($command) {
    "start" {
        Write-Host "[manage] Subindo os containers (docker compose up -d)..."
        $output = docker compose up -d 2>&1
        $code = $LASTEXITCODE
        $output | Out-Host
        exit $code
    }
    "stop" {
        Write-Host "[manage] Parando os containers (docker compose stop)..."
        $output = docker compose stop 2>&1
        $code = $LASTEXITCODE
        $output | Out-Host
        exit $code
    }
    "restart" {
        Write-Host "[manage] Reiniciando os containers (docker compose restart)..."
        $output = docker compose restart 2>&1
        $code = $LASTEXITCODE
        $output | Out-Host
        exit $code
    }
    "logs" {
        if ($Follow) {
            Write-Host "[manage] Logs em tempo real (Ctrl+C para sair)..."
            docker compose logs --tail=100 --follow 2>&1 | Out-Host
        } else {
            Write-Host "[manage] Últimos 100 linhas de log..."
            $output = docker compose logs --tail=100 2>&1
            $code = $LASTEXITCODE
            $output | Out-Host
            exit $code
        }
    }
    "health" {
        $output = docker compose ps 2>&1
        $code = $LASTEXITCODE
        $output | Out-Host
        if (Test-AppHealth "http://localhost:3000/login") {
            Write-Ok "Aplicação saudável (HTTP 200)"
            exit 0
        } else {
            Write-Err "A aplicação não respondeu em http://localhost:3000/login"
            exit 1
        }
    }
    "status" {
        $output = docker compose ps 2>&1
        $code = $LASTEXITCODE
        $output | Out-Host
        exit $code
    }
    "backup" {
        $output = docker compose run --rm backup sh /scripts/backup.sh 2>&1
        $code = $LASTEXITCODE
        $output | Out-Host
        exit $code
    }
    "list-backups" {
        $output = docker compose run --rm backup sh /scripts/list-backups.sh 2>&1
        $code = $LASTEXITCODE
        $output | Out-Host
        exit $code
    }
    "restore" {
        if ([string]::IsNullOrWhiteSpace($File)) {
            Write-Host "[manage] Backups disponíveis:"
            docker compose run --rm backup sh /scripts/list-backups.sh 2>&1 | Out-Host
            if ($NonInteractive) {
                Write-Err "O comando restore requer -File em modo não interativo."
                exit 1
            }
            $file = Read-Host "Informe o caminho do backup (ex.: /var/backups/escola_backup_20260101_120000.dump)"
            if ([string]::IsNullOrWhiteSpace($file)) {
                Write-Ok "Restore cancelado."
                exit 0
            }
            $File = $file
        }

        if (-not $Yes) {
            if ($NonInteractive) {
                Write-Err "O comando restore requer -Yes em modo não interativo."
                exit 1
            }
            $answer = Read-Host "Digite YES para confirmar a restauração de $File"
            if ($answer -ne "YES") {
                Write-Ok "Restore cancelado."
                exit 0
            }
        }

        Write-Host "[manage] Parando a aplicação..."
        docker compose stop app 2>&1 | Out-Host
        Write-Host "[manage] Restaurando o banco de dados..."
        $output = docker compose run --rm backup sh /scripts/restore.sh $File --yes 2>&1
        $code = $LASTEXITCODE
        $output | Out-Host
        if ($code -ne 0) {
            Write-Err "O restore falhou."
            exit 1
        }
        Write-Host "[manage] Restauração concluída. Subindo a aplicação..."
        $output = docker compose up -d app 2>&1
        $code = $LASTEXITCODE
        $output | Out-Host
        exit $code
    }
    default {
        Write-Err "Comando desconhecido: $Command"
        Write-Host "Comandos disponíveis: start, stop, restart, logs, health, status, backup, list-backups, restore"
        exit 1
    }
}
