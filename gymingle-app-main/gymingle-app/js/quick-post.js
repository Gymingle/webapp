/* =============================================
   GYMINGLE — quick-post.js
   - The Create (+) button opens a sheet: Camera, Gallery, then caption and Share
   - On Home and Tingles the bottom menu is hidden on phones (it shows on Profile and other pages)
   Loaded by auth-guard.js on every app page.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmQuickPost) return;
  window.__gmQuickPost = true;

  var sb = null, me = null, file = null, previewUrl = null;
  var path = window.location.pathname;
  var onCreatePage = /\/create(\.html)?$/i.test(path);

  var st = document.createElement('style');
  st.textContent =
    '@media (max-width:768px){ body.hide-nav .bottom-nav, body.hide-nav .mobile-bottom-nav, body.hide-nav nav.bottom-nav { display:none !important; } }' +
    '#qpSheet{position:fixed;inset:0;z-index:4500;display:none;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.6);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);}' +
    '#qpSheet.on{display:flex;animation:qpFade .18s ease;}' +
    '@keyframes qpFade{from{opacity:0;}to{opacity:1;}}' +
    '@keyframes qpPop{from{opacity:0;transform:translateY(12px) scale(.96);}to{opacity:1;transform:none;}}' +
    '#qpBox{width:min(360px,100%);background:var(--bg-card,#1a1a1a);color:var(--text-primary,#f5f5f5);border-radius:20px;padding:22px 20px 18px;font-family:Inter,system-ui,sans-serif;max-height:88vh;overflow:auto;box-sizing:border-box;box-shadow:0 24px 60px rgba(0,0,0,.45);border:1px solid var(--border-color,#2a2a2a);animation:qpPop .22s cubic-bezier(.16,1,.3,1);}' +
    '#qpBox h3{font-size:1.05rem;margin:0 0 16px;text-align:center;font-weight:700;}' +
    '.qp-opt{display:flex;align-items:center;justify-content:center;gap:12px;width:100%;height:52px;border:none;border-radius:14px;background:var(--bg-input,#2a2a2a);color:inherit;font:inherit;font-weight:600;margin-bottom:10px;cursor:pointer;padding:0 14px;transition:background .15s ease;}' +
    '.qp-opt:hover{background:var(--accent-light,rgba(246,177,110,.15));}' +
    '.qp-opt i{color:#F6B16E;width:22px;text-align:center;font-size:1.15rem;}' +
    '.qp-cancel{width:100%;height:46px;margin-top:4px;border:1px solid var(--border-color,#2a2a2a);border-radius:14px;background:transparent;color:var(--text-secondary,#aaa);font:inherit;font-weight:600;cursor:pointer;}' +
    '.qp-cancel:hover{color:var(--text-primary,#fff);}' +
    '#qpPrev{width:100%;max-height:48vh;object-fit:contain;border-radius:12px;background:#000;display:block;}' +
    '#qpCap{width:100%;min-height:70px;border-radius:12px;border:1px solid var(--border-color,#2a2a2a);background:var(--bg-input,#222);color:inherit;padding:10px 12px;font:inherit;margin-top:12px;resize:vertical;box-sizing:border-box;}' +
    '.qp-row{display:flex;gap:10px;margin-top:12px;}' +
    '.qp-row button{flex:1;height:46px;border-radius:12px;border:none;font:inherit;font-weight:700;cursor:pointer;}' +
    '#qpShare{background:#F6B16E;color:#1b1b1b;}' +
    '#qpBack{background:var(--bg-input,#2a2a2a);color:inherit;}' +
    '#qpMsg{font-size:.85rem;margin-top:10px;text-align:center;color:#f07878;min-height:1em;}' +
    '#qpBar{height:6px;border-radius:4px;background:var(--bg-input,#2a2a2a);overflow:hidden;margin-top:10px;display:none;}' +
    '#qpBar div{height:100%;width:0;background:#F6B16E;transition:width .15s linear;}';
  document.head.appendChild(st);

  /* ---------- the sheet ---------- */
  var sheet = document.createElement('div');
  sheet.id = 'qpSheet';
  sheet.innerHTML =
    '<div id="qpBox">' +
      '<div id="qpChoose">' +
        '<h3>New post</h3>' +
        '<button type="button" class="qp-opt" id="qpCamera"><i class="fas fa-camera"></i> Take photo or video</button>' +
        '<button type="button" class="qp-opt" id="qpGallery"><i class="fas fa-images"></i> Choose from gallery</button>' +
        '<button type="button" class="qp-cancel" id="qpCancel">Cancel</button>' +
      '</div>' +
      '<div id="qpCompose" style="display:none;">' +
        '<h3>New post</h3>' +
        '<div id="qpPreviewWrap"></div>' +
        '<input id="qpLoc" type="text" maxlength="100" placeholder="Add location (optional)" style="width:100%;height:44px;border-radius:12px;border:1px solid var(--border-color,#2a2a2a);background:var(--bg-input,#111);color:inherit;padding:0 12px;font:inherit;margin-bottom:10px;box-sizing:border-box;">' +
      '<textarea id="qpCap" maxlength="2200" placeholder="Write a caption... add #hashtags"></textarea>' +
        '<div id="qpBar"><div></div></div>' +
        '<div class="qp-row"><button type="button" id="qpBack">Back</button><button type="button" id="qpShare">Share</button></div>' +
        '<div id="qpMsg"></div>' +
      '</div>' +
    '</div>' +
    '<input type="file" id="qpFileCam" accept="image/*,video/*" capture="environment" hidden>' +
    '<input type="file" id="qpFileGal" accept="image/*,video/*" hidden>';
  document.body.appendChild(sheet);

  function $(id) { return document.getElementById(id); }
  function showChoose() {
    $('qpChoose').style.display = '';
    $('qpCompose').style.display = 'none';
    $('qpMsg').textContent = '';
  }
  function openSheet() {
    showChoose();
    file = null;
    sheet.classList.add('on');
  }
  function closeSheet() {
    sheet.classList.remove('on');
    file = null;
    $('qpCap').value = '';
    $('qpFileCam').value = '';
    $('qpFileGal').value = '';
  }

  function onPicked(f) {
    if (!f) return;
    var isImg = /^image\//.test(f.type), isVid = /^video\//.test(f.type);
    if (!isImg && !isVid) { $('qpMsg').textContent = 'Please choose a photo or video.'; return; }
    if (f.size > 100 * 1024 * 1024) { $('qpMsg').textContent = 'File is too large (max 100 MB).'; return; }
    file = f;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(f);
    $('qpPreviewWrap').innerHTML = isImg
      ? '<img id="qpPrev" src="' + previewUrl + '" alt="">'
      : '<video id="qpPrev" src="' + previewUrl + '" controls playsinline></video>';
    $('qpChoose').style.display = 'none';
    $('qpCompose').style.display = '';
    $('qpMsg').textContent = '';
  }

  $('qpCamera').addEventListener('click', function () { $('qpFileCam').click(); });
  $('qpGallery').addEventListener('click', function () { $('qpFileGal').click(); });
  $('qpCancel').addEventListener('click', closeSheet);
  $('qpBack').addEventListener('click', showChoose);
  $('qpFileCam').addEventListener('change', function () { onPicked(this.files && this.files[0]); });
  $('qpFileGal').addEventListener('change', function () { onPicked(this.files && this.files[0]); });
  sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });

  /* ---------- share: upload to the posts bucket and save the post ---------- */
  async function share() {
    if (!file || !sb || !me) return;
    var btn = $('qpShare');
    btn.disabled = true;
    $('qpMsg').textContent = '';
    var isImg = /^image\//.test(file.type);
    var ext = (file.name.split('.').pop() || (isImg ? 'jpg' : 'mp4')).toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    var fpath = me.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
    var bar = $('qpBar');
    bar.style.display = 'block';
    bar.firstChild.style.width = '40%';
    try {
      var up = await sb.storage.from('posts').upload(fpath, file, { contentType: file.type, cacheControl: '3600' });
      if (up.error) throw up.error;
      bar.firstChild.style.width = '90%';
      var url = sb.storage.from('posts').getPublicUrl(fpath).data.publicUrl;
      var caption = $('qpCap').value.trim();
      var media = [{ type: isImg ? 'image' : 'video', url: url, filter: 'Normal', adjustments: {} }];
      var ins = await sb.from('posts').insert({
        user_id: me.id, content: caption, location: ((($('qpLoc') && $('qpLoc').value) || '').trim()) || null, music_url: (window.gmMusicPick && window.gmMusicPick.url) || null, music_title: (window.gmMusicPick && window.gmMusicPick.title) || null, music_artist: (window.gmMusicPick && window.gmMusicPick.artist) || null, image_url: isImg ? url : null, media: media
      });
      if (ins.error) throw ins.error;
      bar.firstChild.style.width = '100%';
      closeSheet();
      try { showToast('Post shared!'); } catch (e) { /* ignore */ }
      setTimeout(function () {
        if (/\/dashboard(\.html)?$/i.test(window.location.pathname)) window.location.reload();
        else window.location.href = 'dashboard.html';
      }, 400);
    } catch (e) {
      console.error('quick post failed', e);
      $('qpMsg').textContent = 'Could not share: ' + ((e && e.message) || 'try again');
      bar.style.display = 'none';
    } finally {
      btn.disabled = false;
    }
  }
  $('qpShare').addEventListener('click', share);

  /* ---------- open the sheet from every Create button (not on the Create page) ---------- */
  document.addEventListener('click', function (e) {
    if (onCreatePage) return;
    var t = e.target;
    if (!t || !t.closest) return;
    var btn = t.closest('.nav-create, [data-page="create"], a[href="create.html"], a[href$="/create.html"]');
    if (!btn) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    openSheet();
  }, true);

  async function start() {
    sb = GymingleConfig.getClient();
    if (!sb) return;
    var s = await sb.auth.getSession();
    me = s.data.session && s.data.session.user;
  }
  start();
})();