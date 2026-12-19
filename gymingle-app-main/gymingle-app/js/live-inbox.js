/* =============================================
   GYMINGLE — live-inbox.js
   Live alerts on every app page:
   - A new notification shows a small card at the top (tap it to open the right page)
   - The Tingles badge updates at once
   On the messenger page, new messages are shown in the chat itself (no card).
   Loaded by auth-guard.js.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmLiveInbox) return;
  window.__gmLiveInbox = true;

  var sb = null, me = null;
  var names = {};

  function onMessenger() { return /\/messages(\.html)?$/i.test(window.location.pathname); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  var CSS = '#gmLiveNote{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:3500;width:min(420px,92vw);' +
    'background:rgba(22,22,30,0.92);color:#f2f2f5;border:1px solid rgba(246,177,110,0.4);border-radius:14px;padding:12px 14px;' +
    'box-shadow:0 10px 30px rgba(0,0,0,0.45);font-family:Inter,system-ui,sans-serif;cursor:pointer;' +
    '-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);}' +
    '#gmLiveNote .t{font-weight:700;font-size:0.92rem;}' +
    '#gmLiveNote .b{color:#a8a8b8;font-size:0.85rem;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}';

  function styleOnce() {
    if (document.getElementById('gm-live-css')) return;
    var st = document.createElement('style');
    st.id = 'gm-live-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function showNote(title, body, href) {
    styleOnce();
    var old = document.getElementById('gmLiveNote');
    if (old) old.remove();
    var n = document.createElement('div');
    n.id = 'gmLiveNote';
    n.innerHTML = '<div class="t">' + esc(title) + '</div><div class="b">' + esc(body) + '</div>';
    n.addEventListener('click', function () { window.location.href = href; });
    document.body.appendChild(n);
    setTimeout(function () { if (n.parentNode) n.remove(); }, 5000);
  }

  function labelFor(type, name) {
    switch (type) {
      case 'message': return name + ' sent you a message';
      case 'like': return name + ' liked your post';
      case 'comment': return name + ' commented on your post';
      case 'follow': return name + ' started following you';
      case 'follow_request': return name + ' requested to follow you';
      case 'match': return 'You matched with ' + name;
      case 'mingle_like': return name + ' liked your profile on Mingle';
      default: return 'New notification';
    }
  }

  function targetFor(n) {
    var id = encodeURIComponent(n.actor_id || '');
    switch (n.type) {
      case 'message':
      case 'match': return 'messages.html?user=' + id;
      case 'follow':
      case 'follow_request': return 'profile.html?id=' + id;
      case 'mingle_like': return 'mingle.html';
      default: return 'notifications.html';
    }
  }

  async function nameOf(id) {
    if (!id) return 'Someone';
    if (names[id]) return names[id];
    try {
      var r = await sb.from('profiles').select('full_name, username').eq('id', id).maybeSingle();
      names[id] = (r.data && (r.data.full_name || r.data.username)) || 'Someone';
    } catch (e) { names[id] = 'Someone'; }
    return names[id];
  }

  async function onNotification(payload) {
    var n = payload && payload.new;
    if (!n) return;
    if (window.refreshUnreadBadge) window.refreshUnreadBadge();
    if (onMessenger() && n.type === 'message') return;   // the chat list shows it
    var name = await nameOf(n.actor_id);
    var body = n.type === 'message' ? (n.body || 'New message') : '';
    showNote(labelFor(n.type, name), body, targetFor(n));
  }

  async function start() {
    var c = GymingleConfig.getClient();
    if (!c) return;
    sb = c;
    var s = await sb.auth.getSession();
    me = s.data.session && s.data.session.user;
    if (!me) return;
    sb.channel('live-notif-' + me.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + me.id }, onNotification)
      .subscribe();
  }

  start().catch(function (e) { console.error('live inbox failed:', e); });
})();