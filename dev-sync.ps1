param(
    [ValidateSet("to-dev", "to-drive")]
    [string]$Direction = "to-dev"
)

$DrivePath = "G:\Meu Drive\01 Projetos\sistema_de_obras"
$DevPath   = "C:\Docker\projects\sistema_de_obras"

if ($Direction -eq "to-dev") {
    Write-Host "Sincronizando Drive -> Docker Dev ($DevPath)..." -ForegroundColor Cyan
    robocopy $DrivePath $DevPath /MIR /XD node_modules __pycache__ .venv dist /NFL /NDL /NJH /NJS
} else {
    Write-Host "Sincronizando Docker Dev -> Drive ($DrivePath)..." -ForegroundColor Yellow
    robocopy $DevPath $DrivePath /MIR /XD node_modules __pycache__ .venv dist /NFL /NDL /NJH /NJS
}

if ($LASTEXITCODE -lt 8) {
    Write-Host "Sincronização concluída com sucesso." -ForegroundColor Green
    exit 0
} else {
    Write-Error "Robocopy finalizou com código $LASTEXITCODE"
    exit $LASTEXITCODE
}
