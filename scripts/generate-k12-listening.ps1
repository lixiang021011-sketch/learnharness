$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $root "content\k12\english-1-9\listening\manifest.json"
$outputDir = Join-Path $root "public\k12\listening"
$manifest = Get-Content -Raw -LiteralPath $manifestPath | ConvertFrom-Json
New-Item -ItemType Directory -Force -Path $outputDir | Out-Null
Add-Type -AssemblyName System.Speech
foreach ($clip in $manifest.clips) {
	$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
	$synth.Rate = -1
	$output = Join-Path $outputDir ("grade-{0}.wav" -f $clip.grade)
	$synth.SetOutputToWaveFile($output)
	$synth.Speak([string]$clip.script)
	$synth.Dispose()
}
