#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
$taskSetup = 'D:\SportsCenterSetup'
$taskInstaller = Join-Path $taskSetup 'Docker Desktop Installer.exe'
$taskResult = Join-Path $taskSetup 'installation-result.txt'
try {
 $env:TEMP = Join-Path $taskSetup 'Temp'
 $env:TMP = $env:TEMP
 New-Item -ItemType Directory -Path $env:TEMP -Force | Out-Null
 $taskSignature = Get-AuthenticodeSignature -LiteralPath $taskInstaller
 if ($taskSignature.Status -ne 'Valid' -or $taskSignature.SignerCertificate.Subject -notmatch 'Docker') {
  throw 'Docker installer signature verification failed. Installation stopped.'
 }
 $taskArguments = @('install','--quiet','--installation-dir=D:\Docker','--backend=wsl-2','--wsl-default-data-root=D:\DockerData','--no-windows-containers')
 $taskProcess = Start-Process -FilePath $taskInstaller -ArgumentList $taskArguments -WindowStyle Hidden -Wait -PassThru -RedirectStandardOutput (Join-Path $taskSetup 'docker-install-output.log') -RedirectStandardError (Join-Path $taskSetup 'docker-install-error.log')
 "Docker installer exit code: $($taskProcess.ExitCode)" | Set-Content -LiteralPath $taskResult
 if ($taskProcess.ExitCode -notin @(0,3010)) { exit 1 }
} catch {
 $_.Exception.Message | Set-Content -LiteralPath $taskResult
 exit 1
}
