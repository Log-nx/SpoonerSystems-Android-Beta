const relayHost = 'party.citizenspooner.com';
const providerRoutes = new Map([
  ['id.twitch.tv', ['/oauth2/authorize']],
  ['discord.com', ['/oauth2/authorize', '/api/oauth2/authorize']],
]);

export function openTabletSignIn(address, cancel, code) {
  const url = new URL(address);
  const authRoute = url.hostname === relayHost ? url.pathname === '/auth/go'
    : providerRoutes.get(url.hostname)?.includes(url.pathname);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !authRoute) {
    throw new Error('Unexpected sign-in address');
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'tablet-sign-in';
  const heading = document.createElement('h2');
  heading.textContent = 'Sign in to Spooner Systems';
  const instructions = document.createElement('p');
  instructions.textContent = 'Finish signing in in your browser, then return to Spooner.';
  const link = document.createElement('a');
  link.href = url.href;
  link.rel = 'noopener noreferrer';
  if (!navigator.userAgent.includes('SpoonerAndroid/')) link.target = '_blank';
  link.textContent = 'Open sign-in in browser';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Cancel';
  const dismiss = () => { dialog.remove(); cancel(); };
  close.addEventListener('click', dismiss);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    dismiss();
  });
  dialog.append(heading, instructions);
  if (/^\d{4}$/.test(code || '')) {
    const confirm = document.createElement('p');
    confirm.className = 'tablet-sign-in-code';
    confirm.textContent = `Confirm this code in the browser: ${code}`;
    dialog.append(confirm);
  }
  dialog.append(link, close);
  document.body.append(dialog);
  dialog.showModal();
  return () => dialog.remove();
}
