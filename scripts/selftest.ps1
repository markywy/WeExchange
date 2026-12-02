# WeExchange 自测：把主要 API 跑一遍，输出 PASS/FAIL
param([string]$Base = 'http://127.0.0.1')
$ErrorActionPreference = 'Stop'
$pass = 0; $fail = 0

function Check($name, $cond, $extra = '') {
  if ($cond) { $script:pass++; Write-Host ("  PASS  " + $name) -ForegroundColor Green }
  else { $script:fail++; Write-Host ("  FAIL  " + $name + " " + $extra) -ForegroundColor Red }
}

function Api($method, $path, $body, $sess) {
  $reqArgs = @{ Uri = "$Base$path"; Method = $method; WebSession = $sess; ContentType = 'application/json'; ErrorAction = 'Stop' }
  if ($null -ne $body) { $reqArgs.Body = ($body | ConvertTo-Json -Depth 8 -Compress) }
  try { return @{ ok = $true; data = (Invoke-RestMethod @reqArgs) } }
  catch {
    $code = $null; $payload = $null
    try { $code = [int]$_.Exception.Response.StatusCode; $payload = $_.ErrorDetails.Message } catch {}
    return @{ ok = $false; status = $code; body = $payload; msg = $_.Exception.Message }
  }
}

Write-Host "`n== 1. meta / static ==" -ForegroundColor Cyan
$meta = Api GET '/api/meta' $null (New-Object Microsoft.PowerShell.Commands.WebRequestSession)
Check 'meta ok' ($meta.ok -and $meta.data.categories.Count -ge 8)
Check 'meta has 13 periods' ($meta.data.periods.Count -eq 13) "got $($meta.data.periods.Count)"
Check 'meta has 3 bands' ($meta.data.bands.Count -eq 3)
foreach ($p in '/', '/js/app.js', '/js/core.js', '/js/social.js', '/js/profile.js', '/js/onboarding.js', '/style.css', '/vendor/qrcode.js', '/wall.js') {
  try {
    $r = Invoke-WebRequest -Uri "$Base$p" -UseBasicParsing -ErrorAction Stop
    Check "static $p" ($r.StatusCode -eq 200 -and $r.RawContentLength -gt 200) "status=$($r.StatusCode) len=$($r.RawContentLength)"
  } catch { Check "static $p" $false $_.Exception.Message }
}
$net = Api GET '/api/net' $null (New-Object Microsoft.PowerShell.Commands.WebRequestSession)
$wallBlocked = $false
try { Invoke-WebRequest -Uri "$Base/wall" -UseBasicParsing -ErrorAction Stop | Out-Null } catch { $wallBlocked = $true }
Check 'wall hidden from students' $wallBlocked
$wallOk = $false
$wallKey = 'wex-wall-2026'
$adminKey = 'CHANGE-ME-admin-key'
try {
  $cfg = Get-Content (Join-Path $PSScriptRoot '..\config.json') -Raw | ConvertFrom-Json
  $wallKey = $cfg.wallKey
  if ($cfg.adminKey) { $adminKey = $cfg.adminKey }
} catch {}
try { $wallOk = (Invoke-WebRequest -Uri ("http://127.0.0.1:8090/?k=" + $wallKey) -UseBasicParsing -ErrorAction Stop).StatusCode -eq 200 } catch {}
Check 'wall served on local-only port' $wallOk
Check 'net endpoint' ($net.ok -and $net.data.lans.Count -ge 1)

Write-Host "`n== 2. register / validation ==" -ForegroundColor Cyan
$sidA = "202" + (Get-Random -Minimum 100 -Maximum 999).ToString() + "1" + (Get-Random -Minimum 1000 -Maximum 9999).ToString()
$sidB = "202" + (Get-Random -Minimum 100 -Maximum 999).ToString() + "2" + (Get-Random -Minimum 1000 -Maximum 9999).ToString()

Write-Host "  using sidA=$sidA sidB=$sidB"

$sA = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$sB = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$sAnon = New-Object Microsoft.PowerShell.Commands.WebRequestSession

