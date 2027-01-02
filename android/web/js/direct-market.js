const origin = 'https://api.uexcorp.uk';
const photoUrl = /^https:\/\/cdn\.uexcorp\.space\/[^\s"'<>\\]{1,280}$/;
const expiry = new Map([
  ['/2.0/terminals', 12 * 60 * 60_000],
  ['/2.0/commodities', 60 * 60_000],
  ['/2.0/commodities_prices_all', 30 * 60_000],
  ['/2.0/vehicles', 12 * 60 * 60_000],
  ['/2.0/categories', 12 * 60 * 60_000],
  ['/2.0/star_systems', 12 * 60 * 60_000],
  ['/2.0/marketplace_listings', 10 * 60_000],
  ['/2.0/items', 12 * 60 * 60_000],
]);
const cache = new Map();
let itemCatalogue;

export function isTabletMarketUrl(address) {
  try {
    const url = new URL(address);
    return !url.username && !url.password && !url.hash
      && url.origin === origin && allowedMarketPath(url.pathname, url.search);
  } catch {
    return false;
  }
}

function allowedMarketPath(pathname, search) {
  if (!expiry.has(pathname)) return false;
  if (!search) return pathname !== '/2.0/items';
  if (pathname === '/2.0/items') return /^\?id_category=[1-9][0-9]{0,5}$/.test(search);
  if (pathname === '/2.0/marketplace_listings') {
    return /^\?operation=(?:buy|sell)$/.test(search)
      || /^\?id_item=[1-9][0-9]{0,8}$/.test(search)
      || /^\?id_item=[1-9][0-9]{0,8}&operation=(?:buy|sell)$/.test(search);
  }
  return false;
}

function read(path) {
  const cached = cache.get(path);
  if (cached && cached.until > Date.now()) return cached.promise;
  const entry = { until: Infinity };
  entry.promise = fetch(origin + path, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  }).then(async response => {
    if (!response.ok) throw new Error('UEX is unavailable');
    const data = await response.json();
    if (data.status !== 'ok' || !Array.isArray(data.data) || data.data.length > 30_000) {
      throw new Error('Unexpected UEX response');
    }
    const checkedAt = Date.now();
    entry.until = checkedAt + (expiry.get(path.split('?')[0]) ?? 30 * 60_000);
    return { records: data.data, checkedAt };
  }).catch(error => {
    cache.delete(path);
    throw error;
  });
  cache.set(path, entry);
  return entry.promise;
}

const label = value => typeof value === 'string' ? value.trim().slice(0, 120) : '';
const live = record => record?.is_available_live === 1 && record.is_visible === 1;
const positive = value => {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(number) && number > 0 && number < 1e12 ? number : 0;
};
function terminalPlace(record) {
  const sys = label(record.star_system_name).toLowerCase();
  const at = [record.nickname, record.displayname, record.city_name, record.space_station_name, record.outpost_name]
    .map(label).filter(Boolean);
  return sys && at.length ? { sys, at } : null;
}

export function cargoMarket(terminals, commodities, prices, at, vehicles = []) {
  const shops = terminals.filter(record => live(record) && record.type === 'commodity' && !record.is_player_owned)
    .flatMap(record => {
      const place = terminalPlace(record);
      return place ? [{ id: record.id, n: label(record.name), ...place }] : [];
    });
  const goods = commodities.filter(record => live(record) && !record.is_raw && label(record.name))
    .map(record => ({ id: record.id, n: label(record.name), ill: record.is_illegal === 1 }));
  const shopIds = new Set(shops.map(shop => shop.id));
  const commodityIds = new Set(goods.map(commodity => commodity.id));
  const rows = prices.filter(record => record && shopIds.has(record.id_terminal) && commodityIds.has(record.id_commodity))
    .map(record => [record.id_commodity, record.id_terminal, positive(record.price_buy), positive(record.price_sell),
      positive(record.scu_buy), positive(record.scu_sell), Math.min(at, positive(record.date_modified) || positive(record.date_added))])
    .filter(([, , buy, sell, supply, demand, observed]) => observed && ((buy && supply) || (sell && demand)));
  const ships = vehicles.filter(record => record && record.is_concept !== 1 && positive(record.scu) && label(record.name))
    .map(record => [label(record.name_full) || label(record.name), positive(record.scu)]);
  return { at, shops, goods, rows, ships };
}

