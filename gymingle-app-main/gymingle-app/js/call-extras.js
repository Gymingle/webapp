/* =============================================
   GYMINGLE — call-extras.js
   During a 1-1 call:
   - Switch from voice to video (camera turns on for both people)
   - Share screen: browser picker (tab, window or entire screen), a "Stop sharing" bar,
     and a small preview of what you share (bottom right)
   - Ending the call still works from the call screen
   Uses the live connection through window.gmRtc (exposed by messages-sync.js).
   Messenger page only. Loaded by auth-guard.js.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmCallExtras) return;
  window.__gmCallExtras = true;
  if (!/\/messages(\.html)?$/i.test(window.location.pathname)) return;

  var camTrack = null;      // camera track used for video calls (for restoring after share)
  var shareStream = null;   // screen capture stream while sharing
  var sharing = false;

  var st = document.createElement('style');
  st.textContent = [
    '#gmCxBtns{display:contents;}',
    '#callOverlay.has-video #callVideoStage.active{position:fixed !important;inset:0 !important;width:100vw !important;height:100vh !important;max-width:none !important;margin:0 !important;border-radius:0 !important;z-index:1210;background:#000;}',
    '#callOverlay.has-video #callVideoStage video.remote-video{width:100%;height:100%;object-fit:contain;background:#000;}',
    '#callOverlay.has-video .call-avatar-wrap,#callOverlay.has-video .call-type-label{display:none !important;}',
    '#callOverlay.has-video .call-top{position:fixed;top:16px;left:18px;z-index:1230;text-align:left;align-items:flex-start;}',
    '#callOverlay.has-video .call-name{margin-top:0;font-size:1.1rem;}',
    '#callOverlay.has-video .call-controls{position:fixed;left:0;right:0;bottom:22px;z-index:1230;}',
    '#callOverlay.has-video #callVideoStage.active .remote-placeholder{height:100%;}',
    '#gmSelfPreview{position:absolute;right:14px;bottom:14px;width:180px;height:240px;max-width:32vw;border-radius:14px;overflow:hidden;border:2px solid rgba(255,255,255,.8);background:#111;z-index:1220;display:none;cursor:grab;touch-action:none;box-shadow:0 8px 24px rgba(0,0,0,.4);transition:transform .25s ease;}',
    '#gmSelfPreview.on{display:block;}',
    '#gmSelfPreview.tucked{transform:translateX(calc(100% + 18px));}',
    '#gmSelfPreview video{width:100%;height:100%;object-fit:cover;background:#111;pointer-events:none;}',
    '#gmPipToggle{position:absolute;top:50%;left:-2px;transform:translateY(-50%);width:26px;height:44px;border:none;border-radius:0 12px 12px 0;background:rgba(0,0,0,.55);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:2;}',
    '#gmSelfPreview.tucked #gmPipToggle{left:-30px;border-radius:12px 0 0 12px;}',
    '#gmShareBar{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:1300;display:none;align-items:center;gap:14px;background:#fff;color:#111;border-radius:14px;padding:10px 14px;box-shadow:0 10px 30px rgba(0,0,0,.35);font-family:Inter,system-ui,sans-serif;font-size:.9rem;}',
    '#gmShareBar.on{display:flex;}',
    '#gmShareBar button{height:34px;padding:0 16px;border-radius:17px;border:none;background:#1a73e8;color:#fff;font-weight:700;cursor:pointer;}',
    '#gmSelfPreview{position:fixed;right:18px;bottom:96px;width:200px;height:130px;border-radius:12px;overflow:hidden;border:2px solid rgba(255,255,255,.7);background:#111;z-index:1290;display:none;}',
    '#gmSelfPreview.on{display:block;}',
    '#gmSelfPreview video{width:100%;height:100%;object-fit:contain;background:#111;}',
    '#gmCxBtns button.active-toggle{background:#fff;color:#111;}'
  ].join('');
  document.head.appendChild(st);

  // Buttons inside the call controls, before the red end button
  var controls = document.querySelector('#callOverlay .call-controls');
  var endBtn = controls && controls.querySelector('.end-call');
  var vidBtn = document.createElement('button');
  vidBtn.type = 'button';
  vidBtn.id = 'gmVidBtn';
  vidBtn.title = 'Switch to video';
  vidBtn.setAttribute('aria-label', 'Switch to video');
  vidBtn.innerHTML = '<i class="fas fa-video"></i>';
  var shBtn = document.createElement('button');
  shBtn.type = 'button';
  shBtn.id = 'gmShareBtn';
  shBtn.title = 'Share screen';
  shBtn.setAttribute('aria-label', 'Share screen');
  shBtn.innerHTML = '<i class="fas fa-desktop"></i>';
  if (controls && endBtn) {
    controls.insertBefore(vidBtn, endBtn);
    controls.insertBefore(shBtn, endBtn);
  }

  // "Stop sharing" bar and self preview
  var bar = document.createElement('div');
  bar.id = 'gmShareBar';
  bar.innerHTML = '<span id="gmShareText">You are sharing your screen</span><button type="button" id="gmStopShare">Stop sharing</button>';
  document.body.appendChild(bar);

  // Self view: lives inside the call video stage, can be dragged and hidden with the arrow
  var preview = document.createElement('div');
  preview.id = 'gmSelfPreview';
  preview.innerHTML = '<video autoplay muted playsinline></video><button type="button" id="gmPipToggle" aria-label="Hide my video"><i class="fas fa-chevron-right"></i></button>';
  var stageEl = document.getElementById('callVideoStage');
  (stageEl || document.body).appendChild(preview);
  setupPip();

  function toast(m, t) { try { showToast(m, t === 'error' ? 'error' : 'success'); } catch (e) { console.log(m); } }
  function pc() { return window.gmRtc && window.gmRtc.pc; }
  function connected() {
    var p = pc();
    return !!(p && p.connectionState === 'connected');
  }

  // Negotiate again (the other side answers automatically through the existing offer/answer code)
  async function renegotiate() {
    var p = pc();
    var offer = await p.createOffer();
    await p.setLocalDescription(offer);
    window.gmRtc.send(window.gmRtc.peer, { t: 'sdp', callId: window.gmRtc.id, sdp: p.localDescription });
  }

  function showStage() {
    var stage = document.getElementById('callVideoStage');
    if (stage) stage.classList.add('active');
    document.getElementById('callOverlay').classList.add('has-video');
    var lbl = document.getElementById('callTypeLabel');
    if (lbl) lbl.textContent = 'Video Call';
    var camBtn = document.getElementById('callCameraBtn');
    if (camBtn) camBtn.style.display = 'flex';
  }

  function sendCx(t) {
    window.gmRtc.send(window.gmRtc.peer, { t: t, callId: window.gmRtc.id });
  }

  // Voice -> video
  async function switchToVideo() {
    if (!connected()) { toast('Wait until the call is connected.', 'error'); return; }
    if (window.gmRtc.kind === 'video') return;
    try {
      var s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      camTrack = s.getVideoTracks()[0];
      var stream = window.gmRtc.stream;
      if (stream) stream.addTrack(camTrack);
      pc().addTrack(camTrack, stream || s);
      window.gmRtc.setKind('video');
      showStage();
      showSelf(camTrack);
      await renegotiate();
      sendCx('cx-video');
      toast('Video is on');
    } catch (e) {
      console.error('switch to video failed', e);
      toast('Could not turn on the camera.', 'error');
    }
  }

  function showSelf(track) {
    var v = preview.querySelector('video');
    v.srcObject = new MediaStream([track]);
    preview.classList.add('on');
  }

  // Share screen (browser picker: tab, window or entire screen)
  async function startShare() {
    if (!connected()) { toast('Wait until the call is connected.', 'error'); return; }
    if (sharing) return;
    var ds;
    try {
      ds = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    } catch (e) { return; }   // user cancelled the picker
    var screenTrack = ds.getVideoTracks()[0];
    shareStream = ds;
    try {
      var p = pc();
      var sender = p.getSenders().find(function (x) { return x.track && x.track.kind === 'video'; })
        || p.getSenders().find(function (x) { return !x.track; });
      if (sender) {
        camTrack = sender.track || null;
        await sender.replaceTrack(screenTrack);
      } else {
        await p.addTrack(screenTrack, window.gmRtc.stream || ds);
        await renegotiate();
      }
      sharing = true;
      window.gmRtc.setKind('video');
      showStage();
      showSelf(screenTrack);
      bar.classList.add('on');
      sendCx('cx-share');
      screenTrack.onended = stopShare;   // user pressed the browser's own "Stop sharing"
    } catch (e) {
      console.error('share failed', e);
      toast('Could not share your screen.', 'error');
      ds.getTracks().forEach(function (t) { t.stop(); });
      shareStream = null;
    }
  }

  async function stopShare() {
    if (!sharing) return;
    sharing = false;
    if (shareStream) { shareStream.getTracks().forEach(function (t) { t.stop(); }); shareStream = null; }
    try {
      var p = pc();
      var sender = p.getSenders().find(function (x) { return x.track && x.track.kind === 'video'; });
      if (sender) await sender.replaceTrack(camTrack || null);
    } catch (e) { console.error('stop share failed', e); }
    bar.classList.remove('on');
    if (camTrack && camTrack.readyState === 'live') showSelf(camTrack);
    else preview.classList.remove('on');
    sendCx('cx-share-off');
    toast('Screen sharing stopped');
  }

  // Drag the self view anywhere inside the call; the arrow tucks it to the side and back
  function setupPip() {
    var dragging = null;
    preview.addEventListener('pointerdown', function (e) {
      if (e.target.closest('#gmPipToggle')) return;
      var r = preview.getBoundingClientRect();
      var parent = preview.offsetParent || document.body;
      var pr = parent.getBoundingClientRect();
      dragging = { dx: e.clientX - r.left, dy: e.clientY - r.top, pr: pr };
      preview.style.right = 'auto';
      preview.style.bottom = 'auto';
      preview.setPointerCapture(e.pointerId);
    });
    preview.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var x = e.clientX - dragging.pr.left - dragging.dx;
      var y = e.clientY - dragging.pr.top - dragging.dy;
      var maxX = dragging.pr.width - preview.offsetWidth;
      var maxY = dragging.pr.height - preview.offsetHeight;
      preview.style.left = Math.max(0, Math.min(maxX, x)) + 'px';
      preview.style.top = Math.max(0, Math.min(maxY, y)) + 'px';
    });
    function endDrag() { dragging = null; }
    preview.addEventListener('pointerup', endDrag);
    preview.addEventListener('pointercancel', endDrag);
    preview.querySelector('#gmPipToggle').addEventListener('click', function (e) {
      e.stopPropagation();
      var tucked = preview.classList.toggle('tucked');
      var i = this.querySelector('i');
      i.className = tucked ? 'fas fa-chevron-left' : 'fas fa-chevron-right';
      this.setAttribute('aria-label', tucked ? 'Show my video' : 'Hide my video');
    });
  }

  // Messages from the other person (video on / sharing)
  window.gmRtcHook = function (p) {
    if (!p) return false;
    if (p.t === 'cx-video' || p.t === 'cx-share') {
      if (window.gmRtc.id && p.callId !== window.gmRtc.id) return true;
      window.gmRtc.setKind('video');
      showStage();
      window.gmRtc.attachRemote();
      if (p.t === 'cx-share') toast('The other person is sharing their screen');
      return true;
    }
    if (p.t === 'cx-share-off') {
      if (window.gmRtc.id && p.callId !== window.gmRtc.id) return true;
      toast('The other person stopped sharing');
      return true;
    }
    return false;
  };

  vidBtn.addEventListener('click', switchToVideo);
  shBtn.addEventListener('click', startShare);
  document.getElementById('gmStopShare').addEventListener('click', stopShare);

  // Show the extra buttons only while a call is connected
  setInterval(function () {
    var overlay = document.getElementById('callOverlay');
    var on = !!(overlay && overlay.classList.contains('active') && connected());
    vidBtn.style.display = on && window.gmRtc.kind !== 'video' ? 'flex' : 'none';
    shBtn.style.display = on ? 'flex' : 'none';
    if (!overlay || !overlay.classList.contains('active')) {
      if (sharing) stopShare();
      preview.classList.remove('on');
      bar.classList.remove('on');
    }
  }, 800);
})();