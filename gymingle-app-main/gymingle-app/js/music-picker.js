/* =============================================
   GYMINGLE — music-picker.js (Create box)
   "Add music" button under the caption:
   - Library: tracks from music_tracks (added by the owner in Supabase)
   - Upload: your own audio file (mp3, m4a, wav, ogg; up to 15 MB)
   The chosen track is kept in window.gmMusicPick, and quick-post.js saves it with the post.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmMusicPicker) return;
  window.__gmMusicPicker = true;
  window.gmMusicPick = null;

  var MAX_BYTES = 15 * 1024 * 1024;
  var sb = null, me = null, ready = false;

  var st = document.createElement('style');
  st.textContent = [
    '#qpMusicBtn{width:100%;height:44px;border-radius:12px;border:1px dashed var(--border-color,#2a2a2a);background:transparent;color:var(--text-primary,#f5f5f5);font:inherit;font-weight:600;cursor:pointer;margin-bottom:10px;display:flex;align-items:center;justify-content:center;gap:8px;}',
    '#qpMusicBtn:hover{background:var(--accent-light,rgba(246,177,110,.12));}',
    '#qpMusicChip{display:none;align-items:center;justify-content:space-between;gap:8px;background:var(--bg-input,#2a2a2a);border-radius:12px;padding:8px 12px;margin-bottom:10px;font-size:.85rem;color:var(--text-primary,#f5f5f5);}',
    '#qpMusicChip.on{display:flex;}',
    '#qpMusicChip button{background:none;border:none;color:inherit;cursor:pointer;font-size:1rem;}',
    '#gmMusicOv{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:4700;display:none;align-items:center;justify-content:center;padding:20px;}',
    '#gmMusicOv.on{display:flex;}',
    '#gmMusicBox{width:min(380px,100%);max-height:84vh;background:var(--bg-card,#1a1a1a);color:var(--text-primary,#f5f5f5);border-radius:18px;border:1px solid var(--border-color,#2a2a2a);display:flex;flex-direction:column;overflow:hidden;font-family:Inter,system-ui,sans-serif;}',
    '#gmMusicBox .hd{padding:14px 16px;border-bottom:1px solid var(--border-color,#2a2a2a);display:flex;justify-content:space-between;align-items:center;font-weight:700;}',
    '#gmMusicBox .hd button{background:none;border:none;color:inherit;font-size:1.2rem;cursor:pointer;}',
    '#gmMusicBox .tabs{display:flex;}',
    '#gmMusicBox .tabs button{flex:1;padding:10px;border:none;background:none;color:var(--text-secondary,#aaa);font:inherit;font-weight:600;cursor:pointer;border-bottom:2px solid transparent;}',
    '#gmMusicBox .tabs button.on{color:var(--text-primary,#fff);border-bottom-color:#F6B16E;}',
    '#gmMusicBox .body{overflow:auto;padding:8px 0;min-height:180px;}',
    '#gmMusicBox .row{display:flex;align-items:center;gap:10px;padding:10px 16px;}',
    '#gmMusicBox .row .t{flex:1;min-width:0;}',
    '#gmMusicBox .row .t b{display:block;font-size:.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '#gmMusicBox .row .t small{opacity:.65;font-size:.78rem;}',
    '#gmMusicBox .pl{width:34px;height:34px;border-radius:50%;border:none;background:var(--bg-input,#2a2a2a);color:inherit;cursor:pointer;flex-shrink:0;}',
    '#gmMusicBox .use{height:32px;padding:0 14px;border-radius:16px;border:none;background:#F6B16E;color:#1b1b1b;font-weight:700;cursor:pointer;flex-shrink:0;}',
    '#gmMusicBox .msg{padding:16px;font-size:.85rem;opacity:.75;text-align:center;}',
    '#gmMusicBox .up{padding:24px 16px;text-align:center;}',
    '#gmMusicBox .up label{display:inline-block;padding:12px 18px;border-radius:12px;background:var(--bg-input,#2a2a2a);cursor:pointer;font-weight:600;}',
    '#gmMusicBox .up input{display:none;}',
    '#gmMusicBox .up p{font-size:.8rem;opacity:.65;margin-top:12px;}'
  ].join('');
  document.head.appendChild(st);

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function toast(m, t) { try { showToast(m, t === 'error' ? 'error' : 'success'); } catch (e) { console.log(m); } }

  var preview = null, previewBtn = null;
  function stopPreview() {
    if (preview) { preview.pause(); preview = null; }
    if (previewBtn) { previewBtn.innerHTML = '<i class="fas fa-play"></i>'; previewBtn = null; }
  }

  function setChip(pick) {
    window.gmMusicPick = pick;
    var chip = document.getElementById('qpMusicChip');
    if (!chip) return;
    if (!pick) { chip.classList.remove('on'); chip.innerHTML = ''; return; }
    chip.innerHTML = '<span>♫ ' + esc(pick.title) + (pick.artist ? ' · ' + esc(pick.artist) : '') + '</span>' +
      '<button type="button" id="qpMusicRemove" aria-label="Remove music"><i class="fas fa-xmark"></i></button>';
    chip.classList.add('on');
    document.getElementById('qpMusicRemove').addEventListener('click', function () { setChip(null); });
  }

  function ensureOverlay() {
    var ov = document.getElementById('gmMusicOv');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'gmMusicOv';
    ov.innerHTML = '<div id="gmMusicBox">' +
      '<div class="hd"><span>Add music</span><button type="button" id="gmMusicX" aria-label="Close">&times;</button></div>' +
      '<div class="tabs"><button type="button" data-tab="lib" class="on">Library</button><button type="button" data-tab="up">Upload</button></div>' +
      '<div class="body" id="gmMusicBody"></div></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeOverlay(); });
    ov.querySelector('#gmMusicX').addEventListener('click', closeOverlay);
    ov.querySelectorAll('.tabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        ov.querySelectorAll('.tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
        showTab(b.getAttribute('data-tab'));
      });
    });
    return ov;
  }

  function closeOverlay() {
    stopPreview();
    var ov = document.getElementById('gmMusicOv');
    if (ov) ov.classList.remove('on');
  }

  function openOverlay() {
    var ov = ensureOverlay();
    ov.classList.add('on');
    ov.querySelectorAll('.tabs button').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-tab') === 'lib'); });
    showTab('lib');
  }

  async function showTab(name) {
    var body = document.getElementById('gmMusicBody');
    stopPreview();
    if (name === 'up') {
      body.innerHTML = '<div class="up"><label for="gmMusicFile"><i class="fas fa-music"></i> Choose audio file</label>' +
        '<input type="file" id="gmMusicFile" accept="audio/*">' +
        '<p>mp3, m4a, wav or ogg. Up to 15 MB.</p><div id="gmMusicUpMsg" class="msg"></div></div>';
      document.getElementById('gmMusicFile').addEventListener('change', uploadAudio);
      return;
    }
    body.innerHTML = '<div class="msg">Loading...</div>';
    try {
      if (!sb) sb = GymingleConfig.getClient();
      var r = await sb.from('music_tracks').select('id, title, artist, url').order('title', { ascending: true }).limit(200);
      if (r.error) throw r.error;
      var list = r.data || [];
      if (!list.length) {
        body.innerHTML = '<div class="msg">The library is empty for now.<br>Use Upload to add your own audio.</div>';
        return;
      }
      body.innerHTML = list.map(function (t) {
        return '<div class="row"><button type="button" class="pl" data-url="' + esc(t.url) + '" aria-label="Preview"><i class="fas fa-play"></i></button>' +
          '<div class="t"><b>' + esc(t.title) + '</b><small>' + esc(t.artist || '') + '</small></div>' +
          '<button type="button" class="use" data-id="' + esc(t.id) + '" data-title="' + esc(t.title) + '" data-artist="' + esc(t.artist || '') + '" data-url="' + esc(t.url) + '">Use</button></div>';
      }).join('');
      body.querySelectorAll('.pl').forEach(function (b) {
        b.addEventListener('click', function () { togglePreview(this, this.getAttribute('data-url')); });
      });
      body.querySelectorAll('.use').forEach(function (b) {
        b.addEventListener('click', function () {
          setChip({ url: this.getAttribute('data-url'), title: this.getAttribute('data-title'), artist: this.getAttribute('data-artist') });
          closeOverlay();
          toast('Music added');
        });
      });
    } catch (e) {
      console.error('music library failed', e);
      body.innerHTML = '<div class="msg">Could not load the library. Try again.</div>';
    }
  }

  function togglePreview(btn, url) {
    if (previewBtn === btn && preview) { stopPreview(); return; }
    stopPreview();
    preview = new Audio(url);
    previewBtn = btn;
    btn.innerHTML = '<i class="fas fa-pause"></i>';
    preview.play().catch(function () {});
    preview.addEventListener('ended', stopPreview);
  }

  async function uploadAudio() {
    var input = document.getElementById('gmMusicFile');
    var msg = document.getElementById('gmMusicUpMsg');
    var file = input && input.files && input.files[0];
    if (!file) return;
    if (!/^audio\//.test(file.type) && !/\.(mp3|m4a|wav|ogg|aac)$/i.test(file.name)) { msg.textContent = 'Please choose an audio file.'; return; }
    if (file.size > MAX_BYTES) { msg.textContent = 'File is larger than 15 MB.'; return; }
    try {
      if (!sb) sb = GymingleConfig.getClient();
      if (!me) { var s = await sb.auth.getSession(); me = s.data.session && s.data.session.user; }
      if (!me) throw new Error('Please sign in again.');
      msg.textContent = 'Uploading...';
      var ext = (file.name.split('.').pop() || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
      var path = me.id + '/music/' + Date.now() + '.' + ext;
      var up = await sb.storage.from('posts').upload(path, file, { contentType: file.type || 'audio/mpeg', cacheControl: '3600' });
      if (up.error) throw up.error;
      var url = sb.storage.from('posts').getPublicUrl(path).data.publicUrl;
      var title = file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'My audio';
      setChip({ url: url, title: title, artist: 'Uploaded audio' });
      closeOverlay();
      toast('Music added');
    } catch (e) {
      console.error('music upload failed', e);
      msg.textContent = 'Upload failed: ' + (e.message || 'try again');
    }
  }

  // Put the "Add music" button into the Create box, above the location box
  function addButton() {
    var loc = document.getElementById('qpLoc');
    if (!loc || document.getElementById('qpMusicBtn')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'qpMusicBtn';
    btn.innerHTML = '<i class="fas fa-music"></i> Add music';
    var chip = document.createElement('div');
    chip.id = 'qpMusicChip';
    loc.parentNode.insertBefore(btn, loc);
    loc.parentNode.insertBefore(chip, loc);
    btn.addEventListener('click', openOverlay);
    if (window.gmMusicPick) setChip(window.gmMusicPick);
  }

  new MutationObserver(addButton).observe(document.body, { childList: true, subtree: true });
  addButton();
})();