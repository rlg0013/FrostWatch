[CmdletBinding()]
param(
    [string]$BaseUrl = 'http://127.0.0.1:8080'
)

$ErrorActionPreference = 'Stop'

function Format-Value($Value) {
    if ($null -eq $Value) { return 'null' }
    if ($Value -is [string]) { return "'" + $Value + "'" }
    if ($Value -is [bool]) { if ($Value) { return 'true' } else { return 'false' } }
    return ($Value | ConvertTo-Json -Compress -Depth 12)
}

function Assert-Equal($Expected, $Actual, [string]$Label) {
    if ($Expected -ne $Actual) {
        throw ("{0} expected {1} actual {2}" -f $Label, (Format-Value $Expected), (Format-Value $Actual))
    }
}

function Assert-True([bool]$Condition, [string]$Label, [string]$Details) {
    if (-not $Condition) {
        throw ("{0} failed. {1}" -f $Label, $Details)
    }
}

function Get-ScopePath([string]$Path, [string]$Scope) {
    return $Path + '?scope=' + [uri]::EscapeDataString($Scope)
}

function Invoke-Api {
    param(
        [string]$Method,
        [string]$Path,
        [object]$Body,
        [int[]]$AllowedErrorStatus = @()
    )
    $uri = $script:BaseUrl + $Path
    $params = @{
        Method = $Method
        Uri = $uri
        Headers = @{ Authorization = 'Bearer ' + $script:Token }
        TimeoutSec = 10
        MaximumRedirection = 0
        UseBasicParsing = $true
    }
    if ($null -ne $Body) {
        $params.ContentType = 'application/json'
        $params.Body = ($Body | ConvertTo-Json -Compress)
    }
    try {
        $responseBody = Invoke-RestMethod @params
        return [pscustomobject]@{ Status = $null; Body = $responseBody; Raw = $null }
    }
    catch {
        $response = $_.Exception.Response
        if ($null -eq $response) {
            throw ("Cannot reach local API at {0}: {1} {2}. {3}" -f $script:BaseUrl, $Method, $Path, $_.Exception.Message)
        }
        $status = [int]$response.StatusCode
        $raw = $_.ErrorDetails.Message
        if (!$raw -and $response.PSObject.Methods['GetResponseStream']) {
            $stream = $response.GetResponseStream()
            if ($null -ne $stream) {
                $reader = New-Object System.IO.StreamReader($stream)
                try { $raw = $reader.ReadToEnd() } finally { $reader.Dispose() }
            }
        }
        $parsed = $null
        if (-not [string]::IsNullOrWhiteSpace($raw)) {
            try { $parsed = $raw | ConvertFrom-Json } catch { $parsed = $null }
        }
        if ($status -notin $AllowedErrorStatus) {
            throw ("HTTP {0} for {1} {2}. Body: {3}" -f $status, $Method, $Path, $raw)
        }
        return [pscustomobject]@{ Status = $status; Body = $parsed; Raw = $raw }
    }
}

function Get-Zones([string]$Scope) {
    $response = Invoke-Api -Method GET -Path (Get-ScopePath '/zones' $Scope)
    return @($response.Body.data)
}

function Get-Incidents([string]$Scope) {
    $response = Invoke-Api -Method GET -Path (Get-ScopePath '/incidents' $Scope)
    return @($response.Body.data)
}

function Get-Incident([string]$Scope, [string]$IncidentId) {
    $response = Invoke-Api -Method GET -Path (Get-ScopePath ('/incidents/' + [uri]::EscapeDataString($IncidentId)) $Scope)
    return $response.Body.data
}

function Get-History([string]$Scope, [string]$ZoneId) {
    $response = Invoke-Api -Method GET -Path (Get-ScopePath ('/observations/' + [uri]::EscapeDataString($ZoneId)) $Scope)
    return @($response.Body.data)
}

function Send-Replay([int]$Step, [string]$Scope) {
    $body = @{ step = $Step }
    if (-not [string]::IsNullOrWhiteSpace($Scope)) {
        $body.scope = $Scope
    }
    $response = Invoke-Api -Method POST -Path '/scenarios/fog/replay' -Body $body
    $data = $response.Body.data
    Assert-True ($null -ne $data) 'replay response data' ('expected data object actual ' + (Format-Value $response.Body))
    return $data
}

function Send-Patch([string]$Scope, [string]$IncidentId, [string]$Status, [int]$Revision) {
    $body = @{ status = $Status; revision = $Revision }
    return Invoke-Api -Method PATCH -Path (Get-ScopePath ('/incidents/' + [uri]::EscapeDataString($IncidentId)) $Scope) -Body $body -AllowedErrorStatus @(409)
}

