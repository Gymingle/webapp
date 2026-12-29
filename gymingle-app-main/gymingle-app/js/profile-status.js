/* =============================================
   GYMINGLE — profile-status.js (profile page)
   Shows the relationship status under the bio, on your own profile and on every other profile:
   Single, In a relationship, Married, or Prefer not to say.
   If a user has not set a status, nothing is shown on their profile (you see "Status not set" only on your own).
   ============================================= */
(function () {
  'use strict';
  if (window.__gmProfileStatus) return;
  window.__gmProfileStatus = true;
  if (!/\/profile(\.html)?$/i.test(window.location.pathname)) return;

  var LABEL = {
    single: 'Single',
    in_relationship: 'In a relationship',
    married: 'Married',
    prefer_not_to_say: 'Prefers not to say'
  };
  var ICON = {
    single: 'fa-heart',
    in_relationship: 'fa-heart-circle-check',
    married: 'fa-ring',
    prefer_not_to_say: 'fa-user-lock'
  };

  var st = document.createElement('style');
  st.textContent = [
    '#gmRelPill{display:inline-flex;align-items:center;gap:6px;margin:6px 0 4px;padding:4px 12px;border-radius:999px;font-size:.8rem;font-weight:600;background:var(--accent-light,rgba(246,177,110,.14));color:var(--text-primary,#f5f5f5);border:1px solid var(--accent,#F6B16E);font-family:Inter,system-ui,sans-serif;}',
    '#gmRelPill i{color:#F6B16E;font-size:.8rem;}',
    '#gmRelPill.muted{opacity:.7;border-style:dashed;}'
  ].join('');
  document.head.appendChild(st);

  function $(id) { return document.getElementById(id); }

  function place(pill) {
    var anchor = $('profileBio') || $('profileName') || $('profileUsername');
    if (!anchor || !anchor.parentNode) return false;
    var old = $('gmRelPill');
    if (old) old.remove();
    anchor.insertAdjacentElement('afterend', pill);
    return true;
  }

  function show(status, isOwner) {
    var pill = document.createElement('div');
    pill.id = 'gmRelPill';
    if (status && LABEL[status]) {
      pill.innerHTML = '<i class="fas ' + ICON[status] + '"></i> ' + LABEL[status];
    } else if (isOwner) {
      pill.className = 'muted';
      pill.innerHTML = '<i class="fas fa-circle-question"></i> Relationship status not set';
    } else {
      return;
    }
    place(pill);
  }

  async function run() {
    var sb = GymingleConfig.getClient();
    if (!sb) return;
    var s = await sb.auth.getSession();
    var me = s.data.session && s.data.session.user;
    if (!me) return;
    var viewId = new URLSearchParams(window.location.search).get('id') || me.id;
    var isOwner = viewId === me.id;
    var r = await sb.from('profiles').select('relationship_status').eq('id', viewId).maybeSingle();
    if (r.error) return;
    var status = r.data && r.data.relationship_status;
    // wait for the page to draw its name and bio, then place the status under them
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      if (place(document.createElement('div')) || tries > 40) {
        clearInterval(t);
        show(status, isOwner);
      }
    }, 200);
  }

  run().catch(function (e) { console.warn('profile status failed', e); });
})();