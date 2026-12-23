# Runs a program at low priority; stops it (only it) above $mb of memory or after $sec seconds.
param([string]$exe,[string]$argline,[int]$mb=1500,[int]$sec=30,[string]$log)
$p=Start-Process $exe -ArgumentList $argline -PassThru -WindowStyle Hidden -RedirectStandardOutput "$log.out" -RedirectStandardError "$log.err"
$null=$p.Handle; try{$n=[Environment]::ProcessorCount;$p.ProcessorAffinity=[IntPtr]([long][Math]::Pow(2,[Math]::Max(1,[int]($n/2)))-1)}catch{}; try{$p.PriorityClass='BelowNormal'}catch{}
$t=[Diagnostics.Stopwatch]::StartNew();$peak=0;$why='finished by itself'
while(!$p.HasExited){Start-Sleep -Milliseconds 100;$p.Refresh();$m=$p.PrivateMemorySize64/1MB;if($m -gt $peak){$peak=$m}
 if(Select-String "$log.out" -Pattern "Using Device" | Where-Object {$_.Line -notmatch "Basic Render"}){$why="STOPPED: real graphics chip in use";$p.Kill();break}
 if($m -gt $mb){$why='STOPPED: too much memory';$p.Kill();break}
 if((Test-Path "$log.err") -and (Select-String "$log.err" -Pattern "Exception:|SCRIPT ERROR" -Quiet)){$why="STOPPED: game error";$p.Kill();break}
 if($t.Elapsed.TotalSeconds -gt $sec){$why='STOPPED: too long';$p.Kill();break}}
"$why after $([int]$t.Elapsed.TotalSeconds)s, peak $([int]$peak) MB, exit $($p.ExitCode)"
