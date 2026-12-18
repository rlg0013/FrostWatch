$ErrorActionPreference = 'Stop'
Push-Location "$PSScriptRoot/../backend"
try {
foreach ($target in 'smoke','cloud') {
    $oldOS,$oldArch,$oldCGO = $env:GOOS,$env:GOARCH,$env:CGO_ENABLED
    try {
        $env:GOOS,$env:GOARCH,$env:CGO_ENABLED = 'linux','amd64','0'
        go build -trimpath -o dist/bootstrap ./cmd/$target
        if ($LASTEXITCODE) { throw "$target build failed" }
    } finally {
        $env:GOOS,$env:GOARCH,$env:CGO_ENABLED = $oldOS,$oldArch,$oldCGO
    }
    go run ./cmd/package $target
    if ($LASTEXITCODE) { throw 'Packaging failed' }
}
} finally { Pop-Location }
