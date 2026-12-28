const storageKey = 'spooner.android.mining-log';
const limit = 50;
const saveInterval = 15_000;
const boundedText = value => typeof value === 'string' ? value.trim().slice(0, 120) : '';

export function createMiningLog(storage, clock = Date.now) {
  let entries = [];
  try {
    const saved = JSON.parse(storage.getItem(storageKey) || '[]');
    if (Array.isArray(saved)) {
      entries = saved.slice(0, limit).filter(entry => Number.isFinite(entry?.started)
        && Number.isFinite(entry.lastSeen) && entry.lastSeen >= entry.started);
    }
  } catch { /* A fresh log can still be recorded. */ }

  let active = null;
  let savedAt = 0;
  let revision = 0;

  function save() {
    const records = active ? [active, ...entries] : entries;
    try { storage.setItem(storageKey, JSON.stringify(records.slice(0, limit))); } catch { /* Keep the in-memory log. */ }
    savedAt = clock();
  }

  function finish() {
    if (!active) return;
    entries = [active, ...entries].slice(0, limit);
    active = null;
    revision++;
    save();
  }

  function observe(frame) {
    const { actor, vehicle } = frame?.live || {};
    if (actor?.operator !== 'mining' || actor.locomotion !== 'seated') {
      finish();
      return;
    }
    const now = clock();
    const ship = boundedText(vehicle?.name);
    const place = boundedText(actor.location?.at(-1));
    if (active && (now < active.started || now - active.lastSeen > 10_000 || (ship && active.ship && ship !== active.ship))) finish();
    if (!active) {
      active = { started: now, lastSeen: now, ship, place };
      revision++;
      save();
      return;
    }
    active.lastSeen = now;
    if ((ship && active.ship !== ship) || (place && active.place !== place)) {
      active.ship = ship || active.ship;
      active.place = place || active.place;
      revision++;
      save();
    } else if (now - savedAt >= saveInterval) save();
  }

  return { observe, finish, get revision() { return revision; }, get active() { return active; }, get entries() { return entries; } };
}

export const tabletMiningLog = typeof window === 'undefined' ? null : createMiningLog(window.localStorage);

export function buildMiningLog(element) {
  element.classList.add('android-mining-log');
  element.innerHTML = '<h2>Mining sessions</h2><p class="mining-log-status"></p><ol class="mining-log-entries"></ol>';
}

export function renderMiningLog(element) {
  const active = tabletMiningLog.active;
  const seconds = Math.round((active?.lastSeen - active?.started) / 1000);
  const duration = value => {
    const elapsed = Math.max(0, Math.round((value.lastSeen - value.started) / 1000));
    return elapsed < 60 ? elapsed + ' s' : Math.floor(elapsed / 60) + ' min ' + elapsed % 60 + ' s';
  };
  const status = element.querySelector('.mining-log-status');
  if (status.dataset.elapsed !== String(seconds)) {
    status.dataset.elapsed = String(seconds);
    status.textContent = active ? 'Recording · ' + duration(active) : 'Starts automatically when you enter mining mode.';
  }
  if (element.dataset.revision === String(tabletMiningLog.revision)) return;
  element.dataset.revision = String(tabletMiningLog.revision);
  const list = element.querySelector('.mining-log-entries');
  list.replaceChildren(...tabletMiningLog.entries.map(entry => {
    const item = document.createElement('li');
    const title = document.createElement('b');
    const detail = document.createElement('small');
    title.textContent = [boundedText(entry.ship) || 'Mining seat', boundedText(entry.place)].filter(Boolean).join(' · ');
    detail.textContent = new Date(entry.started).toLocaleString() + ' · ' + duration(entry);
    item.append(title, detail);
    return item;
  }));
}
