/* =============================================
   GYMINGLE — bottom-nav.js
   One bottom navigation bar for every app page (phones):
   Home, Mingle, Messages, Search, Profile. The active icon follows the page.
   Only the page content changes; the bar stays the same everywhere.
   Loaded by auth-guard.js (last), so it wins over page-specific bars.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmBottomNav) return;
  window.__gmBottomNav = true;

  // Keep the bar visible on Tingles and Home too (older pages hid it)
  document.body.classList.remove('hide-nav');

  var path = window.location.pathname.toLowerCase();
  function currentPage() {
    if (/\/mingle(\.html)?$/.test(path)) return 'mingle';
    if (/\/messages(\.html)?$/.test(path)) return 'messages';
    if (/\/search(\.html)?$/.test(path)) return 'search';
    if (/\/profile(\.html)?$/.test(path)) return 'profile';
    return 'feed';
  }

  var ITEMS = [
    { page: 'feed', href: 'dashboard.html', icon: 'fa-house', label: 'Home' },
    { page: 'mingle', href: 'mingle.html', icon: 'fa-heart', label: 'Mingle' },
    { page: 'messages', href: 'messages.html', icon: 'fa-paper-plane', label: 'Messages' },
    { page: 'search', href: 'search.html', icon: 'fa-magnifying-glass', label: 'Search' },
    { page: 'profile', href: 'profile.html', icon: '', label: 'Profile' }
  ];

  var st = document.createElement('style');
  st.textContent = [
    '@media (max-width:768px){ .bottom-nav{display:flex !important;} }',
    '@media (min-width:769px){ .bottom-nav{display:none !important;} }',
    '.bottom-nav{height:54px;padding:0;align-items:stretch;justify-content:space-around;}',
    '.bottom-nav a{flex:1;display:flex;align-items:center;justify-content:center;min-width:0;height:100%;padding:0;min-height:0;color:var(--text-secondary);text-decoration:none;font-size:1.35rem;position:relative;}',
    '.bottom-nav a.active{color:var(--text-primary);}',
    '.bottom-nav .nav-profile{width:26px;height:26px;border-radius:50%;object-fit:cover;border:2px solid transparent;}',
    '.bottom-nav a.active .nav-profile{border-color:var(--text-primary);}'
  ].join('\n');
  document.head.appendChild(st);

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function render(avatar) {
    var now = currentPage();
    var html = ITEMS.map(function (it) {
      var cls = it.page === now ? ' class="active"' : '';
      var inner = it.page === 'profile'
        ? '<img class="nav-profile" src="' + esc(avatar) + '" alt="Profile">'
        : '<i class="fas ' + it.icon + '" aria-hidden="true"></i>';
      return '<a href="' + it.href + '" data-page="' + it.page + '"' + cls + ' aria-label="' + it.label + '">' + inner + '</a>';
    }).join('');
    var navs = document.querySelectorAll('.bottom-nav');
    if (!navs.length) {
      var nav = document.createElement('nav');
      nav.className = 'bottom-nav';
      nav.setAttribute('aria-label', 'Mobile navigation');
      document.body.appendChild(nav);
      navs = [nav];
    }
    Array.prototype.forEach.call(navs, function (n) { n.innerHTML = html; });
  }

  var fallback = 'https://ui-avatars.com/api/?name=You&background=F6B16E&color=fff&size=28';
  render(fallback);

  async function loadAvatar() {
    try {
      var sb = GymingleConfig.getClient();
      if (!sb) return;
      var s = await sb.auth.getSession();
      var uid = s.data.session && s.data.session.user && s.data.session.user.id;
      if (!uid) return;
      var p = await sb.from('profiles').select('avatar_url, username').eq('id', uid).maybeSingle();
      var name = (p.data && p.data.username) || 'You';
      var url = (p.data && p.data.avatar_url) || ('https://ui-avatars.com/api/?name=' + encodeURIComponent(name) + '&background=F6B16E&color=fff&size=28');
      render(url);
    } catch (e) { /* keep the fallback */ }
  }
  loadAvatar();
})();