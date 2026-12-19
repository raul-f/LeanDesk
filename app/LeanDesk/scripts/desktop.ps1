param([ValidateSet('Start','Stop','Develop','Ready')][string]$Action = 'Start')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

function Get-EngineType {
    $ErrorActionPreference = 'Continue'
    $result = & docker info --format '{{.OSType}}' 2>$null
    if ($LASTEXITCODE -eq 0) { return "$result".Trim() }
}

function Wait-LeanDeskEngine {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw 'Install Docker Desktop with Linux containers and reopen this launcher.'
    }
    $engine = Get-EngineType
    if (-not $engine) {
        if ($Action -eq 'Stop') { throw 'Docker is unavailable. Close any native LeanDesk terminal with Ctrl+C.' }
        Write-Host 'Starting Docker Desktop...'
        $desktop = @("$env:ProgramFiles\Docker\Docker\Docker Desktop.exe",
                     "$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe") |
            Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
        if ($desktop) { Start-Process -FilePath $desktop }
        else {
            & docker desktop start --detach
            if ($LASTEXITCODE) { throw 'Could not start Docker Desktop. Open it manually and try again.' }
        }
        $until = (Get-Date).AddSeconds(150)
        do {
            Start-Sleep -Seconds 2
            $engine = Get-EngineType
        } until ($engine -or (Get-Date) -ge $until)
    }
    if (-not $engine) { throw 'Docker did not become ready. Check Docker Desktop and retry.' }
    if ($engine -ne 'linux') { throw 'Switch Docker Desktop to Linux containers.' }
    & docker compose version
    if ($LASTEXITCODE) { throw 'Docker Compose is required.' }
}

try {
    Wait-LeanDeskEngine
    switch ($Action) {
        'Start' {
            if (-not $env:LEANDESK_BACKUP_ROOT) {
                [void][System.IO.Directory]::CreateDirectory((Join-Path (Get-Location) '..\LeanDesk-data\backups'))
            }
            & docker compose up -d --build --wait --wait-timeout 180
            if ($LASTEXITCODE) { throw 'Startup failed. Check docker compose ps and docker compose logs --tail 60. Stop a running native session first.' }
            $config = & docker compose config --format json | ConvertFrom-Json
            $port = $config.services.leandesk.environment.LEANDESK_PORT
            $address = & docker compose port leandesk $port
            if ($LASTEXITCODE -or "$address".Trim() -notmatch '^127\.0\.0\.1:\d+$') {
                throw 'Cannot determine the local Playground address. Check docker compose ps.'
            }
            $url = 'http://' + "$address".Trim() + '/'
            Write-Host "LeanDesk is ready at $url"
            Start-Process $url
        }
        'Develop' {
            $env:Path = "$env:USERPROFILE\.elan\bin;$env:Path"
            if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command lean -ErrorAction SilentlyContinue)) {
                throw 'Native development needs Node.js and Lean via Elan. Use Start.cmd for full Docker.'
            }
            if (-not (Test-Path 'node_modules/.bin/tsx.cmd')) { throw 'Run npm.cmd ci --include=dev first.' }
            & npm.cmd run dev -- --open
            if ($LASTEXITCODE) { throw 'Development server exited. Check the messages above.' }
        }
        'Stop' {
            & docker compose down
            if ($LASTEXITCODE) { throw 'Could not stop the LeanDesk Compose project.' }
            Write-Host 'LeanDesk containers stopped. Volumes retained. Use Ctrl+C for a native process.'
        }
    }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