$r = Api POST '/api/register' @{ name = 'Alice Lin'; sid = $sidA; pin = 'abc12345' } $sA
Check 'register A' ($r.ok -and $r.data.user.realName -eq 'Alice Lin' -and -not $r.data.user.onboarded) ($r.body)
$r = Api POST '/api/register' @{ name = 'Bob Chen'; sid = $sidB; pin = 'xyz98765' } $sB
Check 'register B' ($r.ok) ($r.body)

$r = Api POST '/api/handle' @{ handle = 'alice_test' } $sA
Check 'set handle A' ($r.ok -and $r.data.user.name -eq 'alice_test') ($r.body)
$r = Api POST '/api/handle' @{ handle = 'bob_test' } $sB
Check 'set handle B' ($r.ok -and $r.data.user.name -eq 'bob_test') ($r.body)
Check 'duplicate handle rejected' (-not (Api POST '/api/handle' @{ handle = 'ALICE_TEST' } $sB).ok)
$h = Api GET '/api/handle/check?h=alice_test' $null $sAnon
Check 'handle check reports taken' ($h.ok -and $h.data.available -eq $false)
$h = Api GET '/api/handle/check?h=free_name_1' $null $sAnon
Check 'handle check reports free' ($h.ok -and $h.data.available -eq $true)
Check 'bad handle rejected' (-not (Api POST '/api/handle' @{ handle = '1bad' } $sA).ok)
Check 'duplicate sid rejected' (-not (Api POST '/api/register' @{ name = 'Dup'; sid = $sidA; pin = 'abc12345' } $sAnon).ok)
Check 'bad sid rejected' (-not (Api POST '/api/register' @{ name = 'X'; sid = '2020123'; pin = 'abc12345' } $sAnon).ok)
Check 'short pin rejected' (-not (Api POST '/api/register' @{ name = 'X'; sid = '2022' + '9999991' + '000'; pin = '12' } $sAnon).ok)
Check 'self resolve' ((Api GET '/api/me' $null $sA).data.user.sidMasked -like '202*')

Write-Host "`n== 3. profile ==" -ForegroundColor Cyan
$profileA = @{
  bio = 'CS sophomore, Python & guitar';
  teach = @(
    @{ skillId = 'python'; cat = 'code'; name = 'Python'; level = 3; desc = 'Loops, lists, small projects'; proof = 'ICPC bronze' },
    @{ skillId = 'guitar'; cat = 'music'; name = 'Guitar'; level = 2; desc = 'First 6 chords'; proof = 'Band 2 years' }
  );
  learn = @(@{ skillId = 'spoken-english'; cat = 'language'; name = 'Spoken English' }, @{ skillId = 'badminton'; cat = 'sport'; name = 'Badminton' });
  avail = @('mon-4', 'wed-7', 'sat-2')
}
$r = Api PUT '/api/profile' $profileA $sA
Check 'save profile A' ($r.ok -and $r.data.user.teach.Count -eq 2 -and $r.data.quests.sign -eq $true) ($r.body)
$r = Api PUT '/api/profile' @{ bio = 'Math major'; teach = @(@{ skillId = 'go'; cat = 'games'; name = 'Go'; level = 4; desc = 'Opening and life-and-death'; proof = '' }); learn = @(@{ skillId = 'python'; cat = 'code'; name = 'Python' }); avail = @('mon-4', 'fri-12') } $sB
Check 'save profile B' ($r.ok -and $r.data.user.teach.Count -ge 1) ($r.body)

Write-Host "`n== 4. search ==" -ForegroundColor Cyan
$r = Api GET '/api/users?q=python' $null $sB
Check 'search python finds A' ($r.data.users.Count -ge 1 -and ($r.data.users | Where-Object { $_.name -eq 'alice_test' }))
$r = Api GET '/api/users?cat=code' $null $sB
Check 'filter category code' ($r.data.users.Count -ge 1)
$r = Api GET '/api/users?slot=mon-4' $null $sAnon
Check 'filter exact period mon-4' ($r.data.users.Count -ge 2)
$r = Api GET '/api/users?day=wed' $null $sAnon
Check 'filter day=wed' ($r.data.users.Count -ge 1)
$r = Api GET '/api/users?band=ev' $null $sAnon
Check 'filter band=evening' ($r.data.users.Count -ge 1)
$r = Api GET "/api/users/$($r.data.users[0].id)" $null $sAnon
Check 'public profile' ($r.ok -and $r.data.user.name)

