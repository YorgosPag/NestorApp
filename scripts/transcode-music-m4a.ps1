#requires -Version 5.1
<#
  Transcode an audio file to AAC-LC .m4a with the BUILT-IN Windows encoder
  (Media Foundation via WinRT MediaTranscoder). No install, no project dependency.
  ASCII-only on purpose: Windows PowerShell 5.1 reads BOM-less UTF-8 as ANSI, so Greek text
  in this file broke the parser (measured 2026-12-04). Keep it ASCII.
  Local tool, not part of any build. Every output that ships must be declared in
  src/config/music-assets.json with `transcode.script` = this path, the exact `args`, and the
  Windows build printed below (CHECK 3.69, ADR-805, ADR-957 3.19). Media Foundation output is not
  proven deterministic across builds: re-running may change sha256 -> update the registry.
  Usage: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/transcode-music-m4a.ps1 -In <source> -Out <derived.m4a> [-Bitrate 128000]
#>
param(
  [Parameter(Mandatory = $true)][string]$In,
  [Parameter(Mandatory = $true)][string]$Out,
  [uint32]$Bitrate = 128000,
  [uint32]$SampleRate = 44100,
  [uint32]$Channels = 2
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFolder, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Transcoding.MediaTranscoder, Windows.Media.Transcoding, ContentType = WindowsRuntime]
$null = [Windows.Media.MediaProperties.MediaEncodingProfile, Windows.Media.MediaProperties, ContentType = WindowsRuntime]

$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$asTaskOp = $asTask | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
$asTaskProgress = $asTask | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncActionWithProgress`1' } | Select-Object -First 1

function Await-Op($op, [Type]$type) {
  $task = $asTaskOp.MakeGenericMethod($type).Invoke($null, @($op))
  $task.Wait(-1) | Out-Null
  return $task.Result
}
function Await-Progress($op, [Type]$progressType) {
  $task = $asTaskProgress.MakeGenericMethod($progressType).Invoke($null, @($op))
  $task.Wait(-1) | Out-Null
}

$inPath = (Resolve-Path -LiteralPath $In).Path
$outFull = [System.IO.Path]::GetFullPath($Out)
$outDir = [System.IO.Path]::GetDirectoryName($outFull)
$outName = [System.IO.Path]::GetFileName($outFull)

$source = Await-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($inPath)) ([Windows.Storage.StorageFile])
$folder = Await-Op ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync($outDir)) ([Windows.Storage.StorageFolder])
$target = Await-Op ($folder.CreateFileAsync($outName, [Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])

$profile = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateM4a([Windows.Media.MediaProperties.AudioEncodingQuality]::High)
$profile.Audio.Bitrate = $Bitrate
$profile.Audio.SampleRate = $SampleRate
$profile.Audio.ChannelCount = $Channels
$profile.Audio.BitsPerSample = 16

$transcoder = New-Object Windows.Media.Transcoding.MediaTranscoder
$prepared = Await-Op ($transcoder.PrepareFileTranscodeAsync($source, $target, $profile)) ([Windows.Media.Transcoding.PrepareTranscodeResult])
if (-not $prepared.CanTranscode) {
  throw ("Media Foundation cannot transcode '{0}': {1}" -f $inPath, $prepared.FailureReason)
}
Await-Progress ($prepared.TranscodeAsync()) ([double])

$os = [System.Environment]::OSVersion.Version
Write-Output ("OK tool='Windows Media Foundation AAC' windowsBuild={0}.{1}.{2} bitrate={3} sampleRate={4} channels={5} out={6}" -f $os.Major, $os.Minor, $os.Build, $Bitrate, $SampleRate, $Channels, $outFull)
