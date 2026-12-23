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
Replace-DashboardCode 'const Zr=16/9,el=32/9;function Ee(){' @'
const Zr=16/9,el=32/9;
const tabletDashboard = document.documentElement.hasAttribute('data-tablet-dashboard') && !A;
const directGame = document.documentElement.hasAttribute('data-direct-dashboard');
let tabletResizeFrame = 0, tabletPaint, directStatus = 'connecting';
function Ee(){
    if (tabletDashboard) {
        const layout = applyTabletLayout(K, Math.max(1, K.parentElement.clientWidth),
            Math.max(1, K.parentElement.clientHeight), re.get('orient') || c.orient);
        if (layout) {
            ({ width: Pe, height: Ze, scale: te } = layout);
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
Replace-DashboardCode 'function Ti(){if(!et)return;' @'
function Ti(){
    if (directGame) {
        const project = createDirectTelemetryProjector();
        subscribeDirectTelemetry({
            status(status) {
                if (directStatus === status) return;
                directStatus = status;
                if (status !== 'live') { O = null; xt = null; dn = 0; Ye = ''; project(null); }
                tabletPaint?.(true);
            },
            frame(frame) { O = project(frame); tabletPaint?.(); }
        });
        return;
    }
    if(!et)return;
'@
Replace-DashboardCode 'function Mi(){if(N)' @'
function Mi(){
    if (directGame && !O?.live && c.source !== 'demo') {
        const status = { connecting: 'CONNECTING TO GAME', authentication: 'CHECK GAME PASSPHRASE',
            unavailable: 'GAME UNREACHABLE', unsupported: 'UNSUPPORTED GAME TELEMETRY',
            disconnected: 'GAME DISCONNECTED', live: 'WAITING FOR GAME FRAME' };
        return Ge(gn(null), 'none', status[directStatus] || 'WAITING FOR GAME', '');
    }
    if(N)
'@
Replace-DashboardCode 'function Si(){const e=O&&O.telemetry;' 'function Si(){if(directGame&&!document.documentElement.hasAttribute("data-game-actions")){xt=null;return}const e=O&&O.telemetry;'
Replace-DashboardCode 'Date.now()-dn<6e4||(dn=Date.now(),fetch("api/actions/dash").then(n=>n.json()).then(n=>{xt={game:new Set(n.game||[]),hold:new Set(n.holdable||[])}}).catch(()=>{dn=0}))' @'
Date.now()-dn<(directGame?5e3:6e4)||(dn=Date.now(),
    (directGame ? directRequest('capabilities') : fetch('api/actions/dash').then(n=>n.json()))
        .then(n=>{if(directGame&&directStatus!=='live')return;xt={game:new Set(n.game||[]),hold:new Set(n.holdable||[])};
            if(directGame){Ye='';tabletPaint?.()}}).catch(()=>{dn=0}))
'@
Replace-DashboardCode 'fetch("api/action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:e,hold:xt.hold.has(e)?n:void 0})}).then(o=>o.json()).then(o=>' '(directGame?directRequest("action",e,xt.hold.has(e)?n:void 0):fetch("api/action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:e,hold:xt.hold.has(e)?n:void 0})}).then(o=>o.json())).then(o=>'
Replace-DashboardCode 'function tt(e,t,n){if(N)return!1;const s=k,o=bo(e),' @'
function tt(e,t,n){if(N)return!1;const s=k;
    if (directGame) {
        if (!document.documentElement.hasAttribute('data-game-actions')) return m('GAME ACTIONS ARE OFF ON THIS TABLET', true), false;
        if (s?.source !== 'live') return m('WAITING FOR LIVE GAME TELEMETRY', true), false;
        return xt?.game.has(e) ? Oi(e,t,n) : (m('THIS ACTION IS UNAVAILABLE THROUGH GAME TELEMETRY', true), false);
    }
    const o=bo(e),
'@
Replace-DashboardCode 'function jo(e){const t=bo(e),' 'function jo(e){if(directGame)return xt?.game.has(e)?"GAME ACTION":null;const t=bo(e),'
Replace-DashboardCode 'press:t=>tt(t,null,60),ping:vi}),Ie(k)' 'press:t=>tt(t,null,60),ping:directGame?null:vi,action:directGame?id=>directRequest("action",id):null}),Ie(k)'
Replace-DashboardCode 'air:()=>k&&k.env?k.env.breathable:null})).catch(e=>console.warn("emotes",e))' 'air:()=>k&&k.env?k.env.breathable:null,action:directGame?id=>directRequest("action",id):null})).catch(e=>console.warn("emotes",e))'
Replace-DashboardCode 'const o=n?Os[s.id]:null,a=!!s.max' 'const o=n&&(!directGame||xt?.game.has(Os[s.id]))?Os[s.id]:null,a=!!s.max'
Replace-DashboardCode 'E("pnote",n?n.fromSeat' 'E("pnote",directGame?n?xt?.game.size?"SUPPORTED CONTROLS USE STAR CITIZEN GAME ACTIONS":"GAME ACTIONS UNAVAILABLE":"":n?n.fromSeat'
Replace-DashboardCode 'async function ui(){try{if(et){' 'async function ui(){if(directGame){try{Object.assign(c,JSON.parse(localStorage.getItem("spooner.cfg")||"{}"))}catch{}ci();di();return}try{if(et){'
Replace-DashboardCode 'et&&fetch("api/config",{method:"PUT"' 'et&&!directGame&&fetch("api/config",{method:"PUT"'
Replace-DashboardCode 'N||(ts(),setInterval(ts,6e4))' 'N||directGame||(ts(),setInterval(ts,6e4))'
Replace-DashboardCode 'he(),setInterval(he,100),A&&io()' 'he(),tabletDashboard?tabletPaint=startTabletRenderLoop(he,()=>k?.source==="demo"):setInterval(he,100),A&&io()'
Replace-DashboardCode 'et&&!ce){let s=null;setInterval(async()=>{try{const o=(await(await fetch("api/appver"))' 'et&&!ce&&!directGame){let s=null;setInterval(async()=>{try{const o=(await(await fetch("api/appver"))'
Replace-DashboardCode 'setInterval(Fn,1e3),addEventListener("resize",()=>setTimeout(Fn,60)),Fn();' 'if(!tabletDashboard){setInterval(Fn,1e3),addEventListener("resize",()=>setTimeout(Fn,60)),Fn()}'
Replace-DashboardCode 'setInterval(()=>Zi(k||{}),50)' 'setInterval(()=>{if(!tabletDashboard||!document.hidden)Zi(k||{})},50)'
Replace-DashboardCode 'function rr(e){N&&document.body.classList.toggle' 'let tabletBadge;function rr(e){N&&document.body.classList.toggle'
Replace-DashboardCode 'const t=e.badge,n=l("#src");n.className=' 'const t=e.badge,n=l("#src");if(tabletDashboard){const key=JSON.stringify(t);if(key===tabletBadge)return;tabletBadge=key}n.className='
Replace-DashboardCode 'function gr(){if(' 'let tabletQuantumRow;function gr(){if('
Replace-DashboardCode 't.querySelector(".qn-row").innerHTML=i.map(([p,T])=>`<span>${p}<b>${y(T)}</b></span>`).join("")' @'
(()=>{const html=i.map(([p,T])=>`<span>${p}<b>${y(T)}</b></span>`).join("");
    if(!tabletDashboard||tabletQuantumRow!==html){tabletQuantumRow=html;t.querySelector(".qn-row").innerHTML=html}})()
'@
Replace-DashboardCode 'window.chrome&&chrome.webview&&Er()}}function Er(){import("./friends.js").then(e=>{C=e,' '(tabletDashboard||window.chrome&&chrome.webview)&&Er()}}function Er(){import("./friends.js").then(e=>{if(C===e)return;C=e,'
[IO.File]::WriteAllText($file, $code)

foreach ($module in @('shipwheel.js', 'emotes.js')) {
    $file = Join-Path $WebRoot "js/$module"
    $code = [IO.File]::ReadAllText($file)
    $options = if ($module -eq 'shipwheel.js') { 'c' } else { 'E' }
    $postAction = 'fetch("api/action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:e})}).then(t=>t.json())'
    Replace-DashboardCode $postAction "($options.action?$options.action(e):$postAction)"
    if ($module -eq 'shipwheel.js') {
        # The Android bridge sends telemetry actions in response to user input.
        Replace-DashboardCode 'u.onclick=()=>j(!P)' 'u.onclick=()=>{if(c.ping)j(!P)}'
        Replace-DashboardCode 'const l=t&&!(e.vehicle.qt&&e.vehicle.qt.state==="traveling")' 'const l=!!c.ping&&t&&!(e.vehicle.qt&&e.vehicle.qt.state==="traveling")'
    }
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
