$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if ($env:DATA_DIR -or $env:PORT -or $env:NODE_ENV -eq 'production') { throw 'Use the default local Stockwise environment.' }
if (Test-Path 'data/postgres.json') { throw 'PostgreSQL is already configured.' }
if (!(Test-Path 'node_modules/pg/package.json')) {
    npm.cmd install pg@8
    if ($LASTEXITCODE) { throw 'Unable to install pg.' }
}
node backend/migrate.js --check
if ($LASTEXITCODE) { throw 'Source check failed.' }
$secret = Read-Host 'PostgreSQL installer password for postgres' -AsSecureString
$restart = $false
try {
    $env:STOCKWISE_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
    node --input-type=module -e "import {Client} from 'pg'; const c=new Client({host:'127.0.0.1',port:5432,user:'postgres',database:'postgres',password:process.env.STOCKWISE_ADMIN_PASSWORD}); await c.connect(); await c.end();"
    if ($LASTEXITCODE) { throw 'PostgreSQL login failed. Stockwise has not been changed.' }
    # Only stop the exact local development server started for this migration.
    $old = Get-Process -Id 55708 -ErrorAction SilentlyContinue
    if ($old -and $old.ProcessName -eq 'node' -and $old.StartTime.ToUniversalTime().Ticks -eq 639336430151273666) {
        Stop-Process -InputObject $old
        $old.WaitForExit()
        $restart = $true
    }
    if (Get-NetTCPConnection -State Listen -LocalPort 3000 -ErrorAction SilentlyContinue) {
        $restart = $false
        throw 'Stop the other Stockwise server on port 3000 before migrating.'
    }
    $restart = $true
    node backend/backup.js
    if ($LASTEXITCODE) { throw 'Backup failed.' }
    node backend/migrate.js
    if ($LASTEXITCODE) { throw 'Migration failed.' }
} finally {
    Remove-Item Env:STOCKWISE_ADMIN_PASSWORD -ErrorAction SilentlyContinue
    $secret.Dispose()
    if ($restart) {
        Start-Process node -ArgumentList 'backend/server.js' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden
        Start-Sleep -Seconds 2
        $health = Invoke-RestMethod http://127.0.0.1:3000/health
        Write-Host "Stockwise database is $($health.database)"
        if ($health.database -ne 'postgres') { Write-Warning 'PostgreSQL is not active.' }
    }
}
