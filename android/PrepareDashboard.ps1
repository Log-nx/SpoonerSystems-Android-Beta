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
Replace-DashboardCode '<div id="pageSheet" hidden></div>' ''
Replace-DashboardCode '</header>' @'
  <div id="pageSheet" hidden></div>
    </header>
'@
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'js/main.js'
$code = @'
const androidDashboard = document.documentElement.hasAttribute('data-tablet-dashboard');
function revealAndroidTab() {
    const tabs = document.getElementById('tabs');
    const selected = tabs.querySelector('.on');
    if (!selected || !tabs.clientWidth) return;
    const tab = selected.getBoundingClientRect(), bar = tabs.getBoundingClientRect();
    if (tab.left < bar.left) tabs.scrollLeft += tab.left - bar.left;
    if (tab.right > bar.right) tabs.scrollLeft += tab.right - bar.right;
}

'@ + [IO.File]::ReadAllText($file)
# The Android navigation row can scroll, so the desktop toolbar fitting loop is unnecessary.
Replace-DashboardCode '}{const e=new ResizeObserver(Lt);' '}if (!androidDashboard){const e=new ResizeObserver(Lt);'
Replace-DashboardCode 'H.value=$||y.REMOTE?"fit":localStorage.getItem("psa.monitor")||"fit"' 'H.value=androidDashboard||$||y.REMOTE?"fit":localStorage.getItem("psa.monitor")||"fit"'
Replace-DashboardCode 'dt.sizes={list:xe,get:()=>H.value,set:e=>{H.value=e,H.onchange(),c&&requestAnimationFrame(()=>c.fit())}};' 'androidDashboard||(dt.sizes={list:xe,get:()=>H.value,set:e=>{H.value=e,H.onchange(),c&&requestAnimationFrame(()=>c.fit())}});'
Replace-DashboardCode ')),f("#pageName").textContent=' ')),androidDashboard&&revealAndroidTab(),f("#pageName").textContent='
Replace-DashboardCode 'kt.appendChild(this.el),this.els={}' '(androidDashboard||kt.appendChild(this.el)),this.els={}'
Replace-DashboardCode 'showing(t){this.el.hidden=!t;for(const i of Object.values(this.els)){const s=h[i.dataset.id],n=t?s.show:s.hide;n&&n(i.firstElementChild,i._ctx)}}' @'
showing(t) {
    if (androidDashboard && !t) this.savedScrollTop = this.el.scrollTop;
    this.el.hidden = !t;
    if (androidDashboard && t) {
        kt.appendChild(this.el);
        this.el.scrollTop = this.savedScrollTop ?? 0;
    }
    for (const panel of Object.values(this.els)) {
        const piece = h[panel.dataset.id], updateVisibility = t ? piece.show : piece.hide;
        updateVisibility?.(panel.firstElementChild, panel._ctx);
    }
    if (androidDashboard && !t) {
        this.el.classList.remove('swipe-l', 'swipe-r');
        this.el.remove();
    }
}
'@
Replace-DashboardCode 'this.shape=Xt(t,i);' 'this.shape=androidDashboard&&matchMedia("(max-width: 700px)").matches?"tall":Xt(t,i);'
Replace-DashboardCode 'const n=(i-U*(t-1))/t;this.el.style.gridTemplateColumns=' @'
const minRow = androidDashboard && this.shape === "tall" ? 60 : Pt;
const n=(i-U*(t-1))/t;this.el.style.gridTemplateColumns=
'@
Replace-DashboardCode 'n<Pt?`repeat(${t}, ${Pt}px)`' 'n<minRow?`repeat(${t}, ${minRow}px)`'
Replace-DashboardCode 'classList.toggle("scroll",n<Pt)' 'classList.toggle("scroll",n<minRow)'
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'js/device.js'
$code = [IO.File]::ReadAllText($file)
Replace-DashboardCode 'html:()=>(G()?' 'html:()=>(document.documentElement.hasAttribute("data-direct-dashboard")||G()?'
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'js/settings.js'
$code = [IO.File]::ReadAllText($file)
Replace-DashboardCode 'export const cfg={..._,...g};' @'
export const cfg={..._,...g};
if (document.documentElement.hasAttribute('data-direct-dashboard')) {
    if (!g.source) cfg.source = 'auto';
    try {
        const prior = JSON.parse(localStorage.getItem('spooner.cfg') || '{}');
        if (!g.source && ['auto', 'live', 'demo'].includes(prior.source)) cfg.source = prior.source;
        if (g.social === undefined && prior.social === false) {
            cfg.social = false;
            localStorage.setItem('psa.cfg', JSON.stringify({...g, social: false}));
        }
    } catch { }
}
'@
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'js/data.js'
$code = @'
import { subscribeDirectTelemetry } from './direct-bridge.js';
import { createDirectTelemetryProjector } from './direct-telemetry.js';
import { tabletMiningLog } from '/js/mining-log.js';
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
                tabletMiningLog.finish();
            }
        },
        frame(frame) {
            S.snap = project(frame);
            tabletMiningLog.observe(S.snap);
            S.at = Date.now();
            S.fail = false;
        }
    });
} else R.then(()=>{g||X()});
'@
Replace-DashboardCode 'e==="source"&&(S.snap=null,S.at=0,M())' 'e==="source"&&!directGame&&(S.snap=null,S.at=0,M())'
Replace-DashboardCode 'function M(){h.source' 'function M(){if(directGame)return;h.source'
Replace-DashboardCode 'h.source==="auto"?ee():S.source==="demo"?b():O()' @'
directGame ? (h.source === 'demo' ? b() : S.snap ? O() : E(H(null), 'none', ({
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

$file = Join-Path $WebRoot 'js/pages/social.js'
$code = @'
import { isTabletMarketUrl } from '/js/direct-market.js';
const androidSocial = document.documentElement.hasAttribute('data-direct-dashboard');

'@ + [IO.File]::ReadAllText($file)
Replace-DashboardCode '&&(S.REMOTE||S.inExe||new URLSearchParams(location.search).has("relay"))' '&&(androidSocial||S.REMOTE||S.inExe||new URLSearchParams(location.search).has("relay"))'
Replace-DashboardCode 'shown:()=>!S.REMOTE&&(S.inExe||LIVE)&&!S.PANEL' 'shown:()=>!S.REMOTE&&(androidSocial||S.inExe||LIVE)&&!S.PANEL'
Replace-DashboardCode 'setTimeout(Ne,2500)' '!androidSocial&&setTimeout(Ne,2500)'
# Social Away syncs desktop and remote views through the Windows server.
Replace-DashboardCode '(e||S.REMOTE)&&import("../socialaway.js")' '!androidSocial&&(e||S.REMOTE)&&import("../socialaway.js")'
Replace-DashboardCode 'return n(O)?o(c,l):(t("fetch",O)' @'
const marketRequest = androidSocial && isTabletMarketUrl(O) &&
    String(l?.method ?? c?.method ?? 'GET').toUpperCase() === 'GET';
return (n(O)||marketRequest)?o(c,l):(t("fetch",O)
'@
[IO.File]::WriteAllText($file, $code)

foreach ($relative in @('map-js/map.js', 'app-js/map.js')) {
    $file = Join-Path $WebRoot $relative
    $code = @'
import { loadCargoMarket, loadShopLocations } from '/js/direct-market.js';
const androidMarket = document.documentElement.hasAttribute('data-direct-dashboard');

'@ + [IO.File]::ReadAllText($file)
    Replace-DashboardCode 'const t=await(await fetch("/api/cargo")).json();' 'const t=androidMarket?await loadCargoMarket():await(await fetch("/api/cargo")).json();'
    Replace-DashboardCode 'const t=await(await fetch("/api/shops")).json();' 'const t=androidMarket?await loadShopLocations():await(await fetch("/api/shops")).json();'
    Replace-DashboardCode 'a&&!fa?`${yl?' '(a||androidMarket)&&!fa?`${yl?'
    [IO.File]::WriteAllText($file, $code)
}

$file = Join-Path $WebRoot 'js/pages/mining.js'
$code = @'
import { buildMiningLog, renderMiningLog } from '/js/mining-log.js';
const androidMining = document.documentElement.hasAttribute('data-direct-dashboard');

'@ + [IO.File]::ReadAllText($file)
Replace-DashboardCode ',U("mining","MINING",{' @'
;
if (androidMining) {
    g('mining.log', {
        page: 'mining', name: 'Mining sessions', blurb: 'Mining mode activity recorded on this tablet',
        min: [2, 2], def: [4, 3], build: buildMiningLog, update: renderMiningLog
    });
}
U("mining","MINING",androidMining?{
    wide: {C:14,R:3,rects:[["mining.view",0,0,10,3],["mining.log",10,0,4,3]]},
    screen: {C:12,R:6,rects:[["mining.view",0,0,8,6],["mining.log",8,0,4,6]]},
    square: {C:6,R:8,rects:[["mining.view",0,0,6,5],["mining.log",0,5,6,3]]},
    tall: {C:4,R:12,rects:[["mining.view",0,0,4,8],["mining.log",0,8,4,4]]}
}:{
'@
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'app-js/friends.js'
$code = @'
import { openTabletSignIn } from '/js/tablet-social.js';
let activeSignIn;

'@ + [IO.File]::ReadAllText($file)
Replace-DashboardCode 'if(!state.signing){state.signing=!0,c();try{const n=await l("/auth/start",{provider:e});try{window.chrome&&chrome.webview&&window.__hostBrowser?chrome.webview.postMessage(JSON.stringify({type:"openurl",url:n.url})):window.open(n.url,"_blank","width=520,height=760")}catch{}' @'
if (!state.signing) {
    const attempt = activeSignIn = {};
    const waiting = () => activeSignIn === attempt && state.signing;
    let closePrompt;
    state.signing = true;
    c();
    try {
        const n = await l("/auth/start",{provider:e});
        if (!waiting()) return;
        closePrompt = openTabletSignIn(n.url, () => {
            if (waiting()) { state.signing = false; c(); }
        });
'@
Replace-DashboardCode 'for(let i=0;i<300&&state.signing;i++){await Et(2e3);let o;' 'for(let i=0;i<300&&waiting();i++){await Et(2e3);if(!waiting())break;let o;'
Replace-DashboardCode 'if(!o.waiting){if(o.error)' 'if(!waiting())break;if(!o.waiting){if(o.error)'
Replace-DashboardCode '}state.signing=!1,c()}}async function Tt()' @'
} finally {
        closePrompt?.();
        if (activeSignIn === attempt) { activeSignIn = undefined; state.signing = false; c(); }
    }
}}async function Tt()
'@
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'js/pages/flight.js'
$code = [IO.File]::ReadAllText($file)
# The direct client only sends game actions in response to a player tap.
Replace-DashboardCode 'const l=a&&!(s.qt&&s.qt.state==="traveling");' 'const l=!document.documentElement.hasAttribute("data-direct-dashboard")&&a&&!(s.qt&&s.qt.state==="traveling");'
Replace-DashboardCode 'function Ke(t){const e=t._q.ap' 'function Ke(t){if(document.documentElement.hasAttribute("data-direct-dashboard"))return;const e=t._q.ap'
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'js/pages/mfd.js'
$code = [IO.File]::ReadAllText($file)
Replace-DashboardCode 'function Y(){document.hidden||' 'function Y(){document.documentElement.hasAttribute("data-direct-dashboard")||document.hidden||'
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'js/pages/keybinds.js'
$code = "const androidControls = document.documentElement.hasAttribute('data-direct-dashboard');" + [Environment]::NewLine + [IO.File]::ReadAllText($file)
Replace-DashboardCode 'blurb:"Every binding the game has, yours over its defaults, your sticks, clashes, press to find and profiles"' 'blurb:androidControls?"Game actions available over telemetry":"Every binding the game has, yours over its defaults, your sticks, clashes, press to find and profiles"'
Replace-DashboardCode 'build(e){e.classList.add("kbp")},show(e){y(e)&&T(e)}' @'
build(e) {
    e.classList.add('kbp');
    if (!androidControls) return;
    e.innerHTML = '<section class="android-keybinds"><h2>Game controls</h2><p>Run controls the game advertises over telemetry. Edit keyboard, mouse, and flight stick bindings in Star Citizen.</p><button type="button" class="tbtn">Open game actions</button></section>';
    e.querySelector('button').onclick = () => document.getElementById('androidActions').click();
},show(e){!androidControls&&y(e)&&T(e)}
'@
Replace-DashboardCode 'update(e){if(!i||n!==e)' 'update(e){if(androidControls)return;if(!i||n!==e)'
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'js/pages/foot.js'
$code = [IO.File]::ReadAllText($file)
# The Windows dashboard can hide tracked contracts in its service. Android reads the tracked contract from the game.
Replace-DashboardCode 'mt=i.mid||i.tracked&&i.source==="game"?' 'mt=!document.documentElement.hasAttribute("data-direct-dashboard")&&(i.mid||i.tracked&&i.source==="game")?'
[IO.File]::WriteAllText($file, $code)
