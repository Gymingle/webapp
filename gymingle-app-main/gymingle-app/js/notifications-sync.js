/* =============================================
   GYMINGLE — notifications-sync.js  (Tingles page, real data)
   - Loads my notifications from the `notifications` table (rows are created by DB triggers)
   - Feeds them into the page's existing renderer (renderNotifications)
   - Saves "read" and "follow back" to the database
   - Refreshes live when a new notification arrives
   Needs: js/config.js, js/auth-guard.js, and the page's own renderer.
   ============================================= */
(function () {
  'use strict';

  var sb = null, me = null, timer = null;

  function $(id) { return document.getElementById(id); }
  function toast(msg) { try { showToast(msg); } catch (e) { console.log(msg); } }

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

  function ago(ts) {
    var s = (Date.now() - ts) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    if (s < 604800) return Math.floor(s / 86400) + 'd ago';
    return new Date(ts).toLocaleDateString();
  }

  function actionText(row) {
    switch (row.type) {
      case 'like':    return 'liked your post';
      case 'comment': return 'commented on your post: ' + (row.body || '');
      case 'follow':  return 'started following you';
      case 'message': return row.body || '';
      case 'match':   return 'matched with you';
      case 'mingle_like': return 'liked your profile on Mingle';
      case 'follow_request': return 'requested to follow you';
      default:        return '';
    }
  }

  /* ---------- load + map to the renderer's shape ---------- */
  async function load() {
    var n = await sb.from('notifications')
      .select('id, type, actor_id, post_id, body, is_read, created_at')
      .eq('user_id', me.id).order('created_at', { ascending: false }).limit(100);
    if (n.error) throw n.error;
    var rows = n.data || [];

    var actorIds = Array.from(new Set(rows.map(function (r) { return r.actor_id; }).filter(Boolean)));
    var postIds = Array.from(new Set(rows.map(function (r) { return r.post_id; }).filter(Boolean)));

    var profiles = {}, posts = {}, iFollow = {};
    if (actorIds.length) {
      var p = await sb.from('profiles').select('id, username, full_name, avatar_url').in('id', actorIds);
      if (p.error) throw p.error;
      (p.data || []).forEach(function (x) { profiles[x.id] = x; });

      var f = await sb.from('follows').select('following_id')
        .eq('follower_id', me.id).in('following_id', actorIds);
      if (f.error) throw f.error;
      (f.data || []).forEach(function (x) { iFollow[x.following_id] = true; });
    }
    if (postIds.length) {
      var q = await sb.from('posts').select('id, image_url').in('id', postIds);
      if (q.error) throw q.error;
      (q.data || []).forEach(function (x) { posts[x.id] = x; });
    }

    return rows.map(function (r) {
      var pr = profiles[r.actor_id] || {};
      var name = pr.full_name || pr.username || 'Someone';
      var ts = new Date(r.created_at).getTime();
      return {
        id: r.id,
        type: r.type,
        actorId: r.actor_id,
        user: pr.username || '',
        userName: name,
        avatar: pr.avatar_url || avatarFallback(name),
        action: actionText(r),
        time: ago(ts),
        postThumb: (posts[r.post_id] && posts[r.post_id].image_url) || '',
        read: !!r.is_read,
        followBack: r.type === 'follow' ? !iFollow[r.actor_id] : false,
        commentLiked: false,
        timestamp: ts,
        iconType: r.type,
        messagePreview: r.type === 'message' ? (r.body || '') : '',
        groupName: ''
      };
    });
  }

  // Opening Tingles marks everything as seen (like Instagram); the badge goes to zero
  async function markAllRead() {
    var r = await sb.from('notifications').update({ is_read: true }).eq('user_id', me.id).eq('is_read', false);
    if (r.error) console.error('mark all read failed:', r.error);
    if (window.refreshUnreadBadge) window.refreshUnreadBadge();
  }

  function findN(id) {
    return (typeof allNotifications !== 'undefined' ? allNotifications : []).find(function (x) { return x.id === id; });
  }

  async function reload() {
    try {
      allNotifications = await load();
      var f = (typeof currentFilter !== 'undefined') ? currentFilter : 'all';
      if (typeof renderNotifications === 'function') renderNotifications(f);
      if (window.refreshUnreadBadge) window.refreshUnreadBadge();
    } catch (e) {
      console.error('notifications load failed:', e);
      var box = $('notificationsList');
      if (box) box.innerHTML = '<div style="text-align:center;padding:40px 20px;color:var(--text-secondary);">Could not load notifications.</div>';
    }
  }

  /* ---------- save actions to the database ---------- */
  async function markRead(id) {
    var r = await sb.from('notifications').update({ is_read: true }).eq('id', id).eq('user_id', me.id);
    if (r.error) console.error('mark read failed:', r.error);
    if (window.refreshUnreadBadge) window.refreshUnreadBadge();
  }

  function wrapActions() {
    // Notification tap: keep the page's behaviour, and save "read" to the database
    if (typeof window.handleNotifClick === 'function') {
      var origClick = window.handleNotifClick;
      window.handleNotifClick = function (id) {
        var n = findN(id);
        var saved = (n && !n.read) ? markRead(id) : Promise.resolve();
        var res = origClick(id);   // keeps the page's own read/toast behaviour
        if (!n || !n.actorId) return res;

        var target = null;
        if (n.type === 'message' || n.type === 'match') target = 'messages.html?user=' + encodeURIComponent(n.actorId);
        if (n.type === 'follow' || n.type === 'follow_request') target = 'profile.html?id=' + encodeURIComponent(n.actorId);

        if (target) {
          // Wait for the "read" update to be saved, then open the chat or profile
          saved.catch(function () { /* ignore */ }).then(function () {
            setTimeout(function () { window.location.href = target; }, 300);
          });
        }
        return res;
      };
    }

    // Follow back: create the follows row
    if (typeof window.toggleFollow === 'function') {
      var origFollow = window.toggleFollow;
      window.toggleFollow = async function (id) {
        var n = findN(id);
        var wasBack = n && n.followBack;
        origFollow(id);
        if (!n || !wasBack || !n.actorId) return;
        var r = await sb.from('follows').insert({ follower_id: me.id, following_id: n.actorId });
        if (r.error && r.error.code !== '23505') {
          console.error('follow back failed:', r.error);
          n.followBack = true;
          if (typeof renderNotifications === 'function') renderNotifications(currentFilter || 'all');
          toast('Could not follow. Try again.');
        }
        if (window.refreshUnreadBadge) window.refreshUnreadBadge();
      };
    }
  }

  async function init() {
    if (!$('notificationsList')) return;
    try {
      sb = await getSb();
      var s = await sb.auth.getSession();
      if (!s.data.session) return;   // auth-guard redirects
      me = s.data.session.user;
      wrapActions();
      await reload();
      await markAllRead();

      sb.channel('tingles-' + me.id)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + me.id }, function () {
          clearTimeout(timer);
          timer = setTimeout(reload, 300);
        })
        .subscribe();
    } catch (e) { console.error('notifications-sync error:', e); }
  }

  init();
})();