Write-Host "`n== 5. chat ==" -ForegroundColor Cyan
$bob = (Api GET '/api/users?q=bob_test' $null $sA).data.users | Select-Object -First 1
Check 'find bob' ($null -ne $bob)
$r = Api POST "/api/thread/$($bob.id)/message" @{ text = 'Hi Bob! Want to swap Python for linealg?' } $sA
Check 'send message' ($r.ok)
$alice = (Api GET '/api/users?q=alice_test' $null $sB).data.users | Select-Object -First 1
$r = Api GET "/api/thread/$($alice.id)" $null $sB
Check 'bob sees message' ($r.ok -and $r.data.messages.Count -ge 1)
$r = Api POST "/api/thread/$($alice.id)/message" @{ text = 'Sure, deal!' } $sB
Check 'reply' ($r.ok)
$r = Api GET '/api/threads' $null $sA
Check 'threads list' ($r.ok -and $r.data.threads.Count -ge 1 -and $null -ne $r.data.threads[0].peer)

Write-Host "`n== 6. proposal ==" -ForegroundColor Cyan
$r = Api POST '/api/proposals' @{ peerId = $bob.id; skillId = 'go'; giveBackSkillId = 'python'; sessions = 3; minutes = 60; mode = 'exchange'; cash = 0; note = 'Library Thursday' } $sA
Check 'create proposal' ($r.ok -and $r.data.proposal.status -eq 'pending') ($r.body)
$rBad = Api POST '/api/proposals' @{ peerId = $bob.id; skillId = 'not-a-real-skill'; sessions = 1; minutes = 60 } $sA
Check 'proposal rejects unknown skill' (-not $rBad.ok)
$propId = $r.data.proposal.id
$r = Api GET '/api/threads' $null $sB
Check 'bob has pending badge' ($r.data.threads[0].pending -ge 1)
$r = Api POST "/api/proposals/$propId/respond" @{ action = 'accept' } $sB
Check 'bob accepts' ($r.ok -and $r.data.proposal.status -eq 'accepted') ($r.body)
$r = Api POST "/api/proposals/$propId/respond" @{ action = 'accept' } $sB
Check 'double accept rejected' (-not $r.ok)

Write-Host "`n== 7. square ==" -ForegroundColor Cyan
$r = Api POST '/api/posts' @{ title = 'Learned 6 guitar chords in one hour'; body = 'Alice is a great teacher. Highly recommend.'; tag = 'review' } $sB
Check 'create post' ($r.ok) ($r.body)
$postId = $r.data.id
$r = Api POST "/api/posts/$postId/like" $null $sA
Check 'like post' ($r.ok -and $r.data.likes -eq 1)
$r = Api POST "/api/posts/$postId/comment" @{ text = 'Come again next week!' } $sA
Check 'comment' ($r.ok)
$commentId = $r.data.comment.id
$r = Api POST "/api/posts/$postId/comment" @{ text = 'nested reply'; parentId = $commentId } $sB
Check 'nested reply' ($r.ok)
$r = Api GET '/api/posts' $null $sA
$c0 = $r.data.posts[0].comments | Where-Object { $_.id -eq $commentId } | Select-Object -First 1
Check 'reply nested under comment' ($c0.replies.Count -ge 1)
$r = Api DELETE "/api/posts/$postId/comment/$commentId" $null $sAnon
Check 'anonymous cannot delete comment' (-not $r.ok)
$r = Api DELETE "/api/posts/$postId/comment/$commentId" $null $sA
Check 'author deletes own comment' ($r.ok)
$null = Api POST "/api/posts/$postId/comment" @{ text = 'another one' } $sA
$r = Api GET '/api/posts' $null $sA
Check 'posts list with comment' ($r.ok -and $r.data.posts[0].comments.Count -ge 1 -and $r.data.posts[0].likes -ge 1)

