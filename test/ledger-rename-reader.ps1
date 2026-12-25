param([string]$Current, [string]$Control)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$observations = 0
$lastHold = 0
$deadline = [Diagnostics.Stopwatch]::StartNew()

while (![IO.File]::Exists((Join-Path $Control 'stop'))) {
    if ($deadline.Elapsed.TotalSeconds -ge 35) { throw 'Reader timed out' }
    $next = $lastHold + 1
    $hold = [IO.File]::Exists((Join-Path $Control "request-$next"))
    try {
        # Node readers normally allow delete-sharing. Withhold it to force a real NTFS conflict.
        $file = [IO.File]::Open($Current, 'Open', 'Read', 'ReadWrite')
    } catch [IO.FileNotFoundException] {
        # Rotation can move current.jsonl before the empty successor is created.
        Start-Sleep -Milliseconds 1
        continue
    }

    $reader = [IO.StreamReader]::new($file)
    try {
        $raw = $reader.ReadToEnd()
        if ($hold) {
            [IO.File]::WriteAllText((Join-Path $Control "held-$next"), '')
            $release = Join-Path $Control "release-$next"
            $holdTime = [Diagnostics.Stopwatch]::StartNew()
            while (![IO.File]::Exists($release)) {
                if ($holdTime.Elapsed.TotalSeconds -ge 5) { throw "Hold $next was not released" }
                Start-Sleep -Milliseconds 1
            }
            $lastHold = $next
        }
    } finally {
        $reader.Dispose()
    }

    if ($raw.Length -gt 0) {
        if (!$raw.EndsWith("`n")) { throw 'Observed truncated JSONL' }
        $previous = $null
        foreach ($line in $raw.TrimEnd("`n").Split("`n")) {
            $event = ConvertFrom-Json -InputObject $line
            if ($event.seq -lt 1 -or ($null -ne $previous -and $event.seq -ne $previous + 1)) {
                throw 'Observed non-contiguous current segment'
            }
            $previous = $event.seq
        }
        $observations++
    }
    [IO.File]::WriteAllText((Join-Path $Control 'ready'), '')
    Start-Sleep -Milliseconds 1
}

@{ observations = $observations; holds = $lastHold } | ConvertTo-Json -Compress
