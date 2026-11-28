/* =============================================
   GYMINGLE — backup-sync.js
   Saves all chats (one-to-one and groups) as JSON files in the user's Google Drive.
   Optional: also saves photos, videos, voice messages and files.
   Automatic schedule: off, every 24 hours, every 15 days, every 30 days (checked by the messenger).
   Used by: messages.html (Backup sheet) and backup.html.
   Exposes window.GymingleBackup = { connect, isConnected, run, schedule }.
   Access: Google scope drive.file (the app only sees files it creates).
   ============================================= */
(function () {
  'use strict';

  var GOOGLE_CLIENT_ID = '96923057082-ss2ib2c7209big8k891n6cnuskias3bl.apps.googleusercontent.com';

  var DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
  var FOLDER_NAME = 'Gymingle Backups';
  var PAGE = 1000;          // messages per request
  var SIGN_BATCH = 100;     // signed URLs per request
  var MEDIA_MAX = 50 * 1024 * 1024;
  var MEDIA_TYPES = ['image', 'video', 'file', 'voice', 'audio'];
  var SCHEDULE_KEY = 'gymingle_backup_schedule';
  var INTERVALS = { daily: 24 * 3600 * 1000, d15: 15 * 24 * 3600 * 1000, d30: 30 * 24 * 3600 * 1000 };

  var sb = null, me = null, token = null, tokenClient = null, pending = null;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- Schedule (saved on this device) ---------- */
  function readSchedule() {
    var base = { freq: 'off', withMedia: false, lastRun: 0 };
    try {
      var raw = localStorage.getItem(SCHEDULE_KEY);
      if (raw) return Object.assign(base, JSON.parse(raw));
    } catch (e) {}
    return base;
  }
  function writeSchedule(s) {
    try { localStorage.setItem(SCHEDULE_KEY, JSON.stringify(s)); } catch (e) {}
  }
  function isDue(s) {
    s = s || readSchedule();
    if (!INTERVALS[s.freq]) return false;
    return Date.now() - (s.lastRun || 0) >= INTERVALS[s.freq];
  }

  async function getSb() {
    var existing = GymingleConfig.getClient();
    if (existing) return existing;
    await GymingleConfig.loadSupabase();
    return GymingleConfig.initSupabase();
  }

  /* ---------- Google connection ---------- */
  function makeTokenClient() {
    if (!window.google || !google.accounts || !google.accounts.oauth2) return null;
    return google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: DRIVE_SCOPE,
      callback: function (resp) {
        var p = pending;
        pending = null;
        if (resp.error) { if (p) p.reject(new Error('Google connection failed: ' + resp.error)); return; }
        token = resp.access_token;
        if (p) p.resolve(token);
      }
    });
  }

  function connect() {
    return new Promise(function (resolve, reject) {
      if (GOOGLE_CLIENT_ID.indexOf('PASTE_') === 0) { reject(new Error('Google Client ID is not set.')); return; }
      if (!tokenClient) tokenClient = makeTokenClient();
      if (!tokenClient) { reject(new Error('Google sign-in script did not load. Check your internet and refresh.')); return; }
      pending = { resolve: resolve, reject: reject };
      tokenClient.requestAccessToken();
    });
  }

  async function driveFetch(url, opts) {
    opts = opts || {};
    opts.headers = Object.assign({ Authorization: 'Bearer ' + token }, opts.headers || {});
    var r = await fetch(url, opts);
    if (r.status === 401) { token = null; throw new Error('Google session expired. Connect Google Drive again.'); }
    if (!r.ok) throw new Error('Drive error ' + r.status + ': ' + (await r.text()).slice(0, 200));
    return r.json();
  }

  async function createFolder(name, parentId) {
    var body = { name: name, mimeType: 'application/vnd.google-apps.folder' };
    if (parentId) body.parents = [parentId];
    var c = await driveFetch('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    return c.id;
  }

  async function getRootFolder() {
    var q = encodeURIComponent("name='" + FOLDER_NAME + "' and mimeType='application/vnd.google-apps.folder' and trashed=false");
    var f = await driveFetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id)');
    if (f.files && f.files.length) return f.files[0].id;
    return createFolder(FOLDER_NAME, null);
  }

  async function uploadFile(name, parentId, mime, body) {
    var boundary = 'gymingle' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    var meta = JSON.stringify({ name: name, parents: [parentId] });
    var head = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta +
      '\r\n--' + boundary + '\r\nContent-Type: ' + mime + '\r\n\r\n';
    var tail = '\r\n--' + boundary + '--';
    var blob = new Blob([head, body, tail]);
    return driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body: blob
    });
  }

  /* ---------- Load everything from Supabase ---------- */
  function pathOf(raw) {
    if (!raw) return null;
    var k = raw.indexOf('/chat-attachments/');
    if (k !== -1) return decodeURIComponent(raw.slice(k + '/chat-attachments/'.length).split('?')[0]);
    if (/^(blob:|data:|https?:)/.test(raw)) return null;
    return raw;
  }

  async function fetchMessages(onCount) {
    var gm = await sb.from('group_members').select('group_id').eq('user_id', me.id);
    if (gm.error) throw gm.error;
    var gids = (gm.data || []).map(function (x) { return x.group_id; });
    var orf = 'sender_id.eq.' + me.id + ',receiver_id.eq.' + me.id;
    if (gids.length) orf += ',group_id.in.(' + gids.join(',') + ')';

    var rows = [], from = 0;
    while (true) {
      var r = await sb.from('messages')
        .select('id,sender_id,receiver_id,group_id,content,created_at,reply_to_id,edited_at,deleted_at,attachment_url,attachment_type,attachment_name,attachment_size,attachment_duration')
        .or(orf).order('created_at', { ascending: true }).range(from, from + PAGE - 1);
      if (r.error) throw r.error;
      rows = rows.concat(r.data || []);
      if (onCount) onCount(rows.length);
      if (!r.data || r.data.length < PAGE) break;
      from += PAGE;
    }
    return { rows: rows, gids: gids };
  }

  async function fetchPeople(rows, gids) {
    var ids = {};
    rows.forEach(function (m) { ids[m.sender_id] = true; if (m.receiver_id) ids[m.receiver_id] = true; });
    var groups = [];
    if (gids.length) {
      var g = await sb.from('groups').select('id,name,description').in('id', gids);
      if (g.error) throw g.error;
      groups = g.data || [];
      var gmem = await sb.from('group_members').select('group_id,user_id').in('group_id', gids);
      if (gmem.error) throw gmem.error;
      (gmem.data || []).forEach(function (x) { ids[x.user_id] = true; });
      groups.forEach(function (gr) {
        gr.members = (gmem.data || []).filter(function (x) { return x.group_id === gr.id; }).map(function (x) { return x.user_id; });
      });
    }
    ids[me.id] = true;
    var list = Object.keys(ids);
    var names = {};
    for (var i = 0; i < list.length; i += 200) {
      var p = await sb.from('profiles').select('id,full_name,username').in('id', list.slice(i, i + 200));
      if (p.error) throw p.error;
      (p.data || []).forEach(function (x) { names[x.id] = x.full_name || x.username || 'User'; });
    }
    return { names: names, groups: groups };
  }

  function buildBackup(rows, people) {
    var out = {
      app: 'Gymingle', format: 1, exportedAt: new Date().toISOString(),
      owner: { id: me.id, name: people.names[me.id] || '' },
      people: people.names, groups: {}, direct: {}
    };
    people.groups.forEach(function (g) {
      out.groups[g.id] = { name: g.name, description: g.description || '', members: g.members || [], messages: [] };
    });
    rows.forEach(function (m) {
      var type = m.attachment_type || 'text';
      var item = {
        id: m.id, time: m.created_at, from: m.sender_id, text: m.content || '', type: type,
        deleted: !!m.deleted_at, edited: !!m.edited_at, replyTo: m.reply_to_id || null,
        fileName: m.attachment_name || null, size: m.attachment_size || null, duration: m.attachment_duration || null,
        storagePath: MEDIA_TYPES.indexOf(type) !== -1 ? pathOf(m.attachment_url) : null,
        driveFileId: null
      };
      if (m.group_id) {
        if (!out.groups[m.group_id]) out.groups[m.group_id] = { name: 'Group', description: '', members: [], messages: [] };
        out.groups[m.group_id].messages.push(item);
      } else {
        var other = m.sender_id === me.id ? m.receiver_id : m.sender_id;
        if (!out.direct[other]) out.direct[other] = { name: people.names[other] || 'User', messages: [] };
        out.direct[other].messages.push(item);
      }
    });
    return out;
  }

  /* ---------- Media: copy each file into the Drive backup folder ---------- */
  async function saveMedia(out, folderId, onStep) {
    var items = [];
    Object.keys(out.direct).forEach(function (k) { out.direct[k].messages.forEach(function (m) { if (m.storagePath) items.push(m); }); });
    Object.keys(out.groups).forEach(function (k) { out.groups[k].messages.forEach(function (m) { if (m.storagePath) items.push(m); }); });

    var total = items.length, done = 0;
    var mediaFolder = await createFolder('media', folderId);
    var saved = 0, skipped = 0;
    for (var i = 0; i < items.length; i += SIGN_BATCH) {
      var batch = items.slice(i, i + SIGN_BATCH);
      var signed = await sb.storage.from('chat-attachments').createSignedUrls(batch.map(function (m) { return m.storagePath; }), 600);
      if (signed.error) throw signed.error;
      for (var j = 0; j < batch.length; j++) {
        var m = batch[j];
        var url = signed.data[j] && signed.data[j].signedUrl;
        try {
          if (!url) { skipped++; }
          else {
            var r = await fetch(url);
            if (!r.ok) { skipped++; }
            else {
              var blob = await r.blob();
              if (blob.size > MEDIA_MAX) { skipped++; }
              else {
                var safe = (m.fileName || m.type).replace(/[^\w.\- ]+/g, '_');
                var up = await uploadFile(m.id + '-' + safe, mediaFolder, blob.type || 'application/octet-stream', blob);
                m.driveFileId = up.id;
                saved++;
              }
            }
          }
        } catch (e) { console.error('media failed:', e); skipped++; }
        done++;
        if (onStep) onStep(done, total);
      }
    }
    return { total: total, saved: saved, skipped: skipped };
  }

  /* ---------- Run a backup (shared by both pages) ----------
     onProgress(percent, text) is called while it works.
     Resolves with a result object (summary text and counts). */
  async function run(withMedia, onProgress) {
    var report = function (p, t) { if (onProgress) onProgress(Math.max(0, Math.min(100, Math.round(p))), t); };
    if (!token) throw new Error('Connect Google Drive first.');

    report(2, 'Preparing...');
    sb = await getSb();
    var s = await sb.auth.getSession();
    if (!s.data.session) throw new Error('Please log in to Gymingle first.');
    me = s.data.session.user;

    report(5, 'Loading messages...');
    var data = await fetchMessages(function (n) { report(Math.min(25, 5 + n / 400), 'Loaded ' + n + ' messages...'); });
    report(27, 'Loading chat details...');
    var people = await fetchPeople(data.rows, data.gids);
    report(30, 'Preparing the chat file...');
    var out = buildBackup(data.rows, people);

    var root = await getRootFolder();
    var stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    var backupFolder = await createFolder('backup-' + stamp + (withMedia ? '-with-media' : '-text'), root);

    var media = { total: 0, saved: 0, skipped: 0 };
    if (withMedia) {
      media = await saveMedia(out, backupFolder, function (done, total) {
        report(30 + (done / Math.max(total, 1)) * 62, 'Saving media ' + done + ' of ' + total + '...');
      });
    }

    report(94, 'Uploading the chat file...');
    await uploadFile('chats.json', backupFolder, 'application/json', JSON.stringify(out));
    report(100, 'Completed');

    var result = {
      messages: data.rows.length,
      chats: Object.keys(out.direct).length,
      groups: Object.keys(out.groups).length,
      withMedia: !!withMedia,
      mediaTotal: media.total,
      mediaSaved: media.saved,
      mediaSkipped: media.skipped,
      finishedAt: Date.now()
    };
    var summary = 'Saved in Google Drive folder "' + FOLDER_NAME + '"\n' +
      'Messages: ' + result.messages + '\nChats: ' + result.chats + '   Groups: ' + result.groups;
    if (withMedia) summary += '\nMedia saved: ' + media.saved + ' of ' + media.total +
      (media.skipped ? ' (' + media.skipped + ' skipped: too large or missing)' : '');
    result.summary = summary;

    var sc = readSchedule();
    sc.lastRun = result.finishedAt;
    writeSchedule(sc);
    return result;
  }

  window.GymingleBackup = {
    connect: connect,
    isConnected: function () { return !!token; },
    run: run,
    schedule: {
      get: readSchedule,
      set: writeSchedule,
      isDue: isDue,
      freqs: ['off', 'daily', 'd15', 'd30']
    }
  };

  /* ---------- backup.html wiring (only when that page is open) ---------- */
  if ($('connectBtn') && $('startBtn')) {
    var setLog = function (t) { $('log').textContent = t; };
    $('connectBtn').addEventListener('click', function () {
      $('connState').textContent = 'Connecting...';
      connect().then(function () {
        $('connState').textContent = 'Connected to Google Drive';
        $('startBtn').disabled = false;
      }).catch(function (e) { $('connState').textContent = e.message || String(e); });
    });
    $('startBtn').addEventListener('click', function () {
      var withMedia = document.querySelector('input[name="scope"]:checked').value === 'media';
      $('startBtn').disabled = true;
      setLog('Preparing...');
      run(withMedia, function (p, t) { setLog(p + '% - ' + t); }).then(function (r) {
        setLog(r.summary);
      }).catch(function (e) {
        console.error(e);
        setLog('Backup failed: ' + (e.message || e));
      }).finally(function () { $('startBtn').disabled = false; });
    });
  }
})();