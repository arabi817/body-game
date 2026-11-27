# =============================================================
#  내 컴퓨터에서 게임을 열어 보는 작은 웹 서버
#  - 아무것도 설치하지 않아도 윈도우에 기본으로 있는 PowerShell로 돌아가요.
#  - 카메라는 https 또는 localhost 주소에서만 켜지기 때문에 이 서버가 필요해요.
#  - 끄려면 이 창에서 Ctrl + C 를 누르거나 창을 닫으세요.
# =============================================================
param(
  [int]$Port = 8000,
  [switch]$NoBrowser
)

$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path.TrimEnd('\') + '\'

$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.js' = 'text/javascript; charset=utf-8'
  '.mjs' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.wasm' = 'application/wasm'
  '.task' = 'application/octet-stream'
  '.woff2' = 'font/woff2'
  '.svg' = 'image/svg+xml'
  '.png' = 'image/png'
  '.jpg' = 'image/jpeg'
  '.ico' = 'image/x-icon'
  '.txt' = 'text/plain; charset=utf-8'
  '.md' = 'text/plain; charset=utf-8'
  '.mp3' = 'audio/mpeg'
  '.m4a' = 'audio/mp4'
  '.wav' = 'audio/wav'
  '.ogg' = 'audio/ogg'
  '.mp4' = 'video/mp4'
  '.webm' = 'video/webm'
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
try {
  $listener.Start()
} catch {
  Write-Host ""
  Write-Host "  [안내] $Port 번 포트를 쓸 수 없어요. 이미 서버 창이 켜져 있는지 확인해 주세요." -ForegroundColor Yellow
  Write-Host ""
  exit 1
}

Write-Host ""
Write-Host "  몸으로 게임하기 - 내 컴퓨터 서버가 켜졌어요" -ForegroundColor Green
Write-Host ""
Write-Host "    게임 주소      : http://localhost:$Port/"
Write-Host "    디버그 모드    : http://localhost:$Port/?debug=1   (카메라 없이 키보드로 시험)"
Write-Host ""
Write-Host "  이 창을 닫으면 서버가 꺼져요. (Ctrl + C 로도 끌 수 있어요)"
Write-Host ""

if (-not $NoBrowser) { Start-Process "http://localhost:$Port/" }

try {
  while ($listener.IsListening) {
    $task = $listener.GetContextAsync()
    while (-not $task.AsyncWaitHandle.WaitOne(250)) { }
    $ctx = $task.Result
    $req = $ctx.Request
    $res = $ctx.Response
    try {
      $path = [Uri]::UnescapeDataString($req.Url.AbsolutePath)
      if ($path.EndsWith('/')) { $path += 'index.html' }
      $rel = $path.TrimStart('/') -replace '/', '\'
      $full = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $rel))
      if ((-not $full.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) -or (-not [IO.File]::Exists($full))) {
        $res.StatusCode = 404
        $bytes = [Text.Encoding]::UTF8.GetBytes('404 - 파일이 없어요')
        $res.ContentType = 'text/plain; charset=utf-8'
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $ext = [IO.Path]::GetExtension($full).ToLower()
        $type = $mime[$ext]
        if (-not $type) { $type = 'application/octet-stream' }
        $res.ContentType = $type
        $res.AddHeader('Cache-Control', 'no-cache')
        $fs = [IO.File]::OpenRead($full)
        try {
          $res.ContentLength64 = $fs.Length
          if ($req.HttpMethod -ne 'HEAD') { $fs.CopyTo($res.OutputStream) }
        } finally {
          $fs.Close()
        }
      }
    } catch {
      # 브라우저가 중간에 요청을 끊은 경우 등은 무시
    } finally {
      try { $res.Close() } catch { }
    }
  }
} finally {
  $listener.Stop()
}
