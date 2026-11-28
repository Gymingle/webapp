/* =============================================
   GYMINGLE — unread-badge.js
   Sidebar/bottom "Tingles" badge ko real unread notifications count se bharta hai.
   Needs: js/config.js loaded before this file. Loaded on every page that has the badge.
   ============================================= */
(function () {
  'use strict';

  var sb = null, me = null, channel = null;

  async function getSb() {
    var existing = GymingleConfig.getClient();
    if (existing) return existing;
    await GymingleConfig.loadSupabase();
    return GymingleConfig.initSupabase();
  }

  function paint(count) {
    document.querySelectorAll('a[data-page="tingles"] .nav-badge, a[data-page="tingles"] .notif-badge').forEach(function (b) {
      b.textContent = count > 99 ? '99+' : String(count);
      b.style.display = count > 0 ? '' : 'none';
      b.setAttribute('aria-label', count + ' unread notifications');
    });
  }

  async function refresh() {
    if (!sb || !me) return;
    var r = await sb.from('notifications').select('id', { count: 'exact', head: true })
      .eq('user_id', me.id).eq('is_read', false);
    if (!r.error) paint(r.count || 0);
  }

  async function init() {
    if (!document.querySelector('a[data-page="tingles"] .nav-badge, a[data-page="tingles"] .notif-badge')) return;
    try {
      sb = await getSb();
      var s = await sb.auth.getSession();
      if (!s.data.session) return;   // auth-guard redirects
      me = s.data.session.user;
      await refresh();
      channel = sb.channel('unread-badge-' + me.id)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + me.id }, refresh)
        .subscribe();
      // Notifications page can ask for a refresh after it marks items read
      window.refreshUnreadBadge = refresh;
    } catch (e) { console.error('unread-badge error:', e); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();