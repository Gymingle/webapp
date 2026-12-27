/* =============================================
   GYMINGLE — post-text.js
   Shows hashtags and locations in posts the Instagram way:
   - #hashtags in a caption are blue links: tap to search that hashtag
   - Location under a post is a link (pin icon): tap to search that place
   Works on the Home feed and in the post view.
   ============================================= */
(function () {
  'use strict';
  if (window.__gmText) return;
  window.__gmText = true;

  var st = document.createElement('style');
  st.textContent = [
    '.gm-tag{color:#0095f6;text-decoration:none;font-weight:600;}',
    '.gm-tag:hover{text-decoration:underline;}',
    '.gm-loc{color:inherit;text-decoration:none;display:inline-flex;align-items:center;gap:5px;}',
    '.gm-loc i{color:#F6B16E;font-size:.85em;}',
    '.gm-loc:hover{text-decoration:underline;}'
  ].join('');
  document.head.appendChild(st);

  var TAG = /#[A-Za-z0-9_]+/;

  function linkifyTags(root) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    while (walker.nextNode()) {
      var n = walker.currentNode;
      if (!TAG.test(n.nodeValue)) continue;
      if (n.parentElement && n.parentElement.closest('a')) continue;
      nodes.push(n);
    }
    nodes.forEach(function (n) {
      var frag = document.createDocumentFragment();
      n.nodeValue.split(/(#[A-Za-z0-9_]+)/).forEach(function (part) {
        if (!part) return;
        if (/^#[A-Za-z0-9_]+$/.test(part)) {
          var a = document.createElement('a');
          a.className = 'gm-tag';
          a.href = 'search.html?q=' + encodeURIComponent(part);
          a.textContent = part;
          frag.appendChild(a);
        } else {
          frag.appendChild(document.createTextNode(part));
        }
      });
      n.parentNode.replaceChild(frag, n);
    });
  }

  function linkifyLocation(el) {
    var text = (el.textContent || '').trim();
    if (!text || el.querySelector('.gm-loc')) return;
    var a = document.createElement('a');
    a.className = 'gm-loc';
    a.href = 'search.html?q=' + encodeURIComponent(text);
    a.innerHTML = '<i class="fas fa-location-dot"></i><span></span>';
    a.querySelector('span').textContent = text;
    el.textContent = '';
    el.appendChild(a);
  }

  function process() {
    document.querySelectorAll('.post-caption:not([data-gmtxt]), .pv-caption:not([data-gmtxt])').forEach(function (el) {
      el.setAttribute('data-gmtxt', '1');
      linkifyTags(el);
    });
    document.querySelectorAll('.post-location:not([data-gmtxt]), .pv-sub:not([data-gmtxt])').forEach(function (el) {
      el.setAttribute('data-gmtxt', '1');
      linkifyLocation(el);
    });
  }

  var pending = false;
  new MutationObserver(function () {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; process(); });
  }).observe(document.body, { childList: true, subtree: true });
  process();
})();