let port;
let currentStatus = 'connecting';
let latestFrame;
let telemetry;
let nextId = 0;
const pending = new Map();
let actionsPanel;

window.addEventListener('message', event => {
  if (event.data !== 'spooner-direct-v1' || !event.ports[0] || port) return;
  if (event.origin && event.origin !== location.origin) return;
  port = event.ports[0];
  port.onmessage = message => {
    let packet;
    try { packet = JSON.parse(message.data); } catch { return; }
    if (packet.kind === 'status') {
      currentStatus = packet.value;
      if (currentStatus !== 'live') latestFrame = undefined;
      telemetry?.status(currentStatus);
      actionsPanel?.statusChanged(currentStatus);
    } else if (packet.kind === 'frame') {
      latestFrame = packet.value;
      telemetry?.frame(latestFrame);
    } else if (packet.kind === 'result') {
      const complete = pending.get(packet.id);
      if (complete) complete(packet.value);
    }
  };
});

export function subscribeDirectTelemetry(callbacks) {
  telemetry = callbacks;
  telemetry.status(currentStatus);
  if (latestFrame) telemetry.frame(latestFrame);
  installConnectionSettings();
}

function installConnectionSettings() {
  const connection = document.querySelector('#androidConnection');
  const actions = document.querySelector('#androidActions');
  connection.addEventListener('click', () => {
    directRequest('settings').catch(() => {
      connection.textContent = 'Retry connection settings';
    });
  });
  actions.addEventListener('click', async () => {
    try {
      const { createGameActionsPanel } = await import('./game-actions-panel.js');
      actionsPanel ??= createGameActionsPanel(directRequest, () => currentStatus);
      actionsPanel.open();
    } catch {
      actions.textContent = 'Retry game actions';
    }
  });

  window.dismissSpoonerDashboardMenu = () => {
    const dialog = document.querySelector('dialog[open]');
    if (dialog) {
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
      return true;
    }
    const settings = document.querySelector('#settings:not([hidden]) .sx');
    if (settings) { settings.click(); return true; }
    const panelPicker = document.querySelector('#picker:not([hidden]) [data-close]');
    if (panelPicker) { panelPicker.click(); return true; }
    const pagePicker = document.querySelector('#pageBtn[aria-expanded="true"]');
    if (pagePicker) { pagePicker.click(); return true; }
    const done = document.querySelector('body.editing #doneBtn');
    if (done) { done.click(); return true; }
    return false;
  };
}

export function directRequest(kind, action, hold) {
  if (!port) return Promise.reject(new Error('The Android game connection is not ready'));
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(new Error('The game connection did not answer'));
    }, 9000);
    pending.set(id, result => {
      clearTimeout(timeout);
      pending.delete(id);
      resolve(result);
    });
    port.postMessage(JSON.stringify({ id, kind, action, hold }));
  });
}
