/* =============================================
   GYMINGLE - voice-record.js  (voice messages, WhatsApp style)
   - Mic button: click to start recording
   - While recording, the input bar is replaced by a recording bar:
     trash (discard), red dot + timer, live waveform, pause / resume, send
   - The waveform follows the real microphone level (AnalyserNode), smoothed
   - Trash discards the recording without uploading
   - Sent voice notes show as a bubble: play / pause, waveform with progress,
     duration and time. Only one voice note plays at a time.
   - Stored in the `chat-attachments` bucket and the messages table (type 'voice')
   - Loaded after messages-sync.js in messages.html
   ============================================= */
(function () {
  'use strict';
  if (typeof DB === 'undefined' || typeof chats === 'undefined') return;

  var MAX_BYTES = 10 * 1024 * 1024;
  var REC_BARS = 36;
  var BAR_MIN = 3, BAR_MAX = 26;   // px, fixed box height keeps the layout still

  var rec = null, recStream = null, recChunks = [], recChatId = null;
  var accMs = 0, segStart = 0, paused = false, discard = false, recDur = 0;
  var timerId = null, waveId = null;
  var audioCtx = null, analyser = null, levelBuf = null, barLevels = [];
  var currentAudio = null, currentPlayer = null;

  var inputArea = document.querySelector('.chat-input-area');
  var sendEl = document.getElementById('sendBtn');
  if (!inputArea || !sendEl) return;

  /* ---------- styles ---------- */
  var style = document.createElement('style');
  style.textContent = [
    '#recBar{display:none;align-items:center;gap:12px;padding:10px 14px;background:var(--bg-card);border-top:1px solid var(--border-color);flex-shrink:0;}',
    '#recBar.active{display:flex;}',
    '.rec-btn{background:none;border:none;color:var(--text-secondary);width:40px;height:40px;border-radius:50%;cursor:pointer;font-size:1.1rem;display:flex;align-items:center;justify-content:center;flex-shrink:0;}',
    '.rec-btn:hover{background:var(--accent-light);color:var(--accent);}',
    '.rec-btn.trash:hover{color:var(--like-red);}',
    '#recSend{background:#00a884;color:#fff;}',
    '#recSend:hover{background:#008f6f;color:#fff;}',
    '#recDot{width:10px;height:10px;border-radius:50%;background:#ed4956;flex-shrink:0;animation:recBlink 1s infinite;}',
    '@keyframes recBlink{50%{opacity:0.2;}}',
    '#recTime{font-size:0.95rem;font-weight:600;min-width:46px;font-variant-numeric:tabular-nums;color:var(--text-primary);}',
    '#recWave{flex:1;display:flex;align-items:center;justify-content:center;gap:2px;height:32px;min-width:0;overflow:hidden;}',
    '#recWave span{width:3px;border-radius:2px;background:var(--text-muted);height:3px;transition:height 0.1s linear;flex-shrink:0;}',
    '#recWave span.live{background:var(--accent);}',
    '.vm-player{display:flex;align-items:center;gap:8px;min-width:220px;max-width:280px;}',
    '.vm-play{background:var(--accent);color:#fff;border:none;width:36px;height:36px;border-radius:50%;cursor:pointer;flex-shrink:0;display:flex;align-items:center;justify-content:center;}',
    '.vm-wave{flex:1;display:flex;align-items:center;gap:2px;height:30px;min-width:0;}',
    '.vm-wave span{width:3px;border-radius:2px;background:var(--text-muted);opacity:0.6;flex-shrink:0;}',
    '.vm-wave span.played{background:var(--accent);opacity:1;}',
    '.vm-time{font-size:0.7rem;color:var(--text-secondary);min-width:34px;text-align:right;font-variant-numeric:tabular-nums;}',
    '.vm-foot{display:flex;justify-content:flex-end;align-items:center;gap:4px;font-size:0.62rem;color:var(--text-muted);margin-top:4px;}',
    '.msg-wrapper.received .vm-foot{justify-content:flex-start;}',
    '@media (max-width: 768px){ body.rec-on .bottom-nav, body.rec-on .mobile-bottom-nav, body.rec-on nav.bottom-nav { display: none !important; } }',
    '#recBar{position:relative;z-index:5;}'
  ].join('\n');
  document.head.appendChild(style);

  /* ---------- mic button (before Send) ---------- */
  var micBtn = document.createElement('button');
  micBtn.type = 'button';
  micBtn.id = 'voiceBtn';
  micBtn.className = 'ci-btn';
  micBtn.title = 'Voice message';
  micBtn.setAttribute('aria-label', 'Record voice message');
  micBtn.innerHTML = '<i class="fas fa-microphone"></i>';
  sendEl.parentElement.insertBefore(micBtn, sendEl);

  /* ---------- recording bar (shown instead of the input bar) ---------- */
  var recBar = document.createElement('div');
  recBar.id = 'recBar';
  recBar.innerHTML =
    '<button type="button" class="rec-btn trash" id="recTrash" aria-label="Delete recording" title="Delete"><i class="fas fa-trash"></i></button>' +
    '<span id="recDot"></span>' +
    '<span id="recTime">0:00</span>' +
    '<div id="recWave"></div>' +
    '<button type="button" class="rec-btn" id="recPause" aria-label="Pause recording" title="Pause"><i class="fas fa-pause"></i></button>' +
    '<button type="button" class="rec-btn" id="recSend" aria-label="Send voice message" title="Send"><i class="fas fa-paper-plane"></i></button>';
  inputArea.insertAdjacentElement('afterend', recBar);

  var recWave = document.getElementById('recWave');
  for (var i = 0; i < REC_BARS; i++) {
    recWave.appendChild(document.createElement('span'));
    barLevels.push(0);
  }
  var recTime = document.getElementById('recTime');
  var recDot = document.getElementById('recDot');
  var recPauseBtn = document.getElementById('recPause');

  /* ---------- helpers ---------- */
  function fmtSec(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function elapsedSec() {
    return (accMs + (paused ? 0 : Date.now() - segStart)) / 1000;
  }
  function pickMime() {
    var list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/mp4'];
    for (var k = 0; k < list.length; k++) {
      if (MediaRecorder.isTypeSupported(list[k])) return list[k];
    }
    return '';
  }
  function toastMsg(msg, type) {
    try { showToast(msg, type || 'success'); } catch (e) { console.log(msg); }
  }
  // Deterministic waveform heights from a seed, so each voice note looks the same on every render
  function seedBars(seed, n) {
    var h = 2166136261;
    for (var c = 0; c < seed.length; c++) {
      h ^= seed.charCodeAt(c);
      h = Math.imul(h, 16777619) >>> 0;
    }
    var out = [];
    for (var j = 0; j < n; j++) {
      h = (Math.imul(h, 1103515245) + 12345) >>> 0;
      out.push(25 + (h % 75));
    }
    return out;
  }

  /* ---------- live microphone level ---------- */
  function startAnalyser(stream) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
      var src = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.6;
      src.connect(analyser);
      levelBuf = new Uint8Array(analyser.fftSize);
    } catch (e) {
      analyser = null;   // no analyser: the bars simply stay low
    }
  }
  function stopAnalyser() {
    try { if (audioCtx) audioCtx.close(); } catch (e) { /* ignore */ }
    audioCtx = null;
    analyser = null;
    levelBuf = null;
  }
  // Volume of the mic right now, 0..1 (RMS of the time-domain samples)
  function micLevel() {
    if (!analyser || !levelBuf) return 0;
    analyser.getByteTimeDomainData(levelBuf);
    var sum = 0;
    for (var k = 0; k < levelBuf.length; k++) {
      var v = (levelBuf[k] - 128) / 128;
      sum += v * v;
    }
    var rms = Math.sqrt(sum / levelBuf.length);
    return Math.min(1, rms * 4);   // boost quiet speech a little
  }

  /* ---------- recording UI ---------- */
  function showRecBar(on) {
    recBar.classList.toggle('active', on);
    document.body.classList.toggle('rec-on', on);
    inputArea.style.display = on ? 'none' : '';
    if (!on) {
      var box = inputArea.querySelector('textarea, input[type="text"], input:not([type])');
      if (box) setTimeout(function () { try { box.focus(); } catch (e) { /* ignore */ } }, 150);
    }
  }
  function updateTime() {
    recTime.textContent = fmtSec(elapsedSec());
  }
  // Bars follow the voice: louder = taller, each bar moves toward its target smoothly
  function animateWave() {
    if (paused) return;
    var spans = recWave.querySelectorAll('span');
    var level = micLevel();
    for (var k = 0; k < spans.length; k++) {
      var target = level * (0.35 + 0.65 * Math.random());   // small natural variation between bars
      barLevels[k] = barLevels[k] * 0.55 + target * 0.45;    // smoothing: no sudden jumps
      var px = BAR_MIN + Math.round(barLevels[k] * (BAR_MAX - BAR_MIN));
      spans[k].style.height = px + 'px';
      spans[k].classList.toggle('live', px > BAR_MIN + 2);
    }
  }
  function resetWave() {
    barLevels = barLevels.map(function () { return 0; });
    var spans = recWave.querySelectorAll('span');
    for (var k = 0; k < spans.length; k++) {
      spans[k].style.height = BAR_MIN + 'px';
      spans[k].classList.remove('live');
    }
  }
  function resetMicBtn() {
    micBtn.classList.remove('recording');
    micBtn.innerHTML = '<i class="fas fa-microphone"></i>';
  }
  function clearTimers() {
    clearInterval(timerId);
    clearInterval(waveId);
    timerId = null;
    waveId = null;
  }

  function togglePause() {
    if (!rec || rec.state === 'inactive') return;
    if (!paused) {
      rec.pause();
      accMs += Date.now() - segStart;
      paused = true;
      recPauseBtn.innerHTML = '<i class="fas fa-play"></i>';
      recPauseBtn.setAttribute('aria-label', 'Resume recording');
      recDot.style.animationPlayState = 'paused';
      resetWave();
    } else {
      rec.resume();
      segStart = Date.now();
      paused = false;
      recPauseBtn.innerHTML = '<i class="fas fa-pause"></i>';
      recPauseBtn.setAttribute('aria-label', 'Pause recording');
      recDot.style.animationPlayState = 'running';
    }
  }

  // send = true uploads the recording, false discards it
  function finishRecording(send) {
    if (!rec || rec.state === 'inactive') return;
    discard = !send;
    if (send) recDur = elapsedSec();
    clearTimers();
    showRecBar(false);
    resetMicBtn();
    resetWave();
    rec.stop();
  }

  /* ---------- start / stop ---------- */
  async function startRec() {
    if (!currentChatId) { toastMsg('Open a chat first', 'error'); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      toastMsg('Voice recording is not supported in this browser.', 'error');
      return;
    }
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      toastMsg('Microphone access was denied.', 'error');
      return;
    }
    var mime = pickMime();
    rec = mime ? new MediaRecorder(recStream, { mimeType: mime }) : new MediaRecorder(recStream);
    recChunks = [];
    recChatId = currentChatId;
    discard = false;
    paused = false;
    accMs = 0;
    recDur = 0;
    rec.ondataavailable = function (e) { if (e.data && e.data.size) recChunks.push(e.data); };
    rec.onstop = onRecStop;
    rec.start(250);
    segStart = Date.now();

    startAnalyser(recStream);
    recPauseBtn.innerHTML = '<i class="fas fa-pause"></i>';
    recDot.style.animationPlayState = 'running';
    micBtn.classList.add('recording');
    showRecBar(true);
    updateTime();
    timerId = setInterval(updateTime, 250);
    waveId = setInterval(animateWave, 90);
  }

  async function onRecStop() {
    var mime = (rec && rec.mimeType) || 'audio/webm';
    if (recStream) { recStream.getTracks().forEach(function (t) { t.stop(); }); recStream = null; }
    stopAnalyser();
    var chunks = recChunks;
    recChunks = [];
    var chatId = recChatId;
    recChatId = null;

    if (discard) return;

    var type = mime.split(';')[0];
    var blob = new Blob(chunks, { type: type });
    if (recDur < 1 || !blob.size) { toastMsg('Voice message is too short.', 'error'); return; }
    if (blob.size > MAX_BYTES) { toastMsg('Voice message is too large (max 10 MB).', 'error'); return; }

    var client = GymingleConfig.getClient();
    var sess = await client.auth.getSession();
    var user = sess.data && sess.data.session ? sess.data.session.user : null;
    if (!user) return;

    var ext = type.indexOf('mp4') !== -1 ? 'm4a' : (type.indexOf('ogg') !== -1 ? 'ogg' : 'webm');
    var path = user.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '.' + ext;

    window.gmShowUpload('Sending voice message', 0);
    var up = await window.gmUploadFile('chat-attachments', path, blob, type, function (p) {
      window.gmShowUpload('Sending voice message', p);
    });
    window.gmHideUpload();
    if (up.error) {
      console.error('voice upload failed', up.error);
      toastMsg('Could not upload the voice message.', 'error');
      return;
    }
    var pub = client.storage.from('chat-attachments').getPublicUrl(path);

    var saved = await DB.sendMessage(chatId, {
      id: uid('m'), sender: 'me', type: 'voice', url: pub.data.publicUrl, text: '',
      fileName: 'voice.' + ext, fileSizeBytes: blob.size, duration: recDur,
      time: nowTime(), status: 'sending', replyTo: null
    });
    if (!saved) return;

    var chat = chats.find(function (c) { return c.id === chatId; });
    if (currentChatId === chatId && chat) {
      renderMessages(chat);
      scrollToBottom();
    }
    renderChats();
  }

  micBtn.addEventListener('pointerdown', function (e) { e.preventDefault(); });
  micBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
  micBtn.addEventListener('click', function () {
    if (rec && rec.state !== 'inactive') finishRecording(true);
    else startRec();
  });
  document.getElementById('recTrash').addEventListener('click', function () { finishRecording(false); });
  document.getElementById('recSend').addEventListener('click', function () { finishRecording(true); });
  recPauseBtn.addEventListener('click', togglePause);

  /* ---------- voice bubble in the chat ---------- */
  function paintPlayer(player, audio) {
    var dur = (isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (Number(player.dataset.dur) || 0);
    var pct = dur ? audio.currentTime / dur : 0;
    var bars = player.querySelectorAll('.vm-wave span');
    var lit = Math.floor(pct * bars.length);
    for (var k = 0; k < bars.length; k++) {
      bars[k].classList.toggle('played', k < lit);
    }
    var timeEl = player.querySelector('.vm-time');
    if (timeEl) timeEl.textContent = fmtSec(audio.currentTime > 0 ? audio.currentTime : dur);
  }

  function setPlayIcon(player, playing) {
    var b = player.querySelector('.vm-play');
    if (b) b.innerHTML = playing ? '<i class="fas fa-pause"></i>' : '<i class="fas fa-play"></i>';
  }

  function togglePlay(player) {
    var audio = player._audio;
    if (!audio) {
      audio = new Audio(player.dataset.src);
      audio.preload = 'metadata';
      player._audio = audio;
      audio.addEventListener('loadedmetadata', function () { paintPlayer(player, audio); });
      audio.addEventListener('timeupdate', function () { paintPlayer(player, audio); });
      audio.addEventListener('play', function () { setPlayIcon(player, true); });
      audio.addEventListener('pause', function () { setPlayIcon(player, false); });
      audio.addEventListener('ended', function () {
        setPlayIcon(player, false);
        audio.currentTime = 0;
        paintPlayer(player, audio);
      });
    }
    if (audio.paused) {
      if (currentAudio && currentAudio !== audio) currentAudio.pause();
      currentAudio = audio;
      currentPlayer = player;
      audio.play().catch(function () { toastMsg('Could not play this voice message.', 'error'); });
    } else {
      audio.pause();
    }
  }

  function enhanceVoice(chat) {
    if (!chat || typeof chatMessages === 'undefined') return;
    chat.messages.forEach(function (m) {
      if (m.type !== 'voice' || !m.url) return;
      var wrap = chatMessages.querySelector('.msg-wrapper[data-msg-id="' + m.id + '"]');
      if (!wrap) return;
      var bubble = wrap.querySelector('.chat-message');
      if (!bubble || bubble.querySelector('.vm-player')) return;

      var isSent = wrap.classList.contains('sent');
      var bars = seedBars(String(m.id), 30).map(function (v) {
        return '<span style="height:' + (Math.round(v / 100 * 26) + 2) + 'px"></span>';
      }).join('');
      var dur = Number(m.duration) || 0;

      bubble.innerHTML =
        '<div class="vm-player" data-src="' + escapeHtml(m.url) + '" data-dur="' + dur + '">' +
          '<button type="button" class="vm-play" aria-label="Play voice message"><i class="fas fa-play"></i></button>' +
          '<div class="vm-wave">' + bars + '</div>' +
          '<span class="vm-time">' + fmtSec(dur) + '</span>' +
        '</div>' +
        '<div class="vm-foot"><span>' + escapeHtml(m.time) + '</span>' +
          (isSent ? renderStatusIcon(m.status || 'sent') : '') +
        '</div>';
    });
  }

  // Event delegation: one listener handles every voice bubble, even after re-renders
  chatMessages.addEventListener('click', function (e) {
    var btn = e.target.closest('.vm-play');
    if (!btn) return;
    var player = btn.closest('.vm-player');
    if (player) togglePlay(player);
  });

  // Whenever the message list changes, turn any new voice bubble into the custom player
  new MutationObserver(function () {
    var chat = chats.find(function (c) { return c.id === currentChatId; });
    if (chat) enhanceVoice(chat);
  }).observe(chatMessages, { childList: true, subtree: true });

  // Run after messages-sync.js has rendered the chat (it wraps renderMessages too)
  var prevRender = window.renderMessages;
  window.renderMessages = function (chat) {
    prevRender(chat);
    enhanceVoice(chat);
  };
})();