# 清空课堂数据（新一节课开始前用）
# 账号、帖子、聊天、协商全部删除，配置不动。
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cfg = Get-Content (Join-Path $root 'config.json') -Raw | ConvertFrom-Json
$port = [int]$cfg.port
$key = $cfg.adminKey
$candidates = @(
  $(if ($port -eq 80) { 'http://127.0.0.1' } else { "http://127.0.0.1:$port" }),
  "http://127.0.0.1:$([int]$cfg.fallbackPort)"
) | Select-Object -Unique

$base = $null
foreach ($c in $candidates) {
  try { $null = Invoke-RestMethod -Uri "$c/api/wall" -TimeoutSec 3 -ErrorAction Stop; $base = $c; break } catch {}
}
if (-not $base) {
  Write-Host '服务器没在运行。先跑 start-wex.ps1。' -ForegroundColor Red
  Read-Host
  exit 1
}

$before = Invoke-RestMethod -Uri "$base/api/wall"
Write-Host "当前（$base）：$($before.total) 人、$($before.accepted) 单成交、$($before.pending) 个待回复协商"

$ans = Read-Host '确认清空全部账号和内容？输入 yes 继续'
if ($ans -ne 'yes') { Write-Host '已取消。'; exit }

Invoke-RestMethod -Uri "$base/api/admin/reset?key=$key" -Method Post | Out-Null
Write-Host '已清空。' -ForegroundColor Green
Start-Sleep -Seconds 1
$after = Invoke-RestMethod -Uri "$base/api/wall"
Write-Host "现在是：$($after.total) 人" -ForegroundColor Green
