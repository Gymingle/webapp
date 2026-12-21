/* =============================================
   GYMINGLE — msg-badge.js
   Shows the number of unread messages on every "Messages" icon (sidebar, top bar),
   like Instagram. Updates live when a new message arrives. Loaded by auth-guard.js.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmMsgBadge) return;
  window.__gmMsgBadge = true;

  var sb = null, me = null;

  function paint(n) {
    document.querySelectorAll('a[href="messages.html"], a[href$="/messages"], a[href$="messages.html"]').forEach(function (a) {
      var old = a.querySelector('.gm-msg-badge');
      if (old) old.remove();
      if (!n) return;
      a.style.position = 'relative';
      var b = document.createElement('span');
      b.className = 'gm-msg-badge';
      b.textContent = n > 99 ? '99+' : String(n);
      b.style.cssText = 'position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;padding:0 5px;' +
        'border-radius:9px;background:#ed4956;color:#fff;font-size:11px;font-weight:700;line-height:18px;' +
        'text-align:center;box-sizing:border-box;pointer-events:none;';
      a.appendChild(b);
    });
  }

  async function refresh() {
    if (!sb || !me) return;
    try {
      var r = await sb.from('messages').select('id', { count: 'exact', head: true })
        .eq('receiver_id', me.id).eq('is_read', false);
      paint(r.count || 0);
    } catch (e) { console.warn('message badge failed', e); }
  }

  window.refreshMessageBadge = refresh;

  async function start() {
    sb = GymingleConfig.getClient();
    if (!sb) return;
    var s = await sb.auth.getSession();
    me = s.data.session && s.data.session.user;
    if (!me) return;
    refresh();
    sb.channel('msgbadge-' + me.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: 'receiver_id=eq.' + me.id }, refresh)
      .subscribe();
  }

  start().catch(function (e) { console.error('msg badge failed:', e); });
})();