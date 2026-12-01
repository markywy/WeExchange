# 停止 WeExchange（关闭占用配置端口的 node 进程）
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$cfg = Get-Content (Join-Path $root 'config.json') -Raw | ConvertFrom-Json
$ports = @([int]$cfg.port, [int]$cfg.fallbackPort) | Select-Object -Unique

$found = $false
foreach ($port in $ports) {
  $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  foreach ($c in $conns) {
    $p = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue
    if (-not $p) { continue }
    if ($p.ProcessName -ne 'node') {
      Write-Host "端口 $port 被 $($p.ProcessName) (PID $($p.Id)) 占用，不是 node，未处理。" -ForegroundColor Yellow
      continue
    }
    Stop-Process -Id $p.Id -Force
    Write-Host "已停止 node (PID $($p.Id)，端口 $port)"
    $found = $true
  }
}
if (-not $found) { Write-Host '没有找到正在运行的 WeExchange 服务。' }
