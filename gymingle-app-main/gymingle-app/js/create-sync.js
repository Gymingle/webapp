/* =============================================
   GYMINGLE — create-sync.js
   Create.html ko asli Supabase se jorta hai:
   - post publish (photo/video Storage mein upload + posts table)
   - apni asli posts ki feed
   - like / save / delete / caption-location-link edit
   Load order (Create.html ke end mein):
     js/config.js -> js/auth-guard.js -> js/create-sync.js
   ============================================= */
(function () {
  'use strict';

  var BUCKET = 'posts';
  var MAX_IMAGE = 10 * 1024 * 1024; // 10 MB
  var MAX_VIDEO = 50 * 1024 * 1024; // 50 MB
  var ctx = null; // { sb, user, username, avatar }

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

  /* ---------- File objects ko draft mein sambhal ke rakho ---------- */
  window.fileToMediaObj = function (file) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var type = file.type.indexOf('video') === 0 ? 'video' : 'image';
      resolve({
        type: type, url: url, file: file,
        filter: 'Normal', adjustments: defaultAdjustments(), cropAspect: 'square'
      });
    });
  };

  /* ---------- DB row  ->  page ka post object ---------- */
  function toLocalPost(row, likes, liked, saved) {
    var media = Array.isArray(row.media) && row.media.length
      ? row.media
      : (row.image_url ? [{ type: 'image', url: row.image_url }] : []);
    media = media.map(function (m) {
      return {
        type: m.type || 'image',
        url: m.url,
        filter: m.filter || 'Normal',
        adjustments: m.adjustments || defaultAdjustments()
      };
    });
    return {
      id: row.id,
      username: ctx.username,
      avatar: ctx.avatar,
      media: media,
      caption: row.content || '',
      location: row.location || '',
      link: row.link || '',
      commentsOff: !!row.comments_off,
      hideLikes: !!row.hide_likes,
      likes: likes || 0,
      liked: !!liked,
      saved: !!saved,
      timestamp: new Date(row.created_at).getTime(),
      activeMediaIndex: 0
    };
  }

  async function loadMyPosts() {
    var res = await ctx.sb.from('posts').select('*')
      .eq('user_id', ctx.user.id)
      .order('created_at', { ascending: false })
      .limit(50);
    if (res.error) throw res.error;
    var rows = res.data || [];
    if (!rows.length) { posts = []; renderFeed(); return; }

    var ids = rows.map(function (r) { return r.id; });
    var likeCount = {}, likedByMe = {}, savedByMe = {};

    try {
      var lk = await ctx.sb.from('likes').select('post_id, user_id').in('post_id', ids);
      (lk.data || []).forEach(function (l) {
        likeCount[l.post_id] = (likeCount[l.post_id] || 0) + 1;
        if (l.user_id === ctx.user.id) likedByMe[l.post_id] = true;
      });
    } catch (e) { console.warn('likes load failed', e); }

    try {
      var sv = await ctx.sb.from('saved_posts').select('post_id')
        .eq('user_id', ctx.user.id).in('post_id', ids);
      (sv.data || []).forEach(function (s) { savedByMe[s.post_id] = true; });
    } catch (e) { console.warn('saves load failed', e); }

    posts = rows.map(function (r) {
      return toLocalPost(r, likeCount[r.id], likedByMe[r.id], savedByMe[r.id]);
    }).filter(function (p) { return p.media.length; });

    renderFeed();
  }

  /* ---------- Video upload with progress (XHR) ---------- */
  var VIDEO_WARN = 25 * 1024 * 1024; // 25 MB

  function setShareText(txt) {
    var el = document.querySelector('.sharing-step p');
    if (el) el.textContent = txt;
  }

  function uploadWithProgress(path, file, onProgress) {
    return new Promise(function (resolve, reject) {
      ctx.sb.auth.getSession().then(function (r) {
        var sess = r && r.data && r.data.session;
        if (!sess) throw new Error('Session expired. Please log in again.');
        var cfg = window.GymingleConfig;
        var safePath = path.split('/').map(encodeURIComponent).join('/');
        var form = new FormData();
        form.append('cacheControl', '31536000');
        form.append('', file);
        var xhr = new XMLHttpRequest();
        xhr.open('POST', cfg.SUPABASE_URL + '/storage/v1/object/' + BUCKET + '/' + safePath);
        xhr.setRequestHeader('Authorization', 'Bearer ' + sess.access_token);
        xhr.setRequestHeader('apikey', cfg.SUPABASE_ANON_KEY);
        xhr.setRequestHeader('x-upsert', 'false');
        xhr.upload.onprogress = function (e) {
          if (e.lengthComputable && onProgress) onProgress(e.loaded, e.total);
        };
        xhr.onload = function () {
          if (xhr.status >= 200 && xhr.status < 300) return resolve();
          var msg = 'Upload failed (' + xhr.status + ')';
          try { var j = JSON.parse(xhr.responseText); msg = j.message || j.error || msg; } catch (e) { /* ignore */ }
          reject(new Error(msg));
        };
        xhr.onerror = function () { reject(new Error('Network error while uploading. Check your internet.')); };
        xhr.ontimeout = function () { reject(new Error('Upload timed out.')); };
        xhr.send(form);
      }).catch(reject);
    });
  }

  /* ---------- PUBLISH ---------- */
  async function publishPostReal() {
    if (!ctx) { toast('Please wait, still loading your account', 'error'); return; }
    if (draft.caption.length > 2200) return;
    if (draft.link && !isLikelyValidUrl(draft.link)) { toast('Please fix the link before posting', 'error'); return; }
    if (!draft.media.length) { toast('Add at least one photo or video', 'error'); return; }

    for (var k = 0; k < draft.media.length; k++) {
      var f = draft.media[k].file;
      if (!f) continue;
      var limit = f.type.indexOf('video') === 0 ? MAX_VIDEO : MAX_IMAGE;
      if (f.size > limit) {
        toast((f.type.indexOf('video') === 0 ? 'Video' : 'Image') + ' is too large (max ' +
              (limit / 1024 / 1024) + ' MB)', 'error');
        return;
      }
    }

    var bigVideo = draft.media.filter(function (m) { return m.file && m.file.type.indexOf('video') === 0 && m.file.size > VIDEO_WARN; })[0];
    if (bigVideo && !window.confirm('This video is ' + Math.round(bigVideo.file.size / 1024 / 1024) +
        ' MB. On slow internet it can take several minutes. Continue?\n\nTip: a shorter or 720p video uploads much faster.')) return;

    currentStep = 'sharing';
    renderModal();

    try {
      var media = [];
      for (var i = 0; i < draft.media.length; i++) {
        var m = draft.media[i];
        var url = m.url;
        if (m.file) {
          var ext = (m.file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
          var path = ctx.user.id + '/' + Date.now() + '-' + i + '.' + ext;
          if (m.type === 'video') {
            var label = 'Uploading video' + (draft.media.length > 1 ? ' ' + (i + 1) + '/' + draft.media.length : '');
            setShareText(label + '… 0%');
            await uploadWithProgress(path, m.file, function (loaded, total) {
              var pct = Math.min(100, Math.round(loaded / total * 100));
              setShareText(label + '… ' + pct + '% (' + Math.round(loaded / 1048576) + '/' + Math.round(total / 1048576) + ' MB)');
            });
            setShareText('Finishing up…');
          } else {
            var up = await ctx.sb.storage.from(BUCKET).upload(path, m.file, {
              contentType: m.file.type, cacheControl: '31536000'
            });
            if (up.error) throw up.error;
          }
          url = ctx.sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
        }
        media.push({ type: m.type, url: url, filter: m.filter, adjustments: m.adjustments });
      }

      var firstImage = media.filter(function (x) { return x.type === 'image'; })[0];
      var ins = await ctx.sb.from('posts').insert({
        user_id: ctx.user.id,
        content: draft.caption,
        image_url: firstImage ? firstImage.url : null,
        media: media,
        location: draft.location || null,
        link: draft.link || null,
        comments_off: !!draft.commentsOff,
        hide_likes: !!draft.hideLikes
      }).select().single();
      if (ins.error) throw ins.error;

      posts.unshift(toLocalPost(ins.data, 0, false, false));
      renderFeed();
      currentStep = 'shared';
      renderModal();
    } catch (err) {
      console.error('Publish failed:', err);
      toast('Could not share post: ' + (err.message || 'try again'), 'error');
      currentStep = 'details';
      renderModal();
    }
  }

  /* ---------- LIKE / SAVE ---------- */
  async function toggleLikeReal(postId) {
    var p = posts.find(function (x) { return x.id === postId; });
    if (!p || !ctx) return;
    var was = p.liked;
    p.liked = !was;
    p.likes += p.liked ? 1 : -1;
    renderFeed();
    try {
      var r = p.liked
        ? await ctx.sb.from('likes').insert({ user_id: ctx.user.id, post_id: postId })
        : await ctx.sb.from('likes').delete().eq('user_id', ctx.user.id).eq('post_id', postId);
      if (r.error && r.error.code !== '23505') throw r.error;
    } catch (e) {
      console.error(e);
      p.liked = was; p.likes += was ? 1 : -1; renderFeed();
      toast('Could not update like', 'error');
    }
  }

  async function toggleSaveReal(postId) {
    var p = posts.find(function (x) { return x.id === postId; });
    if (!p || !ctx) return;
    var was = p.saved;
    p.saved = !was;
    toast(p.saved ? 'Saved to your collection' : 'Removed from saved');
    renderFeed();
    try {
      var r = p.saved
        ? await ctx.sb.from('saved_posts').insert({ user_id: ctx.user.id, post_id: postId })
        : await ctx.sb.from('saved_posts').delete().eq('user_id', ctx.user.id).eq('post_id', postId);
      if (r.error && r.error.code !== '23505') throw r.error;
    } catch (e) {
      console.error(e);
      p.saved = was; renderFeed();
      toast('Could not update saved', 'error');
    }
  }

  /* ---------- MENU: comments off / about / delete ---------- */
  async function toggleCommentsReal() {
    var p = posts.find(function (x) { return x.id === activeMenuPostId; });
    if (!p || !ctx) return;
    var was = p.commentsOff;
    p.commentsOff = !was;
    closePostMenu();
    renderFeed();
    try {
      var r = await ctx.sb.from('posts').update({ comments_off: p.commentsOff }).eq('id', p.id);
      if (r.error) throw r.error;
      toast(p.commentsOff ? 'Commenting turned off' : 'Commenting turned on');
    } catch (e) {
      console.error(e);
      p.commentsOff = was; renderFeed();
      toast('Could not update post', 'error');
    }
  }

  function showAboutReal() {
    toast((ctx ? ctx.username : 'You') + ' on Gymingle');
    closePostMenu();
  }

  function storagePathFromUrl(url) {
    var marker = '/object/public/' + BUCKET + '/';
    var i = String(url || '').indexOf(marker);
    if (i === -1) return null;
    return decodeURIComponent(String(url).slice(i + marker.length).split('?')[0]);
  }

  async function deletePostReal() {
    var id = activeMenuPostId;
    closePostMenu();
    if (!ctx) return;
    if (!confirm('Delete this post? This cannot be undone.')) return;
    var p = posts.find(function (x) { return x.id === id; });
    try {
      var r = await ctx.sb.from('posts').delete().eq('id', id);
      if (r.error) throw r.error;

      // storage se files bhi hata do (agar na hon to koi masla nahi)
      if (p) {
        var paths = p.media.map(function (m) { return storagePathFromUrl(m.url); }).filter(Boolean);
        if (paths.length) { try { await ctx.sb.storage.from(BUCKET).remove(paths); } catch (e) { /* ignore */ } }
      }
      posts = posts.filter(function (x) { return x.id !== id; });
      toast('Post deleted');
      renderFeed();
    } catch (e) {
      console.error(e);
      toast('Could not delete post: ' + (e.message || 'try again'), 'error');
    }
  }

  /* ---------- EDIT caption / location / link ---------- */
  async function saveEditFieldReal() {
    if (!editingPost || !ctx) return;
    var p = posts.find(function (x) { return x.id === editingPost.id; });
    if (!p) return;
    var val = document.getElementById('editFieldInput').value;
    var patch = {};

    if (editingPost.field === 'caption') {
      if (val.length > 2200) { toast('Caption is too long', 'error'); return; }
      patch.content = val;
    } else if (editingPost.field === 'location') {
      patch.location = val.trim() || null;
    } else if (editingPost.field === 'link') {
      if (val && !isLikelyValidUrl(val)) { toast('Please enter a valid link', 'error'); return; }
      patch.link = val.trim() || null;
    }

    try {
      var r = await ctx.sb.from('posts').update(patch).eq('id', p.id);
      if (r.error) throw r.error;
      if ('content' in patch)  p.caption  = patch.content;
      if ('location' in patch) p.location = patch.location || '';
      if ('link' in patch)     p.link     = patch.link || '';
      closeEditFieldModal();
      toast('Post updated');
      renderFeed();
    } catch (e) {
      console.error(e);
      toast('Could not update post: ' + (e.message || 'try again'), 'error');
    }
  }

  /* ---------- "john_doe" ki jagah asli username dikhao ---------- */
  function patchUserLabels() {
    if (!ctx) return;
    var body = document.getElementById('modalBody');
    if (!body) return;
    body.querySelectorAll('span, b').forEach(function (el) {
      if (el.children.length === 0 && el.textContent === 'john_doe') el.textContent = ctx.username;
    });
    body.querySelectorAll('img[alt="You"]').forEach(function (img) { img.src = ctx.avatar; });
  }

  var origRenderDetails = window.renderDetailsStep;
  if (typeof origRenderDetails === 'function') {
    window.renderDetailsStep = function () {
      var out = origRenderDetails.apply(this, arguments);
      patchUserLabels();
      return out;
    };
  }
  var origRefreshSummary = window.refreshReviewSummary;
  if (typeof origRefreshSummary === 'function') {
    window.refreshReviewSummary = function () {
      var out = origRefreshSummary.apply(this, arguments);
      patchUserLabels();
      return out;
    };
  }

  /* ---------- Page ke purane (nakli) functions replace karo ---------- */
  window.publishPost = publishPostReal;
  window.toggleLike = toggleLikeReal;
  window.toggleSave = toggleSaveReal;
  window.toggleCommentsFromMenu = toggleCommentsReal;
  window.showAboutAccount = showAboutReal;
  window.deletePostFromMenu = deletePostReal;
  window.saveEditField = saveEditFieldReal;

  /* ---------- INIT ---------- */
  async function init() {
    if (!document.getElementById('feedLayout')) return;
    try {
      var sb = await getSb();
      var s = await sb.auth.getSession();
      if (!s.data.session) return; // auth-guard redirect kar dega
      var user = s.data.session.user;

      var pr = await sb.from('profiles').select('username, full_name, avatar_url')
        .eq('id', user.id).maybeSingle();
      var prof = pr.data || {};
      var emailName = String(user.email || 'user').split('@')[0];
      var username = prof.username || emailName;
      var avatar = prof.avatar_url || avatarFallback(prof.full_name || username);

      ctx = { sb: sb, user: user, username: username, avatar: avatar };

      document.querySelectorAll('.nav-profile').forEach(function (img) { img.src = avatar; });

      await loadMyPosts();
    } catch (err) {
      console.error('create-sync error:', err);
      toast('Could not load your posts: ' + (err.message || 'unknown error'), 'error');
    }
  }

  init();
})();