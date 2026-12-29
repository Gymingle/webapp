/* =============================================
   GYMINGLE — post-media.js
   Instagram-style media for posts:
   - Photos: one post can have many photos. Swipe left and right (touch, trackpad, or arrows on a laptop),
     with dots and a 1/3 counter.
   - Videos: custom player: play/pause, progress bar, time, mute/unmute, full screen.
     Videos start muted and play when they are on screen (like Instagram).
   Used by the Home feed (dashboard) and the post view (post-viewer.js).
   ============================================= */
(function () {
  'use strict';
  if (window.GymMedia) return;

  var muted = true;   // remembered: once you unmute, the next videos start with sound
  var sb = null;

  var st = document.createElement('style');
  st.textContent = [
    '.gmm-root{position:relative;width:100%;background:#000;overflow:hidden;}',
    '.gmm-track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain;}',
    '.gmm-track::-webkit-scrollbar{display:none;}',
    '.gmm-slide{flex:0 0 100%;width:100%;scroll-snap-align:start;scroll-snap-stop:always;position:relative;min-height:120px;display:flex;align-items:center;justify-content:center;background:#000;}',
    '.gmm-slide img{width:100%;height:auto;max-height:640px;object-fit:contain;display:block;user-select:none;-webkit-user-drag:none;}',
    '.gmm-count{position:absolute;top:12px;right:12px;background:rgba(0,0,0,.55);color:#fff;font-size:.75rem;font-weight:600;padding:3px 9px;border-radius:12px;z-index:3;}',
    '.gmm-dots{position:absolute;left:0;right:0;bottom:10px;display:flex;justify-content:center;gap:5px;z-index:3;pointer-events:none;}',
    '.gmm-dots i{width:6px;height:6px;border-radius:50%;background:rgba(255,255,255,.45);transition:all .2s ease;}',
    '.gmm-dots i.on{background:#0095f6;width:7px;height:7px;}',
    '.gmm-nav{position:absolute;top:50%;transform:translateY(-50%);width:32px;height:32px;border-radius:50%;border:none;background:rgba(255,255,255,.85);color:#111;cursor:pointer;z-index:4;display:none;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.3);}',
    '.gmm-root:hover .gmm-nav{display:flex;}',
    '.gmm-music{display:flex;align-items:center;gap:10px;padding:8px 12px;background:var(--bg-card,#1a1a1a);color:var(--text-primary,#f5f5f5);font-size:.85rem;border-top:1px solid var(--border-color,#2a2a2a);}',
    '.gmm-mplay{width:30px;height:30px;border-radius:50%;border:none;background:var(--bg-input,#2a2a2a);color:inherit;cursor:pointer;flex-shrink:0;display:flex;align-items:center;justify-content:center;}',
    '.gmm-mtxt{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;}',
    '.gmm-nav.l{left:10px;} .gmm-nav.r{right:10px;}',
    '.gmm-vid{position:relative;width:100%;background:#000;display:flex;align-items:center;justify-content:center;}',
    '.gmm-vid video{width:100%;height:auto;max-height:640px;display:block;object-fit:contain;background:#000;}',
    '.gmm-big{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:58px;height:58px;border-radius:50%;border:none;background:rgba(0,0,0,.55);color:#fff;font-size:1.3rem;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:2;}',
    '.gmm-bar{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:center;gap:8px;padding:8px 10px;background:linear-gradient(transparent,rgba(0,0,0,.65));z-index:3;opacity:0;transition:opacity .2s ease;}',
    '.gmm-vid:hover .gmm-bar,.gmm-vid.playing .gmm-bar,.gmm-vid.touch .gmm-bar{opacity:1;}',
    '.gmm-bar button{background:none;border:none;color:#fff;font-size:1rem;cursor:pointer;width:30px;height:30px;padding:0;display:flex;align-items:center;justify-content:center;flex-shrink:0;}',
    '.gmm-prog{flex:1;min-width:40px;accent-color:#fff;height:4px;cursor:pointer;}',
    '.gmm-time{color:#fff;font-size:.72rem;font-variant-numeric:tabular-nums;white-space:nowrap;}',
    '@media (hover:none){ .gmm-bar{opacity:1;} .gmm-nav{display:none !important;} }'
  ].join('\n');
  document.head.appendChild(st);

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmt(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function isVideo(m) {
    return !!(m && (m.type === 'video' || /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(m.url || '')));
  }

  function pauseOthers(except) {
    document.querySelectorAll('.gmm-vid video').forEach(function (v) {
      if (v !== except && !v.paused) v.pause();
    });
  }

  function wireVideo(w) {
    var v = w.querySelector('video');
    var big = w.querySelector('.gmm-big');
    var play = w.querySelector('.gmm-play');
    var prog = w.querySelector('.gmm-prog');
    var time = w.querySelector('.gmm-time');
    var mute = w.querySelector('.gmm-mute');
    var full = w.querySelector('.gmm-full');

    v.muted = muted;

    function sync() {
      var p = v.paused;
      big.style.display = p ? 'flex' : 'none';
      play.innerHTML = p ? '<i class="fas fa-play"></i>' : '<i class="fas fa-pause"></i>';
      mute.innerHTML = v.muted ? '<i class="fas fa-volume-xmark"></i>' : '<i class="fas fa-volume-high"></i>';
      w.classList.toggle('playing', !p);
    }
    function toggle() {
      if (v.paused) { pauseOthers(v); v.play().catch(function () {}); }
      else v.pause();
    }
    function setMuted(on) {
      muted = on;
      document.querySelectorAll('.gmm-vid video').forEach(function (o) { o.muted = on; });
      sync();
    }

    w.addEventListener('click', function (e) {
      if (e.target.closest('.gmm-bar')) return;
      w.classList.add('touch');
      setTimeout(function () { w.classList.remove('touch'); }, 2500);
      toggle();
    });
    play.addEventListener('click', function (e) { e.stopPropagation(); toggle(); });
    mute.addEventListener('click', function (e) { e.stopPropagation(); setMuted(!v.muted); });
    full.addEventListener('click', function (e) {
      e.stopPropagation();
      if (w.requestFullscreen) w.requestFullscreen().catch(function () {});
      else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();   // iPhone Safari
    });
    prog.addEventListener('input', function (e) {
      e.stopPropagation();
      if (v.duration) v.currentTime = (prog.value / 100) * v.duration;
    });
    prog.addEventListener('click', function (e) { e.stopPropagation(); });

    v.addEventListener('timeupdate', function () {
      if (v.duration) prog.value = (v.currentTime / v.duration) * 100;
      time.textContent = fmt(v.currentTime) + ' / ' + fmt(v.duration);
    });
    v.addEventListener('loadedmetadata', function () {
      time.textContent = '0:00 / ' + fmt(v.duration);
    });
    v.addEventListener('play', sync);
    v.addEventListener('pause', sync);
    v.addEventListener('ended', function () { sync(); });
    sync();
    if (window.__gmmIO) window.__gmmIO.observe(v);
  }

  // Autoplay muted videos when most of them is on screen; pause when they scroll away
  if ('IntersectionObserver' in window) {
    window.__gmmIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var v = en.target;
        if (en.isIntersecting && en.intersectionRatio >= 0.6) {
          v.muted = muted;
          if (v.paused && !v.dataset.userPaused) { pauseOthers(v); v.play().catch(function () {}); }
        } else if (!v.paused) {
          v.pause();
        }
      });
    }, { threshold: [0, 0.6] });
  }

  // items: [{ type, url }]  ->  draws the carousel (or one video) inside container
  function render(container, items, startIndex) {
    if (!container) return;
    var music = items && items.music;
    var list = (items || []).filter(function (m) { return m && m.url; });
    if (!list.length) { container.innerHTML = ''; return; }
    var n = list.length;
    var start = Math.max(0, Math.min(n - 1, startIndex || 0));

    var slides = list.map(function (m) {
      if (isVideo(m)) {
        return '<div class="gmm-slide"><div class="gmm-vid" style="width:100%;">' +
          '<video src="' + esc(m.url) + '" playsinline preload="metadata" loop></video>' +
          '<button type="button" class="gmm-big" aria-label="Play"><i class="fas fa-play" style="margin-left:3px;"></i></button>' +
          '<div class="gmm-bar">' +
            '<button type="button" class="gmm-play" aria-label="Play or pause"><i class="fas fa-play"></i></button>' +
            '<input class="gmm-prog" type="range" min="0" max="100" step="0.1" value="0" aria-label="Seek">' +
            '<span class="gmm-time">0:00</span>' +
            '<button type="button" class="gmm-mute" aria-label="Sound"><i class="fas fa-volume-xmark"></i></button>' +
            '<button type="button" class="gmm-full" aria-label="Full screen"><i class="fas fa-expand"></i></button>' +
          '</div></div></div>';
      }
      return '<div class="gmm-slide"><img src="' + esc(m.url) + '" alt="Post photo" loading="lazy" draggable="false"></div>';
    }).join('');

    var dots = n > 1 ? '<div class="gmm-dots">' + list.map(function (_, i) { return '<i class="' + (i === start ? 'on' : '') + '"></i>'; }).join('') + '</div>' : '';
    var counter = n > 1 ? '<div class="gmm-count">' + (start + 1) + '/' + n + '</div>' : '';
    var arrows = n > 1
      ? '<button type="button" class="gmm-nav l" aria-label="Previous photo"><i class="fas fa-chevron-left"></i></button>' +
        '<button type="button" class="gmm-nav r" aria-label="Next photo"><i class="fas fa-chevron-right"></i></button>'
      : '';

    container.innerHTML = '<div class="gmm-root"><div class="gmm-track">' + slides + '</div>' + counter + dots + arrows + '</div>';
    var root = container.querySelector('.gmm-root');
    var track = root.querySelector('.gmm-track');

    // Start at the requested photo
    if (start > 0) {
      requestAnimationFrame(function () { track.scrollLeft = start * track.clientWidth; });
    }

    if (n > 1) {
      var dotEls = root.querySelectorAll('.gmm-dots i');
      var countEl = root.querySelector('.gmm-count');
      function current() { return Math.round(track.scrollLeft / Math.max(1, track.clientWidth)); }
      function paintIndex() {
        var i = current();
        dotEls.forEach(function (d, k) { d.classList.toggle('on', k === i); });
        if (countEl) countEl.textContent = (i + 1) + '/' + n;
        // pause videos that are not the visible slide
        root.querySelectorAll('.gmm-slide').forEach(function (s, k) {
          var vv = s.querySelector('video');
          if (vv && k !== i && !vv.paused) vv.pause();
        });
      }
      track.addEventListener('scroll', paintIndex, { passive: true });
      function go(d) {
        var i = Math.max(0, Math.min(n - 1, current() + d));
        track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
      }
      root.querySelector('.gmm-nav.l').addEventListener('click', function (e) { e.stopPropagation(); go(-1); });
      root.querySelector('.gmm-nav.r').addEventListener('click', function (e) { e.stopPropagation(); go(1); });
    }

    root.querySelectorAll('.gmm-vid').forEach(function (w) { wireVideo(w); });
    if (music && music.url) attachMusic(container, music);
  }

  var curMusic = null;
  function attachMusic(container, m) {
    var bar = document.createElement('div');
    bar.className = 'gmm-music';
    bar.innerHTML = '<button type="button" class="gmm-mplay" aria-label="Play music"><i class="fas fa-play"></i></button><span class="gmm-mtxt"></span>';
    bar.querySelector('.gmm-mtxt').textContent = '\u266b ' + (m.title || 'Music') + (m.artist ? ' \u00b7 ' + m.artist : '');
    var au = new Audio(m.url);
    au.loop = true;
    au.preload = 'none';
    var btn = bar.querySelector('.gmm-mplay');
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (au.paused) {
        if (curMusic && curMusic !== au) curMusic.pause();
        curMusic = au;
        au.play().catch(function () {});
        btn.innerHTML = '<i class="fas fa-pause"></i>';
      } else {
        au.pause();
        btn.innerHTML = '<i class="fas fa-play"></i>';
      }
    });
    container.appendChild(bar);
  }

  // Home feed: upgrade every post card's media once, with all of its photos and videos
  async function loadMediaFor(ids) {
    if (!sb) sb = GymingleConfig.getClient();
    var r = await sb.from('posts').select('id, image_url, media, music_url, music_title, music_artist').in('id', ids);
    var map = {};
    (r.data || []).forEach(function (p) {
      var list = [];
      if (Array.isArray(p.media)) {
        p.media.forEach(function (m) {
          if (m && m.url) list.push({ type: m.type || (isVideo(m) ? 'video' : 'image'), url: m.url });
        });
      }
      if (!list.length && p.image_url) list.push({ type: isVideo({ url: p.image_url }) ? 'video' : 'image', url: p.image_url });
      list.music = p.music_url ? { url: p.music_url, title: p.music_title, artist: p.music_artist } : null;
      map[p.id] = list;
    });
    return map;
  }

  var feedDone = {};
  async function upgradeFeed() {
    var cards = Array.prototype.slice.call(document.querySelectorAll('#feedContainer .post-card[data-postid]'))
      .filter(function (c) { return !feedDone[c.getAttribute('data-postid') + '|' + (c.getAttribute('data-rp') || '')]; });
    if (!cards.length) return;
    var ids = Array.from(new Set(cards.map(function (c) { return c.getAttribute('data-postid'); })));
    var map = await loadMediaFor(ids);
    cards.forEach(function (c) {
      var key = c.getAttribute('data-postid') + '|' + (c.getAttribute('data-rp') || '');
      feedDone[key] = true;
      var wrap = c.querySelector('.post-image-wrapper');
      var list = map[c.getAttribute('data-postid')];
      if (wrap && list && list.length) {
        var avatar = wrap.querySelector('img.rp-av, .rp-badge');
        var keep = avatar ? avatar.outerHTML : '';
        render(wrap, list, 0);
        if (keep) wrap.insertAdjacentHTML('beforeend', keep);
      }
    });
  }

  window.GymMedia = { render: render, isVideo: isVideo };

  if (/\/dashboard(\.html)?$/i.test(window.location.pathname)) {
    var feed = document.getElementById('feedContainer');
    if (feed) {
      var t = null;
      new MutationObserver(function () {
        clearTimeout(t);
        t = setTimeout(function () { upgradeFeed().catch(function (e) { console.error('media upgrade', e); }); }, 150);
      }).observe(feed, { childList: true });
      upgradeFeed().catch(function (e) { console.error('media upgrade', e); });
    }
  }
})();