# ============================================================
# M01 / C 组 冒烟测试（1 个样本，1 轮）
# 用法：. .\scripts\smoke.ps1
# ============================================================
$ErrorActionPreference = 'Stop'
$appDir = Split-Path -Parent $PSScriptRoot
Set-Location $appDir

if (-not $env:LLM_THINKING) {
    # 从 .env 读出 LLM_THINKING 等变量（工具自身不解析 .env，需要手动注入）
    Get-Content .env | Where-Object { $_ -match '^\s*[A-Z_]+=' } | ForEach-Object {
        $k, $v = $_.Split('=', 2)
        [Environment]::SetEnvironmentVariable($k.Trim(), $v.Trim())
    }
}

Write-Host "endpoint : $env:OPENROUTER_LLM_API_ENDPOINT"
Write-Host "thinking : $env:LLM_THINKING"
if ($env:OPENROUTER_LLM_API_ENDPOINT -notmatch 'deepseek') {
    throw '目前 .env 的 endpoint 不是 DeepSeek，请检查'
}
if ($env:LLM_THINKING -ne 'disabled') {
    throw 'LLM_THINKING 必须是 disabled（非思考模式）'
}

node dist/src/run.js `
  --projectPath ..\subject_repositories\node-geo-point `
  --mutationId mutant-fa538a2afbfbff109e716b534fae57073bb3517b `
  --model deepseek-flash `
  --attempts 1 `
  --withTests false `
  --caching false `
  --rate-limit adaptive `
  --network-retries 3 `
  --outDir generated_tests_smoke

Write-Host ''
Write-Host '==== 冒烟结果 ====' -ForegroundColor Green
$reports = Get-ChildItem -Path generated_tests_smoke -Recurse -Directory -Filter 'reports' -ErrorAction SilentlyContinue
if (-not $reports) { throw '没有生成 reports，冒烟失败' }
$runDir = $reports[0].Parent.FullName
Write-Host "运行目录: $runDir"
Get-Content (Join-Path $runDir 'reports\summary.csv') -Encoding utf8

Get-ChildItem $runDir -Recurse -Filter 'meta_report.json' | ForEach-Object {
    Write-Host "`n--- $($_.Directory.Name) ---" -ForegroundColor Yellow
    Get-Content $_.FullName -Encoding utf8
}