function Wait-AllZones([string]$Scope, [string]$ObservedAt, [string]$Label) {
    $deadline = (Get-Date).AddSeconds(20)
    $last = 'none'
    while ((Get-Date) -lt $deadline) {
        $zones = @(Get-Zones $Scope)
        $parts = @()
        $ready = $true
        foreach ($zone in $zones) {
            $at = 'null'
            if ($null -ne $zone.latest) {
                Assert-Equal $Scope $zone.latest.scope 'zone scope'
                Assert-Equal 'simulation' $zone.latest.source 'zone source'
                $at = $zone.latest.observedAt
                # PowerShell 7 can deserialize ISO timestamps to DateTime.
                if ($at -is [datetime]) {
                    $at = $at.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'")
                }
            }
            if ($at -cne $ObservedAt) { $ready = $false }
            $parts += ($zone.zoneId + '=' + $at)
        }
        $last = $parts -join ', '
        if ($zones.Count -eq 3 -and $ready) {
            return $zones
        }
        Start-Sleep -Milliseconds 300
    }
    throw ("Timed out waiting for all zones at {0} for {1}. Last: {2}" -f $ObservedAt, $Label, $last)
}

try {
    $parsedBase = $null
    if (-not [uri]::TryCreate($BaseUrl, [uriKind]::Absolute, [ref]$parsedBase)) {
        throw 'BaseUrl must be an absolute HTTP URL'
    }
    if ($parsedBase.Scheme -ne 'http' -or $parsedBase.Host -notin @('127.0.0.1', 'localhost') -or
        $parsedBase.UserInfo -ne '' -or $parsedBase.AbsolutePath -ne '/' -or
        $parsedBase.Query -ne '' -or $parsedBase.Fragment -ne '') {
        throw 'BaseUrl must be a loopback HTTP root such as http://127.0.0.1:8080'
    }
    $script:BaseUrl = $parsedBase.GetLeftPart([uriPartial]::Authority)
    if ([string]::IsNullOrWhiteSpace($env:FROSTWATCH_TOKEN)) {
        throw 'FROSTWATCH_TOKEN is not set. Start the local API with the same token in the process environment.'
    }
    $script:Token = $env:FROSTWATCH_TOKEN.Trim()

    $health = Invoke-Api -Method GET -Path '/health'
    Assert-Equal $true $health.Body.data.ok 'health ok'

    $firstStart = Send-Replay -Step 1
    $scopeOne = [string]$firstStart.scope
    Assert-True ($scopeOne -match '^run-[a-f0-9]{32}$') 'first scope format' ('expected run-[a-f0-9]{32} actual ' + (Format-Value $scopeOne))
    Assert-Equal 3 $firstStart.accepted 'first step accepted count'

    $stepOneZones = @(Wait-AllZones $scopeOne '2026-12-17T01:30:00Z' 'step 1')
    Assert-Equal 3 $stepOneZones.Count 'zone count at step 1'
    $zoneIds = @($stepOneZones | ForEach-Object { $_.zoneId }) -join ','
    Assert-Equal 'north,lake,depot' $zoneIds 'zone ids at step 1'
    $northOne = $stepOneZones | Where-Object { $_.zoneId -eq 'north' }
    $lakeOne = $stepOneZones | Where-Object { $_.zoneId -eq 'lake' }
    $depotOne = $stepOneZones | Where-Object { $_.zoneId -eq 'depot' }
    Assert-Equal 50 $northOne.latest.riskScore 'North Gate score at step 1'
    Assert-Equal 'HIGH' $northOne.latest.severity 'North Gate severity at step 1'
    Assert-Equal 30 $lakeOne.latest.riskScore 'Lake Road score at step 1'
    Assert-Equal 0 $depotOne.latest.riskScore 'Main Depot score at step 1'

    $firstCases = @(Get-Incidents $scopeOne)
    Assert-Equal 1 $firstCases.Count 'incident count after step 1'
    $firstCase = $firstCases[0]
    $firstIncidentId = [string]$firstCase.incidentId
    Assert-True (-not [string]::IsNullOrWhiteSpace($firstIncidentId)) 'first incident id' ('expected non-empty actual ' + (Format-Value $firstIncidentId))
    Assert-Equal 'OPEN' $firstCase.status 'first incident status'
    Assert-Equal 1 $firstCase.revision 'first incident revision'
    Assert-Equal 50 $firstCase.evidence.riskScore 'first incident evidence score'

    $duplicate = Send-Replay -Step 1 -Scope $scopeOne
    Assert-Equal $scopeOne $duplicate.scope 'duplicate scope'
    Assert-Equal 3 $duplicate.accepted 'duplicate accepted count'
    # The local worker processes batches in FIFO order. A fresh scope proves
    # the duplicate batch finished even though its timestamps cannot change.
    $marker = Send-Replay -Step 1
    Assert-True ($marker.scope -ne $scopeOne) 'queue marker' 'expected a fresh scope'
    $null = Wait-AllZones $marker.scope '2026-12-17T01:30:00Z' 'duplicate queue marker'
    $duplicateCases = @(Get-Incidents $scopeOne)
    Assert-Equal 1 $duplicateCases.Count 'incident count after duplicate step'
    $duplicateCase = $duplicateCases[0]
    Assert-Equal $firstIncidentId $duplicateCase.incidentId 'incident id after duplicate step'
    Assert-Equal 'OPEN' $duplicateCase.status 'incident status after duplicate step'
    Assert-Equal 1 $duplicateCase.revision 'incident revision after duplicate step'
    Assert-Equal $firstCase.updatedAt $duplicateCase.updatedAt 'incident updatedAt after duplicate step'
    Assert-Equal 1 (@(Get-History $scopeOne 'north')).Count 'North Gate history count after duplicate step'

    $ack = Send-Patch $scopeOne $firstIncidentId 'ACKNOWLEDGED' 1
    Assert-True ($null -eq $ack.Status) 'acknowledge request' ('expected success actual HTTP ' + (Format-Value $ack.Status))
    $ackCase = $ack.Body.data
    Assert-Equal 'ACKNOWLEDGED' $ackCase.status 'status after acknowledge'
    Assert-Equal 2 $ackCase.revision 'revision after acknowledge'
    Assert-Equal $firstIncidentId $ackCase.incidentId 'incident id after acknowledge'

    $stale = Send-Patch $scopeOne $firstIncidentId 'RESOLVED' 1
    Assert-Equal 409 $stale.Status 'stale revision HTTP status'
    if ($null -ne $stale.Body -and $null -ne $stale.Body.error) {
        Assert-Equal 'conflict' $stale.Body.error.code 'stale revision error code'
    }
    $afterStale = Get-Incident $scopeOne $firstIncidentId
    Assert-Equal 'ACKNOWLEDGED' $afterStale.status 'status after stale revision rejection'
    Assert-Equal 2 $afterStale.revision 'revision after stale revision rejection'

    $stepTwoStart = Send-Replay -Step 2 -Scope $scopeOne
    Assert-Equal 3 $stepTwoStart.accepted 'step 2 accepted count'
    $stepTwoZones = @(Wait-AllZones $scopeOne '2026-12-17T01:35:00Z' 'step 2')
    $northTwo = $stepTwoZones | Where-Object { $_.zoneId -eq 'north' }
    Assert-Equal 85 $northTwo.latest.riskScore 'North Gate score at step 2'
    Assert-Equal 'CRITICAL' $northTwo.latest.severity 'North Gate severity at step 2'
    $stepTwoCases = @(Get-Incidents $scopeOne)
    Assert-Equal 1 $stepTwoCases.Count 'incident count after step 2'
    $stepTwoCase = $stepTwoCases[0]
    Assert-Equal $firstIncidentId $stepTwoCase.incidentId 'incident id after escalation'
    Assert-Equal 'ACKNOWLEDGED' $stepTwoCase.status 'acknowledgement preserved after escalation'
    Assert-Equal 3 $stepTwoCase.revision 'incident revision after escalation'
    Assert-Equal 85 $stepTwoCase.evidence.riskScore 'incident evidence score after escalation'

    $stepThreeStart = Send-Replay -Step 3 -Scope $scopeOne
    Assert-Equal 3 $stepThreeStart.accepted 'step 3 accepted count'
    $stepThreeZones = @(Wait-AllZones $scopeOne '2026-12-17T01:40:00Z' 'step 3')
    $northThree = $stepThreeZones | Where-Object { $_.zoneId -eq 'north' }
    Assert-Equal 0 $northThree.latest.riskScore 'North Gate score at step 3'
    Assert-Equal 'LOW' $northThree.latest.severity 'North Gate severity at step 3'
    $stepThreeCases = @(Get-Incidents $scopeOne)
    Assert-Equal 1 $stepThreeCases.Count 'incident count after recovery'
    $recoveryCase = $stepThreeCases[0]
    Assert-Equal $firstIncidentId $recoveryCase.incidentId 'incident id after recovery'
    Assert-Equal 'ACKNOWLEDGED' $recoveryCase.status 'recovery did not close incident'
    Assert-Equal 3 $recoveryCase.revision 'incident revision after recovery'
    Assert-Equal 85 $recoveryCase.evidence.riskScore 'triggering evidence retained after recovery'

    $resolve = Send-Patch $scopeOne $firstIncidentId 'RESOLVED' 3
    Assert-True ($null -eq $resolve.Status) 'resolve request' ('expected success actual HTTP ' + (Format-Value $resolve.Status))
    $resolvedCase = $resolve.Body.data
    Assert-Equal 'RESOLVED' $resolvedCase.status 'status after resolve'
    Assert-Equal 4 $resolvedCase.revision 'revision after resolve'
    $resolvedGet = Get-Incident $scopeOne $firstIncidentId
    Assert-Equal 'RESOLVED' $resolvedGet.status 'persisted status after resolve'
    Assert-Equal 4 $resolvedGet.revision 'persisted revision after resolve'
    $resolvedCases = @(Get-Incidents $scopeOne)
    Assert-Equal 1 $resolvedCases.Count 'incident count after resolve'
    Assert-Equal 'RESOLVED' $resolvedCases[0].status 'feed status after resolve'

    $null = Send-Replay -Step 2 -Scope $scopeOne
    $secondStart = Send-Replay -Step 1
    $scopeTwo = [string]$secondStart.scope
    Assert-True ($scopeTwo -match '^run-[a-f0-9]{32}$') 'second scope format' ('expected run-[a-f0-9]{32} actual ' + (Format-Value $scopeTwo))
    Assert-True ($scopeTwo -ne $scopeOne) 'second scope isolation' ('expected different from ' + (Format-Value $scopeOne) + ' actual ' + (Format-Value $scopeTwo))
    Assert-Equal 3 $secondStart.accepted 'second run accepted count'
    $secondRunZones = @(Wait-AllZones $scopeTwo '2026-12-17T01:30:00Z' 'second run step 1')
    $secondNorth = $secondRunZones | Where-Object { $_.zoneId -eq 'north' }
    Assert-Equal 50 $secondNorth.latest.riskScore 'second run North Gate score'
    Assert-Equal 'HIGH' $secondNorth.latest.severity 'second run North Gate severity'
    $secondCases = @(Get-Incidents $scopeTwo)
    Assert-Equal 1 $secondCases.Count 'second run incident count'
    $secondCase = $secondCases[0]
    $secondIncidentId = [string]$secondCase.incidentId
    Assert-Equal 'OPEN' $secondCase.status 'second run incident status'
    Assert-Equal 1 $secondCase.revision 'second run incident revision'
    Assert-True ($secondIncidentId -ne $firstIncidentId) 'second run incident isolation' ('expected different from ' + (Format-Value $firstIncidentId) + ' actual ' + (Format-Value $secondIncidentId))

    $oldIncidentInNewScope = Invoke-Api -Method GET -Path (Get-ScopePath ('/incidents/' + [uri]::EscapeDataString($firstIncidentId)) $scopeTwo) -AllowedErrorStatus @(404)
    Assert-Equal 404 $oldIncidentInNewScope.Status 'old incident lookup in second scope HTTP status'
    Assert-Equal 1 (@(Get-Incidents $scopeOne)).Count 'no reopening after late delivery'
    $oldIncidentAfterSecondRun = Get-Incident $scopeOne $firstIncidentId
    Assert-Equal 'RESOLVED' $oldIncidentAfterSecondRun.status 'first run status after second run'
    Assert-Equal 4 $oldIncidentAfterSecondRun.revision 'first run revision after second run'
    Assert-Equal 3 (@(Get-History $scopeOne 'north')).Count 'first run history count after second run'
    Assert-Equal 1 (@(Get-History $scopeTwo 'north')).Count 'second run history count'

    Write-Output ("PASS FrostWatch D7 local smoke: zones=3; North step1=50/HIGH; duplicate stayed OPEN rev1; ACK rev2; step2=85/CRITICAL same incident rev3 with ACK; stale=409; step3=0/LOW kept ACK rev3; resolve rev4; secondScope={0} isolated with OPEN rev1." -f $scopeTwo)
}
catch {
    $message = $_.Exception.Message
    if ($script:Token) { $message = $message.Replace($script:Token, '[redacted]') }
    Write-Output ("FAIL FrostWatch D7 local smoke: " + $message)
    exit 1
}
