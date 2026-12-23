let lastLayout;

export function tabletViewport(width, height, orientation) {
  const compact = orientation === 'v' || (orientation !== 'h' && width < 1.2 * height);
  const target = compact ? 760 : 1400;
  const scale = Math.min(1.15, width / target);
  return {
    compact,
    scale,
    width: Math.round(width / scale),
    height: Math.round(height / scale),
    touch: Math.ceil(44 / scale),
  };
}

export function applyTabletLayout(root, width, height, orientation) {
  const next = tabletViewport(width, height, orientation);
  if (lastLayout?.width === next.width && lastLayout.height === next.height &&
      lastLayout.scale === next.scale && lastLayout.compact === next.compact) return null;
  lastLayout = next;
  root.classList.toggle('narrow', next.width < 2300);
  root.classList.toggle('tall', next.height > 760);
  root.classList.toggle('tablet-compact', next.compact);
  root.style.width = `${next.width}px`;
  root.style.height = `${next.height}px`;
  root.style.transform = `scale(${next.scale})`;
  root.style.setProperty('--tablet-touch', `${next.touch}px`);
  root.style.setProperty('--leftW', `${Math.round(Math.min(540, next.width * .29))}px`);
  root.style.setProperty('--drawerW', `${Math.round(Math.max(330, Math.min(500, next.width * .36)))}px`);
  root.style.setProperty('--viewH', `${Math.round(Math.max(270, Math.min(510, next.height * .50)))}px`);
  return next;
}

export function startTabletRenderLoop(paint, isDemo) {
  let lastPaint = -Infinity;
  let frame = 0;
  let delay = 0;

  function request(urgent = false) {
    if (document.hidden || frame) return;
    if (delay) {
      if (!urgent) return;
      clearTimeout(delay);
      delay = 0;
    }
    const remaining = urgent ? 0 : 65 - (performance.now() - lastPaint);
    if (remaining > 0) {
      delay = setTimeout(() => { delay = 0; request(); }, remaining);
      return;
    }
    frame = requestAnimationFrame(now => {
      frame = 0;
      if (!document.hidden) {
        lastPaint = now;
        paint();
      }
    });
  }

  let idleTimer;
  function scheduleIdlePaint() {
    clearTimeout(idleTimer);
    if (document.hidden) return;
    idleTimer = setTimeout(() => {
      if (performance.now() - lastPaint >= (isDemo() ? 90 : 240)) request();
      scheduleIdlePaint();
    }, isDemo() ? 100 : 300);
  }
  scheduleIdlePaint();
  document.addEventListener('pointerup', () => request(true), { passive: true });
  document.addEventListener('change', () => request(true));
  document.addEventListener('visibilitychange', () => {
    request(true);
    scheduleIdlePaint();
  });
  return request;
}

export function tabletDrawingRatio(width, height, scale) {
  return Math.min(1.35, (devicePixelRatio || 1) * scale, Math.sqrt(900000 / (width * height)));
}

export function resizeTabletCanvas(view, width, height, defaultRatio) {
  if (!document.documentElement.hasAttribute('data-tablet-dashboard')) {
    view.renderer.setPixelRatio(defaultRatio);
    return true;
  }

  const ratio = tabletDrawingRatio(width, height, view.scale || 1);
  const key = `${width}:${height}:${ratio}`;
  if (view.tabletCanvasSize === key) return false;
  view.tabletCanvasSize = key;
  if (view.renderer.getPixelRatio() !== ratio) view.renderer.setPixelRatio(ratio);
  return true;
}
