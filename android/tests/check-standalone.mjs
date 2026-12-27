import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';

const assets = process.argv[2];
assert.ok(assets, 'Usage: node android/tests/check-standalone.mjs <staged assets/www directory>');
const index = readFileSync(`${assets}/index.html`, 'utf8').replaceAll('\r\n', '\n').replace('<html ', '<html data-tablet-dashboard data-direct-dashboard data-game-actions ')
  .replace('</head>', '<link rel="stylesheet" href="tablet-layout.css"></head>');
const hashes = [...index.matchAll(/<script(?: type="importmap")?>([\s\S]*?)<\/script>/g)]
  .map(([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`).join(' ');
const observed = [];
const server = createServer((request,response) => {
  observed.push(request.url);
  if (request.url === '/app/') {
    response.setHeader('Content-Type', 'text/html');
    response.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'self' 'wasm-unsafe-eval' ${hashes}; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; form-action 'none'`);
    response.end(index);
    return;
  }
  const path = new URL(request.url, 'http://localhost').pathname.replace(/^\/app\//, '/');
  if (path === '/api/models') { response.setHeader('Content-Type','application/json'); response.end('{"models":[]}');return; }
  if (!/^\/(?:[\w.-]+\/)*[\w.-]+\.(?:js|css|woff2)$/.test(path)) { response.writeHead(404).end();return; }
  try {
    const mime = path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'font/woff2';
    response.setHeader('Content-Type',mime);response.end(readFileSync(assets+path));
  } catch { response.writeHead(404).end(); }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const profile = mkdtempSync(resolve(tmpdir(), 'spooner-edge-check-'));
const edge = spawn(process.env.SPOONER_TEST_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',[
  '--headless=new','--disable-gpu','--disable-webgl','--no-first-run','--disable-extensions','--remote-debugging-port=0',
  `--user-data-dir=${profile}`,'about:blank',
],{windowsHide:true,stdio:'ignore'});
let ws, command;
try {
  let devtools;
  for(let i=0;i<100&&!devtools;i++) {
    try { devtools=readFileSync(`${profile}/DevToolsActivePort`,'utf8').split('\n')[0].trim(); }
    catch { await delay(160); }
  }
  const targets=await (await fetch(`http://127.0.0.1:${devtools}/json/list`)).json();
  ws=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);
  await once(ws,'open');
  let seq=0;
  const pending=new Map(), errors=[];
  ws.addEventListener('message',e=>{
    const event=JSON.parse(e.data);
    if (pending.has(event.id)) { const complete=pending.get(event.id);pending.delete(event.id);complete(event); }
    else if(event.method==='Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.exception?.description?.split('\n')[0] ?? event.params.exceptionDetails.text);
    else if(event.method==='Fetch.requestPaused') void command('Fetch.failRequest',{requestId:event.params.requestId,errorReason:'BlockedByClient'}).catch(()=>{});
  });
  command=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++seq;
    const timer=setTimeout(()=>{pending.delete(id);reject(Error(`Timeout: ${method}`));},12000);
    pending.set(id,r=>{clearTimeout(timer);r.error?reject(Error(r.error.message)):resolve(r.result);});
    ws.send(JSON.stringify({id,method,params}));
  });
  const evalJs=async expression=>(await command('Runtime.evaluate',{expression,returnByValue:true,userGesture:true})).result.value;
  await command('Runtime.enable');
  await command('Fetch.enable',{patterns:[{urlPattern:'https://*'}]});
  await command('Emulation.setDeviceMetricsOverride',{width:1180,height:800,deviceScaleFactor:2,mobile:true});
  await command('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/app/`});
  for(let i=0;i<60;i++) {if(await evalJs(`document.querySelector('#src b')?.textContent==='CONNECTING TO GAME'`))break;await delay(200);}
  assert.equal(await evalJs(`document.querySelector('#src b')?.textContent`),'CONNECTING TO GAME',JSON.stringify({errors, recent:observed.slice(-10)}));
  const viewport = async (width, height) => {
    await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
    const measure = `(() => {
      const root=document.querySelector('#stage'), box=root.getBoundingClientRect(), gear=document.querySelector('#androidConnection').getBoundingClientRect();
      return {width:box.width,height:box.height,gearHeight:gear.height};
    })()`;
    let scaled;
    for(let i=0;i<25;i++) {
      scaled = await evalJs(measure);
      if (Math.abs(scaled.width-width)<2 && Math.abs(scaled.height-height)<2) break;
      await delay(50);
    }
    assert.ok(Math.abs(scaled.width-width)<2 && Math.abs(scaled.height-height)<2, JSON.stringify(scaled));
    assert.ok(scaled.gearHeight>=43.9, JSON.stringify(scaled));
  };
  await viewport(1180, 800);
  await viewport(720, 1000);
  await viewport(540, 720);
  await viewport(1180, 800);
  const fixture={header:{sequence:'1'},actor:{state:{locomotion:'ACTOR_LOCOMOTION_STATE_SEATED',player_name:'Local Fixture'},
    vitals:{health:{current:99,max:100}}},vehicle:{state:{name:'Hornet',type:'VEHICLE_TYPE_SPACESHIP',health:.75,
    flight:{instruments:{speed:240,heading:190,altitude:575}}}},game:{state:'GAME_STATE_IN_GAME'}};
  await evalJs(`(() => {
    const c=new MessageChannel();window.fixturePort=c.port1;window.fixtureRequests=[];
    const actions=[{id:'v_lights',category:'ship_lights',holdable:false},{id:'v_fixture_ping',category:'flight_controls',holdable:true},
      {id:'v_invoke_ping',category:'flight_controls',holdable:true},{id:'emote_wave',category:'emotes',holdable:false}];
    c.port1.onmessage=e=>{
      const r=JSON.parse(e.data);
      window.fixtureRequests.push(r);
      const value=r.kind==='capabilities'?{ok:true,status:'OK',game:actions.map(a=>a.id),holdable:actions.filter(a=>a.holdable).map(a=>a.id),actions}
        :r.kind==='action'&&!actions.some(a=>a.id===r.action)?{ok:false,status:'NOT_LISTED'}:{ok:true,status:'OK'};
      c.port1.postMessage(JSON.stringify({kind:'result',id:r.id,value}));
    };
    window.postMessage('spooner-direct-v1', location.origin, [c.port2]);
    c.port1.postMessage(JSON.stringify({kind:'status',value:'live'}));
    c.port1.postMessage(JSON.stringify({kind:'frame',value:${JSON.stringify(fixture)}}));
  })()`);
  for(let i=0;i<40;i++) {if(await evalJs(`document.querySelector('#src b')?.textContent==='LIVE'&&window.fixtureRequests.length>0`))break;await delay(160);}
  assert.equal(await evalJs(`document.querySelector('#src b')?.textContent`),'LIVE');
  await evalJs(`window.__psa.setPage('flight',0)`);
  assert.match(await evalJs(`document.querySelector('.board[data-page="flight"]').textContent`),/240/);
  for(let i=0;i<25;i++) {
    if(await evalJs(`!!document.querySelector('.board[data-page="flight"] [data-ctrl="v_lights"]')`))break;
    await delay(80);
  }
  assert.equal(await evalJs(`!!document.querySelector('.board[data-page="flight"] [data-ctrl="v_lights"]')`),true,JSON.stringify(errors));
  await evalJs(`document.querySelector('.board[data-page="flight"] [data-ctrl="v_lights"]').click()`);
  for(let i=0;i<20;i++) {if(await evalJs(`window.fixtureRequests.some(r=>r.kind==='action')`))break;await delay(120);}
  assert.deepEqual(await evalJs(`window.fixtureRequests.filter(r=>r.kind==='action').map(r=>r.action)`),['v_lights']);
  assert.equal(await evalJs(`!!document.querySelector('.shw-ap.on')`),false);
  await evalJs(`document.querySelector('#setBtn').click()`);
  assert.equal(await evalJs(`document.querySelector('#settings').hidden`),false);
  assert.equal(await evalJs(`window.dismissSpoonerDashboardMenu()`),true);
  assert.equal(await evalJs(`document.querySelector('#settings').hidden`),true);
  assert.equal(await evalJs(`window.fixtureRequests.filter(r=>r.kind==='settings').length`),0);
  await evalJs(`document.querySelector('#androidConnection').click()`);
  for(let i=0;i<20;i++) {if(await evalJs(`window.fixtureRequests.some(r=>r.kind==='settings')`))break;await delay(120);}
  assert.equal(await evalJs(`window.fixtureRequests.filter(r=>r.kind==='settings').length`),1);
  assert.equal(await evalJs(`window.dismissSpoonerDashboardMenu()`),false);
  await evalJs(`document.querySelector('#androidActions').click()`);
  for(let i=0;i<20;i++) {if(await evalJs(`document.querySelectorAll('.direct-game-actions li').length===4`))break;await delay(120);}
  assert.equal(await evalJs(`document.querySelector('.direct-game-actions[open] [role="status"]').textContent`),'4 of 4 game actions');
  await evalJs(`(() => { const panel=document.querySelector('.direct-game-actions'); const field=panel.querySelector('input'); field.value='fixture'; field.dispatchEvent(new Event('input')); })()`);
  assert.equal(await evalJs(`document.querySelectorAll('.direct-game-actions li').length`),1);
  assert.deepEqual(await evalJs(`Array.from(document.querySelectorAll('.direct-game-actions li button'),button=>button.textContent)`),['Run','Hold 1 s']);
  await evalJs(`document.querySelector('.direct-game-actions li button:last-child').click()`);
  for(let i=0;i<20;i++) {if(await evalJs(`window.fixtureRequests.some(r=>r.action==='v_fixture_ping')`))break;await delay(120);}
  assert.deepEqual(await evalJs(`window.fixtureRequests.filter(r=>r.kind==='action').map(r=>[r.action,r.hold??0])`),[['v_lights',0],['v_fixture_ping',1000]]);
  assert.equal(await evalJs(`window.dismissSpoonerDashboardMenu()`),true);
  await evalJs(`window.fixturePort.postMessage(JSON.stringify({kind:'status',value:'authentication'}))`);
  for(let i=0;i<20;i++) {if(await evalJs(`document.querySelector('#src b')?.textContent==='CHECK GAME PASSPHRASE'`))break;await delay(120);}
  assert.equal(await evalJs(`document.querySelector('#src b')?.textContent`),'CHECK GAME PASSPHRASE');
  assert.equal(await evalJs(`localStorage.getItem('psa.page')`),'flight');
  await command('Page.reload');
  for(let i=0;i<60;i++) {if(await evalJs(`window.__psa?.page==='flight'&&document.querySelector('#src b')?.textContent==='CONNECTING TO GAME'`))break;await delay(100);}
  assert.equal(await evalJs(`window.__psa?.page`),'flight');
  assert.equal(await evalJs(`document.querySelector('#src b')?.textContent`),'CONNECTING TO GAME');
  await viewport(1180, 800);
  assert.ok(!observed.some(path=>/\/api\/(?:stream|action|binds)(?:[/?]|$)/.test(path)),JSON.stringify(observed));
  assert.deepEqual(errors,[]);
  console.log('Packaged dashboard passes landscape, portrait and split-screen scaling, saved page, live telemetry, cockpit and catalog actions, and Back with internet blocked.');
} finally {
  if (ws?.readyState===WebSocket.OPEN) { ws.send(JSON.stringify({id:9999,method:'Browser.close'})); await delay(300); }
  ws?.close();
  edge.kill();
  server.closeAllConnections();server.close();
}