export function shopLocations(terminals) {
  const places = terminals.filter(record => live(record) && !record.is_player_owned &&
      (record.type === 'item' || record.type === 'vehicle_buy' || record.type === 'vehicle_rent' || record.is_shop_fps === 1))
    .flatMap(record => {
      const place = terminalPlace(record);
      const name = label(record.name) || label(record.fullname);
      return place && name ? [[place.at, place.sys, [name]]] : [];
    });
  return { places };
}

function listingPhotos(value) {
  const parts = Array.isArray(value) ? value : String(value || '').split(',');
  return parts.map(part => String(part || '').trim()).filter(part => photoUrl.test(part)).slice(0, 8);
}

function listingRow(record) {
  if (!record || !Number.isInteger(record.id) || record.id < 1) return null;
  const title = label(record.title);
  const slug = typeof record.slug === 'string' && /^[A-Za-z0-9-]{1,160}$/.test(record.slug) ? record.slug : '';
  if (!title) return null;
  return {
    id: record.id,
    slug,
    t: title,
    op: ['buy', 'sell', 'rent', 'trade'].includes(record.operation) ? record.operation : 'sell',
    loc: label(record.location),
    who: label(record.user_username) || label(record.user_name),
    sys: Number.isInteger(record.id_star_system) ? record.id_star_system : 0,
    cat: Number.isInteger(record.id_category) ? record.id_category : 0,
    price: positive(record.price),
    added: positive(record.date_added),
    ends: positive(record.date_expiration),
    out: record.is_sold_out === 1 ? 1 : 0,
    stock: positive(record.in_stock),
    q: positive(record.quality),
    d: typeof record.description === 'string' ? record.description.trim().slice(0, 1200) : '',
    pics: listingPhotos(record.photos),
  };
}

function nameMap(records) {
  return Object.fromEntries(records.filter(record => Number.isInteger(record?.id) && label(record.name))
    .map(record => [record.id, label(record.name)]));
}

function categoryMap(records) {
  return Object.fromEntries(records.filter(record => Number.isInteger(record?.id) && label(record.name))
    .map(record => [record.id, [label(record.section) || label(record.name), label(record.name)]]));
}

export function tradeMarket(listings, categories, systems, at) {
  const rows = listings.map(listingRow).filter(Boolean);
  return { at, rows, cats: categoryMap(categories), systems: nameMap(systems) };
}

async function loadItemCatalogue() {
  if (itemCatalogue) return itemCatalogue;
  const categories = (await read('/2.0/categories')).records.filter(record => record?.type === 'item' && Number.isInteger(record.id));
  const pages = await Promise.all(categories.map(category => read('/2.0/items?id_category=' + category.id)));
  itemCatalogue = pages.flatMap(page => page.records).filter(record => Number.isInteger(record?.id) && label(record.name));
  return itemCatalogue;
}

export async function loadCargoMarket() {
  const [terminals, commodities, prices, vehicles] = await Promise.all([
    read('/2.0/terminals'), read('/2.0/commodities'), read('/2.0/commodities_prices_all'), read('/2.0/vehicles'),
  ]);
  return cargoMarket(terminals.records, commodities.records, prices.records, Math.floor(prices.checkedAt / 1000), vehicles.records);
}

export async function loadShopLocations() {
  return shopLocations((await read('/2.0/terminals')).records);
}

export async function loadTradeMarket() {
  const [listings, wanted, categories, systems] = await Promise.all([
    read('/2.0/marketplace_listings'), read('/2.0/marketplace_listings?operation=buy'),
    read('/2.0/categories'), read('/2.0/star_systems'),
  ]);
  const seen = new Set();
  const merged = [];
  for (const record of [...listings.records, ...wanted.records]) {
    if (!record || seen.has(record.id)) continue;
    seen.add(record.id);
    merged.push(record);
  }
  return tradeMarket(merged, categories.records, systems.records,
    Math.floor(Math.max(listings.checkedAt, wanted.checkedAt) / 1000));
}

export async function searchTradeMarket(query) {
  const needle = String(query || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (needle.length < 3) return { rows: [], more: false };
  const items = (await loadItemCatalogue()).filter(item => label(item.name).toLowerCase().replace(/[^a-z0-9]+/g, '').includes(needle));
  const chosen = items.slice(0, 8);
  const pages = await Promise.all(chosen.map(item => read('/2.0/marketplace_listings?id_item=' + item.id)));
  const rows = pages.flatMap(page => page.records).map(listingRow).filter(Boolean);
  return { rows, more: items.length > chosen.length };
}
