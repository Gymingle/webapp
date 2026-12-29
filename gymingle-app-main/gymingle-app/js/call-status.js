/* =============================================
   GYMINGLE — call-status.js
   Live status of the person you are calling (Supabase Realtime Presence):
   - Their app is open and free: the call screen shows "Ringing..."
   - They are on another call: "On another call"
   - Their app is closed or the net is off: "Calling..." (nothing changes)
   Every page reports whether this user is in a call, so callers can see it.
   Loaded on every app page by auth-guard.js.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmCallStatus) return;
  window.__gmCallStatus = true;

  var sb = null, me = null, ch = null, subscribed = false;

  function inCall() {
    var p = window.gmRtc && window.gmRtc.pc;
    return !!(p && (p.connectionState === 'connecting' || p.connectionState === 'connected'));
  }

  function track() {
    if (!ch || !subscribed) return;
    ch.track({ inCall: inCall(), at: Date.now() }).catch(function () {});
  }

  // "online", "busy" or "offline" for another user
  window.gmPeerStatus = function (uid) {
    if (!ch || !uid) return 'offline';
    var st = ch.presenceState();
    var metas = st[uid];
    if (!metas || !metas.length) return 'offline';
    for (var i = 0; i < metas.length; i++) { if (metas[i].inCall) return 'busy'; }
    return 'online';
  };

  async function init() {
    sb = GymingleConfig.getClient();
    if (!sb) return;
    var s = await sb.auth.getSession();
    me = s.data.session && s.data.session.user;
    if (!me) return;

    ch = sb.channel('gm-presence', { config: { presence: { key: me.id } } });
    ch.subscribe(function (status) {
      if (status === 'SUBSCRIBED') { subscribed = true; track(); }
    });
    setInterval(track, 4000);
    window.addEventListener('beforeunload', function () { if (ch) ch.untrack(); });
  }

  // While the other person has not answered, show the real state on the call screen
  setInterval(function () {
    var ov = document.getElementById('callOverlay');
    if (!ov || !ov.classList.contains('active')) return;
    var p = window.gmRtc && window.gmRtc.pc;
    if (!p || p.connectionState === 'connected') return;
    var el = document.getElementById('callStatus');
    if (!el) return;
    var txt = el.textContent.trim();
    if (txt !== 'Calling...' && txt !== 'Ringing...' && txt !== 'On another call') return;
    var st = window.gmPeerStatus(window.gmRtc.peer);
    var want = st === 'online' ? 'Ringing...' : (st === 'busy' ? 'On another call' : 'Calling...');
    if (txt !== want) el.textContent = want;
  }, 800);

  init().catch(function (e) { console.warn('call status failed', e); });
})();