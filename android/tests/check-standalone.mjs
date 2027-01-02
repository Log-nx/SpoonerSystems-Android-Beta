import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdtempSync, readFileSync } from 'node:fs';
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
const socialOrigin = 'https://party.citizenspooner.com';
const marketOrigin = 'https://api.uexcorp.uk';
const marketCdnOrigin = 'https://cdn.uexcorp.space';
const socialRequests = [];
const marketRequests = [];
const account = { provider: 'twitch', name: 'Tablet Fixture' };
const friend = { fid: 'fedcba9876543210', name: 'Wingmate Fixture' };
const party = { code: 'ABC-234', id: 'fixture-member', key: 'fixture-party-key' };
const live = { is_available_live: 1, is_visible: 1 };
const quoteTime = Math.floor(Date.now() / 1000);
const marketFixture = new Map([
  ['/2.0/terminals', [
    { ...live, id: 1, type: 'commodity', name: 'Area18 TDD', city_name: 'Area18', star_system_name: 'Stanton' },
    { ...live, id: 2, type: 'commodity', name: 'Lorville TDD', city_name: 'Lorville', star_system_name: 'Stanton' },
    { ...live, id: 3, type: 'item', name: 'Fixture Supply', city_name: 'Area18', star_system_name: 'Stanton' },
  ]],
  ['/2.0/commodities', [{ ...live, id: 7, name: 'Fixture Titanium' }]],
  ['/2.0/commodities_prices_all', [
    { id_terminal: 1, id_commodity: 7, price_buy: 100, scu_buy: 50, date_modified: quoteTime },
    { id_terminal: 2, id_commodity: 7, price_sell: 150, scu_sell: 40, date_modified: quoteTime },
  ]],
  ['/2.0/vehicles', [{ id: 11, name: '100i', name_full: 'Origin 100i', scu: 2, is_concept: 0 }]],
  ['/2.0/categories', [{ id: 32, type: 'item', section: 'Ship Weapons', name: 'Guns' }]],
  ['/2.0/star_systems', [{ id: 64, name: 'Stanton' }]],
  ['/2.0/marketplace_listings', [{
    id: 9, slug: 'fixture-repeater', title: 'Fixture Repeater', operation: 'sell', location: 'Area18',
    user_username: 'Seller Fixture', id_star_system: 64, id_category: 32, price: '1500',
    date_added: quoteTime, date_expiration: quoteTime + 86400, is_sold_out: 0, in_stock: 1, quality: 500,
    description: 'Fixture listing', photos: 'https://cdn.uexcorp.space/fixture/listing.jpg',
  }]],
  ['/2.0/marketplace_listings?operation=buy', [{
    id: 10, slug: 'fixture-wanted', title: 'Fixture Wanted Repeater', operation: 'buy', location: 'Lorville',
    user_username: 'Buyer Fixture', id_star_system: 64, id_category: 32, price: '1800',
    date_added: quoteTime, date_expiration: quoteTime + 86400, is_sold_out: 0, in_stock: 1, quality: 0,
    description: 'Fixture wanted listing', photos: null,
  }]],
  ['/2.0/items?id_category=32', [{ id: 47, name: 'Fixture Repeater' }]],
  ['/2.0/marketplace_listings?id_item=47', [{
    id: 12, slug: 'fixture-search-repeater', title: 'Fixture Search Repeater', operation: 'sell', location: 'Area18',
    user_username: 'Search Fixture', id_star_system: 64, id_category: 32, price: '1600',
    date_added: quoteTime, date_expiration: quoteTime + 86400, is_sold_out: 0, in_stock: 1, quality: 400,
    description: 'Fixture search listing', photos: null,
  }]],
]);
const cargoMarketPaths = ['/2.0/terminals', '/2.0/commodities', '/2.0/commodities_prices_all', '/2.0/vehicles'];
const assetTypes = new Map([
  ['js', 'text/javascript'], ['css', 'text/css'], ['woff2', 'font/woff2'], ['json', 'application/json'],
  ['png', 'image/png'], ['webp', 'image/webp'], ['glb', 'model/gltf-binary'], ['mp3', 'audio/mpeg']
]);
const server = createServer((request,response) => {
  observed.push(request.url);
  if (request.url === '/app/') {
    response.setHeader('Content-Type', 'text/html');
    response.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'self' 'wasm-unsafe-eval' ${hashes}; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob: ${socialOrigin} ${marketCdnOrigin}; media-src 'self' blob:; connect-src 'self' ${socialOrigin} ${marketOrigin}; worker-src 'self' blob:; frame-ancestors 'none'; form-action 'none'`);
    response.end(index);
    return;
  }
  const path = new URL(request.url, 'http://localhost').pathname.replace(/^\/app\//, '/');
  if (path === '/api/models') { response.setHeader('Content-Type','application/json'); response.end('{"models":[]}');return; }
  const mime = assetTypes.get(path.split('.').at(-1));
  if (!mime || !/^\/(?:[\w-]+(?:\.[\w-]+)*\/)*[\w-]+(?:\.[\w-]+)+$/.test(path)) {
    response.writeHead(404).end();
    return;
  }
  const stream = createReadStream(assets + path);
  stream.once('open', () => { response.setHeader('Content-Type', mime); stream.pipe(response); });
  stream.on('error', () => { if (!response.headersSent) response.writeHead(404); response.end(); });
  response.on('close', () => stream.destroy());
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const profile = mkdtempSync(resolve(tmpdir(), 'spooner-edge-check-'));
const edge = spawn(process.env.SPOONER_TEST_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',[
  '--headless=new','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--disable-extensions','--remote-debugging-port=0',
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
  const pending=new Map(), errors=[], requestLoaders=new Map();
  ws.addEventListener('message',e=>{
    const event=JSON.parse(e.data);
    if (pending.has(event.id)) { const complete=pending.get(event.id);pending.delete(event.id);complete(event); }
    else if (event.method === 'Runtime.exceptionThrown') {
      const exception = event.params.exceptionDetails;
      const message = exception.exception?.description?.split('\n').slice(0, 2).join('\n') ?? exception.text;
      if (!errors.includes(message)) errors.push(message);
    }
    else if (event.method === 'Network.requestWillBeSent') {
      requestLoaders.set(event.params.requestId, event.params.loaderId);
    }
    else if (event.method === 'Fetch.requestPaused') void mockRemoteRequest(event.params).catch(error => errors.push(error.message));
  });
  command=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++seq;
    const timer=setTimeout(()=>{pending.delete(id);reject(Error(`Timeout: ${method}`));},12000);
    pending.set(id,r=>{clearTimeout(timer);r.error?reject(Error(r.error.message)):resolve(r.result);});
    ws.send(JSON.stringify({id,method,params}));
  });
  async function mockRemoteRequest({ requestId, networkId, request }) {
    const url = new URL(request.url);
    if (url.origin === marketOrigin) {
      const data = marketFixture.get(url.pathname + url.search);
      assert.ok(data && request.method === 'GET' && !request.postData, 'Unexpected UEX request');
      assert.ok(!Object.keys(request.headers).some(name => /^(authorization|cookie|referer)$/i.test(name)));
      marketRequests.push(url.pathname + url.search);
      await command('Fetch.fulfillRequest', {
        requestId, responseCode: 200,
        responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Content-Type', value: 'application/json' }],
        body: Buffer.from(JSON.stringify({ status: 'ok', data })).toString('base64'),
      });
      return;
    }
    if (url.origin === marketCdnOrigin) {
      assert.equal(request.method, 'GET');
      await command('Fetch.fulfillRequest', {
        requestId, responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'image/jpeg' }],
        body: Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64').toString('base64'),
      });
      return;
    }
    if (url.origin !== socialOrigin) {
      await command('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
      return;
    }
    const { pathname } = url;
    const payload = JSON.parse(request.postData || '{}');
    const preflight = request.method === 'OPTIONS';
    let type = 'application/json';
    let body = '';
    if (!preflight) {
      socialRequests.push({ pathname, payload, networkId });
      if (pathname === '/auth/start') {
        body = { state: payload.provider, poll: 'fixture-poll', code: '4821', url: payload.provider === 'discord'
          ? `${socialOrigin}/auth/go?fixture=1` : 'https://id.twitch.tv/oauth2/authorize?fixture=1' };
      } else if (pathname === '/auth/poll') {
        body = payload.state === 'twitch'
          ? { account, fid: '0123456789abcdef', token: 'fixture-session', friends: [friend] } : { waiting: true };
      } else if (pathname === '/friends/hello') {
        body = { fid: '0123456789abcdef', token: 'fixture-inbox' };
        if (payload.session === 'fixture-session') Object.assign(body, { account, friends: [friend] });
      } else if (pathname === '/friends/inbox') {
        type = 'text/event-stream';
        body = ': fixture connected\n\n';
      } else if (pathname === '/friends/pic') {
        body = { has: [], asked: true };
      } else if (pathname === '/lfg/list') {
        body = { groups: [], mine: [], notes: [] };
      } else if (pathname === '/party') {
        body = party;
      } else if (pathname === `/party/${party.code}/events`) {
        type = 'text/event-stream';
        body = `data: ${JSON.stringify({
          code: party.code, leader: party.id, squads: [], calls: [], members: [{ id: party.id, name: account.name }]
        })}\n\n`;
      } else {
        body = {};
      }
    }
    await command('Fetch.fulfillRequest', {
      requestId, responseCode: preflight ? 204 : 200,
      responseHeaders: Object.entries({
        'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST',
        'Access-Control-Allow-Headers': 'Content-Type', 'Content-Type': type
      }).map(([name, value]) => ({ name, value })),
      body: Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)).toString('base64')
    });
  }
  const evalJs=async expression=>(await command('Runtime.evaluate',{expression,returnByValue:true,userGesture:true})).result.value;
  const until = async (predicate, message) => {
    for (let attempt = 0; attempt < 70; attempt++) {
      if (await predicate()) return;
      await delay(100);
    }
    assert.fail(`${message}: ${JSON.stringify(errors)}`);
  };
  const checkMarketViews = async (mode, firstRequest) => {
    await evalJs(`window.__psa.setPage('map')`);
    await until(() => evalJs(`!!document.querySelector('.board[data-page="map"] .mp-gl canvas')`), 'Map did not initialize its canvas');
    await evalJs(`document.querySelector('.mp-side [data-tab="cargo"]').click()`);
    await until(() => evalJs(`!!document.querySelector('.mp-side :is([data-prices], .mp-run)')`),
      `Cargo price control is missing with Social ${mode}`);
    await evalJs(`document.querySelector('.mp-side [data-prices]:enabled')?.click()`);
    await until(() => evalJs(`Array.from(document.querySelectorAll('.mp-run')).some(row => row.textContent.includes('Fixture Titanium'))`),
      `Cargo prices did not reach the route planner with Social ${mode}`);

    await evalJs(`document.querySelector('.mp-side [data-tab="place"]').click(); void import('/map-js/map.js').then(map => map.toPlace('Area18', 'Area18'))`);
    await until(() => evalJs(`!!document.querySelector('.mp-side :is([data-shops], .mp-shops)')`),
      `Shop lookup control is missing with Social ${mode}`);
    await evalJs(`document.querySelector('.mp-side [data-shops]:enabled')?.click()`);
    await until(() => evalJs(`document.querySelector('.mp-side .mp-shops')?.textContent.includes('Fixture Supply')`),
      `Shop lookup did not reach the map with Social ${mode}`);
    assert.deepEqual([...new Set(marketRequests.slice(firstRequest))].sort(), [...cargoMarketPaths].sort(),
      `Cargo and Shops should share the terminals request with Social ${mode}`);
  };
  await command('Runtime.enable');
  await command('Network.enable');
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
  const selectDashboardPage = async page => {
    await evalJs(`(() => {
      const picker = document.querySelector('#pageBtn');
      const compact = picker.getClientRects().length > 0;
      if (compact) picker.click();
      document.querySelector((compact ? '#pageSheet' : '#tabs') + ' [data-page="${page}"]').click();
    })()`);
    assert.equal(await evalJs(`window.__psa.page`), page);
  };
  const mountedPages = () => evalJs(`Array.from(document.querySelectorAll('#boards > .board'), board => board.dataset.page)`);

  await selectDashboardPage('custom');
  await evalJs(`window.customFixture = document.querySelector('#boards > [data-page="custom"]')`);
  assert.equal(await evalJs(`!!window.customFixture.querySelector('.blank:not([hidden])')`), true);
  await selectDashboardPage('foot');
  assert.deepEqual(await mountedPages(), ['foot'], 'The empty Custom board must leave the document when changing tabs');
  assert.equal(await evalJs(`window.customFixture.getClientRects().length`), 0);

  await viewport(540, 720);
  await selectDashboardPage('custom');
  await evalJs(`window.__psa.B.add('health'); document.querySelector('#editBtn').click()`);
  assert.equal(await evalJs(`document.body.classList.contains('editing')`), true);
  await selectDashboardPage('flight');
  assert.deepEqual(await mountedPages(), ['flight'], 'The populated Custom board must leave the document when changing tabs');
  assert.equal(await evalJs(`window.customFixture.querySelector('[data-id="health"]').getClientRects().length`), 0);
  assert.equal(await evalJs(`document.body.classList.contains('editing')`), false);
  await evalJs(`window.__psa.setPage('custom', -1)`);
  assert.equal(await evalJs(`window.__psa.B.el === window.customFixture && !!window.customFixture.querySelector('[data-id="health"]:not([hidden])')`), true);
  await evalJs(`window.__psa.setPage('foot', 1)`);
  assert.deepEqual(await mountedPages(), ['foot'], 'A swipe must also unmount the outgoing Custom board');

  await viewport(1180, 800);
  await viewport(720, 1000);
  await viewport(540, 720);
  await viewport(1180, 800);
  const dashboardPages = ['custom', 'foot', 'flight', 'ground', 'mfd', 'map', 'social', 'org', 'keybinds', 'mining', 'blueprints', 'server', 'cargo', 'trade', 'hangar', 'salvage', 'deck'];
  for (const [width, height] of [[1280, 732], [800, 1180], [640, 480], [360, 420]]) {
    await viewport(width, height);
    for (const page of dashboardPages) {
      const layout = await evalJs(`(() => {
        window.__psa.setPage(${JSON.stringify(page)});
        const top = document.querySelector('#top').getBoundingClientRect();
        const board = document.querySelector('#boards > .board:not([hidden])');
        const footer = document.querySelector('#foot').getBoundingClientRect();
        const outside = (box, bounds) => box.left < bounds.left - 1 || box.right > bounds.right + 1 ||
          box.top < bounds.top - 1 || box.bottom > bounds.bottom + 1;
        const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        const issues = [];
        const mounted = [...document.querySelectorAll('#boards > .board')];
        if (mounted.length !== 1) issues.push('inactive boards remain mounted: ' + mounted.map(element => element.dataset.page).join(', '));
        const nav = document.querySelector(matchMedia('(max-width: 700px)').matches ? '#pageBtn' : '#tabs');
        if (!nav.clientWidth || !nav.clientHeight) issues.push('page navigation is hidden');
        for (const element of document.querySelectorAll('#tabs, #pageBtn, #androidConnection, #androidActions, #setBtn')) {
          const box = element.getBoundingClientRect();
          if (!box.width && !box.height && (element.id === 'tabs' || element.id === 'pageBtn')) continue;
          if (outside(box, top) || box.height < 43) issues.push('toolbar ' + element.id);
          if (element.id !== 'tabs' && !element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)))
            issues.push('toolbar covers ' + element.id);
        }
        if (!board || board.dataset.page !== ${JSON.stringify(page)}) return [...issues, 'page did not render'];
        const bounds = board.getBoundingClientRect();
        if (top.bottom > bounds.top + 1 || bounds.bottom > footer.top + 1 || footer.bottom > innerHeight + 1)
          issues.push('board overlaps dashboard chrome');
        if (bounds.height < 100) issues.push('board has too little space');
        if (board.scrollHeight > board.clientHeight + 1 && getComputedStyle(board).overflowY !== 'auto')
          issues.push('board cannot scroll to its last row');
        const panels = [...board.querySelectorAll(':scope > .pc:not([hidden]), :scope > .tucktab:not([hidden])')]
          .map(element => [element.dataset.id || 'contracts tab', element.getBoundingClientRect()]);
        if (!panels.length && ${JSON.stringify(page)} !== 'custom') issues.push('page is empty');
        for (const [index, [id, panel]] of panels.entries()) {
          if (panel.width < 1 || panel.height < 1 || panel.left < bounds.left - 1 || panel.right > bounds.right + 1)
            issues.push('panel outside board: ' + id);
          if (panel.bottom > bounds.bottom + 1 && board.scrollHeight <= board.clientHeight + 1)
            issues.push('unreachable content: ' + id);
          for (const [otherId, other] of panels.slice(index + 1)) {
            if (overlap(panel, other)) issues.push(id + ' overlaps ' + otherId);
          }
        }
        return issues;
      })()`);
      assert.deepEqual(layout, [], `${width}×${height} ${page}`);
    }
  }
  await evalJs(`document.querySelector('#pageBtn').click()`);
  assert.equal(await evalJs(`(() => {
    const sheet = document.querySelector('#pageSheet'), top = document.querySelector('#top');
    const box = sheet.getBoundingClientRect();
    return !sheet.hidden && Math.abs(box.top - top.getBoundingClientRect().bottom) <= 1 && box.bottom <= innerHeight + 1;
  })()`), true, 'The compact page picker must start below the actual header and fit on screen');
  await evalJs(`document.querySelector('#pageSheet [data-page="foot"]').click()`);
  assert.equal(await evalJs(`window.__psa.page`), 'foot');
  assert.equal(await evalJs(`window.__psa.B.shape`), 'tall');
  assert.equal(await evalJs(`(() => {
    const board = window.__psa.B.el;
    board.scrollTop = board.scrollHeight;
    const reachedLastRow = Math.abs(board.scrollHeight - board.clientHeight - board.scrollTop) < 2 && board.scrollTop > 0;
    board.scrollTop = 0;
    return reachedLastRow;
  })()`), true, 'The narrow dashboard should scroll to its bottom panels');
  await evalJs(`document.querySelector('#addBtn').click()`);
  assert.equal(await evalJs(`document.querySelector('#picker').hidden`), false);
  assert.equal(await evalJs(`window.dismissSpoonerDashboardMenu()`), true);
  assert.equal(await evalJs(`document.querySelector('#picker').hidden`), true);
  await viewport(1180, 800);
  await checkMarketViews('on', 0);
  await evalJs(`window.__psa.setPage('cargo')`);
  await until(() => evalJs(`!!document.querySelector('.board[data-page="cargo"] [data-px]')`), 'Cargo page did not offer Get Prices');
  await evalJs(`document.querySelector('.board[data-page="cargo"] [data-px]').click()`);
  await until(() => evalJs(`document.querySelector('.board[data-page="cargo"]')?.textContent.includes('Fixture Titanium')`),
    'Cargo page did not load UEX prices');
  await until(() => evalJs(`!!document.querySelector('.board[data-page="cargo"] [data-ships]')`), 'Cargo page did not offer ship sizes');
  await evalJs(`document.querySelector('.board[data-page="cargo"] [data-ships]').click()`);
  await until(() => evalJs(`document.querySelector('.board[data-page="cargo"]')?.textContent.includes('Origin 100i')`),
    'Cargo page did not load UEX ship sizes');
  await evalJs(`window.__psa.setPage('trade')`);
  await until(() => evalJs(`!!document.querySelector('.board[data-page="trade"] [data-get]')`), 'Trading page did not offer Get Listings');
  await evalJs(`document.querySelector('.board[data-page="trade"] [data-get]').click()`);
  await until(() => evalJs(`document.querySelector('.board[data-page="trade"]')?.textContent.includes('Fixture Repeater')`),
    'Trading page did not load UEX listings');
  await evalJs(`(() => {
    const field = document.querySelector('.board[data-page="trade"] input[type="search"]');
    field.value = 'repeater';
    field.dispatchEvent(new Event('input'));
  })()`);
  await until(() => evalJs(`document.querySelector('.board[data-page="trade"]')?.textContent.includes('Fixture Search Repeater')`),
    'Trading search did not load matching UEX listings');
  await evalJs(`window.__psa.setPage('hangar')`);
  await until(() => observed.some(path => path.endsWith('/bp/blueprints.json')), 'Hangar did not load the bundled catalog');
  await evalJs(`window.__psa.setPage('blueprints')`);
  await until(() => observed.some(path => path.endsWith('/bp/blueprints.json')), 'Blueprints did not load the bundled catalog');

  const fixture={header:{sequence:'1'},actor:{state:{locomotion:'ACTOR_LOCOMOTION_STATE_SEATED',player_name:'Local Fixture',
    tracked_contract:{revision:1,details:{contract_id:'fixture-a',title:'Fixture Delivery',current_objective:{text:'Deliver the cargo'}}}},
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
  await until(() => evalJs(`document.querySelector('.board[data-page="flight"] .pc[data-id="contracts"]')?.textContent.includes('Fixture Delivery')`),
    'Tracked contract did not appear');
  const miningFrame = structuredClone(fixture);
  miningFrame.header.sequence = '2';
  miningFrame.actor.state.operator_mode = 'ACTOR_OPERATOR_MODE_MINING';
  miningFrame.actor.state.location = { hierarchy: [{ display_name: 'Aberdeen' }] };
  miningFrame.vehicle.state.name = 'Prospector';
  await evalJs(`window.__psa.setPage('mining'); window.fixturePort.postMessage(JSON.stringify({kind:'frame',value:${JSON.stringify(miningFrame)}}))`);
  await until(() => evalJs(`document.querySelector('.board[data-page="mining"] .mining-log-status')?.textContent.startsWith('Recording')`),
    'Mining mode did not start recording');
  const nextFrame = structuredClone(fixture);
  nextFrame.header.sequence = '3';
  nextFrame.actor.state.tracked_contract = { revision: 2, details: { contract_id: 'fixture-b', title: 'Fixture Salvage' } };
  await evalJs(`window.fixturePort.postMessage(JSON.stringify({kind:'frame',value:${JSON.stringify(nextFrame)}}))`);
  await until(() => evalJs(`document.querySelector('.board[data-page="mining"] .mining-log-entries')?.textContent.includes('Prospector · Aberdeen')`),
    'Leaving mining mode did not add the completed session');
  await evalJs(`window.__psa.setPage('flight',0)`);
  await until(() => evalJs(`document.querySelector('.board[data-page="flight"] .pc[data-id="contracts"]')?.textContent.includes('Fixture Salvage')`),
    'Tracked contract did not update');
  assert.equal(await evalJs(`!!document.querySelector('.board[data-page="flight"] .mrm')`), false);
  await evalJs(`document.querySelector('.board[data-page="flight"] .tuckb').click()`);
  await until(() => evalJs(`document.querySelector('.board[data-page="flight"] .tucktab:not([hidden]) .n')?.textContent === '1'`),
    'Collapsing the Contracts panel should keep the live contract count visible');
  await evalJs(`document.querySelector('.board[data-page="flight"] .tucktab').click()`);
  assert.equal(await evalJs(`document.querySelector('.board[data-page="flight"] .pc[data-id="contracts"]').hidden`), false);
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
  await evalJs(`window.__psa.setPage('keybinds'); document.querySelector('.android-keybinds button').click()`);
  await until(() => evalJs(`!!document.querySelector('.direct-game-actions[open]')`), 'The Keybinds page did not open the game actions catalog');
  assert.equal(await evalJs(`window.dismissSpoonerDashboardMenu()`), true);
  await evalJs(`window.__psa.setPage('flight')`);
  await evalJs(`window.fixturePort.postMessage(JSON.stringify({kind:'status',value:'authentication'}))`);
  for(let i=0;i<20;i++) {if(await evalJs(`document.querySelector('#src b')?.textContent==='CHECK GAME PASSPHRASE'`))break;await delay(120);}
  assert.equal(await evalJs(`document.querySelector('#src b')?.textContent`),'CHECK GAME PASSPHRASE');
  assert.equal(await evalJs(`localStorage.getItem('psa.page')`),'flight');
  await command('Page.reload');
  for(let i=0;i<60;i++) {if(await evalJs(`window.__psa?.page==='flight'&&document.querySelector('#src b')?.textContent==='CONNECTING TO GAME'`))break;await delay(100);}
  assert.equal(await evalJs(`window.__psa?.page`),'flight');
  assert.equal(await evalJs(`document.querySelector('#src b')?.textContent`),'CONNECTING TO GAME');
  await evalJs(`window.__psa.setPage('mining')`);
  await until(() => evalJs(`document.querySelector('.board[data-page="mining"] .mining-log-entries')?.textContent.includes('Prospector · Aberdeen')`),
    'The mining session did not survive a reload');
  await evalJs(`window.__psa.setPage('flight')`);
  await viewport(1180, 800);

  const openSocialSettings = async () => {
    await evalJs(`document.querySelector('#setBtn').click()`);
    await until(() => evalJs(`!!document.querySelector('#settings [data-tab="social"]')`), 'Social settings tab missing');
    await evalJs(`document.querySelector('#settings [data-tab="social"]').click()`);
  };
  await openSocialSettings();
  await until(() => evalJs(`!!document.querySelector('[data-acct="discord"]')`), 'Discord sign-in missing');
  await evalJs(`document.querySelector('[data-acct="discord"]').click()`);
  await until(() => evalJs(`document.querySelector('.tablet-sign-in[open] a')?.href === '${socialOrigin}/auth/go?fixture=1'`),
    'Discord browser prompt missing');
  assert.equal(await evalJs(`document.querySelector('.tablet-sign-in-code')?.textContent`),
    'Confirm this code in the browser: 4821');
  assert.equal(await evalJs(`window.dismissSpoonerDashboardMenu()`), true);
  assert.equal(await evalJs(`!!document.querySelector('.tablet-sign-in')`), false);
  await evalJs(`document.querySelector('[data-acct="twitch"]').click()`);
  await until(() => evalJs(`document.querySelector('.tablet-sign-in[open] a')?.href === 'https://id.twitch.tv/oauth2/authorize?fixture=1'`),
    'Twitch browser prompt missing');
  await until(() => evalJs(`document.querySelector('#settings')?.textContent.includes('Tablet Fixture')`),
    'Account did not update after the simulated browser sign-in');
  await until(() => socialRequests.some(({ pathname }) => pathname === '/friends/inbox'), 'Friends stream did not open');
  await until(() => socialRequests.some(({ pathname, payload }) => pathname === '/friends/hello' && payload.session === 'fixture-session'),
    'Friends did not reconnect with the signed-in session');
  assert.ok(!socialRequests.some(({ pathname, payload }) => pathname === '/auth/poll' && payload.state === 'discord'));
  assert.equal(await evalJs(`!!document.querySelector('.tablet-sign-in')`), false);

  const refused = await command('Runtime.evaluate', {
    expression: `(async () => {
      const {openTabletSignIn} = await import('/js/tablet-social.js');
      for (const url of ['http://id.twitch.tv/oauth2/authorize', 'https://id.twitch.tv.example.com/oauth2/authorize',
        'https://discord.com@other.example/oauth2/authorize', 'https://party.citizenspooner.com/auth/poll']) {
        try { openTabletSignIn(url, () => {}); return false; } catch {}
      }
      return true;
    })()`, awaitPromise: true, returnByValue: true
  });
  assert.equal(refused.result.value, true);
  await evalJs(`window.dismissSpoonerDashboardMenu(); window.__psa.setPage('social', 0)`);
  await until(() => evalJs(`window.__psa.page === 'social' && !!document.querySelector('.board[data-page="social"]')`), 'Social page did not open');
  await until(() => evalJs(`!!document.querySelector('.board[data-page="social"] [data-act="startparty"]')`), 'Start Party button is missing');
  await evalJs(`document.querySelector('.board[data-page="social"] [data-act="startparty"]').click()`);
  await until(() => socialRequests.some(({ pathname }) => pathname === `/party/${party.code}/events`), 'Party stream did not open');
  await until(() => evalJs(`document.querySelector('.board[data-page="social"] .pf-code')?.textContent.replace('–', '-') === '${party.code}'`),
    'The Social page did not display the party code');
  await evalJs(`void import('/app-js/fleet.js').then(fleet => fleet.partyDo('leave'))`);
  await until(() => socialRequests.some(({ pathname, payload }) => pathname === `/party/${party.code}/act` && payload.act === 'leave'),
    'Leaving the party did not reach the service');
  assert.ok(socialRequests.some(({ pathname, networkId }) => pathname === '/auth/start' && requestLoaders.has(networkId)));

  await evalJs(`(() => {
    const saved = JSON.parse(localStorage.getItem('psa.cfg') || '{}');
    delete saved.social;
    localStorage.setItem('psa.cfg', JSON.stringify(saved));
    localStorage.setItem('spooner.cfg', JSON.stringify({social:false}));
  })()`);
  const requestsBeforeReload = socialRequests.length;
  const marketRequestsBeforeReload = marketRequests.length;
  await command('Page.reload');
  await until(() => evalJs(`window.__psa?.page === 'social' && typeof window.dismissSpoonerDashboardMenu === 'function'`),
    'Dashboard did not reload with Social off');
  await openSocialSettings();
  assert.equal(await evalJs(`document.querySelector('[data-soc="0"]')?.classList.contains('on')`), true);
  const offlineLoader = (await command('Page.getFrameTree')).frameTree.frame.loaderId;
  assert.ok(offlineLoader);
  await evalJs(`window.dismissSpoonerDashboardMenu()`);
  await checkMarketViews('off', marketRequestsBeforeReload);
  await evalJs(`window.__psa.setPage('cargo')`);
  await until(() => evalJs(`!!document.querySelector('.board[data-page="cargo"] [data-px]')`), 'Cargo page did not offer Get Prices with Social off');
  await evalJs(`document.querySelector('.board[data-page="cargo"] [data-px]').click()`);
  await until(() => evalJs(`document.querySelector('.board[data-page="cargo"]')?.textContent.includes('Fixture Titanium')`),
    'Cargo page did not load UEX prices with Social off');
  await evalJs(`window.__psa.setPage('trade')`);
  await until(() => evalJs(`!!document.querySelector('.board[data-page="trade"] [data-get]')`), 'Trading page did not offer Get Listings with Social off');
  await evalJs(`document.querySelector('.board[data-page="trade"] [data-get]').click()`);
  await until(() => evalJs(`document.querySelector('.board[data-page="trade"]')?.textContent.includes('Fixture Repeater')`),
    'Trading page did not load UEX listings with Social off');
  assert.deepEqual(socialRequests.filter(({ networkId }) => requestLoaders.get(networkId) === offlineLoader).map(({ pathname }) => pathname), [],
    'Social made requests with the saved preference off');
  await openSocialSettings();
  await evalJs(`document.querySelector('[data-soc="1"]').click()`);
  await until(() => socialRequests.slice(requestsBeforeReload).some(({ pathname, payload }) =>
    pathname === '/friends/hello' && payload.session === 'fixture-session'), 'Saved Social session did not reconnect');

  assert.ok(!observed.some(path=>/\/api\/(?:stream|action|binds|contracts\/remove|cargo|shops|market|social)(?:[/?]|$)/.test(path)),JSON.stringify(observed));
  assert.deepEqual(errors,[]);
  console.log('Packaged dashboard passes Custom tab isolation, all 17 layouts, Cargo, Shops, and Trading with Social on and off, persisted mining sessions, tracked contracts, game actions, Back, and simulated sign-in and parties.');
} finally {
  if (ws?.readyState===WebSocket.OPEN) { ws.send(JSON.stringify({id:9999,method:'Browser.close'})); await delay(300); }
  ws?.close();
  edge.kill();
  server.closeAllConnections();server.close();
}
