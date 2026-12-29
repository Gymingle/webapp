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

  // Last time each user was active (from the database), refreshed while a call is open
  var lastActive = {};
  async function refreshLastActive(uid) {
    if (!sb || !uid) return;
    try {
      var r = await sb.from('profiles').select('last_active_at').eq('id', uid).maybeSingle();
      if (r.data && r.data.last_active_at) lastActive[uid] = new Date(r.data.last_active_at).getTime();
    } catch (e) { /* keep the last value */ }
  }

  // "online", "busy" or "offline" for another user
  window.gmPeerStatus = function (uid) {
    if (!uid) return 'offline';
    if (ch && subscribed) {
      var metas = ch.presenceState()[uid];
      if (metas && metas.length) {
        for (var i = 0; i < metas.length; i++) { if (metas[i].inCall) return 'busy'; }
        return 'online';
      }
    }
    // Fallback: the person was active in the last 2 minutes (from the database)
    var t = lastActive[uid];
    if (t && Date.now() - t < 120000) return 'online';
    return 'offline';
  };

  // Debug helper: which user ids the presence channel can see right now
  window.gmPresenceKeys = function () {
    return ch && subscribed ? Object.keys(ch.presenceState()) : [];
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

  setInterval(function () {
    var p0 = window.gmRtc && window.gmRtc.peer;
    if (p0) refreshLastActive(p0);
  }, 5000);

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
    var peer = window.gmRtc.peer;
    var st = window.gmPeerStatus(peer);
    // The ring reached their device (push delivered) also counts as "Ringing..."
    var pushed = window.gmPushLast && window.gmPushLast.to === peer && window.gmPushLast.sent > 0 &&
                 Date.now() - window.gmPushLast.at < 90000;
    var want = st === 'busy' ? 'On another call' : ((st === 'online' || pushed) ? 'Ringing...' : 'Calling...');
    if (txt !== want) el.textContent = want;
  }, 800);

  init().catch(function (e) { console.warn('call status failed', e); });
})();