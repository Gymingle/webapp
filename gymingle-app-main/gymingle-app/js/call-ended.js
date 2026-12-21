/* =============================================
   GYMINGLE — call-ended.js
   When a call ends (by you, the other person, or a failed connection), show a
   "Call ended" screen with the person's photo, name and duration, like Instagram.
   It watches the call overlay (#callOverlay), so it works for every end path.
   Messenger page only. Loaded by auth-guard.js.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmCallEnded) return;
  window.__gmCallEnded = true;
  if (!/\/messages(\.html)?$/i.test(window.location.pathname)) return;

  var last = { name: '', avatar: '', duration: '', kind: 'Voice call' };
  var hideTimer = null;

  var st = document.createElement('style');
  st.textContent = [
    '#gmCallEnded{position:fixed;inset:0;z-index:1250;background:#000;display:none;flex-direction:column;align-items:center;justify-content:center;color:#fff;font-family:Inter,system-ui,sans-serif;text-align:center;padding:24px;}',
    '#gmCallEnded.on{display:flex;}',
    '#gmCallEnded img,#gmCallEnded .fb{width:120px;height:120px;border-radius:50%;object-fit:cover;background:#F6B16E;color:#fff;display:flex;align-items:center;justify-content:center;font-size:2.4rem;font-weight:700;margin-bottom:18px;}',
    '#gmCallEnded .nm{font-size:1.4rem;font-weight:700;}',
    '#gmCallEnded .st{font-size:1rem;opacity:.85;margin-top:10px;}',
    '#gmCallEnded .du{font-size:.85rem;opacity:.6;margin-top:6px;}',
    '#gmCallEnded button{margin-top:28px;height:44px;padding:0 28px;border-radius:22px;border:none;background:#fff;color:#111;font-weight:700;font-size:.95rem;cursor:pointer;}'
  ].join('');
  document.head.appendChild(st);

  var ov = document.createElement('div');
  ov.id = 'gmCallEnded';
  ov.innerHTML = '<div class="av"></div><div class="nm"></div><div class="st">Call ended</div><div class="du"></div>' +
    '<button type="button" id="gmCallEndedBack">Back to chat</button>';
  document.body.appendChild(ov);

  function close() {
    ov.classList.remove('on');
    clearTimeout(hideTimer);
  }
  ov.querySelector('#gmCallEndedBack').addEventListener('click', close);
  ov.addEventListener('click', function (e) { if (e.target === ov) close(); });

  function captureCall() {
    var nameEl = document.getElementById('callName');
    var stEl = document.getElementById('callStatus');
    var typeEl = document.getElementById('callTypeLabel');
    var imgEl = document.getElementById('callAvatarImg');
    var fbEl = document.getElementById('callAvatarFallback');
    last.name = nameEl ? nameEl.textContent : '';
    last.kind = typeEl ? typeEl.textContent : 'Voice call';
    last.avatar = (imgEl && imgEl.style.display !== 'none' && imgEl.src) ? imgEl.src : '';
    var s = stEl ? stEl.textContent.trim() : '';
    last.duration = /^\d+:\d{2}/.test(s) ? s : '';
    last.fallback = fbEl ? fbEl.textContent : (last.name || 'U').charAt(0);
  }

  function showEnded() {
    var av = ov.querySelector('.av');
    if (last.avatar) {
      av.outerHTML = '<img class="av" src="' + last.avatar.replace(/"/g, '&quot;') + '" alt="">';
    } else {
      av = ov.querySelector('.av');
      av.outerHTML = '<div class="fb av">' + String(last.fallback || 'U').replace(/[<>&"]/g, '') + '</div>';
    }
    ov.querySelector('.nm').textContent = last.name || 'User';
    ov.querySelector('.du').textContent = last.duration ? (last.kind + ' · ' + last.duration) : last.kind;
    ov.classList.add('on');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(close, 6000);
  }

  // Watch the call overlay: remember the call while it is open; show "Call ended" when it closes
  var callOv = document.getElementById('callOverlay');
  if (!callOv) return;
  var wasActive = callOv.classList.contains('active');
  if (wasActive) captureCall();
  new MutationObserver(function () {
    var active = callOv.classList.contains('active');
    if (active) {
      captureCall();
      close();
    } else if (wasActive) {
      showEnded();
    }
    wasActive = active;
  }).observe(callOv, { attributes: true, attributeFilter: ['class'] });
})();