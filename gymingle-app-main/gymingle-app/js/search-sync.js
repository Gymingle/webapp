/* =============================================
   GYMINGLE — search-sync.js  (Step 8: Search)
   - Users: naam / username se (profiles table)
   - Hashtags: posts ke content se, asli count ke saath
   - Locations: posts ki location se
   - Follow / Following button (asli)
   - Recent searches (browser mein save), Trending hashtags (asli)
   - ?q=... se search.html khulne par seedha search
   ============================================= */
(function () {
  'use strict';

  var sb = null, user = null, reqId = 0;
  var RK = 'gymingle_recent_searches';

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  function toast(msg, type) {
    try { showToast(msg, type === 'error' ? 'error' : 'success'); } catch (e) { console.log(msg); }
  }
  async function getSb() {
    var existing = GymingleConfig.getClient();
    if (existing) return existing;
    await GymingleConfig.loadSupabase();
    return GymingleConfig.initSupabase();
  }
  function avatarFallback(name) {
    var letter = (String(name || 'G').trim().charAt(0) || 'G').toUpperCase().replace(/[&<>"']/g, 'G');
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#F6B16E"/>' +
      '<text x="32" y="42" font-family="Arial,sans-serif" font-size="28" font-weight="700" text-anchor="middle" fill="#262626">' +
      letter + '</text></svg>');
  }
  function clean(q) { return String(q || '').replace(/[%\\,()"*]/g, ' ').trim(); }
  function msg(icon, title, text) {
    return '<div class="empty-state"><i class="fas fa-' + icon + '"></i><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p></div>';
  }
  function currentTab() {
    var a = document.querySelector('#searchTabs button.active');
    return a ? a.dataset.tab : 'all';
  }
  function setTab(name) {
    document.querySelectorAll('#searchTabs button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === name);
    });
  }
  function hashtagsOf(text) {
    return String(text || '').match(/#[A-Za-z0-9_]+/g) || [];
  }

  /* ---------- recent searches (localStorage) ---------- */
  function getRecent() {
    try { var a = JSON.parse(localStorage.getItem(RK)); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function setRecent(a) { try { localStorage.setItem(RK, JSON.stringify(a)); } catch (e) { /* ignore */ } }
  function addRecent(q) {
    q = String(q || '').trim();
    if (!q) return;
    var a = getRecent().filter(function (x) { return x !== q; });
    a.unshift(q);
    setRecent(a.slice(0, 10));
    renderRecent();
  }
  function bindTags(container) {
    container.querySelectorAll('.suggestion-tag').forEach(function (t) {
      t.addEventListener('click', function () { runQuery(this.dataset.query); });
    });
  }
  function renderRecent() {
    var box = $('recentTags');
    if (!box) return;
    var a = getRecent();
    if (!a.length) {
      box.innerHTML = '<span style="color:var(--text-muted);font-size:0.9rem;">No recent searches</span>';
      return;
    }
    box.innerHTML = a.map(function (q) {
      return '<span class="suggestion-tag" data-query="' + esc(q) + '">' + esc(q) + '</span>';
    }).join('');
    bindTags(box);
  }
  function runQuery(q) {
    var input = $('searchInput');
    input.value = q;
    $('clearBtn').classList.add('visible');
    addRecent(q);
    doSearch(q, currentTab());
    input.focus();
  }

  /* ---------- trending hashtags (asli) ---------- */
  async function loadTrending() {
    var sections = document.querySelectorAll('#recentSearches .search-suggestions');
    var sec = sections[1];
    if (!sec) return;
    try {
      var r = await sb.from('posts').select('content').order('created_at', { ascending: false }).limit(200);
      if (r.error) throw r.error;
      var counts = {}, label = {};
      (r.data || []).forEach(function (p) {
        var seen = {};
        hashtagsOf(p.content).forEach(function (t) {
          var k = t.toLowerCase();
          if (seen[k]) return;
          seen[k] = true;
          counts[k] = (counts[k] || 0) + 1;
          label[k] = t;
        });
      });
      var top = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 8);
      var box = sec.querySelector('div:last-child');
      if (!top.length || !box) { sec.style.display = 'none'; return; }
      sec.style.display = '';
      box.innerHTML = top.map(function (k) {
        return '<span class="suggestion-tag" data-query="' + esc(label[k]) + '">' + esc(label[k]) + '</span>';
      }).join('');
      bindTags(box);
    } catch (e) { console.warn('trending failed', e); }
  }

  /* ---------- search queries ---------- */
  async function searchUsers(q) {
    var r = await sb.from('profiles').select('id, username, full_name, avatar_url')
      .or('username.ilike.%' + q + '%,full_name.ilike.%' + q + '%').limit(20);
    if (r.error) throw r.error;
    var rows = r.data || [];
    var lq = q.toLowerCase();
    rows.sort(function (a, b) {
      var as = String(a.username || '').toLowerCase().indexOf(lq) === 0 ? 0 : 1;
      var bs = String(b.username || '').toLowerCase().indexOf(lq) === 0 ? 0 : 1;
      return as - bs;
    });
    var following = {};
    var ids = rows.map(function (x) { return x.id; }).filter(function (id) { return id !== user.id; });
    if (ids.length) {
      var f = await sb.from('follows').select('following_id').eq('follower_id', user.id).in('following_id', ids);
      (f.data || []).forEach(function (x) { following[x.following_id] = true; });
    }
    return { rows: rows, following: following };
  }

  async function searchTags(needle) {
    var r = await sb.from('posts').select('id, user_id, content, image_url, media, location')
      .ilike('content', '%#%' + needle + '%').order('created_at', { ascending: false }).limit(300);
    if (r.error) throw r.error;
    var ln = needle.toLowerCase();
    var counts = {}, label = {}, rows = r.data || [];
    rows.forEach(function (p) {
      var seen = {};
      hashtagsOf(p.content).forEach(function (t) {
        var k = t.slice(1).toLowerCase();
        if (k.indexOf(ln) === -1 || seen[k]) return;
        seen[k] = true;
        counts[k] = (counts[k] || 0) + 1;
        label[k] = t.slice(1);
      });
    });
    var list = Object.keys(counts).map(function (k) { return { name: label[k], key: k, count: counts[k] }; })
      .sort(function (a, b) {
        var as = a.key.indexOf(ln) === 0 ? 0 : 1, bs = b.key.indexOf(ln) === 0 ? 0 : 1;
        return as - bs || b.count - a.count;
      }).slice(0, 15);
    // posts grid: exact match pehle, warna jo shuru hota hai us se
    function has(p, exact) {
      return hashtagsOf(p.content).some(function (t) {
        var k = t.slice(1).toLowerCase();
        return exact ? k === ln : k.indexOf(ln) === 0;
      });
    }
    var posts = rows.filter(function (p) { return has(p, true); });
    if (!posts.length) posts = rows.filter(function (p) { return has(p, false); });
    return { tags: list, posts: posts };
  }

  async function searchLocs(q) {
    var r = await sb.from('posts').select('id, user_id, content, image_url, media, location')
      .ilike('location', '%' + q + '%').order('created_at', { ascending: false }).limit(300);
    if (r.error) throw r.error;
    var rows = r.data || [], counts = {};
    rows.forEach(function (p) {
      var n = String(p.location || '').trim();
      if (n) counts[n] = (counts[n] || 0) + 1;
    });
    var list = Object.keys(counts).map(function (n) { return { name: n, count: counts[n] }; })
      .sort(function (a, b) { return b.count - a.count; }).slice(0, 15);
    return { locs: list, posts: rows };
  }

  /* ---------- render ---------- */
  function userHtml(u, following) {
    var handle = u.username || 'gymingle_user';
    var name = u.full_name || handle;
    var mine = u.id === user.id;
    return '<div class="result-item" onclick="viewProfile(\'' + esc(u.id) + '\')">' +
      '<img class="result-avatar" src="' + esc(u.avatar_url || avatarFallback(name)) + '" alt="' + esc(handle) + '">' +
      '<div class="result-info"><span class="result-name">' + esc(name) + '</span>' +
      '<span class="result-handle">@' + esc(handle) + '</span></div>' +
      (mine ? '<span class="result-badge">You</span>' :
        '<button class="result-action" data-id="' + esc(u.id) + '" data-f="' + (following ? '1' : '0') +
        '" onclick="event.stopPropagation(); ssFollow(this)">' + (following ? 'Following' : 'Follow') + '</button>') +
      '</div>';
  }
  function tagHtml(t) {
    return '<div class="result-item hashtag-result" onclick="searchHashtag(\'' + esc(t.name) + '\')">' +
      '<div class="result-icon"><i class="fas fa-hashtag"></i></div>' +
      '<div class="result-info"><span class="result-name">#' + esc(t.name) + '</span>' +
      '<span class="result-post-count">' + t.count + (t.count === 1 ? ' post' : ' posts') + '</span></div></div>';
  }
  function locHtml(l) {
    return '<div class="result-item location-result" data-loc="' + esc(l.name) + '" onclick="searchLocation(this.dataset.loc)">' +
      '<div class="result-icon"><i class="fas fa-map-pin"></i></div>' +
      '<div class="result-info"><span class="result-name">' + esc(l.name) + '</span>' +
      '<span class="result-post-count">' + l.count + (l.count === 1 ? ' post' : ' posts') + '</span></div>' +
      '<span class="result-badge">Location</span></div>';
  }
  function postsHtml(posts) {
    if (!posts.length) return '';
    var cells = posts.slice(0, 60).map(function (p) {
      var m = Array.isArray(p.media) && p.media.length ? p.media[0] : null;
      var url = p.image_url || (m && m.type !== 'video' ? m.url : '');
      var href = p.user_id === user.id ? 'profile.html' : 'profile.html?id=' + encodeURIComponent(p.user_id);
      var inner = url
        ? '<img src="' + esc(url) + '" alt="Post" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block;">'
        : '<div style="padding:8px;font-size:.8rem;text-align:center;overflow:hidden;">' + esc(String(p.content || '').slice(0, 80)) + '</div>';
      return '<a href="' + href + '" style="display:flex;align-items:center;justify-content:center;aspect-ratio:1/1;' +
        'overflow:hidden;border-radius:6px;background:var(--bg-input);color:var(--text-primary);text-decoration:none;">' + inner + '</a>';
    }).join('');
    return '<div class="suggestion-header" style="padding:16px 4px 8px;"><h4 style="font-size:.9rem;font-weight:600;color:var(--text-secondary);">Posts</h4></div>' +
      '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">' + cells + '</div>';
  }

  async function doSearch(query, tabName) {
    var box = $('resultsContainer'), recent = $('recentSearches');
    var raw = String(query || '').trim();
    if (!raw) { recent.style.display = 'block'; box.innerHTML = ''; return; }
    recent.style.display = 'none';
    if (!sb || !user) { box.innerHTML = msg('search', 'Loading...', 'Please wait a moment.'); return; }

    tabName = tabName || 'all';
    var isTag = raw.charAt(0) === '#', isUser = raw.charAt(0) === '@';
    var q = clean(raw.replace(/^[#@]/, ''));
    if (!q) { box.innerHTML = ''; return; }

    var wantUsers = (tabName === 'all' || tabName === 'users') && !isTag;
    var wantTags = (tabName === 'all' || tabName === 'hashtags') && !isUser;
    var wantLocs = (tabName === 'all' || tabName === 'locations') && !isTag && !isUser;

    var my = ++reqId;
    box.innerHTML = msg('search', 'Searching...', '');
    var users = null, tags = null, locs = null;
    try {
      var jobs = [];
      if (wantUsers) jobs.push(searchUsers(q).then(function (r) { users = r; }));
      if (wantTags) jobs.push(searchTags(q).then(function (r) { tags = r; }));
      if (wantLocs) jobs.push(searchLocs(q).then(function (r) { locs = r; }));
      await Promise.all(jobs);
    } catch (e) {
      if (my !== reqId) return;
      console.error('search error:', (e && e.code) || '', (e && e.message) || e);
      box.innerHTML = msg('exclamation-circle', 'Search failed', 'Please try again.');
      return;
    }
    if (my !== reqId) return;

    var html = '';
    if (users) html += users.rows.map(function (u) { return userHtml(u, users.following[u.id]); }).join('');
    if (tags) html += tags.tags.map(tagHtml).join('');
    if (locs) html += locs.locs.map(locHtml).join('');

    var grid = '';
    if (isTag && tags) grid = postsHtml(tags.posts);
    else if (tabName === 'locations' && locs) grid = postsHtml(locs.posts);

    box.innerHTML = (html || grid)
      ? html + grid
      : msg('search', 'No results found', 'Try searching for different keywords or hashtags.');
  }

  /* ---------- follow ---------- */
  window.ssFollow = async function (btn) {
    var id = btn.dataset.id;
    var isF = btn.dataset.f === '1';
    btn.disabled = true;
    try {
      var r = isF
        ? await sb.from('follows').delete().eq('follower_id', user.id).eq('following_id', id)
        : await sb.from('follows').insert({ follower_id: user.id, following_id: id });
      if (r.error && r.error.code !== '23505') throw r.error;
      btn.dataset.f = isF ? '0' : '1';
      btn.textContent = isF ? 'Follow' : 'Following';
      toast(isF ? 'Unfollowed' : 'Following!');
    } catch (e) {
      console.error(e);
      toast('Could not update follow: ' + (e.message || 'try again'), 'error');
    }
    btn.disabled = false;
  };

  /* ---------- page ke purane (nakli) functions replace karo ---------- */
  window.performSearch = doSearch;
  window.viewProfile = function (id) {
    window.location.href = (user && id === user.id) ? 'profile.html' : 'profile.html?id=' + encodeURIComponent(id);
  };
  window.followUser = function () { /* ab Follow button ssFollow use karta hai */ };
  window.searchHashtag = function (name) {
    var q = '#' + name;
    setTab('hashtags');
    $('searchInput').value = q;
    $('clearBtn').classList.add('visible');
    addRecent(q);
    doSearch(q, 'hashtags');
  };
  window.searchLocation = function (name) {
    setTab('locations');
    $('searchInput').value = name;
    $('clearBtn').classList.add('visible');
    addRecent(name);
    doSearch(name, 'locations');
  };
  window.addRecentSearch = addRecent;
  window.renderRecentSearches = renderRecent;

  /* ---------- init ---------- */
  async function init() {
    if (!$('searchInput')) return;
    renderRecent();

    var clr = $('clearRecent');
    if (clr) clr.addEventListener('click', function () { setRecent([]); renderRecent(); });
    $('searchInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && this.value.trim()) addRecent(this.value.trim());
    });

    /* typing: live search (debounced), clear button, and tabs */
    var inp = $('searchInput'), clr2 = $('clearBtn'), timer = null;
    inp.addEventListener('input', function () {
      clr2.classList.toggle('visible', this.value.length > 0);
      clearTimeout(timer);
      var v = this.value;
      timer = setTimeout(function () { doSearch(v, currentTab()); }, 250);
    });
    clr2.addEventListener('click', function () {
      inp.value = '';
      clr2.classList.remove('visible');
      doSearch('', currentTab());
      inp.focus();
    });
    document.querySelectorAll('#searchTabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        setTab(this.dataset.tab);
        if (inp.value.trim()) doSearch(inp.value, this.dataset.tab);
      });
    });

    try {
      sb = await getSb();
      var s = await sb.auth.getSession();
      if (!s.data.session) return; // auth-guard redirect kar dega
      user = s.data.session.user;
      loadTrending();

      var q = new URLSearchParams(window.location.search).get('q');
      if (q) {
        if (q.charAt(0) === '#') setTab('hashtags');
        runQuery(q);
      } else if ($('searchInput').value.trim()) {
        doSearch($('searchInput').value, currentTab());
      }
    } catch (e) { console.error('search-sync error:', e); }
  }
  init();
})();