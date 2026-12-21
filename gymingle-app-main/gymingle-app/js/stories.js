/* =============================================
   GYMINGLE — stories.js
   Real stories (visible 24 hours):
   - Add a photo or video to your story (Home, phone)
   - Story row: your story and people you follow / public users, with seen and unseen rings
   - Full-screen viewer: progress bars, tap right / left, 5 s per photo
   - Each view is recorded. Owner sees who viewed (Viewers)
   - Replies go to the owner's inbox as a message
   Loaded by auth-guard.js; the Home row is drawn by js/home-mobile.js.
   ============================================= */
(function () {
  'use strict';
  if (window.GymStories) return;

  var sb = null, me = null, inited = false;
  var cache = { mine: null, others: [] };
  var ov = null, cur = null, idx = 0, timer = null, elapsed = 0, paused = false, lastTick = 0;
  var MAX_BYTES = 50 * 1024 * 1024;
  var DUR = 5000;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function toast(m, t) { try { showToast(m, t === 'error' ? 'error' : 'success'); } catch (e) { console.log(m); } }
  function avatarFallback(name) {
    var l = (String(name || 'G').trim().charAt(0) || 'G').toUpperCase().replace(/[&<>"']/g, 'G');
    return 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#F6B16E"/><text x="32" y="42" font-family="Arial,sans-serif" font-size="28" font-weight="700" text-anchor="middle" fill="#262626">' + l + '</text></svg>');
  }
  function ago(ts) {
    var s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
    if (s < 60) return 'just now';
    var m = Math.floor(s / 60); if (m < 60) return m + 'm ago';
    return Math.floor(m / 60) + 'h ago';
  }

  async function ensure() {
    if (inited) return true;
    sb = GymingleConfig.getClient();
    if (!sb) return false;
    var s = await sb.auth.getSession();
    me = s.data.session && s.data.session.user;
    inited = !!me;
    return inited;
  }

  // Load active stories, group them by person, and mark which ones I have seen
  async function loadGroups() {
    if (!(await ensure())) return;
    var since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    var r = await sb.from('stories').select('id, user_id, media_url, media_type, created_at')
      .gte('created_at', since).order('created_at', { ascending: true }).limit(400);
    var rows = r.data || [];
    var ids = Array.from(new Set(rows.map(function (x) { return x.id; })));
    var uids = Array.from(new Set(rows.map(function (x) { return x.user_id; })));

    var seen = {};
    if (ids.length) {
      var v = await sb.from('story_views').select('story_id').eq('viewer_id', me.id).in('story_id', ids);
      (v.data || []).forEach(function (x) { seen[x.story_id] = true; });
    }
    var prof = {};
    if (uids.length) {
      var p = await sb.from('profiles').select('id, username, full_name, avatar_url').in('id', uids);
      (p.data || []).forEach(function (x) { prof[x.id] = x; });
    }

    var byUser = {};
    rows.forEach(function (s) {
      if (!byUser[s.user_id]) byUser[s.user_id] = [];
      byUser[s.user_id].push(s);
    });
    var groups = Object.keys(byUser).map(function (uid) {
      var list = byUser[uid];
      var pr = prof[uid] || {};
      var allSeen = list.every(function (s) { return seen[s.id]; });
      return {
        userId: uid,
        name: pr.username || pr.full_name || 'user',
        avatar: pr.avatar_url || avatarFallback(pr.username || 'user'),
        stories: list,
        seenAll: allSeen,
        latest: list[list.length - 1].created_at
      };
    });
    cache.mine = groups.find(function (g) { return g.userId === me.id; }) || null;
    cache.others = groups.filter(function (g) { return g.userId !== me.id; })
      .sort(function (a, b) { return (a.seenAll - b.seenAll) || (new Date(b.latest) - new Date(a.latest)); });
    return cache;
  }

  /* ---------- the row on Home ---------- */
  async function render(box, myAvatar) {
    if (!box) return;
    await loadGroups();
    var html = '';
    var mine = cache.mine;
    html += '<div class="gm-story" role="button" tabindex="0" data-act="' + (mine ? 'mine' : 'add') + '">' +
      '<div class="gm-ring ' + (mine ? '' : 'plain') + '" style="position:relative;">' +
        '<img src="' + esc(myAvatar || avatarFallback('You')) + '" alt="Your story">' +
        '<span class="gm-plus" data-act="add" title="Add to your story"><i class="fas fa-plus"></i></span>' +
      '</div>' +
      '<span class="gm-name">Your story</span></div>';
    cache.others.forEach(function (g) {
      html += '<div class="gm-story" role="button" tabindex="0" data-user="' + esc(g.userId) + '">' +
        '<div class="gm-ring ' + (g.seenAll ? 'plain' : '') + '"><img src="' + esc(g.avatar) + '" alt="' + esc(g.name) + '"></div>' +
        '<span class="gm-name">' + esc(g.name) + '</span></div>';
    });
    box.innerHTML = html;
    box.querySelectorAll('.gm-story').forEach(function (el) {
      el.addEventListener('click', function (e) {
        var plus = e.target.closest('[data-act="add"]');
        if (plus) { e.stopPropagation(); pickAndAdd(); return; }
        var act = el.getAttribute('data-act');
        if (act === 'mine' && cache.mine) { openGroup(cache.mine); return; }
        if (act === 'add') { pickAndAdd(); return; }
        var uid = el.getAttribute('data-user');
        var g = cache.others.find(function (x) { return x.userId === uid; });
        if (g) openGroup(g);
      });
    });
  }

  /* ---------- add a story ---------- */
  function pickAndAdd() {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*,video/*';
    input.onchange = function () {
      var f = input.files && input.files[0];
      if (f) uploadStory(f);
    };
    input.click();
  }

  async function uploadStory(file) {
    if (!(await ensure())) return;
    var isVideo = /^video\//.test(file.type), isImage = /^image\//.test(file.type);
    if (!isVideo && !isImage) { toast('Please choose a photo or video.', 'error'); return; }
    if (file.size > MAX_BYTES) { toast('File is too large (max 50 MB).', 'error'); return; }
    toast('Sharing your story...');
    var ext = (file.name.split('.').pop() || (isVideo ? 'mp4' : 'jpg')).toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    var path = me.id + '/stories/' + Date.now() + '-' + Math.random().toString(36).slice(2, 7) + '.' + ext;
    try {
      var up = await sb.storage.from('posts').upload(path, file, { contentType: file.type, cacheControl: '3600' });
      if (up.error) throw up.error;
      var url = sb.storage.from('posts').getPublicUrl(path).data.publicUrl;
      var ins = await sb.from('stories').insert({ user_id: me.id, media_url: url, media_type: isVideo ? 'video' : 'image' });
      if (ins.error) throw ins.error;
      toast('Your story is up for 24 hours');
      window.dispatchEvent(new Event('gm-stories-changed'));
    } catch (e) {
      console.error('story upload failed', e);
      toast('Could not share the story. Try again.', 'error');
    }
  }

  /* ---------- viewer ---------- */
  function css() {
    if (document.getElementById('gsStyle')) return;
    var st = document.createElement('style');
    st.id = 'gsStyle';
    st.textContent = [
      '#gsOv{position:fixed;inset:0;background:#000;z-index:5000;display:none;flex-direction:column;color:#fff;font-family:Inter,system-ui,sans-serif;}',
      '#gsOv.on{display:flex;}',
      '#gsBars{position:absolute;top:10px;left:10px;right:10px;display:flex;gap:4px;z-index:6;}',
      '#gsBars div{flex:1;height:3px;border-radius:3px;background:rgba(255,255,255,.3);overflow:hidden;}',
      '#gsBars div i{display:block;height:100%;width:0;background:#fff;}',
      '#gsTop{position:absolute;top:22px;left:12px;right:12px;display:flex;align-items:center;gap:10px;z-index:6;}',
      '#gsTop img{width:34px;height:34px;border-radius:50%;object-fit:cover;}',
      '#gsTop .n{font-weight:700;font-size:.92rem;}',
      '#gsTop .t{font-size:.72rem;opacity:.75;}',
      '#gsTop .x{margin-left:auto;background:none;border:none;color:#fff;font-size:1.3rem;width:40px;height:40px;cursor:pointer;}',
      '#gsMedia{flex:1;display:flex;align-items:center;justify-content:center;min-height:0;}',
      '#gsMedia img,#gsMedia video{max-width:100%;max-height:100%;object-fit:contain;}',
      '#gsZoneL,#gsZoneR{position:absolute;top:70px;bottom:110px;width:40%;z-index:4;}',
      '#gsZoneL{left:0;} #gsZoneR{right:0;}',
      '#gsFoot{padding:10px 12px calc(12px + env(safe-area-inset-bottom,0px));display:flex;gap:8px;align-items:center;z-index:6;background:linear-gradient(transparent,rgba(0,0,0,.6));}',
      '#gsFoot input{flex:1;height:42px;border-radius:21px;border:1px solid rgba(255,255,255,.4);background:rgba(0,0,0,.35);color:#fff;padding:0 16px;font:inherit;outline:none;}',
      '#gsFoot input::placeholder{color:rgba(255,255,255,.7);}',
      '#gsFoot button{height:42px;border-radius:21px;border:none;background:#fff;color:#111;font-weight:700;padding:0 16px;cursor:pointer;}',
      '#gsFoot .vw{background:rgba(255,255,255,.18);color:#fff;}',
      '#gsViews{position:absolute;left:0;right:0;bottom:0;max-height:60%;background:#1a1a1a;border-radius:16px 16px 0 0;padding:14px 16px 20px;overflow:auto;z-index:8;display:none;}',
      '#gsViews.on{display:block;}',
      '#gsViews .r{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid #2a2a2a;}',
      '#gsViews .r img{width:34px;height:34px;border-radius:50%;object-fit:cover;}',
      '#gsViews h4{margin-bottom:8px;font-size:.95rem;}'
    ].join('');
    document.head.appendChild(st);
  }

  function ensureOv() {
    if (ov) return ov;
    css();
    ov = document.createElement('div');
    ov.id = 'gsOv';
    ov.innerHTML =
      '<div id="gsBars"></div>' +
      '<div id="gsTop"><img id="gsAv" alt=""><div><div class="n" id="gsName"></div><div class="t" id="gsTime"></div></div>' +
        '<button class="x" id="gsClose" aria-label="Close story">&times;</button></div>' +
      '<div id="gsMedia"></div>' +
      '<div id="gsZoneL"></div><div id="gsZoneR"></div>' +
      '<div id="gsViews"></div>' +
      '<div id="gsFoot"></div>';
    document.body.appendChild(ov);
    ov.querySelector('#gsClose').addEventListener('click', closeViewer);
    ov.querySelector('#gsZoneL').addEventListener('click', function () { step(-1); });
    ov.querySelector('#gsZoneR').addEventListener('click', function () { step(1); });
    document.addEventListener('keydown', function (e) {
      if (!ov.classList.contains('on')) return;
      if (e.key === 'Escape') closeViewer();
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    });
    return ov;
  }

  function openGroup(g) {
    cur = g;
    idx = 0;
    ensureOv().classList.add('on');
    show();
  }

  function closeViewer() {
    if (!ov) return;
    clearTimeout(timer);
    var v = ov.querySelector('video');
    if (v) v.pause();
    ov.classList.remove('on');
    ov.querySelector('#gsViews').classList.remove('on');
    cur = null;
    window.dispatchEvent(new Event('gm-stories-changed'));
  }

  function step(d) {
    if (!cur) return;
    idx += d;
    if (idx < 0) idx = 0;
    if (idx >= cur.stories.length) { closeViewer(); return; }
    show();
  }

  function setBars() {
    var bars = ov.querySelector('#gsBars');
    bars.innerHTML = cur.stories.map(function (s, i) {
      var w = i < idx ? 100 : 0;
      return '<div><i style="width:' + w + '%"></i></div>';
    }).join('');
  }

  async function markSeen(story) {
    if (!story || story.user_id === me.id) return;
    try { await sb.from('story_views').insert({ story_id: story.id, viewer_id: me.id }); } catch (e) { /* already viewed */ }
  }

  function show() {
    var s = cur.stories[idx];
    if (!s) return;
    clearTimeout(timer);
    elapsed = 0;
    paused = false;
    ov.querySelector('#gsAv').src = cur.avatar;
    ov.querySelector('#gsName').textContent = cur.name;
    ov.querySelector('#gsTime').textContent = ago(new Date(s.created_at).getTime());
    ov.querySelector('#gsViews').classList.remove('on');
    setBars();
    var media = ov.querySelector('#gsMedia');
    media.innerHTML = s.media_type === 'video'
      ? '<video src="' + esc(s.media_url) + '" autoplay playsinline></video>'
      : '<img src="' + esc(s.media_url) + '" alt="Story">';
    var v = media.querySelector('video');
    if (v) {
      v.addEventListener('ended', function () { step(1); });
    } else {
      lastTick = Date.now();
      timer = setInterval(tick, 50);
    }
    markSeen(s);
    renderFoot(s);
  }

  function tick() {
    if (paused) { lastTick = Date.now(); return; }
    var now = Date.now();
    elapsed += now - lastTick;
    lastTick = now;
    var bar = ov.querySelector('#gsBars > div:nth-child(' + (idx + 1) + ') i');
    if (bar) bar.style.width = Math.min(100, elapsed / DUR * 100) + '%';
    if (elapsed >= DUR) { clearInterval(timer); step(1); }
  }

  async function renderFoot(s) {
    var foot = ov.querySelector('#gsFoot');
    if (cur.userId === me.id) {
      var r = await sb.from('story_views').select('viewer_id', { count: 'exact', head: true }).eq('story_id', s.id);
      foot.innerHTML = '<button class="vw" id="gsViewBtn" type="button"><i class="far fa-eye"></i> ' + (r.count || 0) + ' viewers</button>';
      foot.querySelector('#gsViewBtn').addEventListener('click', function () { showViewers(s); });
      return;
    }
    foot.innerHTML = '<input id="gsReply" type="text" maxlength="300" placeholder="Reply to ' + esc(cur.name) + '...">' +
      '<button type="button" id="gsSend">Send</button>';
    var input = foot.querySelector('#gsReply');
    input.addEventListener('focus', function () { paused = true; });
    input.addEventListener('blur', function () { paused = false; lastTick = Date.now(); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') sendReply(s); });
    foot.querySelector('#gsSend').addEventListener('click', function () { sendReply(s); });
  }

  async function showViewers(s) {
    var box = ov.querySelector('#gsViews');
    box.innerHTML = '<h4>Viewers</h4><div>Loading...</div>';
    box.classList.add('on');
    paused = true;
    var v = await sb.from('story_views').select('viewer_id, created_at').eq('story_id', s.id).order('created_at', { ascending: false });
    var rows = v.data || [];
    var ids = rows.map(function (x) { return x.viewer_id; });
    var prof = {};
    if (ids.length) {
      var p = await sb.from('profiles').select('id, username, full_name, avatar_url').in('id', ids);
      (p.data || []).forEach(function (x) { prof[x.id] = x; });
    }
    if (!rows.length) { box.innerHTML = '<h4>Viewers</h4><div style="opacity:.7">No one has viewed this yet.</div>'; return; }
    box.innerHTML = '<h4>' + rows.length + ' viewer' + (rows.length === 1 ? '' : 's') + '</h4>' + rows.map(function (x) {
      var pr = prof[x.viewer_id] || {};
      var n = pr.username || pr.full_name || 'user';
      return '<div class="r"><img src="' + esc(pr.avatar_url || avatarFallback(n)) + '" alt=""><div style="flex:1;"><div>' + esc(n) +
        '</div><div style="font-size:.72rem;opacity:.6;">' + ago(new Date(x.created_at).getTime()) + '</div></div></div>';
    }).join('');
  }

  // Reply goes to the owner's inbox as a normal message (they get the notification too)
  async function sendReply(s) {
    var input = ov.querySelector('#gsReply');
    var text = input ? input.value.trim() : '';
    if (!text) return;
    input.value = '';
    var r = await sb.from('messages').insert({
      sender_id: me.id, receiver_id: cur.userId,
      content: '📸 Replied to your story: ' + text
    });
    if (r.error) { toast('Could not send. Try again.', 'error'); return; }
    toast('Reply sent to ' + cur.name);
    paused = false;
    lastTick = Date.now();
  }

  window.GymStories = { render: render, loadGroups: loadGroups, openGroup: openGroup };
})();