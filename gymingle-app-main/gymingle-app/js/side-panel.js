/* =============================================
   GYMINGLE — side-panel.js
   Mobile menu that slides in from the RIGHT side.
   Loaded by auth-guard.js on every app page (phones only; desktop keeps the sidebar).
   Items: Settings, Account management, Saved posts, Notifications,
          Privacy and security, Log out.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmSidePanel) return;
  window.__gmSidePanel = true;

  var ITEMS = [
    { icon: 'fa-gear',                 label: 'Settings',             href: 'settings.html' },
    { icon: 'fa-user-pen',             label: 'Account management',   href: 'settings.html#account' },
    { icon: 'fa-bookmark',             label: 'Saved posts',          href: 'saved.html' },
    { icon: 'fa-bell',                 label: 'Notifications',        href: 'notifications.html' },
    { icon: 'fa-shield-halved',        label: 'Privacy and security', href: 'settings.html#privacy' },
    { icon: 'fa-right-from-bracket',   label: 'Log out',              logout: true }
  ];

  var style = document.createElement('style');
  style.textContent = [
    '#gmSideBtn{position:fixed;top:12px;right:12px;z-index:1500;width:42px;height:42px;border-radius:50%;',
    'border:1px solid rgba(255,255,255,0.12);background:rgba(20,20,28,0.55);color:#f2f2f5;font-size:1.05rem;',
    'display:flex;align-items:center;justify-content:center;cursor:pointer;',
    '-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:0 4px 14px rgba(0,0,0,0.25);}',
    '#gmSideOv{position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:1600;opacity:0;visibility:hidden;transition:opacity .2s ease,visibility .2s ease;}',
    '#gmSideOv.on{opacity:1;visibility:visible;}',
    '#gmSideDrawer{position:fixed;top:0;right:0;bottom:0;width:min(300px,84vw);z-index:1700;',
    'background:rgba(22,22,30,0.92);color:#f2f2f5;border-left:1px solid rgba(255,255,255,0.08);',
    '-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);transform:translateX(100%);',
    'transition:transform .25s ease;display:flex;flex-direction:column;padding:18px 10px 24px;font-family:Inter,system-ui,sans-serif;}',
    '#gmSideDrawer.on{transform:translateX(0);}',
    '#gmSideDrawer .gm-head{display:flex;align-items:center;justify-content:space-between;padding:6px 10px 16px;}',
    '#gmSideDrawer .gm-title{font-weight:700;font-size:1.05rem;}',
    '#gmSideDrawer .gm-close{background:none;border:0;color:inherit;font-size:1.1rem;width:36px;height:36px;border-radius:50%;cursor:pointer;}',
    '#gmSideDrawer a,#gmSideDrawer button.gm-item{display:flex;align-items:center;gap:14px;padding:13px 12px;border-radius:12px;',
    'color:inherit;text-decoration:none;font:inherit;font-size:0.97rem;background:none;border:0;width:100%;text-align:left;cursor:pointer;}',
    '#gmSideDrawer a:hover,#gmSideDrawer button.gm-item:hover{background:rgba(246,177,110,0.12);}',
    '#gmSideDrawer .gm-item i{width:22px;text-align:center;color:#F6B16E;font-size:1.05rem;}',
    '#gmSideDrawer .gm-logout{color:#f07878;margin-top:auto;border-top:1px solid rgba(255,255,255,0.08);border-radius:0;padding-top:16px;}',
    '#gmSideDrawer .gm-logout i{color:#f07878;}',
    '@media (min-width:769px){#gmSideBtn,#gmSideOv,#gmSideDrawer{display:none !important;}}'
  ].join('');
  document.head.appendChild(style);

  var btn = document.createElement('button');
  btn.id = 'gmSideBtn';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Open menu');
  btn.innerHTML = '<i class="fas fa-bars"></i>';

  var ov = document.createElement('div');
  ov.id = 'gmSideOv';

  var drawer = document.createElement('aside');
  drawer.id = 'gmSideDrawer';
  drawer.setAttribute('aria-label', 'Menu');

  var head = document.createElement('div');
  head.className = 'gm-head';
  head.innerHTML = '<span class="gm-title">Menu</span>';
  var close = document.createElement('button');
  close.className = 'gm-close';
  close.type = 'button';
  close.setAttribute('aria-label', 'Close menu');
  close.innerHTML = '<i class="fas fa-xmark"></i>';
  head.appendChild(close);
  drawer.appendChild(head);

  ITEMS.forEach(function (it) {
    var el;
    if (it.logout) {
      el = document.createElement('button');
      el.type = 'button';
      el.className = 'gm-item gm-logout';
      el.innerHTML = '<i class="fas ' + it.icon + '"></i><span>' + it.label + '</span>';
      el.addEventListener('click', function () {
        if (typeof window.handleLogout === 'function') window.handleLogout();
      });
    } else {
      el = document.createElement('a');
      el.href = it.href;
      el.innerHTML = '<i class="fas ' + it.icon + '"></i><span>' + it.label + '</span>';
    }
    drawer.appendChild(el);
  });

  function open() { ov.classList.add('on'); drawer.classList.add('on'); }
  function hide() { ov.classList.remove('on'); drawer.classList.remove('on'); }

  close.addEventListener('click', hide);
  ov.addEventListener('click', hide);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });

  document.body.appendChild(ov);
  document.body.appendChild(drawer);

  // If the page already has a top-bar menu button (the ☰ on the left), that button opens this
  // right-side menu instead, so no extra button covers the top-right icons.
  function isVisible(el) { return !!el && el.offsetParent !== null; }
  var existing = Array.prototype.filter.call(
    document.querySelectorAll('.mobile-menu-btn, #mobileMenuBtn'), isVisible
  );
  if (existing.length) {
    existing.forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopImmediatePropagation();
        open();
      }, true);
    });
  } else if (!/\/(mingle|messages|dashboard)(\.html)?$/i.test(window.location.pathname)) {
    // Mingle and Messages keep their top-right icons (filter, search), so no floating button there
    btn.addEventListener('click', open);
    document.body.appendChild(btn);
  }
})();