/* =============================================
   GYMINGLE — ui-polish.js
   Mobile sizing and alignment for the messenger header, icons and composer.
   Loaded by auth-guard.js on every app page (rules only apply to elements that exist).
   ============================================= */
(function () {
  'use strict';
  if (window.__gmUiPolish) return;
  window.__gmUiPolish = true;

  var st = document.createElement('style');
  st.textContent = [
    '@media (max-width:768px){',
    '  .messenger-topbar{min-height:52px;align-items:center;}',
    '  .messenger-topbar .topbar-left,.messenger-topbar .topbar-right{align-items:center;gap:8px;}',
    '  .messenger-topbar .topbar-left .back-btn,',
    '  .messenger-topbar .topbar-right .topbar-btn,',
    '  .messenger-topbar .mobile-menu-btn{width:40px;height:40px;padding:0;display:inline-flex;align-items:center;justify-content:center;font-size:1rem;border-radius:50%;line-height:1;}',
    '  .messenger-topbar .topbar-left .topbar-title{font-size:1rem;white-space:nowrap;}',
    '  .chat-header{min-height:60px;padding:8px 10px;gap:6px;align-items:center;}',
    '  .chat-header .ch-back,',
    '  .chat-header .ch-actions button{width:38px;height:38px;padding:0 !important;display:inline-flex !important;align-items:center;justify-content:center;font-size:1rem;border-radius:50%;flex-shrink:0;line-height:1;}',
    '  .chat-header .ch-actions{gap:2px;flex-shrink:0;align-items:center;}',
    '  .chat-header .ch-identity{padding:0;gap:10px;min-width:0;flex:1;}',
    '  .chat-header .ch-avatar{width:38px;height:38px;}',
    '  .chat-header .ch-avatar-wrap .ch-online-dot{width:10px;height:10px;}',
    '  .chat-header .ch-info{min-width:0;}',
    '  .chat-header .ch-info .ch-name{font-size:0.95rem;}',
    '  .chat-header .ch-info .ch-status{font-size:0.7rem;}',
    '  .chat-search-bar{padding:6px 10px;gap:6px;}',
    '  .chat-search-bar button{width:34px;height:34px;display:inline-flex;align-items:center;justify-content:center;padding:0;}',
    '  .chat-input-area{align-items:center;gap:6px;}',
    '  .chat-input-area .ci-btn{width:40px;height:40px;display:inline-flex;align-items:center;justify-content:center;padding:0;font-size:1.05rem;}',
    '  .chat-input-area .ci-send{width:42px;height:42px;display:inline-flex;align-items:center;justify-content:center;font-size:1rem;}',
    '  .chat-input-area .chat-input-wrapper{align-items:center;}',
    '  .chat-input-area .chat-input-wrapper .ci-emoji-btn{width:34px;height:34px;display:inline-flex;align-items:center;justify-content:center;padding:0;}',
    '  .conv-info-panel .cip-header button{width:38px;height:38px;display:inline-flex;align-items:center;justify-content:center;padding:0;}',
    '}'
  ].join('\n');
  document.head.appendChild(st);
  /* Laptop / desktop: the left menu is a narrow icon bar; it opens when the mouse is over it.
     The page content does not move (the menu floats over it), like Instagram. */
  var st2 = document.createElement('style');
  st2.textContent = [
    '@media (min-width:1025px){',
    '  .sidebar{width:72px !important;padding:20px 8px 0 !important;overflow:hidden;transition:width .2s ease,box-shadow .2s ease;}',
    '  .sidebar:hover{width:240px !important;box-shadow:6px 0 28px rgba(0,0,0,.35);z-index:300;}',
    '  .main-content{margin-left:72px !important;}',
    '  .sidebar .sidebar-logo{justify-content:center;padding:8px 0 16px;}',
    '  .sidebar .sidebar-logo img{margin-right:0;}',
    '  .sidebar:hover .sidebar-logo{justify-content:flex-start;padding:8px 12px 16px;}',
    '  .sidebar:hover .sidebar-logo img{margin-right:10px;}',
    '  .sidebar .sidebar-logo span,.sidebar .sidebar-nav a .nav-label,.sidebar .sidebar-nav a .nav-badge,.sidebar .sidebar-bottom .more-btn span{display:none !important;}',
    '  .sidebar:hover .sidebar-logo span,.sidebar:hover .sidebar-nav a .nav-label,.sidebar:hover .sidebar-nav a .nav-badge,.sidebar:hover .sidebar-bottom .more-btn span{display:inline !important;white-space:nowrap;}',
    '  .sidebar .sidebar-nav a{justify-content:center;padding:12px 0;gap:0;}',
    '  .sidebar:hover .sidebar-nav a{justify-content:flex-start;padding:12px 16px;gap:16px;}',
    '  .sidebar .sidebar-nav a i{font-size:1.4rem;width:auto;}',
    '  .sidebar .sidebar-nav a.active::before{display:none;}',
    '  .sidebar .sidebar-bottom .more-btn{justify-content:center;padding:12px 0;}',
    '  .sidebar:hover .sidebar-bottom .more-btn{justify-content:flex-start;padding:12px 16px;}',
    '  .sidebar .sidebar-bottom .more-btn i{width:auto;font-size:1.4rem;}',
    '}'
  ].join('\n');
  document.head.appendChild(st2);
})();