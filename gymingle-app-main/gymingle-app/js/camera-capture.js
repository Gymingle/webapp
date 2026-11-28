/* =============================================
   GYMINGLE - camera-capture.js  (camera photo, WhatsApp style)
   - Attachment > Camera opens the camera overlay (already in messages.html)
   - Shutter takes a photo, preview with Retake / Send
   - Send uploads the JPEG to the `chat-attachments` bucket and saves it as type 'image'
   - Overrides the placeholder camera functions from messages-sync.js and messages.html
   - Loaded after messages-sync.js in messages.html
   ============================================= */
(function () {
  'use strict';
    var closeStyle = document.createElement('style');
  closeStyle.textContent =
    '#cameraOverlay .camera-close{position:fixed;top:16px;right:16px;z-index:1300;width:44px;height:44px;' +
    'border-radius:50%;background:rgba(255,255,255,0.18);color:#fff;font-size:1.3rem;display:flex;' +
    'align-items:center;justify-content:center;cursor:pointer;border:none;}' +
    '#cameraOverlay .camera-close:hover{background:rgba(255,255,255,0.3);}';
  document.head.appendChild(closeStyle);
  if (typeof DB === 'undefined' || typeof chats === 'undefined') return;

  var stream = null;
  var blob = null;
  var previewUrl = null;
  var facing = 'environment';   // back camera first, like WhatsApp on phones

  function $(id) { return document.getElementById(id); }
  function setHint(text) { $('cameraHint').textContent = text; }

  function showLive() {
    $('cameraVideo').style.display = 'block';
    $('cameraPreviewImg').style.display = 'none';
    $('cameraLiveControls').style.display = 'flex';
    $('cameraPreviewActions').classList.remove('active');
  }
  function showPreview() {
    $('cameraVideo').style.display = 'none';
    $('cameraPreviewImg').style.display = 'block';
    $('cameraLiveControls').style.display = 'none';
    $('cameraPreviewActions').classList.add('active');
  }
  function stopStream() {
    if (stream) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
  }
  async function startStream() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setHint('Camera is not supported on this device.');
      return;
    }
    try {
      stopStream();
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
      $('cameraVideo').srcObject = stream;
      setHint('');
    } catch (e) {
      setHint('Camera access was denied. Enable it in your browser settings to take photos.');
    }
  }

  // Opens the camera overlay for the current chat
  window.openCameraCapture = async function () {
    if (!currentChatId) { showToast('Open a chat first', 'error'); return; }
    blob = null;
    showLive();
    setHint('Allow camera access to take a photo.');
    $('cameraOverlay').classList.add('active');
    await startStream();
  };

  window.flipCamera = function () {
    facing = facing === 'user' ? 'environment' : 'user';
    startStream();
  };

  window.closeCameraCapture = function () {
    $('cameraOverlay').classList.remove('active');
    stopStream();
    blob = null;
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
  };

  window.capturePhoto = function () {
    var video = $('cameraVideo');
    if (!video.videoWidth) { showToast('Camera is still starting up, try again', 'error'); return; }
    var canvas = $('cameraCanvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(function (b) {
      if (!b) return;
      blob = b;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(b);
      $('cameraPreviewImg').src = previewUrl;
      showPreview();
    }, 'image/jpeg', 0.92);
  };

  window.retakePhoto = function () {
    blob = null;
    showLive();
  };

  window.sendCapturedPhoto = async function () {
    if (!blob || !currentChatId) return;
    var chatId = currentChatId;
    var photo = blob;

    var client = GymingleConfig.getClient();
    var sess = await client.auth.getSession();
    var user = sess.data && sess.data.session ? sess.data.session.user : null;
    if (!user) { showToast('Please log in again.', 'error'); return; }

    var path = user.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '.jpg';
    window.closeCameraCapture();
    showToast('Sending photo...');

    var up = await client.storage.from('chat-attachments').upload(path, photo, { contentType: 'image/jpeg', cacheControl: '3600' });
    if (up.error) {
      console.error('camera upload failed', up.error);
      showToast('Could not upload the photo.', 'error');
      return;
    }
    var pub = client.storage.from('chat-attachments').getPublicUrl(path);

    var saved = await DB.sendMessage(chatId, {
      id: uid('m'), sender: 'me', type: 'image', url: pub.data.publicUrl, text: '',
      fileName: 'photo.jpg', fileSizeBytes: photo.size,
      time: nowTime(), status: 'sending', replyTo: null
    });
    if (!saved) return;

    var chat = chats.find(function (c) { return c.id === chatId; });
    if (currentChatId === chatId && chat) {
      renderMessages(chat);
      scrollToBottom();
    }
    renderChats();
  };
})();