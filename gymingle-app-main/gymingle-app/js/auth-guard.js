/* =============================================
   GYMINGLE — auth-guard.js
   1) Pages ko login ke bagair band karta hai
   2) "Log Out" ko asli Supabase signOut se jorta hai
   Needs: js/config.js loaded BEFORE this file,
   and this file must be the LAST script in the page.
   ============================================= */
(function () {
  'use strict';

  var LOGIN_PAGE = 'login.html';
  var REGISTER_PAGE = 'register.html';

  // Session verify hone tak page chhupa rahe (flash na ho)
  document.documentElement.style.visibility = 'hidden';

  async function getSb() {
    if (!window.GymingleConfig) {
      throw new Error('config.js is not loaded. Add <script src="js/config.js"> before auth-guard.js');
    }
    var existing = GymingleConfig.getClient();
    if (existing) return existing;
    await GymingleConfig.loadSupabase();
    return GymingleConfig.initSupabase();
  }

  // "Online / Active" status ke liye: last_active_at (max 2 minute mein ek dafa)
  async function touchPresence(sb, userId) {
    try {
      var k = 'gymingle_presence_ts', now = Date.now();
      if (now - Number(localStorage.getItem(k) || 0) < 120000) return;
      localStorage.setItem(k, String(now));
      await sb.from('profiles').update({ last_active_at: new Date(now).toISOString() }).eq('id', userId);
    } catch (e) { /* ignore */ }
  }

  // Accounts that have not finished registration can use only the registration page.
  // Returns true when the page is being redirected.
  async function requireCompleteProfile(sb, userId) {
    var r = await sb.from('profiles').select('profile_complete').eq('id', userId).single();
    if (r.error) {
      // Do not lock out everyone if the check itself fails; the error is logged
      console.error('Profile check failed:', r.error);
      return false;
    }
    if (r.data && r.data.profile_complete === false) {
      window.location.replace(REGISTER_PAGE);
      return true;
    }
    return false;
  }

  // Mobile right-side menu (js/side-panel.js) and the glass bar style (css/glass.css) on every app page
  function loadSidePanel() {
    if (!document.getElementById('gm-glass-css')) {
      var link = document.createElement('link');
      link.id = 'gm-glass-css';
      link.rel = 'stylesheet';
      link.href = 'css/glass.css';
      document.head.appendChild(link);
    }
    if (document.getElementById('gm-side-script')) return;
    var sc = document.createElement('script');
    sc.id = 'gm-side-script';
    sc.src = 'js/side-panel.js';
    document.body.appendChild(sc);
    if (!document.getElementById('gm-sound-script')) {
      var ss = document.createElement('script');
      ss.id = 'gm-sound-script';
      ss.src = 'js/sounds.js';
      document.body.appendChild(ss);
    }
    ['js/push-client.js', 'js/ui-polish.js', 'js/msg-badge.js', 'js/quick-post.js', 'js/stories.js', 'js/home-mobile.js', 'js/post-actions.js', 'js/call-ended.js', 'js/call-extras.js', 'js/bottom-nav.js', 'js/post-media.js', 'js/settings-relationship.js', 'js/post-text.js', 'js/profile-style.js', 'js/profile-actions.js', 'js/music-picker.js', 'js/profile-status.js', 'js/call-status.js'].forEach(function (src) {
      var id = 'gm-' + src.replace(/[^a-z]/g, '');
      if (document.getElementById(id)) return;
      var sc = document.createElement('script');
      sc.id = id;
      sc.src = src;
      document.body.appendChild(sc);
    });
    if (!document.getElementById('gm-live-script')) {
      var lv = document.createElement('script');
      lv.id = 'gm-live-script';
      lv.src = 'js/live-inbox.js';
      document.body.appendChild(lv);
    }
    if (!document.getElementById('gm-post-viewer-script')) {
      var pv = document.createElement('script');
      pv.id = 'gm-post-viewer-script';
      pv.src = 'js/post-viewer.js';
      document.body.appendChild(pv);
    }
    if (!document.getElementById('gm-call-script')) {
      var cs = document.createElement('script');
      cs.id = 'gm-call-script';
      cs.src = 'js/call-inbox.js';
      document.body.appendChild(cs);
    }
  }

  async function requireSession() {
    try {
      var sb = await getSb();
      var res = await sb.auth.getSession();
      if (!res.data.session) {
        window.location.replace(LOGIN_PAGE);
        return;
      }

      // Registration must be finished before any app page opens
      if (await requireCompleteProfile(sb, res.data.session.user.id)) return;

      // Baqi scripts ke liye: current logged-in user
      window.currentUser = res.data.session.user;
      touchPresence(sb, res.data.session.user.id);
      document.documentElement.style.visibility = '';
      loadSidePanel();

      // Kisi aur tab mein logout ho jaye to yahan bhi bahar
      sb.auth.onAuthStateChange(function (event) {
        if (event === 'SIGNED_OUT') window.location.replace(LOGIN_PAGE);
      });
    } catch (err) {
      console.error('Auth guard error:', err);
      window.location.replace(LOGIN_PAGE);
    }
  }

  async function logout() {
    if (!confirm('Are you sure you want to log out?')) return;
    try {
      var sb = await getSb();
      await sb.auth.signOut();
    } catch (err) {
      console.warn('signOut error:', err);
    }
    window.location.href = LOGIN_PAGE;
  }

  // Page ka purana (nakli) handleLogout replace karo
  window.handleLogout = logout;
  document.addEventListener('DOMContentLoaded', function () {
    window.handleLogout = logout;
  });

  requireSession();
})();