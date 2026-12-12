[CmdletBinding()]
param(
    [ValidatePattern('^\d{1,3}\.\d{1,3}\.\d{1,5}$')]
    [string]$Version = '1.1.0',
    [string]$OutputFolder = (Join-Path $PSScriptRoot 'output'),
    [string]$Wix = 'wix'
)

$ErrorActionPreference = 'Stop'
$buildFolder = Join-Path ([IO.Path]::GetTempPath()) ('ProyectorAnuncios-build-' + [guid]::NewGuid().ToString('N'))
$publish = Join-Path $buildFolder 'publish'
$setup = Join-Path $PSScriptRoot 'Proyector.wxs'
$project = Join-Path (Split-Path -Parent $PSScriptRoot) 'ProyectorEscritorio.csproj'
$null = New-Item -ItemType Directory -Force -Path $OutputFolder
$OutputFolder = (Resolve-Path -LiteralPath $OutputFolder).Path
$output = Join-Path $OutputFolder "Proyector-Anuncios-Windows-x64-$Version.msi"

try {
    dotnet publish $project -c Release -r win-x64 --self-contained true -p:DebugType=None "-p:Version=$Version" -o $publish
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo compilar la aplicación.' }

    & $Wix build -arch x64 -culture es-es -bindpath "Publish=$publish" -d "Version=$Version" -pdbtype none -o $output $setup
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo generar el instalador MSI.' }
    Get-Item -LiteralPath $output
}
finally {
    if (Test-Path -LiteralPath $buildFolder -PathType Container) {
        $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar)
        $resolved = (Resolve-Path -LiteralPath $buildFolder).Path
        if ((Split-Path -Parent $resolved) -eq $tempRoot -and (Split-Path -Leaf $resolved) -like 'ProyectorAnuncios-build-*') {
            Remove-Item -LiteralPath $resolved -Recurse -Force
        }
    }
}
