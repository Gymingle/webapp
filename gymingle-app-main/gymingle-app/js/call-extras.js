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

  var preview = document.createElement('div');
  preview.id = 'gmSelfPreview';
  preview.innerHTML = '<video autoplay muted playsinline></video>';
  document.body.appendChild(preview);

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