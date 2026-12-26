/* =============================================
   GYMINGLE — settings-relationship.js (Settings page only)
   - Relationship status dropdown
   - Mingle is for singles: the "Show on Mingle" switch is disabled unless the status is Single
   The database also enforces this (migration 033).
   ============================================= */
(function () {
  'use strict';
  if (window.__gmRel) return;
  window.__gmRel = true;
  if (!/\/settings(\.html)?$/i.test(window.location.pathname)) return;

  var OPTIONS = [
    ['', 'Select your status'],
    ['single', 'Single'],
    ['in_relationship', 'In a relationship'],
    ['married', 'Married'],
    ['prefer_not_to_say', 'Prefer not to say']
  ];

  var st = document.createElement('style');
  st.textContent = [
    '#gmRelCard{background:var(--bg-card,#1a1a1a);border:1px solid var(--border-color,#2a2a2a);border-radius:16px;padding:16px;margin:0 0 16px;font-family:Inter,system-ui,sans-serif;color:var(--text-primary,#f5f5f5);}',
    '#gmRelCard h3{font-size:1rem;margin:0 0 4px;font-weight:700;}',
    '#gmRelCard p{font-size:.8rem;opacity:.7;margin:0 0 12px;line-height:1.4;}',
    '#gmRelCard select{width:100%;height:44px;border-radius:12px;border:1px solid var(--border-color,#2a2a2a);background:var(--bg-input,#111);color:inherit;padding:0 12px;font:inherit;}',
    '#gmRelCard .note{margin-top:10px;font-size:.8rem;color:#F6B16E;display:none;}',
    '#gmRelCard .note.on{display:block;}',
    '.gm-mingle-locked{opacity:.45;pointer-events:none;}'
  ].join('');
  document.head.appendChild(st);

  var sb = null, uid = null, card = null;

  function findMingleSwitch() {
    var inputs = document.querySelectorAll('input[type="checkbox"]');
    for (var i = 0; i < inputs.length; i++) {
      var row = inputs[i].closest('label, .setting-row, .toggle-row, .settings-item, li, div');
      if (row && /mingle/i.test(row.textContent || '')) return { input: inputs[i], row: row };
    }
    return null;
  }

  function applyLock(status) {
    var m = findMingleSwitch();
    var note = card.querySelector('.note');
    var single = status === 'single';
    if (m) {
      m.row.classList.toggle('gm-mingle-locked', !single);
      if (!single) m.input.checked = false;
    }
    note.classList.toggle('on', !single);
  }

  async function save(value) {
    var r = await sb.from('profiles').update({ relationship_status: value || null }).eq('id', uid);
    if (r.error) throw r.error;
  }

  async function build() {
    sb = GymingleConfig.getClient();
    var s = await sb.auth.getSession();
    uid = s.data.session && s.data.session.user && s.data.session.user.id;
    if (!uid) return;

    var p = await sb.from('profiles').select('relationship_status').eq('id', uid).maybeSingle();
    var current = (p.data && p.data.relationship_status) || '';

    card = document.createElement('div');
    card.id = 'gmRelCard';
    card.innerHTML =
      '<h3>Relationship status</h3>' +
      '<p>Mingle is for singles. Choose your status to decide if you can take part.</p>' +
      '<select id="gmRelSelect" aria-label="Relationship status">' +
        OPTIONS.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === current ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
      '</select>' +
      '<div class="note">Only Single users can be shown on Mingle. Your Mingle switch is turned off.</div>';

    var container = document.querySelector('main, .settings-container, .settings-page, .container') || document.body;
    container.insertBefore(card, container.firstChild);

    card.querySelector('#gmRelSelect').addEventListener('change', async function (e) {
      try {
        await save(e.target.value);
        applyLock(e.target.value);
        if (window.showToast) window.showToast('Relationship status saved');
      } catch (err) {
        console.error('save status failed', err);
        if (window.showToast) window.showToast('Could not save. Try again.', 'error');
      }
    });

    applyLock(current);
  }

  build().catch(function (e) { console.error('relationship card failed', e); });
})();