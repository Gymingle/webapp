/* =============================================
   GYMINGLE - attach-menu.js  (attachment UI, WhatsApp style)
   - Desktop (wider than 768px): paperclip opens a popup list above the input
     (Document, Photos & videos, Camera, Audio, Contact, Poll, Event, New sticker)
   - Mobile (768px and below): paperclip opens the bottom sheet (existing messages.html),
     and a quick camera icon is shown in the input bar
   - Loaded after camera-capture.js in messages.html
   ============================================= */
(function () {
  'use strict';
  if (typeof chats === 'undefined' || typeof DB === 'undefined') return;

  var isMobileView = function () { return window.innerWidth <= 768; };
  var origToggleSheet = window.toggleAttachmentMenu;

  /* ---------- styles ---------- */
  var style = document.createElement('style');
  style.textContent = [
    '#attachPopup{display:none;position:absolute;bottom:64px;left:14px;width:235px;background:var(--bg-card);',
    'border:1px solid var(--border-color);border-radius:14px;box-shadow:var(--shadow-lg);padding:8px 0;z-index:25;',
    'max-height:min(430px,calc(100vh - 150px));overflow-y:auto;',
    'animation:slideUp 0.2s ease;}',
    '#attachPopup.active{display:block;}',
    '.ap-item{display:flex;align-items:center;gap:14px;width:100%;padding:9px 16px;background:none;border:none;',
    'color:var(--text-primary);font-size:0.92rem;cursor:pointer;text-align:left;}',
    '.ap-item:hover{background:var(--accent-light);}',
    '.ap-ico{width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;',
    'color:#fff;font-size:0.95rem;flex-shrink:0;}',
    '#quickCamBtn{display:none;}',
    '@media (max-width:768px){#attachPopup{display:none!important;} #quickCamBtn{display:flex;}}',
    '@media (min-width:769px){#attachmentMenu{display:none!important;}}'
  ].join('\n');
  document.head.appendChild(style);

  var inputArea = document.querySelector('.chat-input-area');
  var attachBtn = document.getElementById('attachToggle');
  if (!inputArea || !attachBtn) return;

  /* ---------- desktop popup ---------- */
  var items = [
    { label: 'Document', icon: 'fa-file', color: '#7C3AED', act: function () { document.getElementById('documentInput').click(); } },
    { label: 'Photos & videos', icon: 'fa-image', color: '#3B82F6', act: function () { document.getElementById('galleryInput').click(); } },
    { label: 'Camera', icon: 'fa-camera', color: '#E11D48', act: function () { openCam(); } },
    { label: 'Audio', icon: 'fa-headphones', color: '#F97316', act: function () { window.pickAudio(); } },
    { label: 'Contact', icon: 'fa-address-book', color: '#0EA5E9', act: function () { window.shareContactPicker(); } },
    { label: 'Location', icon: 'fa-location-dot', color: '#10B981', act: function () { window.shareLocation(); } },
    { label: 'Poll', icon: 'fa-square-poll-vertical', color: '#EAB308', act: function () { window.openPollForm(); } },
    { label: 'Event', icon: 'fa-calendar-days', color: '#EC4899', act: function () { window.openEventForm(); } },
    { label: 'New sticker', icon: 'fa-face-grin-stars', color: '#10B981', act: function () { window.openStickerPicker(); } }
  ];

  var popup = document.createElement('div');
  popup.id = 'attachPopup';
  popup.innerHTML = items.map(function (it, i) {
    return '<button type="button" class="ap-item" data-i="' + i + '">' +
      '<span class="ap-ico" style="background:' + it.color + ';"><i class="fas ' + it.icon + '"></i></span>' +
      '<span>' + it.label + '</span></button>';
  }).join('');
  inputArea.appendChild(popup);

  function soon(label) {
    return function () { showToast(label + ' coming soon.'); };
  }
  function openCam() {
    if (!currentChatId) { showToast('Open a chat first', 'error'); return; }
    if (typeof window.openCameraCapture === 'function') window.openCameraCapture();
  }
  function closePopup() { popup.classList.remove('active'); }

  popup.addEventListener('click', function (e) {
    var btn = e.target.closest('.ap-item');
    if (!btn) return;
    closePopup();
    if (!currentChatId) { showToast('Open a chat first', 'error'); return; }
    items[parseInt(btn.dataset.i, 10)].act();
  });

  /* ---------- toggle: popup on desktop, bottom sheet on mobile ---------- */
  window.toggleAttachmentMenu = function () {
    if (isMobileView()) {
      if (typeof origToggleSheet === 'function') origToggleSheet();
      return;
    }
    popup.classList.toggle('active');
  };

  // Close the desktop popup when clicking outside it
  document.addEventListener('click', function (e) {
    if (!popup.classList.contains('active')) return;
    if (e.target.closest('#attachPopup') || e.target.closest('#attachToggle')) return;
    closePopup();
  });

  /* ---------- mobile: quick camera icon in the input bar ---------- */
  var quickCam = document.createElement('button');
  quickCam.type = 'button';
  quickCam.id = 'quickCamBtn';
  quickCam.className = 'ci-btn';
  quickCam.title = 'Camera';
  quickCam.setAttribute('aria-label', 'Camera');
  quickCam.innerHTML = '<i class="fas fa-camera"></i>';
  quickCam.addEventListener('click', function () { openCam(); });

  var voiceBtn = document.getElementById('voiceBtn');
  var sendBtn = document.getElementById('sendBtn');
  if (voiceBtn && voiceBtn.parentElement) {
    voiceBtn.parentElement.insertBefore(quickCam, voiceBtn);
  } else if (sendBtn && sendBtn.parentElement) {
    sendBtn.parentElement.insertBefore(quickCam, sendBtn);
  }
})();