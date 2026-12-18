# Prepare subject repositories next to source-code. Run from PowerShell.
$ErrorActionPreference = 'Stop'
$repoRoot = Join-Path $PSScriptRoot 'LLMutantKiller___Artifact'
$target = Join-Path $repoRoot 'subject_repositories'
$list = Join-Path $repoRoot 'subject_repositories.txt'
$revisionFile = Join-Path $PSScriptRoot 'subject_revisions.json'
$revisions = Get-Content -LiteralPath $revisionFile -Raw -Encoding UTF8 | ConvertFrom-Json
New-Item -ItemType Directory -Force -Path $target | Out-Null
foreach ($url in (Get-Content -LiteralPath $list)) {
    $url = $url.Trim()
    if (-not $url) { continue }
    $name = [System.IO.Path]::GetFileNameWithoutExtension($url)
    $dest = Join-Path $target $name
    if (Test-Path -LiteralPath $dest) {
        throw "Destination already exists: $dest. Use a fresh submission folder; existing repositories are not changed."
    }
    git -c core.longpaths=true clone $url $dest
    if ($LASTEXITCODE -ne 0) { throw "Clone failed: $name" }
    # Only freshly cloned repositories are modified here.
    foreach ($entry in ($revisions | Where-Object { $_.project -eq $name })) {
        git -C $dest cat-file -e "$($entry.commit)^{commit}"
        if ($LASTEXITCODE -ne 0) {
            throw "Recorded commit unavailable: $name $($entry.branch). Repository history may have changed."
        }
        git -C $dest branch -f $entry.branch $entry.commit
        if ($LASTEXITCODE -ne 0) {
            # The clone may already have main checked out. Reset its branch via checkout -B.
            if ($entry.branch -eq 'main') {
                git -C $dest checkout -B main $entry.commit
                if ($LASTEXITCODE -ne 0) { throw "Cannot prepare main: $name" }
            } else { throw "Cannot prepare mutation branch: $name $($entry.branch)" }
        }
    }
    git -C $dest checkout main
    if ($LASTEXITCODE -ne 0) { throw "Cannot checkout main: $name" }
}
Write-Host 'Subject repositories and recorded experiment branches are ready.'
