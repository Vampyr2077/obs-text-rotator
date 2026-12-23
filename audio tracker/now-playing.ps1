param([switch]$Once, [int]$ObsProcessId)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
$mediaType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and
    $_.GetParameters().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
$managerAsTask = $asTask.MakeGenericMethod($managerType)
$mediaAsTask = $asTask.MakeGenericMethod($mediaType)

function Wait-MediaOperation($Method, $Operation) {
    $task = $Method.Invoke($null, @($Operation))
    if (-not $task.Wait(2000)) {
        $Operation.Cancel()
        throw 'Windows media operation timed out.'
    }
    $task.Result
}

$dataPath = Join-Path (Split-Path -Parent $PSScriptRoot) 'data'
$statePath = Join-Path $dataPath 'now-playing.json'
$settingsPath = Join-Path $dataPath 'config.json'
$legacySettingsPath = Join-Path $dataPath 'music-settings.json'
[Diagnostics.Process]$obsProcess = $null
if ($ObsProcessId) {
    $obsProcess = Get-Process -Id $ObsProcessId -ErrorAction SilentlyContinue
    if ($null -eq $obsProcess) { return }
    [void]$obsProcess.Handle
}
[void][IO.Directory]::CreateDirectory($dataPath)
$lockPath = Join-Path $dataPath 'now-playing.lock'
try {
    $trackerLock = [IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None')
} catch [IO.IOException] {
    if ($Once) { throw }
    return
}
$tempPath = Join-Path $dataPath "now-playing-$PID.tmp"
$utf8 = [Text.UTF8Encoding]::new($false)
$manager = $null
$lastError = $null
$pausedSince = $null
$previousSource = $null
$previousArtist = ''
$previousTitle = ''

function Get-MusicSource([string]$AppId) {
    if ($AppId -match '(^|[\\/])Spotify(\.exe)?$|^SpotifyAB\.SpotifyMusic_[^!]+!') {
        return 'Spotify'
    }
    if ($AppId -match '(?:^|[\\/])(?:Google\.Chrome|Chrome|Chromium|MSEdge|MicrosoftEdge|(?:Mozilla\.)?Firefox|Brave(?:Browser)?|Opera(?:Stable|GX)?|Vivaldi|YandexBrowser)(?:$|[._!-])') {
        return 'Browser'
    }
}

try {
    do {
        if ($obsProcess -and $obsProcess.HasExited) { break }
        try {
            if ($null -eq $manager) {
                $manager = Wait-MediaOperation $managerAsTask ($managerType::RequestAsync())
            }
            $settings = $null
            if ([IO.File]::Exists($settingsPath)) {
                try { $settings = [IO.File]::ReadAllText($settingsPath) | ConvertFrom-Json } catch {}
            }
            $browserEnabled = $settings.musicBrowser
            if ($settings -and $settings.PSObject.Properties['musicOtherSources']) {
                if ($null -eq $browserEnabled) { $browserEnabled = $settings.musicYouTube }
                $browserEnabled = [object]::Equals($settings.musicOtherSources, $true) -and
                    [object]::Equals($browserEnabled, $true)
            }
            $allowedSources = @('Spotify')
            if ([object]::Equals($browserEnabled, $true)) {
                $allowedSources += 'Browser'
            }
            $session = $null
            foreach ($candidate in $manager.GetSessions()) {
                $candidateSource = Get-MusicSource $candidate.SourceAppUserModelId
                if ($candidateSource -notin $allowedSources -or
                    $candidate.GetPlaybackInfo().PlaybackStatus -ne 'Playing') { continue }
                $session = $candidate
                if ($candidateSource -eq 'Spotify') { break }
            }
            $status = 'Inactive'
            $artist = ''
            $title = ''
            $source = $null
            if ($null -ne $session) {
                $source = Get-MusicSource $session.SourceAppUserModelId
                $status = [string]$session.GetPlaybackInfo().PlaybackStatus
                if ($status -eq 'Playing') {
                    $media = Wait-MediaOperation $mediaAsTask ($session.TryGetMediaPropertiesAsync())
                    $artist = [string]$media.Artist
                    $title = [string]$media.Title
                }
            }
            $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
            if ($status -eq 'Playing') {
                $pausedSince = $null
            } elseif ($previousTitle -and $previousSource -in $allowedSources) {
                if ($null -eq $pausedSince) { $pausedSince = $now }
                $status = 'Paused'
                $source = $previousSource
                $artist = $previousArtist
                $title = $previousTitle
            } else {
                $pausedSince = $null
            }
            $previousSource = $source
            $previousArtist = $artist
            $previousTitle = $title
            $syncSeconds = $settings.musicSyncSeconds
            $pauseSeconds = $settings.musicPauseSeconds
            if (($null -eq $syncSeconds -or $null -eq $pauseSeconds) -and [IO.File]::Exists($legacySettingsPath)) {
                try {
                    $legacy = [IO.File]::ReadAllText($legacySettingsPath) | ConvertFrom-Json
                    if ($null -eq $syncSeconds) { $syncSeconds = $legacy.syncSeconds }
                    if ($null -eq $pauseSeconds) { $pauseSeconds = $legacy.pauseSeconds }
                } catch {}
            }
            $json = @{
                artist = $artist
                title = $title
                status = $status
                source = $source
                updatedAt = $now
                pausedSince = $pausedSince
                syncSeconds = $syncSeconds
                pauseSeconds = $pauseSeconds
            } | ConvertTo-Json -Compress
            [IO.File]::WriteAllText($tempPath, $json, $utf8)
            if ([IO.File]::Exists($statePath)) {
                [IO.File]::Replace($tempPath, $statePath, [NullString]::Value)
            } else {
                [IO.File]::Move($tempPath, $statePath)
            }
            $lastError = $null
        } catch {
            if ($Once) { throw }
            $manager = $null
            if ($lastError -ne $_.Exception.Message) {
                $lastError = $_.Exception.Message
                Write-Warning $lastError
            }
        }
        if (-not $Once) { Start-Sleep -Seconds 1 }
    } while (-not $Once)
} finally {
    try { [IO.File]::Delete($tempPath) } finally { $trackerLock.Dispose() }
}
