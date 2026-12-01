# 放行 WeExchange 端口（需要管理员权限）
# 右键 → 使用 PowerShell 运行（管理员）；或管理员 PowerShell 里执行本脚本
$ErrorActionPreference = 'Stop'

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrator')
if (-not $admin) {
  Write-Host '需要管理员权限。正在尝试以管理员身份重新打开…' -ForegroundColor Yellow
  Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  exit
}

$root = Split-Path -Parent $PSScriptRoot
$cfg = Get-Content (Join-Path $root 'config.json') -Raw | ConvertFrom-Json
$ports = @([int]$cfg.port, [int]$cfg.fallbackPort) | Select-Object -Unique

foreach ($port in $ports) {
  $name = "WeExchange $port"
  netsh advfirewall firewall delete rule name="$name" | Out-Null
  netsh advfirewall firewall add rule name="$name" dir=in action=allow protocol=TCP localport=$port profile=any enable=yes | Out-Null
  Write-Host "已放行 TCP $port"
}

# 顺手放行 node.exe（防止按程序拦截）
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if ($node) {
  netsh advfirewall firewall delete rule name="WeExchange node" | Out-Null
  netsh advfirewall firewall add rule name="WeExchange node" dir=in action=allow program="$node" enable=yes profile=any | Out-Null
  Write-Host "已放行 node：$node"
}

Write-Host ''
Get-NetFirewallRule -DisplayName 'WeExchange*' | Select-Object DisplayName, Direction, Action, Enabled, Profile | Format-Table -AutoSize
Write-Host '完成。' -ForegroundColor Green
Read-Host '按回车退出'
