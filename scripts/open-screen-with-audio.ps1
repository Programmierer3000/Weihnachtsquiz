param(
  [string]$Url = 'http://localhost:3000/screen'
)

$browserCandidates = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
)

$browser = $browserCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) {
  throw 'Google Chrome oder Microsoft Edge wurde nicht gefunden.'
}

$profilePath = Join-Path $env:LOCALAPPDATA 'WeihnachtsquizAudioBrowser'
New-Item -ItemType Directory -Force -Path $profilePath | Out-Null

Start-Process -FilePath $browser -ArgumentList @(
  '--autoplay-policy=no-user-gesture-required',
  "--user-data-dir=`"$profilePath`"",
  "--app=`"$Url`""
)