Write-Host "`n== 8. wall / admin ==" -ForegroundColor Cyan
$r = Api GET '/api/wall' $null $sAnon
Check 'wall numbers' ($r.ok -and $r.data.total -ge 2 -and $r.data.counts.sign -ge 2) ($r.data | ConvertTo-Json -Depth 3 -Compress).Substring(0, [Math]::Min(200, ($r.data | ConvertTo-Json -Depth 3 -Compress).Length))
Check 'wall deals' ($r.data.accepted -ge 1)
$r = Api GET ('/api/admin/overview?key=' + $adminKey) $null $sAnon
Check 'admin overview' ($r.ok -and $r.data.users.Count -ge 2)
Check 'admin wrong key blocked' (-not (Api GET '/api/admin/overview?key=nope' $null $sAnon).ok)

Write-Host "`n== 9. auth edge ==" -ForegroundColor Cyan
$sNew = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$r = Api POST '/api/login' @{ sid = $sidA; pin = 'abc12345' } $sNew
Check 'login ok' ($r.ok -and $r.data.user.name -eq 'alice_test')
Check 'wrong pin rejected' (-not (Api POST '/api/login' @{ sid = $sidA; pin = 'wrong000' } $sAnon).ok)
Check 'unknown sid rejected' (-not (Api POST '/api/login' @{ sid = '20999999999'; pin = 'abc12345' } $sAnon).ok)
Api POST '/api/logout' $null $sNew | Out-Null
Check 'logged out' ((Api GET '/api/me' $null $sNew).data.user -eq $null)

Write-Host "`n== 10. uploads / partial profile ==" -ForegroundColor Cyan
$png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
$r = Api POST '/api/upload' @{ data = $png } $sA
Check 'upload image' ($r.ok -and $r.data.url -like '/uploads/*') ($r.body)
$imgUrl = $r.data.url
Check 'image served' ((Invoke-WebRequest -Uri "$Base$imgUrl" -UseBasicParsing -ErrorAction SilentlyContinue).StatusCode -eq 200)
Check 'bad image rejected' (-not (Api POST '/api/upload' @{ data = 'data:image/gif;base64,AAAA' } $sA).ok)
$r = Api PATCH '/api/profile' @{ avatar = $imgUrl; bio = 'updated bio' } $sA
Check 'patch profile avatar + bio' ($r.ok -and $r.data.user.avatar -eq $imgUrl -and $r.data.user.bio -eq 'updated bio') ($r.body)
$r = Api PATCH '/api/profile' @{ bio = 'only bio changed' } $sA
Check 'patch keeps other fields' ($r.ok -and $r.data.user.avatar -eq $imgUrl -and $r.data.user.bio -eq 'only bio changed')
$r = Api POST '/api/posts' @{ title = 'photo post'; body = 'with image'; tag = 'share'; images = @($imgUrl) } $sA
Check 'post with image' ($r.ok) ($r.body)
$p = Api GET '/api/posts' $null $sAnon
Check 'post image returned' ($p.data.posts[0].images.Count -ge 1)
$r = Api GET '/api/users?q=alice_test' $null $sB
Check 'real name hidden from others' ($r.data.users[0].name -eq 'alice_test')

# cleanup: remove the two test accounts so a real class database stays untouched
try {
  $adm = Api GET ('/api/admin/overview?key=' + $adminKey) $null $sAnon
  foreach ($u in $adm.data.users) {
    if ($u.handle -in @('alice_test', 'bob_test')) {
      Api POST ('/api/admin/user/delete?key=' + $adminKey) @{ id = $u.id } $sAnon | Out-Null
    }
  }
} catch {}

Write-Host "`n================ $pass passed, $fail failed ================" -ForegroundColor $(if ($fail) { 'Red' } else { 'Green' })
if ($fail) { exit 1 }



