# 一键启动 WeExchange（教室服务器）
# 用法：右键 → 使用 PowerShell 运行；或  powershell -ExecutionPolicy Bypass -File .\scripts\start-wex.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host '找不到 node.exe。' -ForegroundColor Red
  Read-Host '按回车退出'
  exit 1
}

$cfg = Get-Content (Join-Path $root 'config.json') -Raw | ConvertFrom-Json
$port = [int]$cfg.port
$fallback = [int]$cfg.fallbackPort
Remove-Item (Join-Path $root 'data\runtime.json') -ErrorAction SilentlyContinue

Clear-Host
Write-Host ''
Write-Host '  WeExchange 课堂服务器' -ForegroundColor Yellow
Write-Host '  =========================================='
Write-Host "  正在启动，学生地址会在下面几行里打出来。"
Write-Host "  默认端口 $port；若 $port 被占用会自动改用 $fallback。"
Write-Host '  大屏页面会自动打开，并把地址复制到剪贴板。'
Write-Host '  =========================================='
Write-Host ''

Start-Job -ScriptBlock {
  param($root)
  $f = Join-Path $root 'data\runtime.json'
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 350
    if (Test-Path $f) {
      try {
        $r = Get-Content $f -Raw | ConvertFrom-Json
        try { Set-Clipboard -Value $r.url } catch {}
        try { Start-Process $(if ($r.wallUrl) { $r.wallUrl } else { "$($r.url)/wall" }) } catch {}
        return
      } catch {}
    }
  }
} -ArgumentList $root | Out-Null

node server.js
