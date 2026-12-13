/* =============================================
   GYMINGLE — settings-extras.js
   Settings: Show on Mingle, Change password (verified with the current password),
   follow requests (approve or decline), and blocked accounts (unblock).
   Loaded by settings.html after config.js and auth-guard.js.
   ============================================= */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var sb = null, me = null;

  function say(t) { if (window.showToast) window.showToast(t); }

  async function getSb() {
    var existing = GymingleConfig.getClient();
    if (existing) return existing;
    await GymingleConfig.loadSupabase();
    return GymingleConfig.initSupabase();
  }

  function row(u, buttons) {
    var r = document.createElement('div');
    r.style.cssText = 'display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--border-light);';
    var img = document.createElement('img');
    img.src = u.avatar_url || ('https://ui-avatars.com/api/?name=' + encodeURIComponent(u.username || 'U') + '&background=F6B16E&color=fff&size=64');
    img.alt = '';
    img.style.cssText = 'width:42px;height:42px;border-radius:50%;object-fit:cover;flex-shrink:0;';
    var name = document.createElement('div');
    name.style.cssText = 'flex:1;min-width:0;';
    name.innerHTML = '<div style="font-weight:600;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>' +
      '<div style="font-size:0.8rem;color:var(--text-secondary);"></div>';
    name.firstChild.textContent = u.full_name || u.username || 'User';
    name.lastChild.textContent = '@' + (u.username || '');
    r.appendChild(img);
    r.appendChild(name);
    buttons.forEach(function (b) { r.appendChild(b); });
    return r;
  }

  function pill(label, primary, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'padding:8px 14px;border-radius:999px;font:inherit;font-size:0.85rem;font-weight:600;cursor:pointer;border:1px solid var(--border-color);' +
      (primary ? 'background:var(--accent);color:#1b1b1b;border-color:var(--accent);' : 'background:transparent;color:var(--text-primary);');
    b.addEventListener('click', onClick);
    return b;
  }

  async function loadProfilesFor(ids) {
    if (!ids.length) return {};
    var p = await sb.from('profiles').select('id,full_name,username,avatar_url').in('id', ids);
    var map = {};
    (p.data || []).forEach(function (x) { map[x.id] = x; });
    return map;
  }

  async function loadRequests() {
    var box = $('reqList');
    if (!box) return;
    var r = await sb.from('follow_requests').select('requester_id').eq('target_id', me.id);
    var ids = (r.data || []).map(function (x) { return x.requester_id; });
    box.innerHTML = '';
    if (!ids.length) {
      box.innerHTML = '<div style="color:var(--text-secondary);font-size:0.9rem;padding:8px 0;">No follow requests.</div>';
      return;
    }
    var map = await loadProfilesFor(ids);
    ids.forEach(function (id) {
      var u = map[id] || { id: id, username: 'user' };
      box.appendChild(row(u, [
        pill('Accept', true, async function () {
          var a = await sb.rpc('accept_follow_request', { p_requester: id });
          if (a.error) { say('Could not accept. Try again.'); return; }
          say('Request accepted');
          loadRequests();
        }),
        pill('Decline', false, async function () {
          var d = await sb.from('follow_requests').delete().eq('requester_id', id).eq('target_id', me.id);
          if (d.error) { say('Could not decline. Try again.'); return; }
          say('Request declined');
          loadRequests();
        })
      ]));
    });
  }

  async function loadBlocked() {
    var box = $('blockList');
    if (!box) return;
    var r = await sb.from('blocks').select('blocked_id').eq('blocker_id', me.id);
    var ids = (r.data || []).map(function (x) { return x.blocked_id; });
    box.innerHTML = '';
    if (!ids.length) {
      box.innerHTML = '<div style="color:var(--text-secondary);font-size:0.9rem;padding:8px 0;">No blocked accounts.</div>';
      return;
    }
    var map = await loadProfilesFor(ids);
    ids.forEach(function (id) {
      var u = map[id] || { id: id, username: 'user' };
      box.appendChild(row(u, [
        pill('Unblock', false, async function () {
          var d = await sb.from('blocks').delete().eq('blocker_id', me.id).eq('blocked_id', id);
          if (d.error) { say('Could not unblock. Try again.'); return; }
          say('Unblocked');
          loadBlocked();
        })
      ]));
    });
  }

  async function changePassword() {
    var msg = $('pwMsg');
    msg.style.color = '#f07878';
    msg.textContent = '';
    var cur = $('pwCurrent').value;
    var n1 = $('pwNew').value;
    var n2 = $('pwNew2').value;
    if (!cur) { msg.textContent = 'Enter your current password.'; return; }
    if (n1.length < 8) { msg.textContent = 'New password must be at least 8 characters long.'; return; }
    if (n1 !== n2) { msg.textContent = 'New passwords do not match.'; return; }
    if (n1 === cur) { msg.textContent = 'Choose a password different from the current one.'; return; }

    var btn = $('pwSave');
    btn.disabled = true;
    try {
      // Verify the current password first
      var v = await sb.auth.signInWithPassword({ email: me.email, password: cur });
      if (v.error) { msg.textContent = 'Current password is incorrect.'; return; }
      var u = await sb.auth.updateUser({ password: n1 });
      if (u.error) { msg.textContent = 'Could not change the password. Try again.'; return; }
      $('pwCurrent').value = '';
      $('pwNew').value = '';
      $('pwNew2').value = '';
      msg.style.color = '#4ade80';
      msg.textContent = 'Password changed. Use the new password next time you log in.';
    } catch (e) {
      console.error(e);
      msg.textContent = 'Something went wrong. Try again.';
    } finally {
      btn.disabled = false;
    }
  }

  async function init() {
    sb = await getSb();
    var s = await sb.auth.getSession();
    me = s.data.session && s.data.session.user;
    if (!me) return;

    var p = await sb.from('profiles').select('show_on_mingle').eq('id', me.id).single();
    var t = $('mingleToggle');
    if (t) {
      t.checked = !(p.data && p.data.show_on_mingle === false);
      t.addEventListener('change', async function () {
        var on = this.checked;
        var r = await sb.from('profiles').update({ show_on_mingle: on }).eq('id', me.id).select('id');
        if (r.error || !r.data || !r.data.length) {
          this.checked = !on;
          say('Could not save. Try again.');
          return;
        }
        say(on ? 'Your profile shows on Mingle' : 'Your profile is hidden from Mingle');
      });
    }

    if ($('pwSave')) $('pwSave').addEventListener('click', changePassword);
    loadRequests();
    loadBlocked();
  }

  init().catch(function (e) { console.error('settings extras failed:', e); });
})();