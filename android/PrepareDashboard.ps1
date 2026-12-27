param([Parameter(Mandatory)][string] $WebRoot)

$ErrorActionPreference = 'Stop'

# Patch the staged minified sources. Each hook must match exactly once.
function Replace-DashboardCode([string] $Before, [string] $After) {
    $start = $script:code.IndexOf($Before, [StringComparison]::Ordinal)
    if ($start -lt 0 -or $script:code.IndexOf($Before, $start + $Before.Length, [StringComparison]::Ordinal) -ge 0) {
        throw "Cannot apply the Android hook in $file at: $Before"
    }
    $script:code = $script:code.Remove($start, $Before.Length).Insert($start, $After)
}

$file = Join-Path $WebRoot 'index.html'
$code = [IO.File]::ReadAllText($file)
Replace-DashboardCode '<button id="setBtn"' @'
<button type="button" id="androidConnection" class="tbtn">Connection</button>
        <button type="button" id="androidActions" class="tbtn">Actions</button>
        <button id="setBtn"
'@
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'js/settings.js'
$code = [IO.File]::ReadAllText($file)
Replace-DashboardCode 'export const cfg={..._,...g};' @'
export const cfg={..._,...g};
if (document.documentElement.hasAttribute('data-direct-dashboard') && !g.source) {
    let prior;
    try { prior = JSON.parse(localStorage.getItem('spooner.cfg') || '{}').source; } catch { }
    cfg.source = ['auto', 'live', 'demo'].includes(prior) ? prior : 'auto';
}
'@
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'js/data.js'
$code = @'
import { subscribeDirectTelemetry } from './direct-bridge.js';
import { createDirectTelemetryProjector } from './direct-telemetry.js';
const directGame = document.documentElement.hasAttribute('data-direct-dashboard');
let androidStatus = 'connecting';

'@ + [IO.File]::ReadAllText($file)
Replace-DashboardCode 'R.then(()=>{g||X()});' @'
if (directGame) {
    const project = createDirectTelemetryProjector();
    subscribeDirectTelemetry({
        status(status) {
            androidStatus = status;
            if (status !== 'live') {
                S.snap = null;
                S.at = 0;
                project(null);
            }
        },
        frame(frame) {
            S.snap = project(frame);
            S.at = Date.now();
            S.fail = false;
        }
    });
} else R.then(()=>{g||X()});
'@
Replace-DashboardCode 'e==="source"&&(S.snap=null,S.at=0,M())' 'e==="source"&&!directGame&&(S.snap=null,S.at=0,M())'
Replace-DashboardCode 'function M(){h.source' 'function M(){if(directGame)return;h.source'
Replace-DashboardCode 'h.source==="auto"?ee():S.source==="demo"?b():O()' @'
directGame ? (h.source === 'demo' ? b() : S.snap ? O() : v(H(null), 'none', ({
    connecting: 'CONNECTING TO GAME', authentication: 'CHECK GAME PASSPHRASE',
    unavailable: 'GAME UNREACHABLE', unsupported: 'UNSUPPORTED GAME TELEMETRY',
    live: 'WAITING FOR GAME FRAME'
})[androidStatus] || 'WAITING FOR GAME', '')) : h.source==="auto"?ee():S.source==="demo"?b():O()
'@
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'js/host.js'
$code = "import { directRequest } from './direct-bridge.js';" + [Environment]::NewLine + [IO.File]::ReadAllText($file)
Replace-DashboardCode 'export let rebuild=!0;export const ready=fetch("/psa-host").then(e=>e.ok?e.json():null).then(e=>{rebuild=!!(e&&e.rebuild)}).catch(()=>{rebuild=!1}),' @'
const directGame = document.documentElement.hasAttribute('data-direct-dashboard');
export let rebuild = !directGame;
export const ready = directGame ? Promise.resolve() : fetch("/psa-host").then(e=>e.ok?e.json():null).then(e=>{rebuild=!!(e&&e.rebuild)}).catch(()=>{rebuild=!1}),
'@
Replace-DashboardCode 'export function feed(e,n){if(p=e,rebuild)return;' @'
export function feed(e,n){
    if (directGame) {
        p = e;
        if (e.source !== 'live' || !document.documentElement.hasAttribute('data-game-actions')) {
            c = null;
            T = 0;
            return;
        }
        if (Date.now() - T >= 5000) {
            const requestedAt = T = Date.now();
            directRequest('capabilities').then(reply => {
                if (T === requestedAt && p?.source === 'live') c = {game: new Set(reply.game || []), hold: new Set(reply.holdable || [])};
            }).catch(() => { if (T === requestedAt) T = 0; });
        }
        return;
    }
    if(p=e,rebuild)return;
'@
Replace-DashboardCode 'fetch("api/action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:e,hold:c&&c.hold.has(e)?t:void 0})}).then(s=>s.json())' @'
(directGame ? directRequest("action",e,c?.hold.has(e)?t:void 0)
    : fetch("api/action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:e,hold:c&&c.hold.has(e)?t:void 0})}).then(s=>s.json()))
'@
Replace-DashboardCode 'export function pressGame(e,n){return REMOTE?' @'
function pressAndroid(action, button, hold) {
    if (!document.documentElement.hasAttribute('data-game-actions')) { r('GAME ACTIONS ARE OFF ON THIS TABLET'); return false; }
    if (p?.source !== 'live') { r('WAITING FOR LIVE GAME TELEMETRY'); return false; }
    if (!c?.game.has(action)) { r('THIS ACTION IS UNAVAILABLE THROUGH GAME TELEMETRY'); return false; }
    return R(action, button, hold);
}
export function pressGame(e,n){return directGame?pressAndroid(e,n):REMOTE?
'@
Replace-DashboardCode 'export function press(e,n,t){if(REMOTE)' 'export function press(e,n,t){if(directGame)return pressAndroid(e,n,t);if(REMOTE)'
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'js/pages/flight.js'
$code = [IO.File]::ReadAllText($file)
# The direct client only sends game actions in response to a player tap.
Replace-DashboardCode 'const l=a&&!(s.qt&&s.qt.state==="traveling");' 'const l=!document.documentElement.hasAttribute("data-direct-dashboard")&&a&&!(s.qt&&s.qt.state==="traveling");'
Replace-DashboardCode 'function Ke(t){const e=t._q.ap' 'function Ke(t){if(document.documentElement.hasAttribute("data-direct-dashboard"))return;const e=t._q.ap'
[IO.File]::WriteAllText($file, $code)
