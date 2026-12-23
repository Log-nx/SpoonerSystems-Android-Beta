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
  const card = document.querySelector('#linkCard');
  if (!card || card.querySelector('.direct-connection-controls')) return;
  const controls = document.createElement('div');
  controls.className = 'seg3 direct-connection-controls';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Edit tablet game connection';
  button.addEventListener('click', () => {
    directRequest('settings').catch(() => {
      button.textContent = 'Connection settings unavailable. Try again.';
    });
  });
  controls.append(button);
  const actions = document.createElement('button');
  actions.type = 'button';
  actions.textContent = 'Game actions';
  const openActions = async () => {
    try {
      const { createGameActionsPanel } = await import('./game-actions-panel.js');
      actionsPanel ??= createGameActionsPanel(directRequest, () => currentStatus);
      actionsPanel.open();
    } catch {
      actions.textContent = 'Game actions unavailable. Try again.';
    }
  };
  actions.addEventListener('click', openActions);
  controls.append(actions);
  card.append(controls);

  const tabs = document.querySelector('#tabs');
  const keys = tabs?.querySelector('[data-p="keys"]');
  if (keys) {
    keys.textContent = 'Actions';
    keys.setAttribute('aria-haspopup', 'dialog');
    tabs.addEventListener('click', event => {
      if (!keys.contains(event.target)) return;
      event.stopImmediatePropagation();
      void openActions();
    }, true);
  }

  window.dismissSpoonerDashboardMenu = () => {
    const dialog = document.querySelector('dialog[open]');
    if (dialog) {
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
      return true;
    }
    const popup = document.querySelector('#hexPad.on, #letterPad.on, #tabMenu.on');
    if (popup) {
      popup.classList.remove('on');
      return true;
    }
    const closer = document.querySelector('#settings.on #settingsClose') ??
      document.querySelector('.mfd:has(.mfd-menu) [data-mfd="pick"]') ??
      document.querySelector('body.editing #editTray [data-done]');
    if (closer) {
      closer.click();
      return true;
    }
    const drawer = document.querySelector('#drawer.open #drawerClose');
    if (drawer) {
      drawer.click();
      return true;
    }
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
