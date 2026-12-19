/* =============================================
   GYMINGLE — profile-sync.js
   Profile page + Edit Profile (settings.html) ko
   asli Supabase data se jorta hai, avatar upload,
   post grid (image + video), post open, aur delete (sirf owner ke liye).
   Load order (page ke end mein):
     js/config.js  ->  js/auth-guard.js  ->  js/profile-sync.js
   ============================================= */
(function () {
  'use strict';

  var BUCKET = 'avatars';
  var POST_BUCKET = 'posts';
  var VIDEO_RE = /\.(mp4|webm|mov|ogg|m4v)(\?|#|$)/i;
  var ctx = null;        // { sb, user, row, viewId, isOther, viewRow }
  var postsCache = {};  // post id -> post row (for the open modal)
  var openPost = null;  // post currently open in the modal

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function toast(msg, type) {
    try {
      if (typeof showToast === 'function') { showToast(msg, type === 'error' ? 'error' : 'success'); return; }
    } catch (e) { /* ignore */ }
    console.log(msg);
  }

  async function getSb() {
    if (!window.GymingleConfig) throw new Error('config.js is not loaded');
    var existing = GymingleConfig.getClient();
    if (existing) return existing;
    await GymingleConfig.loadSupabase();
    return GymingleConfig.initSupabase();
  }

  /* ---------- small helpers ---------- */
  function avatarFallback(name) {
    var letter = (String(name || 'G').trim().charAt(0) || 'G').toUpperCase();
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
      '<circle cx="32" cy="32" r="32" fill="#F6B16E"/>' +
      '<text x="32" y="42" font-family="Arial,sans-serif" font-size="28" font-weight="700" ' +
      'text-anchor="middle" fill="#262626">' + esc(letter) + '</text></svg>'
    );
  }

  function normalizeUrl(u) {
    u = String(u || '').trim();
    if (!u) return '#';
    return /^https?:\/\//i.test(u) ? u : 'https://' + u;
  }

  function linkIcon(url) {
    var u = String(url).toLowerCase();
    if (u.indexOf('youtube') > -1 || u.indexOf('youtu.be') > -1) return 'fab fa-youtube';
    if (u.indexOf('instagram') > -1) return 'fab fa-instagram';
    if (u.indexOf('facebook') > -1) return 'fab fa-facebook';
    if (u.indexOf('twitter') > -1 || u.indexOf('x.com') > -1) return 'fab fa-x-twitter';
    if (u.indexOf('linkedin') > -1) return 'fab fa-linkedin';
    if (u.indexOf('tiktok') > -1) return 'fab fa-tiktok';
    return 'fas fa-globe';
  }

  function ageFrom(dob) {
    if (!dob) return null;
    var d = new Date(dob);
    if (isNaN(d.getTime())) return null;
    var now = new Date();
    var age = now.getFullYear() - d.getFullYear();
    var m = now.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
    return age >= 0 && age < 130 ? age : null;
  }

  function emailName(user) {
    return String((user && user.email) || 'user').split('@')[0];
  }

  /* ---------- load / create profile row ---------- */
  async function loadProfile(sb, user) {
    var res = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (res.error) throw res.error;
    if (res.data) return res.data;

    var meta = user.user_metadata || {};
    var ins = await sb.from('profiles').insert({
      id: user.id,
      full_name: meta.full_name || meta.name || null,
      avatar_url: meta.avatar_url || null
    }).select().single();
    if (ins.error) throw ins.error;
    return ins.data;
  }

  function setNavAvatar(src) {
    document.querySelectorAll('.nav-profile').forEach(function (img) { img.src = src; });
  }

  /* =============================================
     PROFILE PAGE
     ============================================= */
  function tagsHtml(list) {
    if (!list || !list.length) {
      return '<span class="tg-tag" style="opacity:.6">Not added yet</span>';
    }
    return list.map(function (t) { return '<span class="tg-tag">' + esc(t) + '</span>'; }).join('');
  }

  async function countRows(sb, table, col, id) {
    var r = await sb.from(table).select('*', { count: 'exact', head: true }).eq(col, id);
    if (r.error) throw r.error;
    return r.count || 0;
  }

  async function renderProfilePage(c) {
    var sb = c.sb, user = c.user;
    var other = !!c.isOther;                    // kisi aur ka profile dekh rahe hain?
    var row = other ? c.viewRow : c.row;
    var targetId = other ? c.viewId : user.id;
    var name = row.full_name || (other ? 'Gymingle user' : emailName(user));
    var username = row.username || (other ? (row.full_name || 'gymingle_user') : emailName(user));

    if ($('profileUsername')) $('profileUsername').textContent = username;
    if ($('profileName'))     $('profileName').textContent = name;
    if ($('profileBio'))      $('profileBio').textContent = row.bio || 'No bio yet. Tap Edit Profile to add one.';
    // Teach & Grow: show what the user teaches and wants to learn (saved from Settings)
    function fillTeachTags(el, list, emptyHtml) {
      if (!el) return;
      var items = Array.isArray(list) ? list.filter(Boolean) : [];
      el.innerHTML = items.length
        ? items.map(function (t) { return '<span class="tg-tag">' + esc(t) + '</span>'; }).join('')
        : emptyHtml;
    }
    var emptyMain = '<span class="tg-empty">Not added yet</span>';
    var emptyTab = '<span class="tg-empty">Not added yet</span>';
    fillTeachTags($('teachValues'), row.teach, emptyMain);
    fillTeachTags($('learnValues'), row.learn, emptyMain);
    fillTeachTags($('teachTabTags'), row.teach, emptyTab);
    fillTeachTags($('learnTabTags'), row.learn, emptyTab);
    if ($('profileTagGrow')) {
      var tgShow = !!row.tag_grow_show && !!(row.tag_grow_text && String(row.tag_grow_text).trim());
      $('profileTagGrow').textContent = tgShow ? row.tag_grow_text : '';
      $('profileTagGrow').style.display = tgShow ? '' : 'none';
    }

    var src = row.avatar_url || avatarFallback(name);
    if ($('profileAvatar')) {
      $('profileAvatar').onerror = function () { this.onerror = null; this.src = avatarFallback(name); };
      $('profileAvatar').src = src;
    }
    setNavAvatar(c.row.avatar_url || avatarFallback(c.row.full_name || emailName(user)));

    var ageEl = $('profileAge');
    if (ageEl) {
      var age = ageFrom(row.dob);
      if (age !== null) { ageEl.textContent = '\u2022 ' + age + ' years old'; ageEl.style.display = ''; }
      else { ageEl.style.display = 'none'; }
    }

    if ($('profileHashtags')) {
      $('profileHashtags').innerHTML = (row.hashtags || []).map(function (h) {
        return '<span class="hashtag">#' + esc(String(h).replace(/^#/, '')) + '</span>';
      }).join('');
    }

    ['teachValues', 'teachTabTags'].forEach(function (id) { if ($(id)) $(id).innerHTML = tagsHtml(row.teach); });
    ['learnValues', 'learnTabTags'].forEach(function (id) { if ($(id)) $(id).innerHTML = tagsHtml(row.learn); });

    var linksEl = $('profileLinks');
    if (linksEl) {
      var links = Array.isArray(row.links) ? row.links : [];
      if (!links.length) { linksEl.style.display = 'none'; }
      else {
        linksEl.style.display = '';
        linksEl.innerHTML = links.map(function (l) {
          var url = normalizeUrl(l.url);
          return '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' +
                 '<i class="' + linkIcon(url) + '"></i> ' + esc(l.title || l.url) + '</a>';
        }).join('');
      }
    }

    if (other) {
      var cam = document.querySelector('.profile-avatar-edit');
      if (cam) cam.style.display = 'none';
      var gear = document.querySelector('.topbar-right .topbar-btn');
      if (gear) gear.style.display = 'none';
      setupFollowButton(c, targetId, username);
    } else {
      wireAvatarUpload(c);
    }

    // Stats + posts (alag se, taake error aaye to baqi page na ruke)
    try {
      ['postCount', 'followerCount', 'followingCount'].forEach(function (id) {
        if ($(id)) $(id).textContent = '–';
      });
      var counts = await Promise.all([
        countRows(sb, 'posts', 'user_id', targetId),
        countRows(sb, 'follows', 'following_id', targetId),
        countRows(sb, 'follows', 'follower_id', targetId)
      ]);
      if ($('postCount'))      $('postCount').textContent = counts[0];
      if ($('followerCount'))  $('followerCount').textContent = counts[1];
      if ($('followingCount')) $('followingCount').textContent = counts[2];
    } catch (e) { console.warn('Stats load failed:', e); }

    try { await renderMyPosts(c, targetId); } catch (e) { console.warn('Posts load failed:', e); }
  }

  /* ---------- post media helpers ---------- */
  // Post ka media (image ya video) aur uska type nikalta hai
  function postMedia(p) {
    var list = [];
    var m = p.media;
    if (typeof m === 'string' && (m.charAt(0) === '[' || m.charAt(0) === '{')) {
      try { m = JSON.parse(m); } catch (e) { /* keep string */ }
    }
    if (typeof m === 'string') {
      list.push({ url: m, type: '' });
    } else if (Array.isArray(m)) {
      m.forEach(function (x) {
        if (typeof x === 'string') list.push({ url: x, type: '' });
        else if (x && x.url) list.push({ url: x.url, type: String(x.type || '') });
      });
    } else if (m && m.url) {
      list.push({ url: m.url, type: String(m.type || '') });
    }
    if (p.image_url) list.push({ url: p.image_url, type: '' });

    for (var i = 0; i < list.length; i++) {
      var u = list[i];
      if (!u.url) continue;
      var isVideo = /video/i.test(u.type) || VIDEO_RE.test(u.url);
      return { url: u.url, isVideo: isVideo };
    }
    return null;
  }

  async function renderMyPosts(c, targetId) {
    var grid = $('postGrid');
    if (!grid) return;
    var res = await c.sb.from('posts')
      .select('id, user_id, content, image_url, media, created_at')
      .eq('user_id', targetId)
      .order('created_at', { ascending: false })
      .limit(60);
    if (res.error) throw res.error;
    var posts = res.data || [];

    postsCache = {};
    posts.forEach(function (p) { postsCache[p.id] = p; });

    if (!posts.length) {
      grid.innerHTML =
        '<div style="grid-column:1/-1;text-align:center;padding:40px 20px;color:var(--text-secondary);">' +
        '<i class="fas fa-camera" style="font-size:2.5rem;display:block;margin-bottom:12px;color:var(--text-muted);"></i>' +
        '<p>' + (c.isOther ? 'No posts yet.' : 'No posts yet. Start sharing your fitness journey!') + '</p></div>';
      return;
    }

    grid.innerHTML = posts.map(function (p) {
      var md = postMedia(p);
      var inner;
      if (md && md.isVideo) {
        inner = '<video class="post-thumb" src="' + esc(md.url) + '#t=0.1" muted playsinline preload="metadata"></video>' +
                '<span style="position:absolute;right:6px;bottom:6px;color:#fff;font-size:.9rem;' +
                'text-shadow:0 1px 3px rgba(0,0,0,.6);"><i class="fas fa-play"></i></span>';
      } else if (md) {
        inner = '<img class="post-thumb" src="' + esc(md.url) + '" alt="Post" loading="lazy">';
      } else {
        inner = '<div style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;' +
                'padding:8px;font-size:.8rem;text-align:center;overflow:hidden;">' +
                esc(String(p.content || '').slice(0, 80)) + '</div>';
      }
      return '<div class="post-thumb-container" data-post-id="' + esc(p.id) + '">' + inner + '</div>';
    }).join('');

    wirePostGrid();
  }

  /* ---------- open a post in the modal ---------- */
  function wirePostGrid() {
    var grid = $('postGrid');
    if (!grid) return;
    grid.onclick = function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-post-id]') : null;
      if (!el) return;
      var post = postsCache[el.getAttribute('data-post-id')];
      if (post) openPostModal(post);
    };
  }

  function canManage(post) {
    return !!ctx && !ctx.isOther && post.user_id === ctx.user.id;
  }

  function setModalButtons(owner) {
    var del = document.querySelector('.modal-btn.delete');
    var edit = document.querySelector('.modal-btn.edit');
    if (del) del.style.display = owner ? '' : 'none';
    if (edit) edit.style.display = owner ? '' : 'none';
  }

  function showModalMedia(post) {
    var img = $('modalImage');
    var md = postMedia(post);
    var vid = $('modalVideo');

    if (!vid) {
      vid = document.createElement('video');
      vid.id = 'modalVideo';
      vid.className = 'modal-image';
      vid.controls = true;
      vid.playsInline = true;
      vid.style.display = 'none';
      vid.style.aspectRatio = 'auto';
      vid.style.objectFit = 'contain';
      vid.style.background = '#000';
      vid.style.maxHeight = '60vh';
      if (img && img.parentNode) img.parentNode.insertBefore(vid, img);
    }

    if (md && md.isVideo) {
      if (img) { img.style.display = 'none'; img.removeAttribute('src'); }
      vid.src = md.url;
      vid.style.display = '';
    } else {
      vid.pause();
      vid.removeAttribute('src');
      vid.load();
      vid.style.display = 'none';
      if (img) {
        if (md) { img.src = md.url; img.style.display = ''; }
        else { img.removeAttribute('src'); img.style.display = 'none'; }
      }
    }
  }

  async function openPostModal(post) {
    openPost = post;

    showModalMedia(post);
    if ($('modalCaption')) $('modalCaption').textContent = post.content || '';
    if ($('modalLikes')) $('modalLikes').textContent = '...';
    if ($('modalComments')) $('modalComments').textContent = '...';
    if ($('modalShares')) $('modalShares').textContent = '0';

    setModalButtons(canManage(post));

    var overlay = $('postModalOverlay');
    if (overlay) overlay.classList.add('active');

    // Likes aur comments ki ginti (agar query fail ho to '-' dikhega)
    if (ctx && ctx.sb) {
      try {
        var likes = await countRows(ctx.sb, 'likes', 'post_id', post.id);
        if (openPost === post && $('modalLikes')) $('modalLikes').textContent = likes;
      } catch (e) { if ($('modalLikes')) $('modalLikes').textContent = '-'; }
      try {
        var comments = await countRows(ctx.sb, 'comments', 'post_id', post.id);
        if (openPost === post && $('modalComments')) $('modalComments').textContent = comments;
      } catch (e) { if ($('modalComments')) $('modalComments').textContent = '-'; }
    }
  }

  /* ---------- delete post (owner only) ---------- */
  function storagePathFromUrl(url) {
    if (!url || typeof url !== 'string') return null;
    var marker = '/storage/v1/object/public/' + POST_BUCKET + '/';
    var i = url.indexOf(marker);
    if (i === -1) return null;
    var path = url.slice(i + marker.length).split('?')[0];
    try { return decodeURIComponent(path); } catch (e) { return path; }
  }

  function postFileUrls(post) {
    var urls = [];
    if (post.image_url) urls.push(post.image_url);

    var m = post.media;
    if (typeof m === 'string' && (m.charAt(0) === '[' || m.charAt(0) === '{')) {
      try { m = JSON.parse(m); } catch (e) { /* keep as string */ }
    }
    if (typeof m === 'string') urls.push(m);
    else if (Array.isArray(m)) {
      m.forEach(function (x) {
        if (typeof x === 'string') urls.push(x);
        else if (x && typeof x.url === 'string') urls.push(x.url);
      });
    } else if (m && typeof m.url === 'string') {
      urls.push(m.url);
    }
    return urls;
  }

  async function removeStorageFiles(post) {
    var paths = [];
    postFileUrls(post).forEach(function (u) {
      var p = storagePathFromUrl(u);
      if (p && paths.indexOf(p) === -1) paths.push(p);
    });
    if (!paths.length) return;
    try {
      var r = await ctx.sb.storage.from(POST_BUCKET).remove(paths);
      if (r && r.error) console.warn('Storage cleanup failed:', r.error);
    } catch (e) {
      console.warn('Storage cleanup failed:', e);
    }
  }

  function closePostModalSafe() {
    if (typeof window.closePostModal === 'function') { window.closePostModal(); return; }
    var overlay = $('postModalOverlay');
    if (overlay) overlay.classList.remove('active');
  }

  async function deletePostReal() {
    if (!ctx || !openPost) return;
    var post = openPost;

    if (!canManage(post)) { toast('You can only delete your own posts', 'error'); return; }
    if (!window.confirm('Delete this post? This cannot be undone.')) return;

    var btn = document.querySelector('.modal-btn.delete');
    if (btn) btn.disabled = true;

    try {
      // 1) Database row pehle delete (agar ye fail ho to Storage files safe rahengi)
      var del = await ctx.sb.from('posts')
        .delete()
        .eq('id', post.id)
        .eq('user_id', ctx.user.id)
        .select('id');
      if (del.error) throw del.error;
      if (!del.data || !del.data.length) {
        throw new Error('Post was not deleted. Check the posts DELETE policy in Supabase.');
      }

      // 2) Storage files (best effort)
      await removeStorageFiles(post);

      // 3) UI update
      delete postsCache[post.id];
      openPost = null;
      closePostModalSafe();

      var countEl = $('postCount');
      if (countEl) countEl.textContent = Math.max(0, (parseInt(countEl.textContent, 10) || 0) - 1);

      await renderMyPosts(ctx, ctx.user.id);
      toast('Post deleted');
    } catch (err) {
      console.error('Delete post failed:', err);
      toast('Could not delete post: ' + (err.message || 'try again'), 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* ---------- avatar upload ---------- */
  function wireAvatarUpload(c) {
    var btn = document.querySelector('.profile-avatar-edit');
    if (!btn) return;

    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    document.body.appendChild(input);

    btn.onclick = function () { input.click(); };

    input.onchange = async function () {
      var file = input.files && input.files[0];
      if (!file) return;
      if (file.type.indexOf('image/') !== 0) { toast('Please choose an image file', 'error'); input.value = ''; return; }
      if (file.size > 3 * 1024 * 1024)       { toast('Image must be under 3 MB', 'error'); input.value = ''; return; }

      toast('Uploading photo...');
      try {
        var ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        var path = c.user.id + '/avatar.' + ext;

        var up = await c.sb.storage.from(BUCKET).upload(path, file, {
          upsert: true, contentType: file.type, cacheControl: '3600'
        });
        if (up.error) throw up.error;

        var pub = c.sb.storage.from(BUCKET).getPublicUrl(path);
        var url = pub.data.publicUrl + '?v=' + Date.now();

        var upd = await c.sb.from('profiles').update({ avatar_url: url }).eq('id', c.user.id);
        if (upd.error) throw upd.error;

        c.row.avatar_url = url;
        if ($('profileAvatar')) $('profileAvatar').src = url;
        setNavAvatar(url);
        toast('Profile photo updated');
      } catch (err) {
        console.error('Avatar upload failed:', err);
        toast('Upload failed: ' + (err.message || 'try again'), 'error');
      }
      input.value = '';
    };
  }

  /* =============================================
     EDIT PROFILE PAGE (settings.html)
     ============================================= */
  function editTagsHtml(list, removeFn) {
    return (list || []).map(function (t) {
      return '<span class="tg-tag">' + esc(t) + ' <button class="tg-remove" onclick="' + removeFn + '(this)">\u00d7</button></span>';
    }).join('');
  }

  function fillSettings(c) {
    var row = c.row;
    var name = row.full_name || '';

    if ($('editUsername'))  $('editUsername').value  = row.username || '';
    if ($('editFullName'))  $('editFullName').value  = name;
    if ($('editDob'))       $('editDob').value       = row.dob || '';
    if ($('editBio'))       $('editBio').value       = row.bio || '';
    if ($('editTagGrow'))   $('editTagGrow').value   = row.tag_grow_text || '';
    if ($('tagGrowCount'))  $('tagGrowCount').textContent = String((row.tag_grow_text || '').length);
    if ($('tagGrowShow'))   $('tagGrowShow').checked = !!row.tag_grow_show;
    if ($('editHashtags'))  $('editHashtags').value  = (row.hashtags || []).join(', ');
    if ($('editInterests')) $('editInterests').value = Array.isArray(row.interests) ? row.interests.join(', ') : (row.interests || '');
    if ($('editGender') && row.gender) $('editGender').value = row.gender;

    try { if (typeof updateBioCount === 'function') updateBioCount(); } catch (e) { /* ignore */ }

    try {
      if (row.is_private && typeof isPrivate !== 'undefined' && !isPrivate && typeof togglePrivacy === 'function') {
        togglePrivacy();
      }
    } catch (e) { /* ignore */ }

    if ($('teachTags')) $('teachTags').innerHTML = editTagsHtml(row.teach, 'removeTeachTag');
    if ($('learnTags')) $('learnTags').innerHTML = editTagsHtml(row.learn, 'removeLearnTag');

    if ($('linksContainer')) {
      var links = Array.isArray(row.links) ? row.links : [];
      $('linksContainer').innerHTML = links.map(function (l) {
        return '<div class="link-item"><div class="link-info">' +
               '<span class="link-title">' + esc(l.title) + '</span>' +
               '<span class="link-url">' + esc(l.url) + '</span></div>' +
               '<button class="link-remove" onclick="removeLink(this)"><i class="fas fa-times"></i></button></div>';
      }).join('');
    }

    setNavAvatar(row.avatar_url || avatarFallback(name || emailName(c.user)));
  }

  async function saveProfileReal() {
    if (!ctx) { toast('Please wait, profile is still loading', 'error'); return; }

    var bio = $('editBio').value;
    if (bio.length > 200) { toast('Bio exceeds 200 characters', 'error'); return; }

    var username = $('editUsername').value.trim().toLowerCase();
    if (!/^[a-z0-9_.]{3,20}$/.test(username)) {
      toast('Username: 3-20 characters, only letters, numbers, _ and .', 'error');
      return;
    }
    var fullName = $('editFullName').value.trim();
    if (fullName.length < 2) { toast('Please enter your full name', 'error'); return; }

    var seen = {};
    var hashtags = $('editHashtags').value.split(',')
      .map(function (h) { return h.trim().replace(/^#/, ''); })
      .filter(function (h) { if (!h || seen[h]) return false; seen[h] = true; return true; });

    function tagList(sel) {
      return Array.prototype.map.call(document.querySelectorAll(sel), function (t) {
        return t.textContent.replace('\u00d7', '').trim();
      }).filter(Boolean);
    }

    // A skill typed but not confirmed with Enter is saved too
    function tagListWithPending(sel, inputId) {
      var list = tagList(sel);
      var inp = document.getElementById(inputId);
      var pending = inp ? inp.value.trim() : '';
      if (pending && list.indexOf(pending) === -1) list.push(pending);
      return list;
    }

    var links = Array.prototype.map.call(document.querySelectorAll('#linksContainer .link-item'), function (item) {
      var t = item.querySelector('.link-title');
      var u = item.querySelector('.link-url');
      return { title: t ? t.textContent.trim() : '', url: u ? u.textContent.trim() : '' };
    }).filter(function (l) { return l.url; });

    var interestList = [];
    $('editInterests').value.split(',').forEach(function (s) {
      var t = s.trim();
      if (t && interestList.indexOf(t) === -1) interestList.push(t);
    });

    var priv = false;
    try { priv = (typeof isPrivate !== 'undefined') ? !!isPrivate : false; } catch (e) { /* ignore */ }

    var payload = {
      username: username,
      full_name: fullName,
      dob: $('editDob').value || null,
      bio: bio,
      gender: $('editGender').value || null,
      interests: interestList,
      hashtags: hashtags,
      is_private: priv,
      teach: tagListWithPending('#teachTags .tg-tag', 'editTeachInput'),
      learn: tagListWithPending('#learnTags .tg-tag', 'editLearnInput'),
      links: links
    };
    if ($('editTagGrow')) {
      var tgText = $('editTagGrow').value.trim();
      payload.tag_grow_text = tgText || null;
      payload.tag_grow_show = !!($('tagGrowShow') && $('tagGrowShow').checked) && !!tgText;
    }

    var saveBtn = document.querySelector('.save-btn');
    if (saveBtn) saveBtn.disabled = true;

    try {
      var res = await ctx.sb.from('profiles').update(payload).eq('id', ctx.user.id);
      if (res.error) {
        if (res.error.code === '23505') throw new Error('That username is already taken');
        throw res.error;
      }
      toast('Profile updated successfully!');
      setTimeout(function () { window.location.href = 'profile.html'; }, 800);
    } catch (err) {
      console.error('Save failed:', err);
      toast(err.message || 'Could not save profile', 'error');
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  /* =============================================
     FOLLOW BUTTON (doosron ka profile)
     ============================================= */
  async function setupFollowButton(c, targetId, displayName) {
    var btn = $('followBtn');
    var msg = $('msgBtn');
    var blk = $('blockBtn');
    var edit = $('editBtn');
    var note = $('privateNote');
    if (edit) edit.style.display = 'none';
    if (!btn) return;
    btn.style.display = '';
    if (msg) {
      msg.style.display = '';
      msg.onclick = function () {
        window.location.href = 'messages.html?user=' + encodeURIComponent(targetId) +
          '&name=' + encodeURIComponent(displayName || '');
      };
    }

    var state = { following: false, requested: false, isPrivate: false, blocked: false };
    try {
      var pr = await c.sb.from('profiles').select('is_private').eq('id', targetId).single();
      state.isPrivate = !!(pr.data && pr.data.is_private);
      var fr = await c.sb.from('follows').select('follower_id', { count: 'exact', head: true })
        .eq('follower_id', c.user.id).eq('following_id', targetId);
      state.following = (fr.count || 0) > 0;
      var rq = await c.sb.from('follow_requests').select('target_id')
        .eq('requester_id', c.user.id).eq('target_id', targetId);
      state.requested = (rq.data || []).length > 0;
      var bl = await c.sb.from('blocks').select('blocked_id')
        .eq('blocker_id', c.user.id).eq('blocked_id', targetId);
      state.blocked = (bl.data || []).length > 0;
    } catch (e) { console.warn('follow state failed', e); }

    function adjustFollowers(delta) {
      var fc = $('followerCount');
      if (fc) fc.textContent = Math.max(0, (parseInt(fc.textContent, 10) || 0) + delta);
    }

    function paint() {
      btn.style.display = state.blocked ? 'none' : '';
      if (state.following) {
        btn.innerHTML = '<i class="fas fa-user-check"></i> Following';
        btn.className = 'action-btn secondary';
      } else if (state.requested) {
        btn.innerHTML = '<i class="fas fa-clock"></i> Requested';
        btn.className = 'action-btn secondary';
      } else {
        btn.innerHTML = '<i class="fas fa-user-plus"></i> Follow';
        btn.className = 'action-btn primary';
      }
      if (note) note.style.display = (state.isPrivate && !state.following && !state.blocked) ? '' : 'none';
      if (blk) {
        blk.innerHTML = state.blocked ? '<i class="fas fa-ban"></i> Unblock' : '<i class="fas fa-ban"></i> Block';
        blk.style.display = '';
      }
    }
    paint();

    btn.onclick = async function () {
      btn.disabled = true;
      try {
        if (state.following) {
          var d = await c.sb.from('follows').delete().eq('follower_id', c.user.id).eq('following_id', targetId);
          if (d.error) throw d.error;
          state.following = false;
          adjustFollowers(-1);
          toast('Unfollowed ' + displayName);
        } else if (state.requested) {
          var cr = await c.sb.from('follow_requests').delete().eq('requester_id', c.user.id).eq('target_id', targetId);
          if (cr.error) throw cr.error;
          state.requested = false;
          toast('Request cancelled');
        } else if (state.isPrivate) {
          var ir = await c.sb.from('follow_requests').insert({ requester_id: c.user.id, target_id: targetId });
          if (ir.error && ir.error.code !== '23505') throw ir.error;
          state.requested = true;
          toast('Request sent to ' + displayName);
        } else {
          var ins = await c.sb.from('follows').insert({ follower_id: c.user.id, following_id: targetId });
          if (ins.error && ins.error.code !== '23505') throw ins.error;
          state.following = true;
          adjustFollowers(1);
          toast('Following ' + displayName);
        }
        paint();
      } catch (err) {
        console.error('Follow failed:', err);
        toast('Could not update: ' + (err.message || 'try again'), 'error');
      }
      btn.disabled = false;
    };

    if (blk) {
      blk.onclick = async function () {
        blk.disabled = true;
        try {
          if (state.blocked) {
            var ub = await c.sb.from('blocks').delete().eq('blocker_id', c.user.id).eq('blocked_id', targetId);
            if (ub.error) throw ub.error;
            state.blocked = false;
            toast('Unblocked ' + displayName);
          } else {
            var b1 = await c.sb.from('blocks').insert({ blocker_id: c.user.id, blocked_id: targetId });
            if (b1.error && b1.error.code !== '23505') throw b1.error;
            state.blocked = true;
            state.following = false;
            state.requested = false;
            await c.sb.from('follows').delete().eq('follower_id', c.user.id).eq('following_id', targetId);
            await c.sb.from('follow_requests').delete().eq('requester_id', c.user.id).eq('target_id', targetId);
            toast('Blocked ' + displayName);
          }
          paint();
        } catch (err) {
          console.error('Block failed:', err);
          toast('Could not update block.', 'error');
        }
        blk.disabled = false;
      };
    }
  }

  function shareProfileReal() {
    var targetId = ctx ? ctx.viewId : '';
    var base = window.location.origin + window.location.pathname;
    var link = targetId ? base + '?id=' + encodeURIComponent(targetId) : window.location.href;
    var who = (ctx && ctx.isOther) ? 'this Gymingle profile' : 'my Gymingle profile';
    if (navigator.share) {
      navigator.share({ title: 'Check out ' + who + '!', text: 'Join us on Gymingle!', url: link }).catch(function () {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(function () { toast('Profile link copied!'); },
        function () { toast('Could not copy the link', 'error'); });
    } else {
      toast(link);
    }
  }

  /* =============================================
     INIT
     ============================================= */
  async function init() {
    var isProfile  = !!$('profileUsername');
    var isSettings = !!$('editUsername');
    if (!isProfile && !isSettings) return;

    if (isSettings) window.saveProfile = saveProfileReal;
    if (isProfile) {
      /* Share Profile button was removed from the profile page */
      window.deletePost = deletePostReal;   // profile.html modal ka Delete button isi ko call karta hai
    }

    try {
      var sb = await getSb();
      var s = await sb.auth.getSession();
      if (!s.data.session) return; // auth-guard redirect kar dega
      var user = s.data.session.user;
      var row = await loadProfile(sb, user);
      ctx = { sb: sb, user: user, row: row, viewId: user.id, isOther: false };

      if (isProfile) {
        var viewId = new URLSearchParams(window.location.search).get('id');
        if (viewId && viewId !== user.id) {
          var vr = await sb.from('profiles').select('*').eq('id', viewId).maybeSingle();
          if (vr.error || !vr.data) {
            toast('This profile was not found', 'error');
            setTimeout(function () { window.location.href = 'dashboard.html'; }, 1200);
            return;
          }
          ctx.isOther = true;
          ctx.viewId = viewId;
          ctx.viewRow = vr.data;
        }
        await renderProfilePage(ctx);
      }
      if (isSettings) fillSettings(ctx);
    } catch (err) {
      console.error('profile-sync error:', err);
      toast('Could not load your profile: ' + (err.message || 'unknown error'), 'error');
    }
  }

  init();
})();