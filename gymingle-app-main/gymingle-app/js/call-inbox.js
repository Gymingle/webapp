/* =============================================
   GYMINGLE — call-inbox.js
   Shows an incoming voice or video call on every app page (not only on the messenger).
   "Answer" opens the messenger, where the call is accepted.
   Loaded by auth-guard.js. On the messenger page, messages-sync.js handles calls itself.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmCallInbox) return;
  window.__gmCallInbox = true;

  var KEY = 'gm_pending_call';
  var LIFE = 45000;

  function onMessenger() { return /\/messages(\.html)?$/i.test(window.location.pathname); }

  function style() {
    if (document.getElementById('gm-call-css')) return;
    var st = document.createElement('style');
    st.id = 'gm-call-css';
    st.textContent =
      '#gmCallBar{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:3000;width:min(420px,92vw);' +
      'background:rgba(22,22,30,0.92);color:#f2f2f5;border:1px solid rgba(246,177,110,0.5);border-radius:16px;' +
      'padding:14px 16px;box-shadow:0 10px 30px rgba(0,0,0,0.45);font-family:Inter,system-ui,sans-serif;' +
      '-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);}' +
      '#gmCallBar .t{font-weight:700;font-size:0.98rem;}' +
      '#gmCallBar .s{color:#a8a8b8;font-size:0.85rem;margin-top:2px;}' +
      '#gmCallBar .row{display:flex;gap:10px;margin-top:12px;}' +
      '#gmCallBar button{flex:1;height:40px;border-radius:10px;border:0;font:inherit;font-weight:600;cursor:pointer;}' +
      '#gmCallBar .yes{background:#F6B16E;color:#1b1b1b;}' +
      '#gmCallBar .no{background:transparent;color:#f07878;border:1px solid rgba(240,120,120,0.5);}';
    document.head.appendChild(st);
  }

  function hideBar() {
    var b = document.getElementById('gmCallBar');
    if (b) b.remove();
  }

  // Tell the caller that this person declined (or is busy)
  function decline(p) {
    var sb = GymingleConfig.getClient();
    if (!sb || !p || !p.from) return;
    var ch = sb.channel('calls:' + p.from);
    ch.subscribe(function (status) {
      if (status === 'SUBSCRIBED') {
        ch.send({ type: 'broadcast', event: 'call', payload: { t: 'decline', callId: p.callId } });
        setTimeout(function () { sb.removeChannel(ch); }, 1000);
      }
    });
  }

  function showBar(p) {
    style();
    hideBar();
    var bar = document.createElement('div');
    bar.id = 'gmCallBar';
    var kind = p.kind === 'video' ? 'Video call' : 'Voice call';
    bar.innerHTML =
      '<div class="t">Incoming ' + (p.kind === 'video' ? 'video' : 'voice') + ' call</div>' +
      '<div class="s">' + kind + ' from ' + String(p.fromName || 'someone').replace(/[<>&]/g, '') + '</div>' +
      '<div class="row"><button class="no" type="button">Decline</button><button class="yes" type="button">Answer</button></div>';
    bar.querySelector('.yes').addEventListener('click', function () {
      try { sessionStorage.setItem(KEY, JSON.stringify({ p: p, t: Date.now() })); } catch (e) {}
      window.location.href = 'messages.html';
    });
    bar.querySelector('.no').addEventListener('click', function () {
      hideBar();
      decline(p);
    });
    document.body.appendChild(bar);
    setTimeout(function () {
      var cur = document.getElementById('gmCallBar');
      if (cur === bar) { hideBar(); decline(p); }
    }, LIFE);
  }

  async function start() {
    if (onMessenger()) return;
    var sb = GymingleConfig.getClient();
    if (!sb) return;
    var s = await sb.auth.getSession();
    var me = s.data.session && s.data.session.user;
    if (!me) return;
    var ch = sb.channel('calls:' + me.id);
    ch.on('broadcast', { event: 'call' }, function (msg) {
      var p = msg && msg.payload;
      if (!p || p.t !== 'invite') return;
      showBar(p);
    });
    ch.subscribe();
  }

  start();
})();