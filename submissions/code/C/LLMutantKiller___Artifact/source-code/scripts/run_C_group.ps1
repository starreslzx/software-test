# ============================================================
# M01 / C 组（完整文件上下文 + 详细反馈）运行脚本 —— Windows 原生版
# 用法（在 PowerShell 里）：
#   cd C:\Users\lenovo\Desktop\ds\LLMutantKiller___Artifact\source-code
#   .\scripts\run_C_group.ps1 -Model "deepseek/deepseek-chat"
# 可选参数：
#   -Attempts 10 -Temperature 0.5 -Timeout 300 -OutDir generated_tests_M01_C
#   -Projects "q,Complex.js"   只跑部分项目（分批跑用）
# ============================================================
param(
    [Parameter(Mandatory = $true)][string]$Model,
    [int]$Attempts = 10,
    [double]$Temperature = 0.5,
    [int]$Timeout = 300,
    [string]$OutDir = 'generated_tests_M01_C',
    [string]$Filter = '.\mutations\focus100.json',
    [string]$Projects = ''
)

$ErrorActionPreference = 'Stop'
$appDir = Split-Path -Parent $PSScriptRoot
Set-Location $appDir

$expId = 'C-2026-01'

Write-Host '==== 预检 ====' -ForegroundColor Cyan
if (-not (Test-Path $Filter))                { throw "缺少样本过滤器 $Filter" }
if (-not (Test-Path 'dist\src\run.js'))      { throw '缺少 dist/src/run.js，请先 npm run build' }
if (-not (Test-Path '.env'))                 { throw '缺少 .env，请复制 .env.example 并填入 API Key' }
if (-not (Test-Path (Join-Path '..' 'subject_repositories'))) { throw '缺少 ../subject_repositories' }

$projects = if ($Projects) { $Projects } else {
    (Get-Content $Filter -Raw -Encoding UTF8 | ConvertFrom-Json).PSObject.Properties.Name -join ','
}

$hash = (Get-FileHash $Filter -Algorithm SHA256).Hash.ToLower()
Write-Host "experiment : $expId"
Write-Host "model      : $Model"
Write-Host "temp       : $Temperature"
Write-Host "attempts   : $Attempts   timeout: $Timeout"
Write-Host "withTests  : false       caching: false"
Write-Host "filter sha : $hash"
Write-Host "projects   : $projects"
Write-Host ''

$logFile = Join-Path (Split-Path -Parent $appDir) "M01_${expId}_run.log"
$startedAt = (Get-Date).ToString('o')

Write-Host '==== 开始运行 ====' -ForegroundColor Cyan
node dist/src/run.js `
    --projects $projects `
    --mutationFilter $Filter `
    --model $Model `
    --temperature $Temperature `
    --attempts $Attempts `
    --timeout $Timeout `
    --withTests false `
    --caching false `
    --outDir $OutDir `
    --rate-limit adaptive `
    --network-retries 3 2>&1 | Tee-Object -FilePath $logFile

$finishedAt = (Get-Date).ToString('o')
Write-Host ''
Write-Host "==== 结束 ==== 日志: $logFile" -ForegroundColor Green
Write-Host "started_at : $startedAt"
Write-Host "finished_at: $finishedAt"
Write-Host '结果目录（取最内层带 reports 的那个）:'
Get-ChildItem -Path $OutDir -Recurse -Directory -Filter 'reports' | Select-Object -ExpandProperty FullName
