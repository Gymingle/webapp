/* =============================================
   GYMINGLE — post-viewer.js
   Instagram-style post view. Opens when a post is tapped on:
   - Home feed (#feedContainer)
   - Your profile and other profiles (#postGrid)
   - Saved posts (#savedGrid)
   Desktop: photo on the left, user, caption, likes and comments on the right.
   Mobile: full screen, photo on top, details below.
   Loaded by auth-guard.js on every app page.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmPostViewer) return;
  window.__gmPostViewer = true;

  var sb = null, me = null, current = null, mi = 0;

  var CSS = [
    '#pvOverlay{position:fixed;inset:0;z-index:4000;background:rgba(0,0,0,0.85);display:none;align-items:center;justify-content:center;padding:20px;font-family:Inter,system-ui,sans-serif;color:#f2f2f5;}',
    '#pvOverlay.on{display:flex;}',
    '#pvOverlay .pv-x{position:absolute;top:14px;right:18px;width:40px;height:40px;border-radius:50%;border:0;background:rgba(255,255,255,0.12);color:#fff;font-size:1.2rem;cursor:pointer;z-index:2;}',
    '#pvOverlay .pv-box{display:flex;width:min(1100px,100%);max-height:90vh;background:#111118;border-radius:14px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,0.5);}',
    '#pvOverlay .pv-media{flex:1.35;background:#000;display:flex;align-items:center;justify-content:center;position:relative;min-height:320px;}',
    '#pvOverlay .pv-media img,#pvOverlay .pv-media video{max-width:100%;max-height:90vh;object-fit:contain;display:block;}',
    '#pvOverlay .pv-nav{position:absolute;top:50%;transform:translateY(-50%);width:36px;height:36px;border-radius:50%;border:0;background:rgba(0,0,0,0.55);color:#fff;cursor:pointer;}',
    '#pvOverlay .pv-side{flex:1;min-width:300px;max-width:380px;display:flex;flex-direction:column;border-left:1px solid #222230;}',
    '#pvOverlay .pv-head{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid #222230;}',
    '#pvOverlay .pv-head img{width:38px;height:38px;border-radius:50%;object-fit:cover;}',
    '#pvOverlay .pv-name{font-weight:600;font-size:0.95rem;}',
    '#pvOverlay .pv-sub{font-size:0.78rem;color:#8d8da0;}',
    '#pvOverlay .pv-body{flex:1;overflow-y:auto;padding:14px 16px;font-size:0.92rem;}',
    '#pvOverlay .pv-cap{line-height:1.5;margin-bottom:14px;word-wrap:break-word;}',
    '#pvOverlay .pv-c{display:flex;gap:10px;margin-bottom:12px;}',
    '#pvOverlay .pv-c img{width:30px;height:30px;border-radius:50%;object-fit:cover;flex-shrink:0;}',
    '#pvOverlay .pv-c .t{line-height:1.4;word-wrap:break-word;}',
    '#pvOverlay .pv-c .m{font-size:0.75rem;color:#8d8da0;margin-top:2px;}',
    '#pvOverlay .pv-c .del{background:none;border:0;color:#f07878;cursor:pointer;font-size:0.75rem;margin-left:8px;padding:0;}',
    '#pvOverlay .pv-foot{border-top:1px solid #222230;padding:12px 16px;}',
    '#pvOverlay .pv-act{display:flex;align-items:center;gap:14px;margin-bottom:6px;}',
    '#pvOverlay .pv-act button{background:none;border:0;color:#f2f2f5;font-size:1.25rem;cursor:pointer;padding:4px;}',
    '#pvOverlay .pv-act button.liked{color:#ed4956;}',
    '#pvOverlay .pv-likes{font-weight:600;font-size:0.9rem;}',
    '#pvOverlay .pv-add{display:flex;gap:8px;margin-top:8px;}',
    '#pvOverlay .pv-add input{flex:1;height:38px;border-radius:10px;border:1px solid #2a2a36;background:#17171f;color:#f2f2f5;padding:0 12px;font:inherit;font-size:0.9rem;outline:none;}',
    '#pvOverlay .pv-add button{height:38px;padding:0 14px;border-radius:10px;border:0;background:#F6B16E;color:#1b1b1b;font-weight:600;cursor:pointer;}',
    '@media (max-width:768px){',
    '  #pvOverlay{padding:0;align-items:stretch;}',
    '  #pvOverlay .pv-box{flex-direction:column;width:100%;max-height:none;height:100%;border-radius:0;overflow-y:auto;}',
    '  #pvOverlay .pv-media{min-height:0;flex:none;}',
    '  #pvOverlay .pv-media img,#pvOverlay .pv-media video{max-height:60vh;}',
    '  #pvOverlay .pv-side{min-width:0;max-width:none;border-left:0;}',
    '  #pvOverlay .pv-body{overflow:visible;}',
    '}'
  ].join('\n');

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  function avatarFallback(name) {
    var l = (String(name || 'G').trim().charAt(0) || 'G').toUpperCase().replace(/[&<>"']/g, 'G');
    return 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#F6B16E"/><text x="32" y="42" font-family="Arial,sans-serif" font-size="28" font-weight="700" text-anchor="middle" fill="#262626">' + l + '</text></svg>');
  }
  function ago(ts) {
    var s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
    if (s < 60) return 'just now';
    var m = Math.floor(s / 60); if (m < 60) return m + 'm';
    var h = Math.floor(m / 60); if (h < 24) return h + 'h';
    var d = Math.floor(h / 24); if (d < 7) return d + 'd';
    return new Date(ts).toLocaleDateString();
  }
  async function getSb() {
    var c = GymingleConfig.getClient();
    if (c) return c;
    await GymingleConfig.loadSupabase();
    return GymingleConfig.initSupabase();
  }
  function toast(m, t) { try { showToast(m, t === 'error' ? 'error' : 'success'); } catch (e) { console.log(m); } }

  function ensureDom() {
    if (document.getElementById('pvOverlay')) return;
    var st = document.createElement('style');
    st.id = 'pvStyle';
    st.textContent = CSS;
    document.head.appendChild(st);
    var ov = document.createElement('div');
    ov.id = 'pvOverlay';
    ov.innerHTML =
      '<button class="pv-x" type="button" aria-label="Close">&times;</button>' +
      '<div class="pv-box">' +
        '<div class="pv-media" id="pvMedia"></div>' +
        '<div class="pv-side">' +
          '<div class="pv-head" id="pvHead"></div>' +
          '<div class="pv-body" id="pvBody"></div>' +
          '<div class="pv-foot">' +
            '<div class="pv-act"><button type="button" id="pvLike" aria-label="Like"><i class="fas fa-heart"></i></button>' +
            '<span class="pv-likes" id="pvLikes"></span></div>' +
            '<div class="pv-add"><input id="pvInput" type="text" placeholder="Add a comment..." maxlength="500">' +
            '<button type="button" id="pvSend">Post</button></div>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);
    ov.querySelector('.pv-x').addEventListener('click', close);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    document.addEventListener('keydown', function (e) {
      if (!ov.classList.contains('on')) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    });
    document.getElementById('pvLike').addEventListener('click', toggleLike);
    document.getElementById('pvSend').addEventListener('click', sendComment);
    document.getElementById('pvInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendComment(); });
  }

  function close() {
    var ov = document.getElementById('pvOverlay');
    if (ov) ov.classList.remove('on');
    var m = document.getElementById('pvMedia');
    if (m) m.innerHTML = '';
    current = null;
  }

  function mediaList(p) {
    var arr = Array.isArray(p.media) && p.media.length ? p.media : (p.image_url ? [{ type: 'image', url: p.image_url }] : []);
    return arr.filter(function (x) { return x && x.url; });
  }

  function renderMedia() {
    var box = document.getElementById('pvMedia');
    var list = current.media;
    if (current.post && current.post.music_url) list.music = { url: current.post.music_url, title: current.post.music_title, artist: current.post.music_artist };
    if (window.GymMedia) { window.GymMedia.render(box, list, mi); return; }
    var m = list[mi] || list[0];
    if (!m) { box.innerHTML = ''; return; }
    var html = m.type === 'video'
      ? '<video src="' + esc(m.url) + '" controls playsinline></video>'
      : '<img src="' + esc(m.url) + '" alt="Post">';
    if (list.length > 1) {
      if (mi > 0) html += '<button class="pv-nav" type="button" style="left:10px" onclick="window.__pvStep(-1)" aria-label="Previous"><i class="fas fa-chevron-left"></i></button>';
      if (mi < list.length - 1) html += '<button class="pv-nav" type="button" style="right:10px" onclick="window.__pvStep(1)" aria-label="Next"><i class="fas fa-chevron-right"></i></button>';
    }
    box.innerHTML = html;
  }

  function step(d) {
    if (window.GymMedia) return;   // the carousel handles swipes and arrows itself
    if (!current || current.media.length < 2) return;
    mi = Math.max(0, Math.min(current.media.length - 1, mi + d));
    renderMedia();
  }
  window.__pvStep = step;

  function renderSide() {
    var a = current.author;
    var name = a.username || a.full_name || 'user';
    var href = current.post.user_id === (me && me.id) ? 'profile.html' : 'profile.html?id=' + encodeURIComponent(current.post.user_id);
    document.getElementById('pvHead').innerHTML =
      '<img src="' + esc(a.avatar_url || avatarFallback(name)) + '" alt="">' +
      '<div style="min-width:0;flex:1;"><div class="pv-name"><a href="' + href + '" style="color:inherit;text-decoration:none;">' + esc(name) + '</a></div>' +
      '<div class="pv-sub">' + esc(current.post.location || '') + '</div></div>';

    var body = document.getElementById('pvBody');
    var cap = current.post.content ? '<div class="pv-cap"><b>' + esc(name) + '</b> ' + esc(current.post.content).replace(/\n/g, '<br>') + '</div>' : '';
    var when = '<div class="pv-sub" style="margin-bottom:12px;">' + ago(new Date(current.post.created_at).getTime()) + '</div>';
    var list = current.comments.map(function (c) {
      var pr = current.cpMap[c.user_id] || {};
      var n = pr.username || pr.full_name || 'user';
      var del = c.user_id === (me && me.id) ? '<button class="del" type="button" data-cid="' + c.id + '">Delete</button>' : '';
      return '<div class="pv-c"><img src="' + esc(pr.avatar_url || avatarFallback(n)) + '" alt="">' +
        '<div><div class="t"><b>' + esc(n) + '</b> ' + esc(c.content) + '</div>' +
        '<div class="m">' + ago(new Date(c.created_at).getTime()) + del + '</div></div></div>';
    }).join('');
    body.innerHTML = cap + when + (list || '<div class="pv-sub">No comments yet.</div>');
    body.querySelectorAll('button.del').forEach(function (b) {
      b.addEventListener('click', function () { deleteComment(b.getAttribute('data-cid')); });
    });

    var liked = current.likes.some(function (l) { return l.user_id === (me && me.id); });
    var likeBtn = document.getElementById('pvLike');
    likeBtn.classList.toggle('liked', liked);
    likeBtn.innerHTML = '<i class="' + (liked ? 'fas' : 'far') + ' fa-heart"></i>';
    document.getElementById('pvLikes').textContent = current.likes.length + (current.likes.length === 1 ? ' like' : ' likes');
    var hide = current.post.hide_likes && current.post.user_id !== (me && me.id);
    if (hide) document.getElementById('pvLikes').textContent = '';
    var input = document.getElementById('pvInput');
    input.disabled = !!current.post.comments_off;
    input.placeholder = current.post.comments_off ? 'Comments are turned off' : 'Add a comment...';
    document.getElementById('pvSend').disabled = !!current.post.comments_off;
  }

  async function load(postId) {
    var p = await sb.from('posts').select('id, user_id, content, image_url, media, location, created_at, comments_off, hide_likes, music_url, music_title, music_artist').eq('id', postId).maybeSingle();
    if (p.error) throw p.error;
    if (!p.data) throw new Error('This post is not available.');
    var a = await sb.from('profiles').select('username, full_name, avatar_url').eq('id', p.data.user_id).maybeSingle();
    var l = await sb.from('likes').select('user_id').eq('post_id', postId);
    var c = await sb.from('comments').select('id, content, created_at, user_id').eq('post_id', postId).order('created_at', { ascending: true }).limit(200);
    var uids = Array.from(new Set((c.data || []).map(function (x) { return x.user_id; })));
    var cpMap = {};
    if (uids.length) {
      var cp = await sb.from('profiles').select('id, username, full_name, avatar_url').in('id', uids);
      (cp.data || []).forEach(function (x) { cpMap[x.id] = x; });
    }
    return { post: p.data, author: a.data || {}, likes: l.data || [], comments: c.data || [], cpMap: cpMap, media: mediaList(p.data) };
  }

  async function open(postId) {
    if (!sb) sb = await getSb();
    var s = await sb.auth.getSession();
    me = s.data.session && s.data.session.user;
    if (!me) return;
    ensureDom();
    document.getElementById('pvOverlay').classList.add('on');
    document.getElementById('pvBody').innerHTML = '<div class="pv-sub">Loading...</div>';
    try {
      current = await load(postId);
      mi = 0;
      renderMedia();
      renderSide();
    } catch (e) {
      console.error('post view failed', e);
      document.getElementById('pvBody').innerHTML = '<div class="pv-sub">' + esc(e.message || 'Could not open this post.') + '</div>';
    }
  }

  async function toggleLike() {
    if (!current) return;
    var liked = current.likes.some(function (l) { return l.user_id === me.id; });
    var r = liked
      ? await sb.from('likes').delete().eq('post_id', current.post.id).eq('user_id', me.id)
      : await sb.from('likes').insert({ post_id: current.post.id, user_id: me.id });
    if (r.error && r.error.code !== '23505') { toast('Could not update like', 'error'); return; }
    current.likes = liked
      ? current.likes.filter(function (l) { return l.user_id !== me.id; })
      : current.likes.concat([{ user_id: me.id }]);
    renderSide();
  }

  async function sendComment() {
    if (!current || current.post.comments_off) return;
    var input = document.getElementById('pvInput');
    var text = input.value.trim();
    if (!text) return;
    var r = await sb.from('comments').insert({ post_id: current.post.id, user_id: me.id, content: text });
    if (r.error) { toast('Could not post comment', 'error'); return; }
    input.value = '';
    await refreshComments();
    toast('Comment posted!');
  }

  async function deleteComment(cid) {
    var r = await sb.from('comments').delete().eq('id', cid).eq('user_id', me.id);
    if (r.error) { toast('Could not delete comment', 'error'); return; }
    await refreshComments();
  }

  async function refreshComments() {
    var c = await sb.from('comments').select('id, content, created_at, user_id').eq('post_id', current.post.id).order('created_at', { ascending: true }).limit(200);
    current.comments = c.data || [];
    var uids = Array.from(new Set(current.comments.map(function (x) { return x.user_id; })));
    if (uids.length) {
      var cp = await sb.from('profiles').select('id, username, full_name, avatar_url').in('id', uids);
      current.cpMap = {};
      (cp.data || []).forEach(function (x) { current.cpMap[x.id] = x; });
    }
    renderSide();
  }

  // Taps on posts: capture phase, so the old profile popup does not open too
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var thumb = t.closest('#postGrid .post-thumb-container[data-post-id], #savedGrid .post-thumb-container[data-post-id]');
    if (thumb) {
      e.preventDefault();
      e.stopImmediatePropagation();
      open(thumb.getAttribute('data-post-id'));
      return;
    }
    var wrap = t.closest('#feedContainer .post-image-wrapper');
    if (wrap && !t.closest('button') && !t.closest('video')) {
      var card = t.closest('.post-card');
      var id = card && card.getAttribute('data-postid');
      if (id) {
        e.preventDefault();
        e.stopImmediatePropagation();
        open(id);
      }
    }
  }, true);
})();