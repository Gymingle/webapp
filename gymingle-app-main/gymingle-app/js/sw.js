/* =============================================
   GYMINGLE — sw.js (service worker, app root)
   - Shows push notifications when the site is closed or in the background
   - Incoming call: Answer / Decline buttons
   - Tap a notification: opens the right chat, profile or call page
   - No duplicates: one notification per tag; nothing is shown if the app is open and visible
   ============================================= */
const APP = self.registration.scope;   // for example https://webapp.gymingle.com/

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch (e) { data = { body: event.data ? event.data.text() : '' }; }

  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // The app is open and visible: its in-app alert already shows the message
    if (wins.some((w) => w.visibilityState === 'visible')) return;

    const isCall = data.kind === 'call';
    await self.registration.showNotification(data.title || 'Gymingle', {
      body: data.body || '',
      tag: data.tag || undefined,          // same tag = replaces, never duplicates
      renotify: false,
      icon: 'images/Gylogo.png',
      badge: 'images/Gylogo.png',
      requireInteraction: isCall || !!data.requireInteraction,
      data: { url: data.url || 'dashboard.html' },
      actions: isCall ? [{ action: 'answer', title: 'Answer' }, { action: 'decline', title: 'Decline' }] : []
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'decline') return;

  let rel = (event.notification.data && event.notification.data.url) || 'dashboard.html';
  if (event.action === 'answer') rel += (rel.indexOf('?') === -1 ? '?' : '&') + 'answer=1';
  const target = new URL(rel, APP).href;

  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = wins.find((w) => w.url.indexOf(APP) === 0);
    if (open) {
      await open.focus();
      open.postMessage({ type: 'open', url: target });
      return;
    }
    await self.clients.openWindow(target);
  })());
});