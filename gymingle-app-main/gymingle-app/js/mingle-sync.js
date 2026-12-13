/* =============================================
   GYMINGLE - mingle-sync.js  (Mingle)
   - Shows real profiles from the `profiles` table (no mock data)
   - Card photos come from the user's posts (fallback: avatar)
   - Like / Skip saved in `mingle_swipes` (supabase/migrations/003_mingle.sql)
   - Both users liked each other = "It's a match!" popup
   - Gender filter is strict: a profile with no gender is hidden when Male or Female is chosen
   - Age, distance and fitness goal filters ignore unknown (null) values
   - Cards already liked or skipped in this session never come back
   ============================================= */
(function () {
  'use strict';
  if (typeof PROFILE_DATA === 'undefined') return;

  var COLS = 'id,full_name,username,avatar_url,dob,age,gender,location,city,country,' +
             'fitness_goal,interests,teach,learn,bio,latitude,longitude,last_active_at,created_at';
  var sb = null, me = null, loading = true, warned = false, pending = {}, done = {};
  var origEmpty = window.renderEmptyState;

  // Remove the sample data; show a spinner until real profiles are loaded
  PROFILE_DATA.length = 0;
  window.renderEmptyState = function (container) {
    if (!loading && origEmpty) return origEmpty(container);
    container.innerHTML = '<div class="empty-state"><span class="empty-icon"><i class="fas fa-spinner fa-spin"></i></span>' +
      '<h3>Finding people for you...</h3><p>Loading profiles from the community.</p></div>';
  };

  function toast(msg) { try { showToast(msg); } catch (e) { console.log(msg); } }
  async function getSb() {
    var existing = GymingleConfig.getClient();
    if (existing) return existing;
    await GymingleConfig.loadSupabase();
    return GymingleConfig.initSupabase();
  }

  /* ---------- helpers ---------- */
  function norm(s) { return String(s || '').trim().toLowerCase().replace(/[\s-]+/g, '_'); }
  function toList(v) {
    if (typeof v === 'string' && v.trim().charAt(0) === '[') {
      try { v = JSON.parse(v); } catch (e) { /* not JSON, keep as text */ }
    }
    var arr = Array.isArray(v) ? v : String(v || '').split(/[,;#\n]+/);
    return arr.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
  }
  function ageFrom(dob, age) {
    if (dob) {
      var d = new Date(dob);
      if (!isNaN(d)) {
        var n = new Date(), a = n.getFullYear() - d.getFullYear(), m = n.getMonth() - d.getMonth();
        if (m < 0 || (m === 0 && n.getDate() < d.getDate())) a--;
        if (a > 0 && a < 120) return a;
      }
    }
    return age && age > 0 && age < 120 ? age : null;
  }
  function km(a, b, c, d) {
    if ([a, b, c, d].some(function (x) { return x == null || isNaN(Number(x)); })) return null;
    var R = 6371, rad = Math.PI / 180;
    var dLat = (c - a) * rad, dLon = (d - b) * rad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return Math.round(R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
  }
  function placeholder(name, w, h) {
    var letter = (String(name || 'G').trim().charAt(0) || 'G').toUpperCase().replace(/[&<>"']/g, 'G');
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '">' +
      '<rect width="100%" height="100%" fill="#262626"/><circle cx="' + (w / 2) + '" cy="' + (h / 2) + '" r="' + (Math.min(w, h) * 0.22) +
      '" fill="#F6B16E"/><text x="' + (w / 2) + '" y="' + (h / 2 + Math.min(w, h) * 0.09) +
      '" font-family="Arial,sans-serif" font-size="' + (Math.min(w, h) * 0.26) +
      '" font-weight="700" text-anchor="middle" fill="#262626">' + letter + '</text></svg>');
  }
  function postImages(row) {
    var out = [];
    if (Array.isArray(row.media)) {
      row.media.forEach(function (x) { if (x && x.type === 'image' && x.url) out.push(x.url); });
    }
    if (!out.length && row.image_url) out.push(row.image_url);
    return out;
  }
  function tagsOf(p) {
    var all = toList(p.interests).concat(toList(p.teach), toList(p.learn));
    var seen = {}, out = [];
    all.forEach(function (t) { var k = t.toLowerCase(); if (!seen[k]) { seen[k] = 1; out.push(t); } });
    return out;
  }
  function score(p, mine) {
    var mineTags = {};
    tagsOf(mine).forEach(function (t) { mineTags[t.toLowerCase()] = 1; });
    var s = 0;
    tagsOf(p).forEach(function (t) { if (mineTags[t.toLowerCase()]) s += 2; });
    if (p.fitness_goal && mine.fitness_goal && norm(p.fitness_goal) === norm(mine.fitness_goal)) s += 3;
    if (p.city && mine.city && norm(p.city) === norm(mine.city)) s += 2;
    if (p.avatar_url) s += 1;
    if (p.last_active_at && Date.now() - new Date(p.last_active_at).getTime() < 7 * 864e5) s += 1;
    return s + Math.random() * 0.5;
  }

  function toCard(row, imgs, mine) {
    var name = row.full_name || row.username || 'Gymingle user';
    var tags = tagsOf(row);
    if (!tags.length && row.fitness_goal) tags = [String(row.fitness_goal)];
    var place = row.city ? (row.city + (row.country ? ', ' + row.country : '')) : (row.location || 'Location not set');
    return {
      id: row.id,
      name: name,
      age: ageFrom(row.dob, row.age),
      avatar: row.avatar_url || placeholder(name, 100, 100),
      location: place,
      distance: km(mine.latitude, mine.longitude, row.latitude, row.longitude),
      images: imgs && imgs.length ? imgs : [row.avatar_url || placeholder(name, 600, 750)],
      interests: tags.slice(0, 6),
      fitnessGoal: norm(row.fitness_goal),   // empty string when not set
      gender: norm(row.gender),              // empty string when not set
      bio: row.bio || '',
      posts: 0, followers: 0, following: 0
    };
  }

  /* ---------- load ---------- */
  async function load() {
    sb = await getSb();
    var s = await sb.auth.getSession();
    me = s && s.data && s.data.session ? s.data.session.user : null;
    if (!me) return [];

    var r = await Promise.all([
      sb.from('profiles').select(COLS).neq('id', me.id).eq('profile_complete', true).eq('show_on_mingle', true).limit(300),
      sb.from('mingle_swipes').select('target_id').eq('user_id', me.id),
      sb.from('profiles').select('interests,teach,learn,fitness_goal,city,latitude,longitude').eq('id', me.id).maybeSingle()
    ]);
    if (r[0].error) throw r[0].error;
    if (r[1].error) tableError(r[1].error);

    var swiped = {};
    (r[1].data || []).forEach(function (x) { swiped[x.target_id] = true; });
    var mine = r[2].data || {};

    var ranked = (r[0].data || []).filter(function (p) { return !swiped[p.id]; })
      .map(function (p) { return { row: p, s: score(p, mine) }; })
      .sort(function (a, b) { return b.s - a.s; })
      .slice(0, 60);

    var ids = ranked.map(function (x) { return x.row.id; });
    var byUser = {};
    if (ids.length) {
      var pr = await sb.from('posts').select('user_id,image_url,media,created_at')
        .in('user_id', ids).order('created_at', { ascending: false }).limit(400);
      (pr.data || []).forEach(function (row) {
        var list = byUser[row.user_id] = byUser[row.user_id] || [];
        postImages(row).forEach(function (u) { if (list.length < 4) list.push(u); });
      });
    }
    return ranked.map(function (x) { return toCard(x.row, byUser[x.row.id], mine); });
  }

  function apply(cards) {
    loading = false;
    window.renderEmptyState = origEmpty;
    PROFILE_DATA.length = 0;
    cards.forEach(function (c) { PROFILE_DATA.push(c); });
    filteredProfiles = PROFILE_DATA.slice();
    currentProfileIndex = 0;
    renderProfile();
  }
  function whenReady(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  load().then(function (cards) { whenReady(function () { apply(cards); }); })
    .catch(function (e) {
      console.error('Mingle load failed:', e);
      whenReady(function () { apply([]); toast('Could not load profiles. Please refresh.'); });
    });

  /* ---------- skip cards already liked or skipped in this session ---------- */
  // Wrap the page's renderProfile so that the left arrow key cannot bring back a swiped card
  var origRenderProfile = window.renderProfile;
  window.renderProfile = function () {
    while (currentProfileIndex < filteredProfiles.length &&
           done[filteredProfiles[currentProfileIndex].id]) {
      currentProfileIndex++;
    }
    return origRenderProfile();
  };

  /* ---------- swipes ---------- */
  function tableError(err) {
    console.error('mingle_swipes:', err);
    if (!warned) {
      warned = true;
      toast('Likes are not being saved yet. Run 003_mingle.sql in Supabase.');
    }
  }
  async function saveSwipe(targetId, action) {
    if (!sb || !me) return { ok: false };
    try {
      var r = await sb.from('mingle_swipes').upsert(
        { user_id: me.id, target_id: targetId, action: action }, { onConflict: 'user_id,target_id' });
      if (r.error) { tableError(r.error); return { ok: false }; }
      if (action !== 'like') return { ok: true };
      var m = await sb.from('mingle_swipes').select('user_id')
        .eq('user_id', targetId).eq('target_id', me.id).eq('action', 'like').maybeSingle();
      return { ok: true, matched: !!(m && m.data) };
    } catch (e) { tableError(e); return { ok: false }; }
  }

  function showMatch(profile) {
    var ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;';
    var box = document.createElement('div');
    box.style.cssText = 'background:#1c1c1e;color:#fff;border:1px solid #F6B16E;border-radius:20px;padding:28px 24px;max-width:340px;width:100%;text-align:center;font-family:inherit;';
    var h = document.createElement('h2'); h.textContent = "It's a match!"; h.style.cssText = 'color:#F6B16E;margin:0 0 8px;';
    var p = document.createElement('p'); p.textContent = 'You and ' + profile.name + ' liked each other.'; p.style.cssText = 'margin:0 0 20px;opacity:.85;';
    var b1 = document.createElement('button'); b1.textContent = 'Send message';
    b1.style.cssText = 'display:block;width:100%;padding:12px;border:0;border-radius:999px;background:#F6B16E;color:#111;font-weight:700;cursor:pointer;margin-bottom:10px;';
    var b2 = document.createElement('button'); b2.textContent = 'Keep swiping';
    b2.style.cssText = 'display:block;width:100%;padding:12px;border:1px solid #F6B16E;border-radius:999px;background:transparent;color:#F6B16E;font-weight:700;cursor:pointer;';
    b1.onclick = function () { ov.remove(); window.messageProfile(profile.id); };
    b2.onclick = function () { ov.remove(); };
    box.appendChild(h); box.appendChild(p); box.appendChild(b1); box.appendChild(b2);
    ov.appendChild(box); document.body.appendChild(ov);
  }

  window.likeProfile = function (profileId) {
    var profile = filteredProfiles.find(function (p) { return p.id === profileId; });
    if (!profile || pending[profileId]) return;
    pending[profileId] = true;
    done[profileId] = true;
    toast('Liked ' + profile.name + '!');
    var btn = document.querySelector('.action-like');
    if (btn) btn.classList.add('liked');
    saveSwipe(profileId, 'like').then(function (res) {
      if (res.matched) setTimeout(function () { showMatch(profile); }, 700);
    });
    setTimeout(function () {
      var cur = filteredProfiles[currentProfileIndex];
      if (cur && cur.id === profileId) { currentProfileIndex++; renderProfile(); }
      delete pending[profileId];
    }, 600);
  };

  window.skipProfile = function () {
    var cur = filteredProfiles[currentProfileIndex];
    if (cur && !pending[cur.id]) { done[cur.id] = true; saveSwipe(cur.id, 'skip'); }
    currentProfileIndex++;
    renderProfile();
  };

  window.openFullProfile = function (profileId) {
    var p = PROFILE_DATA.find(function (x) { return x.id === profileId; });
    if (!p) { toast('Profile not found'); return; }
    setTimeout(function () { window.location.href = 'profile.html?id=' + encodeURIComponent(profileId); }, 200);
  };

  /* ---------- filters ---------- */
  window.applyFilters = function () {
    function val(id) { var el = document.getElementById(id); return el ? el.value : ''; }
    var gender = val('filterGender') || 'any';
    var minAge = parseInt(val('filterMinAge'), 10) || 18;
    var maxAge = parseInt(val('filterMaxAge'), 10) || 99;
    var distance = parseInt(val('filterDistance'), 10) || 0;
    var goal = val('filterFitnessGoal') || 'any';
    var interests = val('filterInterests').toLowerCase().split(',')
      .map(function (x) { return x.trim(); }).filter(Boolean);
    try {
      currentFilters = { gender: gender, minAge: minAge, maxAge: maxAge, distance: distance, fitnessGoal: goal, interests: interests };
    } catch (e) { /* ignore */ }

    filteredProfiles = PROFILE_DATA.filter(function (p) {
      if (done[p.id]) return false;
      // Strict gender: profiles with no gender set are hidden when Male or Female is chosen
      if (gender !== 'any' && p.gender !== gender) return false;
      // Age and distance: unknown values are not excluded
      if (p.age != null && (p.age < minAge || p.age > maxAge)) return false;
      if (distance > 0 && p.distance != null && p.distance > distance) return false;
      // Fitness goal: unknown values are not excluded
      if (goal !== 'any' && p.fitnessGoal && p.fitnessGoal !== goal) return false;
      // Interests: unknown values are not excluded
      if (interests.length && p.interests.length) {
        var ok = interests.some(function (t) {
          return p.interests.some(function (i) { return i.toLowerCase().indexOf(t) !== -1; });
        });
        if (!ok) return false;
      }
      return true;
    });
    currentProfileIndex = 0;
    closeFilters();
    renderProfile();
    toast('Found ' + filteredProfiles.length + ' profiles matching your filters');
  };

  /* ---------- swipe: drag the card to the right (like) or the left (skip) ----------
     The Like / Skip / Message buttons and text fields are not dragged. The photo arrows can be. Vertical scrolling still works. */
  (function setupSwipe() {
    var THRESHOLD = 100;   // pixels the card must move before it counts
    var drag = null;

    function cardOf(el) { return el && el.closest ? el.closest('.mingle-card') : null; }

    document.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      // Like / Skip / Message buttons and text fields are not dragged; the photo arrows are
      if (e.target.closest && e.target.closest('.card-actions, input, select, textarea, a')) return;
      var card = cardOf(e.target);
      if (!card) return;
      drag = { card: card, x: e.clientX, y: e.clientY, dx: 0, locked: false, pid: e.pointerId };
      card.style.touchAction = 'pan-y';
      card.style.transition = 'none';
    });

    document.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      var dy = e.clientY - drag.y;
      if (!drag.locked) {
        // Mostly vertical movement is a page scroll, not a swipe
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { drag = null; return; }
        if (Math.abs(dx) < 6) return;
        drag.locked = true;
        try { drag.card.setPointerCapture(drag.pid); } catch (err) { /* ignore */ }
      }
      drag.dx = dx;
      drag.card.style.transform = 'translateX(' + dx + 'px) rotate(' + (dx / 20) + 'deg)';
      drag.card.style.opacity = String(Math.max(0.5, 1 - Math.abs(dx) / 500));
    });

    function finish() {
      if (!drag) return;
      var d = drag;
      drag = null;
      d.card.style.transition = 'transform .25s ease, opacity .25s ease';
      if (!d.locked) { d.card.style.transform = ''; d.card.style.opacity = ''; return; }

      if (Math.abs(d.dx) >= THRESHOLD) {
        var cur = filteredProfiles[currentProfileIndex];
        var dir = d.dx > 0 ? 1 : -1;
        d.card.style.transform = 'translateX(' + (dir * window.innerWidth) + 'px) rotate(' + (dir * 25) + 'deg)';
        d.card.style.opacity = '0';
        setTimeout(function () {
          if (dir > 0 && cur) window.likeProfile(cur.id);
          else window.skipProfile();
        }, 220);
      } else {
        d.card.style.transform = '';
        d.card.style.opacity = '';
      }
    }

    document.addEventListener('pointerup', finish);
    document.addEventListener('pointercancel', finish);
  })();
})();