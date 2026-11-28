/* =============================================
   GYMINGLE - dashboard-sync.js
   Connects dashboard.html to real Supabase data:
   - Feed of real posts from all users (newest first)
   - Likes and likes list
   - Comments: view, add, delete own
   - Post menu: Follow / Unfollow based on the follows table
   - Right sidebar: own profile, stats, teach/learn tags, trending hashtags
   Load order (end of dashboard.html):
     js/config.js -> js/auth-guard.js -> js/dashboard-sync.js
   ============================================= */
(function () {
  'use strict';

  var PAGE_SIZE = 30;
  var ctx = null;          // { sb, user, profile }
  var feed = [];           // loaded posts
  var activeCommentsId = null;
  var menuUserId = null;   // author of the post whose menu is open
  var menuFollowing = false; // is the current user following menuUserId?
  var loaded = false;      // false until the feed has loaded (shows "Loading")


  /* ---------- helpers ---------- */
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
    if (!window.GymingleConfig) throw new Error('config.js is not loaded');
    var existing = GymingleConfig.getClient();
    if (existing) return existing;
    await GymingleConfig.loadSupabase();
    return GymingleConfig.initSupabase();
  }

  function avatarFallback(name) {
    var letter = (String(name || 'G').trim().charAt(0) || 'G').toUpperCase();
    letter = letter.replace(/[&<>"']/g, 'G');
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
      '<circle cx="32" cy="32" r="32" fill="#F6B16E"/>' +
      '<text x="32" y="42" font-family="Arial,sans-serif" font-size="28" font-weight="700" ' +
      'text-anchor="middle" fill="#262626">' + letter + '</text></svg>'
    );
  }

  function timeAgo(ts) {
    var s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
    if (s < 60) return 'just now';
    var m = Math.floor(s / 60);
    if (m < 60) return m + 'm ago';
    var h = Math.floor(m / 60);
    if (h < 24) return h + 'h ago';
    var d = Math.floor(h / 24);
    if (d < 7) return d + 'd ago';
    return new Date(ts).toLocaleDateString();
  }

  function extractHashtags(text) {
    var found = String(text || '').match(/#[A-Za-z0-9_]+/g) || [];
    var seen = {};
    return found.filter(function (t) {
      var k = t.toLowerCase();
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    });
  }

  /* ---------- photo filters (same names as the Create page) ---------- */
  var FILTERS = {
    'Aden': 'contrast(0.9) brightness(1.15) saturate(0.85) hue-rotate(-8deg)',
    'Clarendon': 'contrast(1.2) saturate(1.35) brightness(1.05)',
    'Crema': 'sepia(0.45) contrast(0.92) brightness(1.08) saturate(0.9)',
    'Gingham': 'contrast(0.9) brightness(1.08) sepia(0.04)',
    'Juno': 'sepia(0.18) contrast(1.15) saturate(1.4)',
    'Lark': 'contrast(0.92) saturate(1.1) brightness(1.12)',
    'Ludwig': 'contrast(1.05) brightness(1.05) saturate(1.1)',
    'Moon': 'grayscale(1) contrast(1.1) brightness(1.1)',
    'Perpetua': 'brightness(1.1) saturate(1.15) contrast(0.9)',
    'Reyes': 'sepia(0.22) brightness(1.1) contrast(0.85) saturate(0.75)',
    'Slumber': 'brightness(1.05) saturate(0.66) contrast(1.02) sepia(0.1)'
  };

  function filterCss(name, adj) {
    adj = adj || {};
    var parts = [];
    if (FILTERS[name]) parts.push(FILTERS[name]);
    if (adj.brightness) parts.push('brightness(' + (1 + adj.brightness / 150) + ')');
    if (adj.contrast)   parts.push('contrast(' + (1 + adj.contrast / 150) + ')');
    if (adj.saturate)   parts.push('saturate(' + (1 + adj.saturate / 100) + ')');
    if (adj.fade)       parts.push('contrast(' + (1 - adj.fade / 250) + ') brightness(' + (1 + adj.fade / 400) + ')');
    if (adj.temperature) {
      if (adj.temperature > 0) parts.push('sepia(' + (adj.temperature / 180) + ')');
      else parts.push('hue-rotate(' + (adj.temperature / 2) + 'deg)');
    }
    return parts.join(' ') || 'none';
  }

  // Load profiles for a list of user IDs in one query. Returns { userId: profile }
  async function fetchProfiles(userIds) {
    var map = {};
    var seen = {};
    var ids = (userIds || []).filter(function (id) {
      if (!id || seen[id]) return false;
      seen[id] = true;
      return true;
    });
    if (!ids.length) return map;
    try {
      var r = await ctx.sb.from('profiles').select('id, username, full_name, avatar_url').in('id', ids);
      (r.data || []).forEach(function (p) { map[p.id] = p; });
    } catch (e) { console.warn('profiles load failed', e); }
    return map;
  }

  function logErr(label, err) {
    console.error(label, (err && err.code) || '', (err && err.message) || err, (err && err.details) || '', (err && err.hint) || '');
  }

  /* =============================================
     LOAD FEED
     ============================================= */
  function toFeedPost(row, likes, comments, liked) {
    var prof = row.profiles || {};
    var user = prof.username || prof.full_name || 'gymingle_user';
    var media = Array.isArray(row.media) && row.media.length
      ? row.media
      : (row.image_url ? [{ type: 'image', url: row.image_url }] : []);
    media = media.map(function (m) {
      return { type: m.type || 'image', url: m.url, filter: m.filter || 'Normal', adjustments: m.adjustments || {} };
    });
    return {
      id: row.id,
      userId: row.user_id,
      user: user,
      fullName: prof.full_name || user,
      avatar: prof.avatar_url || avatarFallback(prof.full_name || user),
      location: row.location || '',
      link: row.link || '',
      time: timeAgo(new Date(row.created_at).getTime()),
      media: media,
      mi: 0,                       // index of the media item currently shown
      caption: row.content || '',
      hashtags: extractHashtags(row.content),
      likes: likes || 0,
      comments: comments || 0,
      liked: !!liked,
      commentsOff: !!row.comments_off,
      hideLikes: !!row.hide_likes
    };
  }

  async function loadFeed() {
    var res = await ctx.sb.from('posts')
      .select('id, user_id, content, image_url, media, location, link, comments_off, hide_likes, created_at')
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE);
    if (res.error) throw res.error;
    var rows = res.data || [];
    var ids = rows.map(function (r) { return r.id; });
    var likeCount = {}, likedByMe = {}, commentCount = {};

    var profMap = await fetchProfiles(rows.map(function (r) { return r.user_id; }));
    rows.forEach(function (r) { r.profiles = profMap[r.user_id] || null; });

    if (ids.length) {
      try {
        var lk = await ctx.sb.from('likes').select('post_id, user_id').in('post_id', ids);
        (lk.data || []).forEach(function (l) {
          likeCount[l.post_id] = (likeCount[l.post_id] || 0) + 1;
          if (l.user_id === ctx.user.id) likedByMe[l.post_id] = true;
        });
      } catch (e) { console.warn('likes load failed', e); }

      try {
        var cm = await ctx.sb.from('comments').select('post_id').in('post_id', ids);
        (cm.data || []).forEach(function (c) { commentCount[c.post_id] = (commentCount[c.post_id] || 0) + 1; });
      } catch (e) { console.warn('comments count failed', e); }
    }

    feed = rows.map(function (r) {
      return toFeedPost(r, likeCount[r.id], commentCount[r.id], likedByMe[r.id]);
    }).filter(function (p) { return p.media.length; });

    loaded = true;
    renderPosts();
    renderTrending();
  }

  /* =============================================
     RENDER
     ============================================= */
  function mediaHtml(p) {
    var m = p.media[p.mi] || p.media[0];
    var style = 'filter:' + filterCss(m.filter, m.adjustments) + ';';
    var inner = m.type === 'video'
      ? '<video src="' + esc(m.url) + '" style="' + style + 'width:100%;display:block;" controls muted playsinline loop></video>'
      : '<img src="' + esc(m.url) + '" alt="Post" loading="lazy" style="' + style + '">';
    if (p.media.length > 1) {
      // Counter (for example 1/3) and previous / next buttons for carousel posts
      inner += '<div style="position:absolute;top:10px;right:10px;background:rgba(0,0,0,.6);color:#fff;font-size:.75rem;padding:3px 9px;border-radius:12px;">' +
               (p.mi + 1) + '/' + p.media.length + '</div>';
      if (p.mi > 0) inner += '<button type="button" onclick="dsCarousel(\'' + p.id + '\',-1)" aria-label="Previous" ' +
        'style="position:absolute;left:8px;top:50%;transform:translateY(-50%);width:32px;height:32px;border-radius:50%;border:none;background:rgba(0,0,0,.55);color:#fff;cursor:pointer;"><i class="fas fa-chevron-left"></i></button>';
      if (p.mi < p.media.length - 1) inner += '<button type="button" onclick="dsCarousel(\'' + p.id + '\',1)" aria-label="Next" ' +
        'style="position:absolute;right:8px;top:50%;transform:translateY(-50%);width:32px;height:32px;border-radius:50%;border:none;background:rgba(0,0,0,.55);color:#fff;cursor:pointer;"><i class="fas fa-chevron-right"></i></button>';
    }
    return inner;
  }

  function renderPosts() {
    var container = $('feedContainer');
    if (!container) return;

    if (!loaded) {
      container.innerHTML = '<div style="text-align:center;padding:60px 20px;color:var(--text-secondary);">Loading your feed...</div>';
      return;
    }

    if (!feed.length) {
      container.innerHTML =
        '<div style="text-align:center;padding:60px 20px;color:var(--text-secondary);">' +
        '<i class="fas fa-camera-retro" style="font-size:2.5rem;display:block;margin-bottom:14px;"></i>' +
        '<p>No posts yet. Be the first to share something!</p>' +
        '<p style="margin-top:12px;"><a href="Create.html" style="color:var(--accent);font-weight:600;">Create a post</a></p></div>';
      return;
    }

    container.innerHTML = '';
    feed.forEach(function (post, index) {
      var card = document.createElement('div');
      card.className = 'post-card animate-on-scroll fade-up';
      card.style.transitionDelay = Math.min(index, 8) * 0.05 + 's';
      card.setAttribute('data-postid', post.id);

      // Turn hashtags in the caption into clickable links
      var captionHtml = esc(post.caption).replace(/\n/g, '<br>');
      post.hashtags.forEach(function (tag) {
        var t = esc(tag);
        captionHtml = captionHtml.split(t).join(
          '<a href="#" class="caption-hashtag" onclick="event.preventDefault(); goToHashtagSearch(\'' + t + '\')">' + t + '</a>');
      });

      var isMine = post.userId === ctx.user.id;
      var profileHref = isMine ? 'profile.html' : 'profile.html?id=' + encodeURIComponent(post.userId);
      var likesLine = (post.hideLikes && !isMine) ? '' :
        '<div class="post-likes" onclick="openLikesModal(\'' + post.id + '\')"><span class="like-count">' + post.likes + '</span> likes</div>';
      var commentsLine = post.commentsOff
        ? '<div class="post-comments" style="cursor:default;">Comments are turned off</div>'
        : '<div class="post-comments" data-postid="' + post.id + '" onclick="openCommentsModal(\'' + post.id + '\')">' +
          (post.comments ? 'View all ' + post.comments + ' comments' : 'Be the first to comment') + '</div>';
      var commentInput = post.commentsOff ? '' :
        '<div class="post-comment-input">' +
        '<input type="text" placeholder="Add a comment..." data-postid="' + post.id + '" maxlength="500" aria-label="Add a comment">' +
        '<button class="post-btn" data-postid="' + post.id + '" aria-label="Post comment">Post</button></div>';
      var linkLine = post.link
        ? '<div class="post-caption"><a href="' + esc(/^https?:\/\//i.test(post.link) ? post.link : 'https://' + post.link) +
          '" target="_blank" rel="noopener noreferrer" style="color:var(--accent);"><i class="fas fa-link"></i> ' + esc(post.link) + '</a></div>'
        : '';

      card.innerHTML =
        '<div class="post-header">' +
          '<img class="post-avatar" src="' + esc(post.avatar) + '" alt="' + esc(post.user) + '" onclick="window.location.href=\'' + profileHref + '\'">' +
          '<div class="post-user-info" onclick="window.location.href=\'' + profileHref + '\'">' +
            '<span class="post-username">' + esc(post.user) + '</span>' +
            '<span class="post-location">' + esc(post.location) + '</span>' +
          '</div>' +
          '<button class="post-more-btn" data-u="' + esc(post.user) + '" data-uid="' + esc(post.userId) + '" ' +
            'onclick="openPostMenu(this.dataset.u, this.dataset.uid)" aria-label="Post options"><i class="fas fa-ellipsis-h"></i></button>' +
        '</div>' +
        '<div class="post-image-wrapper" style="position:relative;">' + mediaHtml(post) + '</div>' +
        '<div class="post-actions">' +
          '<button class="like-btn ' + (post.liked ? 'liked' : '') + '" onclick="dsToggleLike(\'' + post.id + '\')" aria-label="Like post"><i class="fas fa-heart"></i></button>' +
          (post.commentsOff ? '' : '<button class="comment-btn" onclick="openCommentsModal(\'' + post.id + '\')" aria-label="Comment on post"><i class="fas fa-comment"></i></button>') +
          '<button class="share-btn" onclick="sharePost(\'' + post.id + '\')" aria-label="Share post"><i class="fas fa-share"></i></button>' +
        '</div>' +
        likesLine +
        '<div class="post-caption"><a href="' + profileHref + '" class="caption-user">' + esc(post.user) + '</a> ' + captionHtml + '</div>' +
        linkLine +
        commentsLine +
        '<div class="post-time">' + esc(post.time) + '</div>' +
        commentInput;

      container.appendChild(card);
    });

    wireInlineCommentInputs();
    try { initScrollAnimations(); } catch (e) { /* ignore */ }
  }

  // Attach typing and send handlers to the comment box under each post
  function wireInlineCommentInputs() {
    document.querySelectorAll('#feedContainer .post-comment-input').forEach(function (wrap) {
      var input = wrap.querySelector('input');
      var btn = wrap.querySelector('.post-btn');
      function send() {
        var text = input.value.trim();
        if (!text) return;
        input.value = '';
        btn.classList.remove('active');
        addComment(input.getAttribute('data-postid'), text);
      }
      input.addEventListener('input', function () { btn.classList.toggle('active', this.value.trim().length > 0); });
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') send(); });
      btn.addEventListener('click', send);
    });
  }

  function findPost(id) {
    for (var i = 0; i < feed.length; i++) if (feed[i].id === id) return feed[i];
    return null;
  }

  function cardOf(id) {
    return document.querySelector('.post-card[data-postid="' + id + '"]');
  }

  // Carousel: show the previous or next media item of a post
  window.dsCarousel = function (id, delta) {
    var p = findPost(id);
    if (!p) return;
    p.mi = Math.max(0, Math.min(p.media.length - 1, p.mi + delta));
    var card = cardOf(id);
    var wrap = card && card.querySelector('.post-image-wrapper');
    if (wrap) wrap.innerHTML = mediaHtml(p);
  };

  /* =============================================
     LIKES
     ============================================= */
  // Optimistic update: change the UI first, then save. Roll back if the save fails.
  window.dsToggleLike = async function (id) {
    var p = findPost(id);
    if (!p || !ctx) return;
    var was = p.liked;
    p.liked = !was;
    p.likes += p.liked ? 1 : -1;
    paintLike(p);
    try {
      var r = p.liked
        ? await ctx.sb.from('likes').insert({ user_id: ctx.user.id, post_id: id })
        : await ctx.sb.from('likes').delete().eq('user_id', ctx.user.id).eq('post_id', id);
      // 23505 = duplicate like (already liked); not a real error
      if (r.error && r.error.code !== '23505') throw r.error;
    } catch (e) {
      console.error(e);
      p.liked = was; p.likes += was ? 1 : -1; paintLike(p);
      toast('Could not update like', 'error');
    }
  };

  function paintLike(p) {
    var card = cardOf(p.id);
    if (!card) return;
    var btn = card.querySelector('.like-btn');
    if (btn) btn.classList.toggle('liked', p.liked);
    var cnt = card.querySelector('.like-count');
    if (cnt) cnt.textContent = p.likes;
  }

  window.openLikesModal = async function (id) {
    var container = $('likesList');
    if (!container) return;
    container.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text-secondary);">Loading...</div>';
    $('likesModalOverlay').classList.add('active');
    try {
      var r = await ctx.sb.from('likes')
        .select('user_id')
        .eq('post_id', id).limit(100);
      if (r.error) throw r.error;
      var rows = r.data || [];
      var pm = await fetchProfiles(rows.map(function (x) { return x.user_id; }));
      rows.forEach(function (x) { x.profiles = pm[x.user_id] || null; });
      if (!rows.length) {
        container.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text-secondary);">No likes yet. Be the first!</div>';
        return;
      }
      container.innerHTML = rows.map(function (row) {
        var pr = row.profiles || {};
        var handle = pr.username || 'gymingle_user';
        var name = pr.full_name || handle;
        var href = row.user_id === ctx.user.id ? 'profile.html' : 'profile.html?id=' + encodeURIComponent(row.user_id);
        return '<div class="likes-user-item" onclick="window.location.href=\'' + href + '\'">' +
          '<img src="' + esc(pr.avatar_url || avatarFallback(name)) + '" alt="' + esc(name) + '">' +
          '<div class="user-info"><div class="user-name">' + esc(name) + '</div>' +
          '<div class="user-handle">@' + esc(handle) + '</div></div></div>';
      }).join('');
    } catch (e) {
      console.error(e);
      container.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text-secondary);">Could not load likes.</div>';
    }
  };

  /* =============================================
     COMMENTS
     ============================================= */
  async function addComment(id, text) {
    var p = findPost(id);
    if (!p || !ctx) return false;
    if (p.commentsOff) { toast('Comments are turned off for this post', 'error'); return false; }
    try {
      var r = await ctx.sb.from('comments').insert({ post_id: id, user_id: ctx.user.id, content: text });
      if (r.error) throw r.error;
      p.comments += 1;
      paintCommentCount(p);
      toast('Comment posted!');
      return true;
    } catch (e) {
      console.error(e);
      toast('Could not post comment: ' + (e.message || 'try again'), 'error');
      return false;
    }
  }

  function paintCommentCount(p) {
    var card = cardOf(p.id);
    var el = card && card.querySelector('.post-comments');
    if (el && !p.commentsOff) {
      el.textContent = p.comments ? 'View all ' + p.comments + ' comments' : 'Be the first to comment';
    }
  }

  async function renderComments(id) {
    var container = $('commentsList');
    if (!container) return;
    try {
      var r = await ctx.sb.from('comments')
        .select('id, content, created_at, user_id')
        .eq('post_id', id).order('created_at', { ascending: true }).limit(200);
      if (r.error) throw r.error;
      if (activeCommentsId !== id) return; // modal was closed or switched to another post
      var rows = r.data || [];
      var cpm = await fetchProfiles(rows.map(function (x) { return x.user_id; }));
      rows.forEach(function (x) { x.profiles = cpm[x.user_id] || null; });
      if (!rows.length) {
        container.innerHTML = '<div class="comments-modal-empty">No comments yet. Be the first to comment</div>';
        return;
      }
      container.innerHTML = rows.map(function (c) {
        var pr = c.profiles || {};
        var handle = pr.username || pr.full_name || 'gymingle_user';
        var mine = c.user_id === ctx.user.id;
        var href = mine ? 'profile.html' : 'profile.html?id=' + encodeURIComponent(c.user_id);
        return '<div class="comment-item">' +
          '<img src="' + esc(pr.avatar_url || avatarFallback(handle)) + '" alt="' + esc(handle) + '" onclick="window.location.href=\'' + href + '\'">' +
          '<div class="comment-body"><span class="comment-text">' +
          '<a href="' + href + '" class="comment-username">' + esc(handle) + '</a> ' + esc(c.content) + '</span>' +
          '<div class="comment-meta"><span>' + esc(timeAgo(new Date(c.created_at).getTime())) + '</span>' +
          (mine ? '<span style="cursor:pointer;" onclick="dsDeleteComment(\'' + c.id + '\')">Delete</span>' : '') +
          '</div></div></div>';
      }).join('');
      container.scrollTop = container.scrollHeight;
    } catch (e) {
      console.error(e);
      container.innerHTML = '<div class="comments-modal-empty">Could not load comments.</div>';
    }
  }

  window.openCommentsModal = function (id) {
    var p = findPost(id);
    if (!p) return;
    if (p.commentsOff) { toast('Comments are turned off for this post', 'error'); return; }
    activeCommentsId = id;
    $('commentsList').innerHTML = '<div class="comments-modal-empty">Loading...</div>';
    $('commentsModalOverlay').classList.add('active');
    var input = $('commentsModalInput');
    if (input) input.value = '';
    var btn = $('commentsModalPostBtn');
    if (btn) btn.classList.remove('active');
    renderComments(id);
  };

  window.closeCommentsModal = function () {
    $('commentsModalOverlay').classList.remove('active');
    activeCommentsId = null;
  };

  window.dsDeleteComment = async function (commentId) {
    if (!activeCommentsId) return;
    var id = activeCommentsId;
    try {
      var r = await ctx.sb.from('comments').delete().eq('id', commentId).eq('user_id', ctx.user.id);
      if (r.error) throw r.error;
      var p = findPost(id);
      if (p) { p.comments = Math.max(0, p.comments - 1); paintCommentCount(p); }
      renderComments(id);
    } catch (e) {
      console.error(e);
      toast('Could not delete comment', 'error');
    }
  };

  async function submitFromModal() {
    var input = $('commentsModalInput');
    var text = input.value.trim();
    if (!text || !activeCommentsId) return;
    var id = activeCommentsId;
    input.value = '';
    $('commentsModalPostBtn').classList.remove('active');
    if (await addComment(id, text)) renderComments(id);
  }

  // Replace the modal input and button with fresh copies to remove old listeners
  function rewireModalInputs() {
    var input = $('commentsModalInput');
    var btn = $('commentsModalPostBtn');
    if (!input || !btn) return;
    var newInput = input.cloneNode(true);
    var newBtn = btn.cloneNode(true);
    input.parentNode.replaceChild(newInput, input);
    btn.parentNode.replaceChild(newBtn, btn);
    newInput.addEventListener('input', function () { newBtn.classList.toggle('active', this.value.trim().length > 0); });
    newInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') submitFromModal(); });
    newBtn.addEventListener('click', submitFromModal);
  }

  /* =============================================
     POST MENU (Follow / Unfollow)
     ============================================= */

  // Find the Follow menu button in dashboard.html so its label can be changed
  function getFollowMenuButton() {
    var btns = document.querySelectorAll('#postMenuOverlay .post-menu-item');
    for (var i = 0; i < btns.length; i++) {
      if ((btns[i].getAttribute('onclick') || '').indexOf("'follow'") !== -1) return btns[i];
    }
    return null;
  }

  // Show "Follow" or "Unfollow" as the label. Hide the option on the user's own posts.
  function paintFollowMenu(userId) {
    var btn = getFollowMenuButton();
    if (!btn) return;
    var isOwn = !!(ctx && userId && userId === ctx.user.id);
    btn.style.display = isOwn ? 'none' : '';
    btn.innerHTML = menuFollowing
      ? '<i class="fas fa-user-minus"></i> Unfollow'
      : '<i class="fas fa-user-plus"></i> Follow';
  }

  // Check the follows table: does the current user follow this account?
  async function checkFollowing(userId) {
    if (!ctx || !userId) return false;
    var r = await ctx.sb.from('follows')
      .select('following_id')
      .eq('follower_id', ctx.user.id)
      .eq('following_id', userId)
      .maybeSingle();
    return !!r.data;
  }

  window.openPostMenu = async function (username, userId) {
    menuUserId = userId || null;
    try { currentPostUser = username; } catch (e) { /* ignore */ }
    menuFollowing = false;
    paintFollowMenu(menuUserId);
    $('postMenuOverlay').classList.add('active');
    try {
      menuFollowing = await checkFollowing(menuUserId);
    } catch (e) {
      console.warn('follow check failed', e);
    }
    paintFollowMenu(menuUserId);
  };

  var origHandleAction = window.handlePostAction;
  window.handlePostAction = async function (action) {
    if (action !== 'follow') {
      return origHandleAction ? origHandleAction(action) : undefined;
    }
    closePostMenu();
    if (!ctx || !menuUserId) return;
    if (menuUserId === ctx.user.id) { toast("That's your own account", 'error'); return; }

    var wasFollowing = menuFollowing;
    try {
      var r = wasFollowing
        ? await ctx.sb.from('follows').delete()
            .eq('follower_id', ctx.user.id).eq('following_id', menuUserId)
        : await ctx.sb.from('follows').insert({ follower_id: ctx.user.id, following_id: menuUserId });

      // 23505 = already following (duplicate row); not a real error
      if (r.error && r.error.code !== '23505') throw r.error;

      menuFollowing = !wasFollowing;
      toast(menuFollowing ? 'Following!' : 'Unfollowed');
      loadMyStats();
    } catch (e) {
      console.error(e);
      toast('Could not ' + (wasFollowing ? 'unfollow' : 'follow') + ': ' + (e.message || 'try again'), 'error');
    }
  };

  /* =============================================
     RIGHT SIDEBAR
     ============================================= */
  async function countRows(table, col, id) {
    var r = await ctx.sb.from(table).select('*', { count: 'exact', head: true }).eq(col, id);
    return r.count || 0;
  }

  async function loadMyStats() {
    try {
      var c = await Promise.all([
        countRows('posts', 'user_id', ctx.user.id),
        countRows('follows', 'following_id', ctx.user.id),  // followers
        countRows('follows', 'follower_id', ctx.user.id)    // following
      ]);
      var nums = document.querySelectorAll('.stats-mini .stat-number');
      if (nums[0]) nums[0].textContent = c[0];
      if (nums[1]) nums[1].textContent = c[1];
      if (nums[2]) nums[2].textContent = c[2];
    } catch (e) { console.warn('stats failed', e); }
  }

  function paintSidebar() {
    var prof = ctx.profile || {};
    var emailName = String(ctx.user.email || 'user').split('@')[0];
    var username = prof.username || emailName;
    var fullName = prof.full_name || username;
    var avatar = prof.avatar_url || avatarFallback(fullName);

    var a = document.querySelector('.right-sidebar .profile-avatar');
    if (a) a.src = avatar;
    var n = document.querySelector('.right-sidebar .profile-name');
    if (n) n.textContent = username;
    var h = document.querySelector('.right-sidebar .profile-handle');
    if (h) h.textContent = fullName;
    document.querySelectorAll('.nav-profile').forEach(function (img) { img.src = avatar; });

    // Teach & Grow tags: hide the block if the user has none
    var tg = document.querySelector('.teach-grow-mini');
    if (tg) {
      var tags = document.querySelector('.teach-grow-mini .tg-tags');
      var list = (prof.teach || []).concat(prof.learn || []);
      if (!list.length) { tg.style.display = 'none'; }
      else if (tags) {
        tg.style.display = '';
        tags.innerHTML = list.slice(0, 8).map(function (t) { return '<span class="tg-tag">' + esc(t) + '</span>'; }).join('');
      }
    }
  }

  // Trending: count hashtags in the loaded posts and show the top 5
  function renderTrending() {
    var box = document.querySelector('.trending-hashtags');
    if (!box) return;
    var counts = {};
    feed.forEach(function (p) {
      p.hashtags.forEach(function (t) {
        var k = t.toLowerCase();
        counts[k] = (counts[k] || 0) + 1;
      });
    });
    var top = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 5);
    box.querySelectorAll('.hashtag-item').forEach(function (el) { el.remove(); });
    if (!top.length) { box.style.display = 'none'; return; }
    box.style.display = '';
    top.forEach(function (t) {
      var d = document.createElement('div');
      d.className = 'hashtag-item';
      d.setAttribute('onclick', "goToHashtagSearch('" + esc(t) + "')");
      d.innerHTML = '<span class="hashtag-name">' + esc(t) + '</span><span class="hashtag-count">' +
                    counts[t] + (counts[t] === 1 ? ' post' : ' posts') + '</span>';
      box.appendChild(d);
    });
  }

  /* ---------- replace the page's old functions with the real ones ---------- */
  window.renderPosts = renderPosts;
  window.submitCommentFromModal = submitFromModal;

  /* =============================================
     INIT
     ============================================= */
  async function init() {
    if (!$('feedContainer')) return;
    rewireModalInputs();
    try {
      var sb = await getSb();
      var s = await sb.auth.getSession();
      if (!s.data.session) return; // auth-guard will redirect to login
      var user = s.data.session.user;

      var pr = await sb.from('profiles')
        .select('username, full_name, avatar_url, teach, learn')
        .eq('id', user.id).maybeSingle();

      ctx = { sb: sb, user: user, profile: pr.data || {} };
      paintSidebar();
      loadMyStats();
      await loadFeed();
    } catch (err) {
      logErr('dashboard-sync error:', err);
      toast('Could not load your feed: ' + (err.message || 'unknown error'), 'error');
      var c = $('feedContainer');
      if (c) c.innerHTML = '<div style="text-align:center;padding:60px 20px;color:var(--text-secondary);">Could not load the feed. Please refresh the page.</div>';
    }
  }

  init();
})();