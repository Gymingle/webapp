/* =============================================
   GYMINGLE — saved-sync.js  (Step 7: Saved Posts)
   - Dashboard: bookmark icon on every post (save / unsave)
   - Profile (own): "Saved" tab with the saved posts
     Each post has data-post-id, so tapping it opens the post viewer (js/post-viewer.js)
   ============================================= */
(function () {
  'use strict';

  var sb = null, user = null;
  var savedIds = {};   // post_id -> true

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

  /* ---------- dashboard: bookmark buttons ---------- */
  function paintBtn(btn, saved) {
    btn.innerHTML = '<i class="' + (saved ? 'fas' : 'far') + ' fa-bookmark"></i>';
    btn.style.color = saved ? 'var(--accent, #F6B16E)' : '';
    btn.setAttribute('aria-label', saved ? 'Unsave post' : 'Save post');
  }

  async function toggleSave(btn, postId) {
    var was = !!savedIds[postId];
    if (was) delete savedIds[postId]; else savedIds[postId] = true;
    paintBtn(btn, !was);
    try {
      var r = was
        ? await sb.from('saved_posts').delete().eq('user_id', user.id).eq('post_id', postId)
        : await sb.from('saved_posts').insert({ user_id: user.id, post_id: postId });
      if (r.error && r.error.code !== '23505') throw r.error;
      toast(was ? 'Removed from saved' : 'Saved!');
    } catch (e) {
      console.error('save failed', e);
      if (was) savedIds[postId] = true; else delete savedIds[postId];
      paintBtn(btn, was);
      toast('Could not update saved post', 'error');
    }
  }

  function decorateCards() {
    document.querySelectorAll('#feedContainer .post-card').forEach(function (card) {
      if (card.querySelector('.bookmark-btn')) return;
      var actions = card.querySelector('.post-actions');
      var postId = card.getAttribute('data-postid');
      if (!actions || !postId) return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'share-btn bookmark-btn';
      btn.style.marginLeft = 'auto';
      paintBtn(btn, !!savedIds[postId]);
      btn.addEventListener('click', function () { toggleSave(btn, postId); });
      actions.appendChild(btn);
    });
  }

  function initDashboard() {
    var feed = $('feedContainer');
    if (!feed) return;
    decorateCards();
    new MutationObserver(decorateCards).observe(feed, { childList: true });
  }

  /* ---------- profile: Saved tab ---------- */
  async function renderSaved(box) {
    box.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--text-secondary);">Loading...</div>';
    try {
      var s = await sb.from('saved_posts').select('post_id, created_at')
        .eq('user_id', user.id).order('created_at', { ascending: false }).limit(60);
      if (s.error) throw s.error;
      var order = (s.data || []).map(function (r) { return r.post_id; });
      if (!order.length) {
        box.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px 20px;color:var(--text-secondary);">' +
          '<i class="far fa-bookmark" style="font-size:2.5rem;display:block;margin-bottom:12px;"></i>' +
          '<p>No saved posts yet. Tap the bookmark on a post to save it.</p></div>';
        return;
      }
      var p = await sb.from('posts').select('id, content, image_url, media').in('id', order);
      if (p.error) throw p.error;
      var map = {};
      (p.data || []).forEach(function (x) { map[x.id] = x; });
      box.innerHTML = order.filter(function (id) { return map[id]; }).map(function (id) {
        var x = map[id];
        var thumb = x.image_url || (Array.isArray(x.media) && x.media[0] && x.media[0].url) || '';
        var isVideo = !x.image_url && Array.isArray(x.media) && x.media[0] && x.media[0].type === 'video';
        if (thumb && !isVideo) {
          return '<div class="post-thumb-container" data-post-id="' + esc(id) + '" style="cursor:pointer;">' +
            '<img class="post-thumb" src="' + esc(thumb) + '" alt="Saved post" loading="lazy"></div>';
        }
        if (isVideo) {
          return '<div class="post-thumb-container" data-post-id="' + esc(id) + '" style="cursor:pointer;">' +
            '<video class="post-thumb" src="' + esc(thumb) + '#t=0.1" muted playsinline preload="metadata"></video></div>';
        }
        return '<div class="post-thumb-container" data-post-id="' + esc(id) + '" style="cursor:pointer;display:flex;align-items:center;justify-content:center;padding:8px;font-size:.8rem;text-align:center;overflow:hidden;">' +
          esc(String(x.content || '').slice(0, 80)) + '</div>';
      }).join('');
    } catch (e) {
      console.error('saved load failed', e);
      box.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--text-secondary);">Could not load saved posts.</div>';
    }
  }

  function initProfile() {
    if (!$('profileUsername')) return;
    var btn = $('savedTabBtn');

    // Saved posts are private: hide the Saved tab on other users' profiles
    if (new URLSearchParams(window.location.search).get('id')) {
      if (btn) btn.style.display = 'none';
      return;
    }

    var container = $('savedContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'savedContainer';
      container.style.display = 'none';
      var main = $('mainContent') || document.body;
      main.appendChild(container);
    }
    var grid = $('savedGrid');
    if (!grid) {
      grid = document.createElement('div');
      grid.id = 'savedGrid';
      grid.className = 'post-grid';
      container.appendChild(grid);
    }

    window.loadSavedPosts = function () { renderSaved(grid); };
  }

  /* ---------- init ---------- */
  async function init() {
    if (!$('feedContainer') && !$('profileUsername')) return;
    try {
      sb = await getSb();
      var s = await sb.auth.getSession();
      if (!s.data.session) return;
      user = s.data.session.user;
      var r = await sb.from('saved_posts').select('post_id').eq('user_id', user.id);
      (r.data || []).forEach(function (x) { savedIds[x.post_id] = true; });
      initDashboard();
      initProfile();
    } catch (e) { console.error('saved-sync error:', e); }
  }
  init();
})();