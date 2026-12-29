/* =============================================
   GYMINGLE — profile-style.js (profile page only)
   Teach & Grow: a small, bold, hashtag-style heading and compact tags,
   instead of the big heading. Works on your own profile and on other users' profiles.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmProfileStyle) return;
  window.__gmProfileStyle = true;
  if (!/\/profile(\.html)?$/i.test(window.location.pathname)) return;

  var st = document.createElement('style');
  st.textContent = [
    '.gm-tg-head{font-size:.74rem !important;font-weight:700 !important;letter-spacing:.07em !important;text-transform:uppercase !important;line-height:1.2 !important;margin:0 0 8px !important;color:var(--text-secondary,#8e8e8e) !important;display:flex !important;align-items:center !important;gap:6px !important;}',
    '.gm-tg-head i{font-size:.78rem !important;}',
    '.gm-tg-wrap{padding:12px 0 !important;margin:0 !important;}',
    '.gm-tg-wrap .gm-tg-chips{display:flex;flex-wrap:wrap;gap:6px;}',
    '.gm-tg-chips > *{font-size:.78rem !important;line-height:1.2 !important;padding:4px 10px !important;margin:0 !important;border-radius:999px !important;font-weight:600 !important;}',
    '.gm-tg-text{font-size:.9rem !important;line-height:1.4 !important;margin:0 0 8px !important;color:var(--text-primary,#262626);}'
  ].join('');
  document.head.appendChild(st);

  function isHeading(el) {
    var t = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!/^(?:<i>)?\s*teach\s*(?:&|and)\s*grow\s*$/.test(t) && t !== 'teach & grow' && t !== 'teach and grow') return false;
    // only the deepest element that carries the text
    return !Array.prototype.some.call(el.children, function (c) {
      return (c.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase().indexOf('teach') !== -1;
    });
  }

  function style() {
    var all = document.querySelectorAll('h1,h2,h3,h4,h5,h6,div,span,p,strong,label,b');
    Array.prototype.forEach.call(all, function (el) {
      if (el.getAttribute('data-gmtg')) return;
      if (!isHeading(el)) return;
      el.setAttribute('data-gmtg', '1');
      el.classList.add('gm-tg-head');
      var wrap = el.parentElement;
      if (wrap && wrap !== document.body) {
        wrap.classList.add('gm-tg-wrap');
        // the tags are the siblings after the heading
        var next = el.nextElementSibling;
        if (next) next.classList.add('gm-tg-chips');
      }
    });
  }

  var pending = false;
  new MutationObserver(function () {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; style(); });
  }).observe(document.body, { childList: true, subtree: true });
  style();
})();