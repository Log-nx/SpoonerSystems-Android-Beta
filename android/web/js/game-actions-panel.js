const actionStatus = {
  DISABLED: 'Enable game controls in Edit tablet game connection.',
  NO_GAME: 'Waiting for live telemetry from Star Citizen.',
  SERVICE_UNAVAILABLE: 'Check that Game Telemetry Actions is enabled in Star Citizen, then refresh.',
  NOT_LISTED: 'The game no longer lists this action. Refresh the list.',
  UNKNOWN_ACTION: 'The game no longer recognizes this action. Refresh the list.',
  MAP_INACTIVE: 'This action is unavailable in your current seat or game mode.',
  FILTERED: 'The game is blocking this action in the current situation.',
  RATE_LIMITED: 'Wait a moment and try again.',
  HOLD_NOT_ALLOWED: 'This action does not support a hold.',
  UNAVAILABLE: 'Game controls are unavailable. Check the telemetry connection.',
};

function readable(id) {
  const words = id.replace(/^(?:v_|ui_|player_)/, '').replace(/[_-]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : id;
}

export function createGameActionsPanel(request, connectionStatus) {
  const dialog = document.createElement('dialog');
  dialog.className = 'direct-game-actions';
  dialog.setAttribute('aria-labelledby', 'direct-game-actions-title');
  dialog.innerHTML = `
    <header><h2 id="direct-game-actions-title">Game actions</h2><button type="button" data-close>Close</button></header>
    <div class="direct-action-filters">
      <input type="search" aria-label="Find a game action" placeholder="Find an action" autocomplete="off">
      <select aria-label="Action category"><option value="">All categories</option></select>
      <button type="button" data-refresh>Refresh</button>
    </div>
    <p role="status"></p>
    <ul></ul>`;
  document.body.append(dialog);
  const search = dialog.querySelector('input');
  const category = dialog.querySelector('select');
  const refresh = dialog.querySelector('[data-refresh]');
  const status = dialog.querySelector('[role="status"]');
  const list = dialog.querySelector('ul');
  let actions = [];
  let version = 0;
  let pendingAction = false;

  function render() {
    const query = search.value.toLowerCase().trim();
    const items = actions.filter(action => (!category.value || category.value === action.category)
      && `${action.label} ${action.id}`.toLowerCase().includes(query));
    const content = document.createDocumentFragment();
    for (const action of items) {
      const item = document.createElement('li');
      const description = document.createElement('span');
      const label = document.createElement('strong');
      const id = document.createElement('small');
      label.textContent = action.label;
      id.textContent = action.id;
      description.append(label, id);
      item.append(description);
      const controls = document.createElement('div');
      controls.append(actionButton(action, 0));
      if (action.holdable) controls.append(actionButton(action, 1000));
      item.append(controls);
      content.append(item);
    }
    list.replaceChildren(content);
    if (actions.length) status.textContent = `${items.length} of ${actions.length} game actions`;
  }

  function actionButton(action, hold) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = hold ? 'Hold 1 s' : 'Run';
    button.setAttribute('aria-label', `${button.textContent} ${action.label}`);
    button.addEventListener('click', async () => {
      if (pendingAction || connectionStatus() !== 'live') return;
      const requestVersion = version;
      pendingAction = true;
      list.setAttribute('aria-busy', 'true');
      button.disabled = true;
      status.textContent = `Sending ${action.label}…`;
      try {
        const result = await request('action', action.id, hold || undefined);
        if (version === requestVersion) status.textContent = result.ok ? `${action.label} sent.`
          : actionStatus[result.status] || result.message || 'The game could not run this action.';
      } catch {
        if (version === requestVersion) status.textContent = 'The game did not answer. Try again.';
      } finally {
        pendingAction = false;
        list.removeAttribute('aria-busy');
        button.disabled = false;
      }
    });
    return button;
  }

  async function load() {
    const requestVersion = ++version;
    const selected = category.value;
    actions = [];
    render();
    refresh.disabled = false;
    if (!document.documentElement.hasAttribute('data-game-actions')) {
      status.textContent = actionStatus.DISABLED;
      return;
    }
    if (connectionStatus() !== 'live') {
      status.textContent = actionStatus.NO_GAME;
      return;
    }

    refresh.disabled = true;
    status.textContent = 'Loading game actions…';
    try {
      const result = await request('capabilities');
      if (version !== requestVersion) return;
      actions = (result.actions || []).map(action => ({ ...action, label: readable(action.id) }))
        .sort((a, b) => a.category.localeCompare(b.category) || a.label.localeCompare(b.label));
      const categories = [...new Set(actions.map(action => action.category))].filter(Boolean);
      category.replaceChildren(new Option('All categories', ''), ...categories.map(value => new Option(readable(value), value)));
      category.value = categories.includes(selected) ? selected : '';
      render();
      if (!actions.length) status.textContent = actionStatus[result.status] || 'The game lists no actions. Check Game Telemetry Actions in Star Citizen.';
    } catch {
      if (version === requestVersion) status.textContent = 'Unable to load game actions. Tap Refresh to try again.';
    } finally {
      if (version === requestVersion) refresh.disabled = false;
    }
  }

  search.addEventListener('input', render);
  category.addEventListener('change', render);
  refresh.addEventListener('click', load);
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { version++; });
  return {
    open() {
      if (dialog.open) return;
      dialog.showModal();
      void load();
    },
    statusChanged() { if (dialog.open) void load(); },
  };
}
