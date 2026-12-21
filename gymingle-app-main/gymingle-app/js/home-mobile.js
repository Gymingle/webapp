/* =============================================
   GYMINGLE — home-mobile.js
   Instagram-style home screen for phones (dashboard.html only):
   - Top bar: + (create), logo, heart (Tingles) with unread dot
   - Stories row: "Your story" + recent users
   - Flat full-width posts (set by the CSS below)
   - Bottom menu: Home, Mingle, Messages, Search, Profile
   Desktop is not changed. Loaded by auth-guard.js.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmHomeMobile) return;
  window.__gmHomeMobile = true;
  if (!/\/dashboard(\.html)?$/i.test(window.location.pathname)) return;

  var sb = null, me = null;

  var st = document.createElement('style');
  st.textContent = [
    '@media (max-width:768px){',
    '  body.hide-nav .bottom-nav{display:flex !important;}',
    '  .mobile-topbar{display:flex !important;justify-content:space-between;align-items:center;padding:8px 12px;position:sticky;top:0;z-index:50;}',
    '  .mobile-topbar .gm-tb{width:40px;height:40px;border:none;background:none;color:var(--text-primary);font-size:1.45rem;display:inline-flex;align-items:center;justify-content:center;position:relative;text-decoration:none;padding:0;flex-shrink:0;}',
    '  .mobile-topbar .gm-brand{display:flex;align-items:center;gap:8px;}',
    '  .mobile-topbar .gm-brand img{height:28px;width:auto;}',
    '  .mobile-topbar .gm-brand span{font-family:var(--font-heading);font-weight:700;font-size:1.3rem;color:var(--text-primary);letter-spacing:-0.3px;}',
    '  .mobile-topbar .gm-brand .logo-accent{color:var(--accent);}',
    '  .gm-dot{position:absolute;top:7px;right:7px;width:9px;height:9px;border-radius:50%;background:#ed4956;border:2px solid var(--bg-card);display:none;}',
    '  .gm-dot.on{display:block;}',
    '  #gmStories{display:flex;gap:12px;overflow-x:auto;padding:12px 12px 10px;background:var(--bg-card);border-bottom:1px solid var(--border-color);scrollbar-width:none;-webkit-overflow-scrolling:touch;}',
    '  #gmStories::-webkit-scrollbar{display:none;}',
    '  .gm-story{flex:0 0 auto;width:70px;display:flex;flex-direction:column;align-items:center;gap:5px;text-decoration:none;color:var(--text-primary);font-size:0.72rem;background:none;border:none;padding:0;cursor:pointer;}',
    '  .gm-ring{width:66px;height:66px;border-radius:50%;padding:2.5px;background:linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7);display:flex;align-items:center;justify-content:center;position:relative;}',
    '  .gm-ring.plain{background:var(--border-color);}',
    '  .gm-ring img{width:100%;height:100%;border-radius:50%;object-fit:cover;border:2.5px solid var(--bg-card);display:block;}',
    '  .gm-story .gm-name{max-width:70px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
    '  .gm-plus{position:absolute;right:-1px;bottom:-1px;width:22px;height:22px;border-radius:50%;background:#0095f6;color:#fff;border:2px solid var(--bg-card);display:flex;align-items:center;justify-content:center;font-size:0.7rem;}',
    '  .post-card{border:none !important;border-radius:0 !important;margin:0 0 10px !important;border-bottom:1px solid var(--border-color) !important;box-shadow:none !important;background:var(--bg-card);}',
    '  .post-card:hover{transform:none !important;box-shadow:none !important;}',
    '  .post-header{padding:10px 12px;}',
    '  .post-image-wrapper img{max-height:none !important;}',
    '  .bottom-nav{height:54px;padding:0;align-items:stretch;}',
    '  .bottom-nav a{flex:1;display:flex;align-items:center;justify-content:center;font-size:1.35rem;min-width:0;padding:0;min-height:0;height:100%;position:relative;}',
    '  .bottom-nav a.active{color:var(--text-primary);}',
    '  .bottom-nav .nav-profile{width:26px;height:26px;}',
    '  .bottom-nav .nav-profile.active{border-color:var(--text-primary);}',
    '  .bottom-nav .gm-dot{top:12px;right:calc(50% - 15px);}',
    '}',
    '/* Laptop / desktop: Instagram-style centre feed with a story row on top */',
    '@media (min-width:769px){',
    '  .feed-layout{grid-template-columns:minmax(0,470px) 300px !important;justify-content:center;gap:56px !important;max-width:920px !important;}',
    '  .feed-column{min-width:0;}',
    '  #gmStories{display:flex;gap:18px;overflow-x:auto;padding:16px 4px 14px;background:transparent;border-bottom:1px solid var(--border-color);margin-bottom:16px;scrollbar-width:none;}',
    '  #gmStories::-webkit-scrollbar{display:none;}',
    '  .gm-story{flex:0 0 auto;width:80px;display:flex;flex-direction:column;align-items:center;gap:6px;text-decoration:none;color:var(--text-primary);font-size:0.75rem;background:none;border:none;padding:0;cursor:pointer;}',
    '  .gm-ring{width:76px;height:76px;border-radius:50%;padding:3px;background:linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7);display:flex;align-items:center;justify-content:center;position:relative;}',
    '  .gm-ring.plain{background:var(--border-color);}',
    '  .gm-ring img{width:100%;height:100%;border-radius:50%;object-fit:cover;border:3px solid var(--bg-primary);display:block;}',
    '  .gm-story .gm-name{max-width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
    '  .gm-plus{position:absolute;right:0;bottom:0;width:24px;height:24px;border-radius:50%;background:#0095f6;color:#fff;border:2px solid var(--bg-primary);display:flex;align-items:center;justify-content:center;font-size:0.75rem;}',
    '  .post-card{max-width:470px;}',
    '}'
  ].join('\n');
  document.head.appendChild(st);

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function avatar(name) {
    var l = (String(name || 'G').trim().charAt(0) || 'G').toUpperCase().replace(/[&<>"']/g, 'G');
    return 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#F6B16E"/><text x="32" y="42" font-family="Arial,sans-serif" font-size="28" font-weight="700" text-anchor="middle" fill="#262626">' + l + '</text></svg>');
  }

  function buildTopbar(myAvatar) {
    var bar = document.querySelector('.mobile-topbar');
    if (!bar) return;
    bar.innerHTML =
      '<a class="gm-tb" href="create.html" aria-label="Create post"><i class="fas fa-plus"></i></a>' +
      '<div class="gm-brand"><img src="images/Gylogo.png" alt="" onerror="this.style.display=\'none\'">' +
      '<span>Gym<span class="logo-accent">ingle</span></span></div>' +
      '<a class="gm-tb" href="notifications.html" aria-label="Tingles"><i class="far fa-heart"></i><span class="gm-dot" id="gmHeartDot"></span></a>';
  }

  function buildBottom(myAvatar) {
    var nav = document.getElementById('bottomNav') || document.querySelector('.bottom-nav');
    if (!nav) return;
    nav.innerHTML =
      '<a href="dashboard.html" class="active" data-page="feed" aria-label="Home"><i class="fas fa-house"></i></a>' +
      '<a href="mingle.html" data-page="mingle" aria-label="Mingle"><i class="fas fa-heart"></i></a>' +
      '<a href="messages.html" data-page="messages" aria-label="Messages"><i class="far fa-paper-plane"></i></a>' +
      '<a href="search.html" data-page="search" aria-label="Search"><i class="fas fa-magnifying-glass"></i></a>' +
      '<a href="profile.html" data-page="profile" aria-label="Profile"><img class="nav-profile" src="' + esc(myAvatar) + '" alt="Profile"></a>';
  }

  function ensureStories() {
    var feed = document.getElementById('feedContainer');
    if (!feed || document.getElementById('gmStories')) return;
    var box = document.createElement('div');
    box.id = 'gmStories';
    feed.parentNode.insertBefore(box, feed);
  }

  async function loadStories(myAvatar) {
    var box = document.getElementById('gmStories');
    if (!box || !window.GymStories) return;
    window.GymStories.render(box, myAvatar);
  }
  window.addEventListener('gm-stories-changed', function () { loadStories(window.__gmMyAvatar || ''); });

  async function refreshHeartDot() {
    var dot = document.getElementById('gmHeartDot');
    if (!dot || !sb || !me) return;
    try {
      var r = await sb.from('notifications').select('id', { count: 'exact', head: true })
        .eq('user_id', me.id).eq('is_read', false);
      dot.classList.toggle('on', (r.count || 0) > 0);
    } catch (e) { /* ignore */ }
  }

  async function start() {
    sb = GymingleConfig.getClient();
    if (!sb) return;
    var s = await sb.auth.getSession();
    me = s.data.session && s.data.session.user;
    if (!me) return;
    var pr = await sb.from('profiles').select('avatar_url, username').eq('id', me.id).maybeSingle();
    var myAvatar = (pr.data && pr.data.avatar_url) || avatar((pr.data && pr.data.username) || 'You');
    window.__gmMyAvatar = myAvatar;
    buildTopbar(myAvatar);
    buildBottom(myAvatar);
    ensureStories();
    loadStories(myAvatar);
    refreshHeartDot();
    sb.channel('home-heart-' + me.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + me.id }, refreshHeartDot)
      .subscribe();
  }

  start().catch(function (e) { console.error('home-mobile failed:', e); });
})();