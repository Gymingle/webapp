/* =============================================
   GYMINGLE — profile-actions.js (other users' profiles)
   - Main actions stay: Follow / Following / Requested and Message
   - Block / Unblock moves into a ⋯ (more) menu, with Copy profile link
   - Private account and you do not follow: the posts grid is hidden (the lock note stays)
   Runs only on another user's profile (the Follow button is visible only there).
   ============================================= */
(function () {
  'use strict';
  if (window.__gmProfileActions) return;
  window.__gmProfileActions = true;
  if (!/\/profile(\.html)?$/i.test(window.location.pathname)) return;

  var st = document.createElement('style');
  st.textContent = [
    '#gmMoreBtn{height:38px;min-width:42px;padding:0 12px;border-radius:10px;border:1px solid var(--border-color,#dbdbdb);background:var(--bg-card,#fff);color:var(--text-primary,#262626);font-size:1.05rem;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;}',
    '#gmMoreMenu{position:absolute;right:0;top:44px;min-width:210px;background:var(--bg-card,#fff);border:1px solid var(--border-color,#dbdbdb);border-radius:14px;box-shadow:0 12px 32px rgba(0,0,0,.25);padding:6px 0;display:none;z-index:300;}',
    '#gmMoreMenu.on{display:block;}',
    '#gmMoreMenu button{display:block;width:100%;text-align:left;background:none;border:none;padding:11px 16px;font:inherit;font-size:.92rem;color:var(--text-primary,#262626);cursor:pointer;}',
    '#gmMoreMenu button:hover{background:var(--accent-light,rgba(246,177,110,.12));}',
    '#gmMoreMenu #blockBtn{color:#ed4956 !important;font-weight:600;box-shadow:none !important;}',
    '#postGrid{margin-top:14px;}'
  ].join('');
  document.head.appendChild(st);

  function $(id) { return document.getElementById(id); }
  function visible(el) { return !!el && window.getComputedStyle(el).display !== 'none'; }

  function setup() {
    var follow = $('followBtn'), msg = $('msgBtn'), block = $('blockBtn');
    if (!follow || !block || !visible(follow)) return false;   // own profile, or not loaded yet
    if ($('gmMoreWrap')) return true;

    var wrap = document.createElement('span');
    wrap.id = 'gmMoreWrap';
    wrap.style.cssText = 'position:relative;display:inline-flex;';

    var more = document.createElement('button');
    more.type = 'button';
    more.id = 'gmMoreBtn';
    more.setAttribute('aria-label', 'More options');
    more.innerHTML = '<i class="fas fa-ellipsis"></i>';

    var menu = document.createElement('div');
    menu.id = 'gmMoreMenu';

    var copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = 'Copy profile link';
    copy.addEventListener('click', function () {
      menu.classList.remove('on');
      navigator.clipboard.writeText(window.location.href).then(function () {
        if (window.showToast) window.showToast('Link copied');
      }).catch(function () {});
    });

    menu.appendChild(copy);
    menu.appendChild(block);            // same button, same handler: now inside the menu
    block.addEventListener('click', function () { menu.classList.remove('on'); });

    wrap.appendChild(more);
    wrap.appendChild(menu);
    (msg && msg.parentElement === follow.parentElement ? msg : follow).insertAdjacentElement('afterend', wrap);

    more.addEventListener('click', function (e) { e.stopPropagation(); menu.classList.toggle('on'); });
    document.addEventListener('click', function (e) { if (!wrap.contains(e.target)) menu.classList.remove('on'); });
    return true;
  }

  // Private account (you do not follow): hide the posts grid; the lock note stays visible
  function privateGate() {
    var note = $('privateNote'), grid = $('postGrid');
    if (!note || !grid) return;
    function sync() { grid.style.display = visible(note) ? 'none' : ''; }
    new MutationObserver(sync).observe(note, { attributes: true, attributeFilter: ['style', 'class'] });
    sync();
  }

  var tries = 0, gate = false;
  var t = setInterval(function () {
    tries++;
    if (setup()) {
      if (!gate) { gate = true; privateGate(); }
      clearInterval(t);
    }
    if (tries > 80) clearInterval(t);
  }, 250);
})();