/* =============================================
   GYMINGLE — post-actions.js  (Home feed)
   Instagram-style action row under every post:
   - Like, Comment, Repost, Share, each with its count
   - Repost (Instagram style): the post shows in your feed and on your profile
     with "X reposted" and the original author's name. Not a story, does not expire.
     You cannot repost your own post. Tap again to undo.
   - Share: send the post to followers (their inbox), add it to your story, or copy the link
   Works on phones and laptops. Loaded by auth-guard.js (Home only).
   ============================================= */
(function () {
  'use strict';
  if (window.__gmPostActions) return;
  window.__gmPostActions = true;
  if (!/\/dashboard(\.html)?$/i.test(window.location.pathname)) return;

  var sb = null, me = null, following = [];
  var counts = {};            // post_id -> { comments, reposts, shares }
  var myLikes = {};           // post_id -> true
  var myReposts = {};         // post_id -> true
  var busy = false, again = false;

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
    var h = Math.floor(m / 60); if (h < 24) return h + 'h ago';
    var d = Math.floor(h / 24); if (d < 7) return d + 'd ago';
    return new Date(ts).toLocaleDateString();
  }

  var st = document.createElement('style');
  st.textContent = [
    '.pa-left{display:flex;align-items:center;gap:4px;flex-wrap:wrap;}',
    '.pa-item{display:inline-flex;align-items:center;gap:6px;}',
    '.pa-n{font-size:.9rem;font-weight:600;color:var(--text-primary);min-width:8px;}',
    '.pa-btn{background:none;border:none;color:var(--text-primary);font-size:1.35rem;padding:6px;cursor:pointer;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;}',
    '.pa-btn:hover{background:var(--accent-light);}',
    '.pa-btn.on{color:#ed4956;}',
    '.pa-btn.rp-on{color:#31a24c;}',
    '.rp-label{padding:8px 16px 0;font-size:.78rem;color:var(--text-secondary);display:flex;align-items:center;gap:6px;}',
    '.post-image-wrapper img.rp-av{position:absolute !important;left:12px !important;bottom:12px !important;width:44px !important;height:44px !important;max-height:none !important;border-radius:50% !important;border:2px solid #fff !important;object-fit:cover !important;z-index:3;margin:0 !important;}',
    '.post-image-wrapper .rp-badge{position:absolute;left:40px;bottom:8px;width:22px;height:22px;border-radius:50%;background:#8b5cf6;color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:.6rem;z-index:4;}',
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

  /* ---------- data ---------- */
  async function loadFollowing() {
    var f = await sb.from('follows').select('following_id').eq('follower_id', me.id);
    following = (f.data || []).map(function (x) { return x.following_id; });
  }

  async function loadMyReposts() {
    var r = await sb.from('reposts').select('post_id').eq('user_id', me.id);
    myReposts = {};
    (r.data || []).forEach(function (x) { myReposts[x.post_id] = true; });
  }

  async function loadMyLikes(ids) {
    if (!ids.length) return;
    var l = await sb.from('likes').select('post_id').eq('user_id', me.id).in('post_id', ids);
    (l.data || []).forEach(function (x) { myLikes[x.post_id] = true; });
  }

  async function loadCounts(ids) {
    if (!ids.length) return;
    var cm = await sb.from('comments').select('post_id').in('post_id', ids);
    var rp = await sb.from('reposts').select('post_id').in('post_id', ids);
    var sh = await sb.from('post_shares').select('post_id, kind').in('post_id', ids).eq('kind', 'message');
    var lk = await sb.from('likes').select('post_id').in('post_id', ids);
    ids.forEach(function (id) { counts[id] = { comments: 0, reposts: 0, shares: 0, likes: 0 }; });
    (cm.data || []).forEach(function (r) { if (counts[r.post_id]) counts[r.post_id].comments++; });
    (rp.data || []).forEach(function (r) { if (counts[r.post_id]) counts[r.post_id].reposts++; });
    (sh.data || []).forEach(function (r) { if (counts[r.post_id]) counts[r.post_id].shares++; });
    (lk.data || []).forEach(function (r) { if (counts[r.post_id]) counts[r.post_id].likes++; });
    ids.forEach(paintCounts);
  }

  function paintCounts(id) {
    var c = counts[id] || { comments: 0, reposts: 0, shares: 0 };
    document.querySelectorAll('.post-card[data-postid="' + id + '"]').forEach(function (card) {
      var cEl = card.querySelector('.pa-comments'), rEl = card.querySelector('.pa-reposts'), sEl = card.querySelector('.pa-shares');
      if (cEl) cEl.textContent = c.comments;
      if (rEl) rEl.textContent = c.reposts;
      if (sEl) sEl.textContent = c.shares;
      var rBtn = card.querySelector('.pa-repost-btn');
      if (rBtn) rBtn.classList.toggle('rp-on', !!myReposts[id]);
    });
  }

  /* ---------- decorate a post's action row ---------- */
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

    // Like: the dashboard keeps its own count in .like-count; mirror it next to the icon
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

    // Repost (Instagram style: shows in your feed and profile)
    var rItem = document.createElement('span');
    rItem.className = 'pa-item';
    var rBtn = document.createElement('button');
    rBtn.type = 'button';
    rBtn.className = 'pa-btn pa-repost-btn';
    rBtn.setAttribute('aria-label', 'Repost');
    rBtn.title = 'Repost';
    rBtn.innerHTML = '<i class="fas fa-retweet"></i>';
    rBtn.addEventListener('click', function () { toggleRepost(postId, card); });
    rItem.appendChild(rBtn);
    var rN = document.createElement('span');
    rN.className = 'pa-n pa-reposts';
    rN.textContent = '0';
    rItem.appendChild(rN);
    left.appendChild(rItem);

    // Share (send to people, add to story, copy link)
    var sItem = document.createElement('span');
    sItem.className = 'pa-item';
    var sBtn = document.createElement('button');
    sBtn.type = 'button';
    sBtn.className = 'pa-btn';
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

  /* ---------- repost (feed + profile, not a story) ---------- */
  async function toggleRepost(postId, card) {
    var on = !!myReposts[postId];
    try {
      if (!on) {
        // Your own post cannot be reposted
        var p = await sb.from('posts').select('user_id').eq('id', postId).maybeSingle();
        if (p.data && p.data.user_id === me.id) { toast("You can't repost your own post", 'error'); return; }
        var ins = await sb.from('reposts').insert({ user_id: me.id, post_id: postId });
        if (ins.error && ins.error.code !== '23505') throw ins.error;
        myReposts[postId] = true;
        counts[postId] = counts[postId] || { comments: 0, reposts: 0, shares: 0 };
        counts[postId].reposts++;
        toast('Reposted');
      } else {
        var del = await sb.from('reposts').delete().eq('user_id', me.id).eq('post_id', postId);
        if (del.error) throw del.error;
        delete myReposts[postId];
        if (counts[postId]) counts[postId].reposts = Math.max(0, counts[postId].reposts - 1);
        toast('Repost removed');
        // Remove your own repost card from the feed
        document.querySelectorAll('.post-card[data-rp="' + me.id + ':' + postId + '"]').forEach(function (c) { c.remove(); });
      }
      paintCounts(postId);
    } catch (e) {
      console.error('repost failed', e);
      toast('Could not repost. Try again.', 'error');
    }
  }

  /* ---------- repost cards in the feed ---------- */
  function mediaHtml(p) {
    var m = Array.isArray(p.media) && p.media.length ? p.media[0] : null;
    var url = (m && m.url) || p.image_url || '';
    var isVideo = m && m.type === 'video';
    if (!url) return '';
    return isVideo
      ? '<video src="' + esc(url) + '" controls playsinline style="width:100%;max-height:640px;display:block;background:#000;"></video>'
      : '<img src="' + esc(url) + '" alt="Post" loading="lazy" style="width:100%;height:auto;max-height:640px;object-fit:contain;display:block;background:#000;">';
  }

  function buildRepostCard(post, author, reposter, repostTs, likeCount) {
    var card = document.createElement('div');
    card.className = 'post-card animate-on-scroll fade-up is-visible';
    card.setAttribute('data-postid', post.id);
    card.setAttribute('data-rp', reposter.id + ':' + post.id);
    card.setAttribute('data-rp-ts', String(repostTs));
    var name = author.username || author.full_name || 'user';
    var who = reposter.id === me.id ? 'You reposted' : (esc(reposter.username || reposter.full_name || 'someone') + ' reposted');
    card.innerHTML =
      '<div class="rp-label"><i class="fas fa-retweet"></i> ' + who + '</div>' +
      '<div class="post-header">' +
        '<img class="post-avatar" src="' + esc(author.avatar_url || avatarFallback(name)) + '" alt="' + esc(name) + '">' +
        '<div class="post-user-info"><span class="post-username">' + esc(name) + '</span>' +
        '<span class="post-location">' + esc(post.location || '') + '</span></div>' +
      '</div>' +
      '<div class="post-image-wrapper" style="position:relative;">' + mediaHtml(post) +
        '<img class="rp-av" src="' + esc(reposter.avatar_url || avatarFallback(reposter.username || reposter.full_name || 'user')) + '" alt="">' +
        '<span class="rp-badge"><i class="fas fa-retweet"></i></span></div>' +
      '<div class="post-actions">' +
        '<button class="like-btn' + (myLikes[post.id] ? ' liked' : '') + '" type="button" aria-label="Like post"><i class="fas fa-heart"></i></button>' +
        '<button class="comment-btn" type="button" aria-label="Comments"><i class="fas fa-comment"></i></button>' +
        '<button class="share-btn" type="button" aria-label="Share"><i class="fas fa-share"></i></button>' +
      '</div>' +
      '<div class="post-likes"><span class="like-count">' + (likeCount || 0) + '</span> likes</div>' +
      '<div class="post-caption"><a class="caption-user" href="profile.html' + (author.id === me.id ? '' : '?id=' + encodeURIComponent(author.id)) + '">' + esc(name) + '</a> ' + esc(post.content || '') + '</div>' +
      '<div class="post-time">' + esc(ago(new Date(post.created_at).getTime())) + '</div>' +
      '<div class="post-comment-input"><input type="text" placeholder="Add a comment..." maxlength="500" aria-label="Add a comment"><button class="post-btn" type="button">Post</button></div>';

    // Like: this card is not in the dashboard's own list, so it saves its own like
    var likeBtn = card.querySelector('.like-btn');
    likeBtn.addEventListener('click', async function () {
      var on = !!myLikes[post.id];
      var r = on
        ? await sb.from('likes').delete().eq('post_id', post.id).eq('user_id', me.id)
        : await sb.from('likes').insert({ post_id: post.id, user_id: me.id });
      if (r.error && r.error.code !== '23505') { toast('Could not update like', 'error'); return; }
      myLikes[post.id] = !on;
      likeBtn.classList.toggle('liked', !on);
      var cnt = card.querySelector('.like-count');
      var n = parseInt(cnt.textContent, 10) || 0;
      cnt.textContent = Math.max(0, n + (on ? -1 : 1));
    });
    // Comment box under the repost card
    var ci = card.querySelector('.post-comment-input input');
    var cb = card.querySelector('.post-comment-input .post-btn');
    async function sendComment() {
      var t = ci.value.trim();
      if (!t) return;
      ci.value = '';
      var r = await sb.from('comments').insert({ post_id: post.id, user_id: me.id, content: t });
      if (r.error) { toast('Could not post comment', 'error'); ci.value = t; return; }
      counts[post.id] = counts[post.id] || { comments: 0, reposts: 0, shares: 0 };
      counts[post.id].comments++;
      paintCounts(post.id);
      toast('Comment posted!');
    }
    cb.addEventListener('click', sendComment);
    ci.addEventListener('keydown', function (e) { if (e.key === 'Enter') sendComment(); });

    // Comments: open the post viewer (it shows comments and lets you write one)
    card.querySelector('.comment-btn').addEventListener('click', function () {
      var w = card.querySelector('.post-image-wrapper');
      if (w) w.click();
    });
    return card;
  }

  // Insert repost cards in time order (newest first) among the feed posts
  async function loadRepostCards() {
    var feed = document.getElementById('feedContainer');
    if (!feed) return;
    var authors = following.slice();
    if (!authors.length) return;
    var r = await sb.from('reposts').select('post_id, user_id, created_at')
      .in('user_id', authors).order('created_at', { ascending: false }).limit(40);
    var rows = r.data || [];
    if (!rows.length) return;

    var postIds = Array.from(new Set(rows.map(function (x) { return x.post_id; })));
    var pr = await sb.from('posts').select('id, user_id, content, image_url, media, location, created_at').in('id', postIds);
    var posts = {};
    (pr.data || []).forEach(function (p) { posts[p.id] = p; });

    var userIds = Array.from(new Set(rows.map(function (x) { return x.user_id; }).concat(
      Object.keys(posts).map(function (k) { return posts[k].user_id; }))));
    var pf = await sb.from('profiles').select('id, username, full_name, avatar_url').in('id', userIds);
    var prof = {};
    (pf.data || []).forEach(function (p) { prof[p.id] = p; });

    var likeCounts = {};
    var lk = await sb.from('likes').select('post_id').in('post_id', postIds);
    (lk.data || []).forEach(function (x) { likeCounts[x.post_id] = (likeCounts[x.post_id] || 0) + 1; });
    await loadMyLikes(postIds);

    // Timestamps of the cards already in the feed (their own post time)
    var feedIds = Array.prototype.map.call(feed.querySelectorAll('.post-card[data-postid]:not([data-rp])'), function (c) {
      return c.getAttribute('data-postid');
    });
    var feedTs = {};
    if (feedIds.length) {
      var fp = await sb.from('posts').select('id, created_at').in('id', feedIds);
      (fp.data || []).forEach(function (p) { feedTs[p.id] = new Date(p.created_at).getTime(); });
    }

    rows.forEach(function (row) {
      var post = posts[row.post_id];
      if (!post) return;                                     // private or deleted: skip
      var key = row.user_id + ':' + row.post_id;
      if (feed.querySelector('.post-card[data-rp="' + key + '"]')) return;   // already shown
      var card = buildRepostCard(post, prof[post.user_id] || {}, prof[row.user_id] || { id: row.user_id },
        new Date(row.created_at).getTime(), likeCounts[post.id] || 0);
      var ts = new Date(row.created_at).getTime();
      // place it before the first card that is older
      var cards = feed.querySelectorAll('.post-card');
      var before = null;
      for (var i = 0; i < cards.length; i++) {
        var c = cards[i];
        var cts = c.hasAttribute('data-rp') ? parseInt(c.getAttribute('data-rp-ts'), 10) : feedTs[c.getAttribute('data-postid')];
        if (cts && cts < ts) { before = c; break; }
      }
      if (before) feed.insertBefore(card, before); else feed.appendChild(card);
    });
  }

  /* ---------- share: to followers, add to story, or copy the link ---------- */
  async function getPost(postId) {
    var r = await sb.from('posts').select('id, user_id, content, image_url, media').eq('id', postId).maybeSingle();
    if (r.error || !r.data) throw new Error('This post is not available.');
    var p = r.data;
    var m = Array.isArray(p.media) && p.media.length ? p.media[0] : null;
    p.mediaUrl = (m && m.url) || p.image_url || '';
    p.mediaType = (m && m.type === 'video') ? 'video' : 'image';
    return p;
  }

  async function addToStory(postId) {
    try {
      var p = await getPost(postId);
      if (!p.mediaUrl) { toast('This post has no photo or video.', 'error'); return; }
      var ins = await sb.from('stories').insert({ user_id: me.id, media_url: p.mediaUrl, media_type: p.mediaType, post_id: p.id, caption: p.content || null });
      if (ins.error) throw ins.error;
      toast('Added to your story');
      window.dispatchEvent(new Event('gm-stories-changed'));
    } catch (e) {
      console.error('add to story failed', e);
      toast('Could not add to your story.', 'error');
    }
  }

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
      '<button class="opt" type="button" id="paStory"><i class="fas fa-circle-plus"></i> Add to your story</button>' +
      '<button class="opt" type="button" id="paCopy"><i class="fas fa-link"></i> Copy link</button>' +
      '<div class="lbl">Send to</div>' +
      '<input class="q" id="paQ" type="text" placeholder="Search followers...">' +
      '<div class="ls" id="paList">Loading...</div>' +
      '<button class="go" id="paGo" type="button" disabled>Send</button></div>';
    ov.classList.add('on');
    ov.querySelector('#paX').addEventListener('click', closeShare);
    ov.querySelector('#paStory').addEventListener('click', function () { closeShare(); addToStory(postId); });
    ov.querySelector('#paCopy').addEventListener('click', async function () {
      try {
        var p = await getPost(postId);
        await navigator.clipboard.writeText(p.mediaUrl || window.location.href);
        toast('Link copied');
      } catch (e) { toast('Could not copy the link.', 'error'); }
      closeShare();
    });

    var chosen = new Set(), people = [];
    if (following.length) {
      var pr = await sb.from('profiles').select('id, username, full_name, avatar_url').in('id', following);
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

  /* ---------- run: decorate posts, then add repost cards ---------- */
  async function refresh() {
    if (busy) { again = true; return; }
    busy = true;
    try {
      document.querySelectorAll('#feedContainer .post-card').forEach(decorate);
      var ids = Array.prototype.map.call(document.querySelectorAll('#feedContainer .post-card'), function (c) {
        return c.getAttribute('data-postid');
      }).filter(function (id) { return id && !counts[id]; });
      if (ids.length) { await loadMyLikes(ids); await loadCounts(ids); }
      await loadRepostCards();
      Object.keys(counts).forEach(paintCounts);
    } catch (e) {
      console.error('post-actions refresh failed', e);
    } finally {
      busy = false;
      if (again) { again = false; refresh(); }
    }
  }

  async function start() {
    sb = GymingleConfig.getClient();
    if (!sb) return;
    var s = await sb.auth.getSession();
    me = s.data.session && s.data.session.user;
    if (!me) return;
    var feed = document.getElementById('feedContainer');
    if (!feed) return;
    await loadFollowing();
    await loadMyReposts();
    refresh();
    new MutationObserver(function () { refresh(); }).observe(feed, { childList: true });
  }

  start().catch(function (e) { console.error('post-actions failed:', e); });
})();