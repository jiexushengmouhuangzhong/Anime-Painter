param([string]$Endpoint)
$ErrorActionPreference='Stop'
if($Endpoint -notmatch '^(subjects|indices|users|characters)/[a-zA-Z0-9_?&=/.-]+$' -or $Endpoint.Contains('..')){throw 'Invalid endpoint'}
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$response=Invoke-WebRequest -Uri ("https://api.bgm.tv/v0/"+$Endpoint) -UserAgent 'AnimePainter/1.0 (drawing party game)' -TimeoutSec 10 -MaximumRedirection 0
[Console]::Write($response.Content)
