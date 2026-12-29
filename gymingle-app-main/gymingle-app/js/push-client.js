/* =============================================
   GYMINGLE — push-client.js
   - Registers the service worker (sw.js)
   - Asks for notification permission on a button tap (browsers require a tap)
   - Saves this device's push subscription in push_subscriptions
   - iPhone: shows the Add to Home Screen steps (iOS web push works only from the Home Screen app)
   - Helper window.gmPushCall(userId, kind) rings the other person (used by call-extras.js)
   Loaded by auth-guard.js on every app page.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmPush) return;
  window.__gmPush = true;

  // PUBLIC VAPID key (safe to put in the frontend). The PRIVATE key stays in Supabase secrets only.
  var VAPID_PUBLIC = 'PASTE_YOUR_VAPID_PUBLIC_KEY_HERE';
  var DISMISS_KEY = 'gm_push_dismissed';

  function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent); }
  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }
  function b64ToBytes(b64) {
    var pad = '='.repeat((4 - b64.length % 4) % 4);
    var raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function toast(m, t) { try { showToast(m, t === 'error' ? 'error' : 'success'); } catch (e) { console.log(m); } }

  // manifest + iPhone meta, so the site can be installed to the Home Screen
  (function addInstallTags() {
    if (!document.querySelector('link[rel="manifest"]')) {
      var l = document.createElement('link'); l.rel = 'manifest'; l.href = 'manifest.json'; document.head.appendChild(l);
    }
    if (!document.querySelector('meta[name="apple-mobile-web-app-capable"]')) {
      var m = document.createElement('meta'); m.name = 'apple-mobile-web-app-capable'; m.content = 'yes'; document.head.appendChild(m);
    }
  })();

  var box = null;
  function banner(html, buttons) {
    if (box) box.remove();
    box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;max-width:460px;margin:0 auto;z-index:4000;background:var(--bg-card,#1a1a1a);color:var(--text-primary,#f5f5f5);border:1px solid var(--border-color,#2a2a2a);border-radius:14px;padding:14px 16px;box-shadow:0 10px 30px rgba(0,0,0,.35);font-family:Inter,system-ui,sans-serif;font-size:.9rem;';
    box.innerHTML = '<div style="margin-bottom:10px;">' + html + '</div><div style="display:flex;gap:10px;justify-content:flex-end;"></div>';
    var row = box.lastChild;
    buttons.forEach(function (b) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = b.label;
      btn.style.cssText = 'height:36px;padding:0 16px;border-radius:18px;border:none;font:inherit;font-weight:700;cursor:pointer;' + (b.primary ? 'background:#F6B16E;color:#1b1b1b;' : 'background:transparent;color:var(--text-secondary,#aaa);');
      btn.addEventListener('click', b.onClick);
      row.appendChild(btn);
    });
    document.body.appendChild(box);
  }
  function dismissBanner() {
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch (e) {}
    if (box) { box.remove(); box = null; }
  }

  async function saveSubscription(reg) {
    var sb = GymingleConfig.getClient();
    var s = await sb.auth.getSession();
    var uid = s.data.session && s.data.session.user && s.data.session.user.id;
    if (!uid) return;
    var sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC) });
    }
    var j = sub.toJSON();
    var r = await sb.from('push_subscriptions').upsert({
      user_id: uid, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth,
      user_agent: navigator.userAgent.slice(0, 200)
    }, { onConflict: 'endpoint' });
    if (r.error) throw r.error;
  }

  async function enable(reg) {
    try {
      var perm = await Notification.requestPermission();
      if (perm !== 'granted') { toast('Notifications were not allowed.', 'error'); dismissBanner(); return; }
      await saveSubscription(reg);
      if (box) { box.remove(); box = null; }
      toast('Notifications are on for this device');
    } catch (e) {
      console.error('push enable failed', e);
      toast('Could not turn on notifications. Try again.', 'error');
    }
  }

  async function init() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      if (isIOS() && !isStandalone()) showIosHint();
      return;
    }
    if (VAPID_PUBLIC.indexOf('PASTE_') === 0) return;   // keys not set yet
    var reg = await navigator.serviceWorker.register('sw.js');
    navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.type === 'open' && e.data.url) window.location.href = e.data.url;
    });

    if (Notification.permission === 'granted') {
      try { await saveSubscription(reg); } catch (e) { console.warn('push subscribe failed', e); }
      return;
    }
    if (Notification.permission === 'default') {
      var dismissed = false;
      try { dismissed = localStorage.getItem(DISMISS_KEY) === '1'; } catch (e) {}
      if (!dismissed && !(isIOS() && !isStandalone())) {
        banner('Turn on notifications to get messages and incoming calls, even when Gymingle is closed.', [
          { label: 'Not now', onClick: dismissBanner },
          { label: 'Turn on', primary: true, onClick: function () { enable(reg); } }
        ]);
      }
    }
  }

  function showIosHint() {
    var dismissed = false;
    try { dismissed = localStorage.getItem(DISMISS_KEY) === '1'; } catch (e) {}
    if (dismissed) return;
    banner('<b>On iPhone:</b> tap Share, then "Add to Home Screen". Open Gymingle from the Home Screen, then tap Turn on to get notifications.', [
      { label: 'OK', primary: true, onClick: dismissBanner }
    ]);
  }

  // Ring the other person: the Edge Function sends the push to their devices
  window.gmPushCall = async function (toUserId, kind) {
    try {
      var sb = GymingleConfig.getClient();
      var callId = Math.random().toString(36).slice(2, 12);
      var r = await sb.functions.invoke('send-push', {
        body: { kind: 'call', to: toUserId, media: kind === 'video' ? 'video' : 'voice', callId: callId }
      });
      if (r.error) console.warn('call push failed', r.error);
      // Remember whether the ring reached the other person's device (used for "Ringing...")
      var sent = (r.data && r.data.sent) || 0;
      window.gmPushLast = { to: toUserId, sent: sent, at: Date.now() };
    } catch (e) { console.warn('call push failed', e); }
  };

  init().catch(function (e) { console.error('push init failed', e); });
})();