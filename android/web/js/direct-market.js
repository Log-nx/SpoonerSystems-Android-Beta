const origin = 'https://api.uexcorp.uk';
const expiry = new Map([
  ['/2.0/terminals', 12 * 60 * 60_000],
  ['/2.0/commodities', 60 * 60_000],
  ['/2.0/commodities_prices_all', 30 * 60_000],
]);
const cache = new Map();

export function isTabletMarketUrl(address) {
  try {
    const url = new URL(address);
    return !url.username && !url.password && !url.search && !url.hash
      && url.origin === origin && expiry.has(url.pathname);
  } catch {
    return false;
  }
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
    entry.until = checkedAt + expiry.get(path);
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
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 1e12 ? value : 0;
function terminalPlace(record) {
  const sys = label(record.star_system_name).toLowerCase();
  const at = [record.nickname, record.displayname, record.city_name, record.space_station_name, record.outpost_name]
    .map(label).filter(Boolean);
  return sys && at.length ? { sys, at } : null;
}

export function cargoMarket(terminals, commodities, prices, at) {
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
  return { at, shops, goods, rows };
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

export async function loadCargoMarket() {
  const [terminals, commodities, prices] = await Promise.all([
    read('/2.0/terminals'), read('/2.0/commodities'), read('/2.0/commodities_prices_all'),
  ]);
  return cargoMarket(terminals.records, commodities.records, prices.records, Math.floor(prices.checkedAt / 1000));
}

export async function loadShopLocations() {
  return shopLocations((await read('/2.0/terminals')).records);
}
