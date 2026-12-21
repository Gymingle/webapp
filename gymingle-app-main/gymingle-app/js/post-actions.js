/* =============================================
   GYMINGLE — post-actions.js  (Home feed)
   Instagram-style action row under every post:
   - Like, Comment, Repost, Share icons, each with its count
   - Repost / "Add to story": the post becomes your story (with the post's caption)
   - Share: send the post to followers (their inbox) or copy the link
   Works on phones and laptops. Loaded by auth-guard.js (Home only).
   ============================================= */
(function () {
  'use strict';
  if (window.__gmPostActions) return;
  window.__gmPostActions = true;
  if (!/\/dashboard(\.html)?$/i.test(window.location.pathname)) return;

  var sb = null, me = null;
  var counts = {};           // post_id -> { comments, reposts, shares }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function toast(m, t) { try { showToast(m, t === 'error' ? 'error' : 'success'); } catch (e) { console.log(m); } }
  function avatarFallback(name) {
    var l = (String(name || 'G').trim().charAt(0) || 'G').toUpperCase().replace(/[&<>"']/g, 'G');
    return 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#F6B16E"/><text x="32" y="42" font-family="Arial,sans-serif" font-size="28" font-weight="700" text-anchor="middle" fill="#262626">' + l + '</text></svg>');
  }

  var st = document.createElement('style');
  st.textContent = [
    '.pa-left{display:flex;align-items:center;gap:4px;flex-wrap:wrap;}',
    '.pa-item{display:inline-flex;align-items:center;gap:6px;}',
    '.pa-n{font-size:.9rem;font-weight:600;color:var(--text-primary);min-width:8px;}',
    '.pa-share-btn{background:none;border:none;color:var(--text-primary);font-size:1.35rem;padding:6px;cursor:pointer;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;}',
    '.pa-share-btn:hover{background:var(--accent-light);}',
    '#paOv{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:4600;display:none;align-items:center;justify-content:center;padding:16px;}',
    '#paOv.on{display:flex;}',
    '#paBox{width:min(400px,100%);max-height:86vh;background:var(--bg-card,#1a1a1a);color:var(--text-primary,#f5f5f5);border-radius:16px;display:flex;flex-direction:column;overflow:hidden;font-family:Inter,system-ui,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.5);}',
    '#paBox .hd{padding:14px 16px;border-bottom:1px solid var(--border-color,#2a2a2a);display:flex;justify-content:space-between;align-items:center;font-weight:700;}',
    '#paBox .hd button{background:none;border:none;color:inherit;font-size:1.2rem;cursor:pointer;}',
    '#paBox .opt{display:flex;align-items:center;gap:12px;width:calc(100% - 24px);margin:10px 12px 0;height:48px;border:none;border-radius:12px;background:var(--bg-input,#2a2a2a);color:inherit;font:inherit;font-weight:600;padding:0 14px;cursor:pointer;}',
    '#paBox .opt i{color:#F6B16E;width:20px;text-align:center;}',
    '#paBox .lbl{font-size:.8rem;opacity:.7;padding:12px 16px 0;}',
    '#paBox input.q{margin:8px 12px;height:38px;border-radius:19px;border:1px solid var(--border-color,#333);background:var(--bg-input,#111);color:inherit;padding:0 14px;font:inherit;outline:none;}',
    '#paBox .ls{overflow:auto;flex:1;min-height:120px;max-height:40vh;}',
    '#paBox .it{display:flex;align-items:center;gap:10px;padding:8px 14px;cursor:pointer;}',
    '#paBox .it img{width:40px;height:40px;border-radius:50%;object-fit:cover;}',
    '#paBox .it .nm{flex:1;min-width:0;font-size:.9rem;}',
    '#paBox .it small{opacity:.6;display:block;}',
    '#paBox .it input{width:18px;height:18px;accent-color:#0095f6;}',
    '#paBox button.go{margin:10px 12px 14px;height:42px;border:none;border-radius:21px;background:#0095f6;color:#fff;font-weight:700;cursor:pointer;}',
    '#paBox button.go:disabled{opacity:.5;cursor:default;}'
  ].join('');
  document.head.appendChild(st);

  /* ---------- counts ---------- */
  async function loadCounts(ids) {
    if (!ids.length) return;
    var cm = await sb.from('comments').select('post_id').in('post_id', ids);
    var sh = await sb.from('post_shares').select('post_id, kind').in('post_id', ids);
    ids.forEach(function (id) { counts[id] = { comments: 0, reposts: 0, shares: 0 }; });
    (cm.data || []).forEach(function (r) { if (counts[r.post_id]) counts[r.post_id].comments++; });
    (sh.data || []).forEach(function (r) {
      if (!counts[r.post_id]) return;
      if (r.kind === 'story') counts[r.post_id].reposts++; else counts[r.post_id].shares++;
    });
    ids.forEach(paintCounts);
  }

  function paintCounts(id) {
    var c = counts[id] || { comments: 0, reposts: 0, shares: 0 };
    var card = document.querySelector('.post-card[data-postid="' + id + '"]');
    if (!card) return;
    var cEl = card.querySelector('.pa-comments'), rEl = card.querySelector('.pa-reposts'), sEl = card.querySelector('.pa-shares');
    if (cEl) cEl.textContent = c.comments;
    if (rEl) rEl.textContent = c.reposts;
    if (sEl) sEl.textContent = c.shares;
  }

  /* ---------- decorate each post's action row ---------- */
  function decorate(card) {
    var actions = card.querySelector('.post-actions');
    var postId = card.getAttribute('data-postid');
    if (!actions || !postId || actions.getAttribute('data-pa')) return;
    actions.setAttribute('data-pa', '1');

    var likeBtn = actions.querySelector('.like-btn');
    var cmtBtn = actions.querySelector('.comment-btn');
    var oldShare = actions.querySelector('.share-btn:not(.bookmark-btn)');
    var bookmark = actions.querySelector('.bookmark-btn');
    if (!likeBtn) return;

    var left = document.createElement('div');
    left.className = 'pa-left';

    // Like: the dashboard keeps its own count in .like-count; mirror it here
    var likeItem = document.createElement('span');
    likeItem.className = 'pa-item';
    likeItem.appendChild(likeBtn);
    var likeN = document.createElement('span');
    likeN.className = 'pa-n pa-likes';
    var src = card.querySelector('.like-count');
    likeN.textContent = src ? src.textContent : '0';
    likeItem.appendChild(likeN);
    left.appendChild(likeItem);
    likeBtn.addEventListener('click', function () {
      setTimeout(function () { var s = card.querySelector('.like-count'); if (s) likeN.textContent = s.textContent; }, 700);
    });

    // Comment
    var cItem = document.createElement('span');
    cItem.className = 'pa-item';
    if (cmtBtn) cItem.appendChild(cmtBtn);
    var cN = document.createElement('span');
    cN.className = 'pa-n pa-comments';
    cN.textContent = '0';
    cItem.appendChild(cN);
    left.appendChild(cItem);

    // Repost (add to your story)
    var rItem = document.createElement('span');
    rItem.className = 'pa-item';
    var rBtn = document.createElement('button');
    rBtn.type = 'button';
    rBtn.className = 'pa-share-btn';
    rBtn.setAttribute('aria-label', 'Repost to your story');
    rBtn.title = 'Add to your story';
    rBtn.innerHTML = '<i class="fas fa-retweet"></i>';
    rBtn.addEventListener('click', function () { repostToStory(postId); });
    rItem.appendChild(rBtn);
    var rN = document.createElement('span');
    rN.className = 'pa-n pa-reposts';
    rN.textContent = '0';
    rItem.appendChild(rN);
    left.appendChild(rItem);

    // Share (send to people / copy link)
    var sItem = document.createElement('span');
    sItem.className = 'pa-item';
    var sBtn = document.createElement('button');
    sBtn.type = 'button';
    sBtn.className = 'pa-share-btn';
    sBtn.setAttribute('aria-label', 'Share post');
    sBtn.innerHTML = '<i class="fas fa-paper-plane"></i>';
    sBtn.addEventListener('click', function () { openShare(postId); });
    sItem.appendChild(sBtn);
    var sN = document.createElement('span');
    sN.className = 'pa-n pa-shares';
    sN.textContent = '0';
    sItem.appendChild(sN);
    left.appendChild(sItem);

    if (oldShare) oldShare.remove();
    actions.insertBefore(left, bookmark || null);
    paintCounts(postId);
  }

  function decorateAll() {
    document.querySelectorAll('#feedContainer .post-card').forEach(decorate);
    var ids = Array.prototype.map.call(document.querySelectorAll('#feedContainer .post-card'), function (c) {
      return c.getAttribute('data-postid');
    }).filter(Boolean);
    var fresh = ids.filter(function (id) { return !counts[id]; });
    if (fresh.length) loadCounts(fresh);
  }

  /* ---------- repost = add the post to your story ---------- */
  async function getPost(postId) {
    var r = await sb.from('posts').select('id, user_id, content, image_url, media').eq('id', postId).maybeSingle();
    if (r.error || !r.data) throw new Error('This post is not available.');
    var p = r.data;
    var m = Array.isArray(p.media) && p.media.length ? p.media[0] : null;
    p.mediaUrl = (m && m.url) || p.image_url || '';
    p.mediaType = (m && m.type === 'video') ? 'video' : 'image';
    return p;
  }

  async function repostToStory(postId) {
    try {
      var p = await getPost(postId);
      if (!p.mediaUrl) { toast('This post has no photo or video to share.', 'error'); return; }
      toast('Adding to your story...');
      var ins = await sb.from('stories').insert({
        user_id: me.id, media_url: p.mediaUrl, media_type: p.mediaType,
        post_id: p.id, caption: p.content || null
      });
      if (ins.error) throw ins.error;
      await sb.from('post_shares').insert({ post_id: p.id, user_id: me.id, kind: 'story' });
      counts[postId] = counts[postId] || { comments: 0, reposts: 0, shares: 0 };
      counts[postId].reposts++;
      paintCounts(postId);
      toast('Added to your story');
      window.dispatchEvent(new Event('gm-stories-changed'));
    } catch (e) {
      console.error('repost failed', e);
      toast('Could not add to your story. Try again.', 'error');
    }
  }

  /* ---------- share: to followers (inbox) or copy the link ---------- */
  function ensureOv() {
    var ov = document.getElementById('paOv');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'paOv';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeShare(); });
    return ov;
  }
  function closeShare() {
    var ov = document.getElementById('paOv');
    if (ov) ov.classList.remove('on');
  }

  async function openShare(postId) {
    var ov = ensureOv();
    ov.innerHTML = '<div id="paBox"><div class="hd"><span>Share</span><button type="button" id="paX" aria-label="Close">&times;</button></div>' +
      '<button class="opt" type="button" id="paRepost"><i class="fas fa-retweet"></i> Add to your story</button>' +
      '<button class="opt" type="button" id="paCopy"><i class="fas fa-link"></i> Copy link</button>' +
      '<div class="lbl">Send to</div>' +
      '<input class="q" id="paQ" type="text" placeholder="Search followers...">' +
      '<div class="ls" id="paList">Loading...</div>' +
      '<button class="go" id="paGo" type="button" disabled>Send</button></div>';
    ov.classList.add('on');
    ov.querySelector('#paX').addEventListener('click', closeShare);
    ov.querySelector('#paRepost').addEventListener('click', function () { closeShare(); repostToStory(postId); });
    ov.querySelector('#paCopy').addEventListener('click', async function () {
      try {
        var p = await getPost(postId);
        await navigator.clipboard.writeText(p.mediaUrl || window.location.href);
        toast('Link copied');
      } catch (e) { toast('Could not copy the link.', 'error'); }
      closeShare();
    });

    var chosen = new Set(), people = [];
    var f = await sb.from('follows').select('following_id').eq('follower_id', me.id);
    var ids = (f.data || []).map(function (x) { return x.following_id; });
    if (ids.length) {
      var pr = await sb.from('profiles').select('id, username, full_name, avatar_url').in('id', ids);
      people = pr.data || [];
    }
    function paint(q) {
      var list = ov.querySelector('#paList');
      var term = (q || '').trim().toLowerCase();
      var shown = people.filter(function (u) {
        return !term || (u.username || '').toLowerCase().indexOf(term) !== -1 || (u.full_name || '').toLowerCase().indexOf(term) !== -1;
      });
      if (!shown.length) { list.innerHTML = '<div style="padding:14px;opacity:.7;">No followers found.</div>'; return; }
      list.innerHTML = shown.map(function (u) {
        var n = u.username || u.full_name || 'user';
        return '<label class="it"><img src="' + esc(u.avatar_url || avatarFallback(n)) + '" alt=""><div class="nm">' + esc(u.full_name || n) +
          '<small>@' + esc(n) + '</small></div><input type="checkbox" data-id="' + esc(u.id) + '"' + (chosen.has(u.id) ? ' checked' : '') + '></label>';
      }).join('');
      list.querySelectorAll('input[type=checkbox]').forEach(function (cb) {
        cb.addEventListener('change', function () {
          if (cb.checked) chosen.add(cb.dataset.id); else chosen.delete(cb.dataset.id);
          ov.querySelector('#paGo').disabled = chosen.size === 0;
        });
      });
    }
    paint('');
    ov.querySelector('#paQ').addEventListener('input', function () { paint(this.value); });
    ov.querySelector('#paGo').addEventListener('click', async function () {
      try {
        var p = await getPost(postId);
        var from = (p.user_id === me.id) ? 'you' : '';
        var rows = Array.from(chosen).map(function (rid) {
          return { sender_id: me.id, receiver_id: rid, content: '📤 Post to see: ' + (p.mediaUrl || '') + (p.content ? '\n' + p.content : '') };
        });
        var r = await sb.from('messages').insert(rows);
        if (r.error) throw r.error;
        await sb.from('post_shares').insert({ post_id: postId, user_id: me.id, kind: 'message' });
        counts[postId] = counts[postId] || { comments: 0, reposts: 0, shares: 0 };
        counts[postId].shares++;
        paintCounts(postId);
        toast('Sent to ' + rows.length + (rows.length === 1 ? ' person' : ' people'));
        closeShare();
      } catch (e) {
        console.error('share failed', e);
        toast('Could not send. Try again.', 'error');
      }
    });
  }

  /* ---------- start ---------- */
  async function start() {
    sb = GymingleConfig.getClient();
    if (!sb) return;
    var s = await sb.auth.getSession();
    me = s.data.session && s.data.session.user;
    if (!me) return;
    var feed = document.getElementById('feedContainer');
    if (!feed) return;
    decorateAll();
    new MutationObserver(decorateAll).observe(feed, { childList: true });
  }

  start().catch(function (e) { console.error('post-actions failed:', e); });
})();