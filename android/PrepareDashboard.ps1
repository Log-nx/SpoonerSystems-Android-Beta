param([Parameter(Mandatory)][string] $WebRoot)

$ErrorActionPreference = 'Stop'

# The upstream release ships minified JavaScript. Apply the Android hooks to
# the staged copy and fail if an upstream change moves or duplicates an anchor.
function Replace-DashboardCode([string] $Before, [string] $After) {
    $start = $script:code.IndexOf($Before, [StringComparison]::Ordinal)
    if ($start -lt 0 -or $script:code.IndexOf($Before, $start + $Before.Length, [StringComparison]::Ordinal) -ge 0) {
        throw "Cannot apply the Android hook in $file at: $Before"
    }
    $script:code = $script:code.Remove($start, $Before.Length).Insert($start, $After)
}

$file = Join-Path $WebRoot 'js/main.js'
$code = @'
import { applyTabletLayout, startTabletRenderLoop } from './tablet-layout.js';
import { subscribeDirectTelemetry, directRequest } from './direct-bridge.js';
import { createDirectTelemetryProjector } from './direct-telemetry.js';

'@ + [IO.File]::ReadAllText($file)
Replace-DashboardCode 'const qr=16/9,Jr=32/9;function Ee(){' @'
const qr=16/9,Jr=32/9;
const tabletDashboard = document.documentElement.hasAttribute('data-tablet-dashboard') && !A;
const directGame = document.documentElement.hasAttribute('data-direct-dashboard');
let tabletResizeFrame = 0, tabletPaint, directStatus = 'connecting';
function Ee(){
    if (tabletDashboard) {
        const layout = applyTabletLayout(j, Math.max(1, j.parentElement.clientWidth),
            Math.max(1, j.parentElement.clientHeight), re.get('orient') || c.orient);
        if (layout) {
            ({ width: De, height: Xe, scale: te } = layout);
            L?.setScale(te);
            _?.setScale(te);
        }
        return;
    }
'@
Replace-DashboardCode 'addEventListener("resize",Ee);' @'
addEventListener('resize', tabletDashboard ? () => {
    if (tabletResizeFrame) return;
    tabletResizeFrame = requestAnimationFrame(() => { tabletResizeFrame = 0; Ee(); });
} : Ee);
'@
Replace-DashboardCode 'function fi(){if(!Qe)return;' @'
function fi(){
    if (directGame) {
        const project = createDirectTelemetryProjector();
        subscribeDirectTelemetry({
            status(status) {
                if (directStatus === status) return;
                directStatus = status;
                if (status !== 'live') { O = null; Gt = null; cn = 0; Fe = ''; project(null); }
                tabletPaint?.(true);
            },
            frame(frame) { O = project(frame); tabletPaint?.(); }
        });
        return;
    }
    if(!Qe)return;
'@
Replace-DashboardCode 'function Ai(){if(y)' @'
function Ai(){
    if (directGame && !O?.live && c.source !== 'demo') {
        const status = { connecting: 'CONNECTING TO GAME', authentication: 'CHECK GAME PASSPHRASE',
            unavailable: 'GAME UNREACHABLE', unsupported: 'UNSUPPORTED GAME TELEMETRY',
            disconnected: 'GAME DISCONNECTED', live: 'WAITING FOR GAME FRAME' };
        return $e(un(null), 'none', status[directStatus] || 'WAITING FOR GAME', '');
    }
    if(y)
'@
Replace-DashboardCode 'function mi(){const e=O&&O.telemetry;' 'function mi(){if(directGame&&!document.documentElement.hasAttribute("data-game-actions")){Gt=null;return}const e=O&&O.telemetry;'
Replace-DashboardCode 'Date.now()-cn<6e4||(cn=Date.now(),fetch("api/actions/dash").then(n=>n.json()).then(n=>{Gt={game:new Set(n.game||[]),hold:new Set(n.holdable||[])}}).catch(()=>{cn=0}))' @'
Date.now()-cn<(directGame?5e3:6e4)||(cn=Date.now(),
    (directGame ? directRequest('capabilities') : fetch('api/actions/dash').then(n=>n.json()))
        .then(n=>{if(directGame&&directStatus!=='live')return;Gt={game:new Set(n.game||[]),hold:new Set(n.holdable||[])};
            if(directGame){Fe='';tabletPaint?.()}}).catch(()=>{cn=0}))
'@
Replace-DashboardCode 'fetch("api/action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:e,hold:Gt.hold.has(e)?n:void 0})}).then(o=>o.json()).then(o=>' '(directGame?directRequest("action",e,Gt.hold.has(e)?n:void 0):fetch("api/action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:e,hold:Gt.hold.has(e)?n:void 0})}).then(o=>o.json())).then(o=>'
Replace-DashboardCode 'function Ze(e,t,n){if(y)return!1;const s=$,o=So(e),' @'
function Ze(e,t,n){if(y)return!1;const s=$;
    if (directGame) {
        if (!document.documentElement.hasAttribute('data-game-actions')) return m('GAME ACTIONS ARE OFF ON THIS TABLET', true), false;
        if (s?.source !== 'live') return m('WAITING FOR LIVE GAME TELEMETRY', true), false;
        return Gt?.game.has(e) ? hi(e,t,n) : (m('THIS ACTION IS UNAVAILABLE THROUGH GAME TELEMETRY', true), false);
    }
    const o=So(e),
'@
Replace-DashboardCode 'function Wo(e){const t=So(e),' 'function Wo(e){if(directGame)return Gt?.game.has(e)?"GAME ACTION":null;const t=So(e),'
Replace-DashboardCode 'press:t=>Ze(t,null,60)}),et($)' 'press:t=>Ze(t,null,60),action:directGame?id=>directRequest("action",id):null}),et($)'
Replace-DashboardCode 'air:()=>$&&$.env?$.env.breathable:null})).catch(e=>console.warn("emotes",e))' 'air:()=>$&&$.env?$.env.breathable:null,action:directGame?id=>directRequest("action",id):null})).catch(e=>console.warn("emotes",e))'
Replace-DashboardCode 'const o=n?Es[s.id]:null,a=!!s.max' 'const o=n&&(!directGame||Gt?.game.has(Es[s.id]))?Es[s.id]:null,a=!!s.max'
Replace-DashboardCode 'E("pnote",n?n.fromSeat' 'E("pnote",directGame?n?Gt?.game.size?"SUPPORTED CONTROLS USE STAR CITIZEN GAME ACTIONS":"GAME ACTIONS UNAVAILABLE":"":n?n.fromSeat'
Replace-DashboardCode 'async function ai(){try{if(Qe){' 'async function ai(){if(directGame){try{Object.assign(c,JSON.parse(localStorage.getItem("spooner.cfg")||"{}"))}catch{}si();oi();return}try{if(Qe){'
Replace-DashboardCode 'Qe&&fetch("api/config",{method:"PUT"' 'Qe&&!directGame&&fetch("api/config",{method:"PUT"'
Replace-DashboardCode 'y||(Xn(),setInterval(Xn,6e4))' 'y||directGame||(Xn(),setInterval(Xn,6e4))'
Replace-DashboardCode 'he(),setInterval(he,100),A&&no()' 'he(),tabletDashboard?tabletPaint=startTabletRenderLoop(he,()=>$?.source==="demo"):setInterval(he,100),A&&no()'
Replace-DashboardCode 'Qe&&!ce){let s=null;setInterval(async()=>{try{const o=(await(await fetch("api/appver"))' 'Qe&&!ce&&!directGame){let s=null;setInterval(async()=>{try{const o=(await(await fetch("api/appver"))'
Replace-DashboardCode 'setInterval($n,1e3),addEventListener("resize",()=>setTimeout($n,60)),$n();' 'if(!tabletDashboard){setInterval($n,1e3),addEventListener("resize",()=>setTimeout($n,60)),$n()}'
Replace-DashboardCode 'setInterval(()=>qi($||{}),50)' 'setInterval(()=>{if(!tabletDashboard||!document.hidden)qi($||{})},50)'
Replace-DashboardCode 'function tr(e){y&&document.body.classList.toggle' 'let tabletBadge;function tr(e){y&&document.body.classList.toggle'
Replace-DashboardCode 'const t=e.badge,n=l("#src");n.className=' 'const t=e.badge,n=l("#src");if(tabletDashboard){const key=JSON.stringify(t);if(key===tabletBadge)return;tabletBadge=key}n.className='
Replace-DashboardCode 'function dr(){if(' 'let tabletQuantumRow;function dr(){if('
Replace-DashboardCode 't.querySelector(".qn-row").innerHTML=i.map(([p,T])=>`<span>${p}<b>${N(T)}</b></span>`).join("")' @'
(()=>{const html=i.map(([p,T])=>`<span>${p}<b>${N(T)}</b></span>`).join("");
    if(!tabletDashboard||tabletQuantumRow!==html){tabletQuantumRow=html;t.querySelector(".qn-row").innerHTML=html}})()
'@
Replace-DashboardCode 'window.chrome&&chrome.webview&&ur()}}function ur(){import("./friends.js").then(e=>{C=e,' '(tabletDashboard||window.chrome&&chrome.webview)&&ur()}}function ur(){import("./friends.js").then(e=>{if(C===e)return;C=e,'
[IO.File]::WriteAllText($file, $code)

foreach ($module in @('shipwheel.js', 'emotes.js')) {
    $file = Join-Path $WebRoot "js/$module"
    $code = [IO.File]::ReadAllText($file)
    $options = if ($module -eq 'shipwheel.js') { 'f' } else { 'E' }
    $postAction = 'fetch("api/action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:e})}).then(t=>t.json())'
    Replace-DashboardCode $postAction "($options.action?$options.action(e):$postAction)"
    [IO.File]::WriteAllText($file, $code)
}

$file = Join-Path $WebRoot 'js/friends.js'
$code = [IO.File]::ReadAllText($file)
Replace-DashboardCode 'state.signing=!0,a();try{const t=await f("/auth/start",{provider:e});try{' @'
state.signing=!0,a();let closePrompt;try{const t=await f("/auth/start",{provider:e});
    if(document.documentElement.hasAttribute('data-tablet-dashboard')){
        if(!state.signing)return;
        const {openTabletSignIn}=await import('./tablet-social.js');
        closePrompt=openTabletSignIn(t.url,()=>{state.signing=false;a()});
    }else try{
'@
Replace-DashboardCode 'await De(2e3);let o;try{const u=X();o=await f("/auth/poll"' 'await De(2e3);if(!state.signing)break;let o;try{const u=X();o=await f("/auth/poll"'
Replace-DashboardCode 'state.signing=!1,a()}}async function Ye()' 'finally{closePrompt?.();state.signing=!1,a()}}}async function Ye()'
[IO.File]::WriteAllText($file, $code)

$file = Join-Path $WebRoot 'js/mfd.js'
$code = [IO.File]::ReadAllText($file)
Replace-DashboardCode 'r=`<div class="mfd-screen">${I(l,t%2?h:O)}<div class="mfd-body">${m}</div></div>' 'screen=`${I(l,t%2?h:O)}<div class="mfd-body">${m}</div>`,r=`<div class="mfd-screen">${screen}</div>'
Replace-DashboardCode 'p.sig[t]=r,a.innerHTML=r,a.querySelectorAll' @'
p.sig[t]=r;
    const navigation=`${o}:${p.menu===t}`, existingScreen=a.querySelector('.mfd-screen');
    if(document.documentElement.hasAttribute('data-tablet-dashboard')&&a.dataset.tabletMfdNavigation===navigation&&existingScreen){
        existingScreen.innerHTML=screen;
    }else{a.innerHTML=r;a.dataset.tabletMfdNavigation=navigation}
    a.querySelectorAll
'@
[IO.File]::WriteAllText($file, $code)

foreach ($viewer in @('pilot3d.js', 'ship3d.js')) {
    $file = Join-Path $WebRoot "js/$viewer"
    $code = "import { resizeTabletCanvas } from './tablet-layout.js';`n" + [IO.File]::ReadAllText($file)
    if ($viewer -eq 'pilot3d.js') {
        Replace-DashboardCode 'this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5)),this.moteMat' 'if(!resizeTabletCanvas(this,t,s,Math.min(devicePixelRatio||1,1.5)))return;this.moteMat'
        Replace-DashboardCode 'if(s&&!this.dirty&&t-(this.drawn||0)<28){' 'if(document.documentElement.hasAttribute("data-tablet-dashboard")?t-(this.drawn??-Infinity)<31:s&&!this.dirty&&t-(this.drawn||0)<28){'
    } else {
        Replace-DashboardCode 'this.renderer.setPixelRatio(Math.min(1.5,(window.devicePixelRatio||1)*this.scale)),this.renderer.setSize(t,i,!1)' 'if(!resizeTabletCanvas(this,t,i,Math.min(1.5,(window.devicePixelRatio||1)*this.scale)))return;this.renderer.setSize(t,i,!1)'
        Replace-DashboardCode 'if(this.raf=0,!this.visible())return;{const d=this.qWant' @'
if(this.raf=0,!this.visible())return;
if(document.documentElement.hasAttribute('data-tablet-dashboard')){
    if(t-(this.tabletDrawn??-Infinity)<31){this.raf=requestAnimationFrame(now=>this.frame(now));return}
    this.tabletDrawn=t;
}{const d=this.qWant
'@
    }
    [IO.File]::WriteAllText($file, $code)
}
