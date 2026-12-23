/* =============================================
   GYMINGLE - messages-sync.js  (Step 7: Messages)
   - One-to-one chats from the `messages` table: send, load, unread, seen (is_read)
   - Attachments with preview and optional caption, then send:
     * Image (JPG, PNG, GIF, WEBP, max 10 MB)
     * Video (MP4, WEBM, MOV, max 50 MB, duration saved)
     * Document (PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, max 50 MB)
     * Voice (type 'voice', recorded by voice-record.js)
     Files are stored in the `chat-attachments` bucket (009, 010 SQL).
   - Edit (content, edited_at): text messages only, sender only, once only
   - Delete for everyone (deleted_at): sender only, within 15 minutes (011 SQL)
   - Delete for me (message_hidden): only hides the message on my own screen (012 SQL)
   - Reply (reply_to_id) and reactions (message_reactions)
   - Pin (message_pins): 24 hours / 7 days / 30 days
     * Pinned bar under the header: rail lines on the left, click to cycle, slide animation
     * System notice inside the chat: "X pinned a message"
   - Forward (all types): send a message to another chat
   - Realtime: new messages, seen, edits, deletes, reactions and pins without refresh
   - messages.html?user=<id> opens a chat directly (Mingle "Send message")
   - Not implemented yet (shows "coming soon" toast): camera, location, contacts, groups, calls
   ============================================= */
(function () {
  'use strict';
  if (typeof chats === 'undefined' || typeof DB === 'undefined') return;

  var sb = null, me = null, channel = null, sending = false;
  var cache = {};          // profiles by id
  var reactMap = {};       // message id -> [{ emoji, userId }]
  var pinMap = {};         // message id -> { expires, by, at }
  var hiddenSet = {};      // message id -> true, messages hidden by "Delete for me"
  var MAX_LEN = 2000;
  var bannerIdx = 0;       // which pin is currently shown in the pinned bar
  var bannerChatId = null; // chat for which bannerIdx is valid
  var DELETE_WINDOW_MS = 15 * 60 * 1000;

  var ATTACH_BUCKET = 'chat-attachments';
  var MB = 1024 * 1024;
  var LIMITS = { image: 10 * MB, video: 50 * MB, file: 50 * MB, audio: 50 * MB };
  var IMAGE_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' };
  var VIDEO_EXT = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
  var FILE_TYPES = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    txt: 'text/plain'
  };

  function toast(m, t) { try { showToast(m, t || 'success'); } catch (e) { console.log(m); } }
  async function getSb() {
    var existing = GymingleConfig.getClient();
    if (existing) return existing;
    await GymingleConfig.loadSupabase();
    return GymingleConfig.initSupabase();
  }
  function whenReady(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }
  function curChat() { return chats.find(function (c) { return c.id === currentChatId; }); }
  function rerenderCurrent() {
    var c = curChat();
    if (c) window.renderMessages(c);
    else updatePinBanner();
  }

  /* ---------- helpers ---------- */
  function nameOf(p) { return (p && (p.full_name || p.username)) || 'Gymingle user'; }
  function avatarOf(p) {
    if (p && p.avatar_url) return p.avatar_url;
    var letter = (nameOf(p).trim().charAt(0) || 'G').toUpperCase().replace(/[&<>"']/g, 'G');
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#F6B16E"/>' +
      '<text x="32" y="42" font-family="Arial,sans-serif" font-size="28" font-weight="700" text-anchor="middle" fill="#262626">' +
      letter + '</text></svg>');
  }
  function statusOf(p) {
    if (!p || !p.last_active_at) return 'offline';
    var d = new Date(p.last_active_at), min = (Date.now() - d.getTime()) / 60000, n = new Date();
    if (min < 3) return 'online';
    if (min < 15) return 'active';
    if (d.toDateString() === n.toDateString()) return 'today';
    if (d.toDateString() === new Date(n.getTime() - 864e5).toDateString()) return 'yesterday';
    return 'offline';
  }
  function fmtTime(iso) { return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  function fmtBytes(b) {
    if (!b && b !== 0) return '';
    if (b < 1024) return b + ' B';
    if (b < MB) return (b / 1024).toFixed(1) + ' KB';
    return (b / MB).toFixed(1) + ' MB';
  }
  function rel(iso) {
    var s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return 'Just now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    return Math.floor(s / 86400) + 'd ago';
  }
  function extOf(name) {
    var s = String(name || ''), i = s.lastIndexOf('.');
    return i > -1 ? s.slice(i + 1).toLowerCase() : '';
  }
  // Decides what kind of attachment a picked file is: 'image', 'video', 'file' or null (unsupported)
  function kindOf(file) {
    var ext = extOf(file.name);
    if (IMAGE_EXT[file.type]) return 'image';
    if (VIDEO_EXT[file.type] || ['mp4', 'webm', 'mov'].indexOf(ext) !== -1) return 'video';
    if (file.type && file.type.indexOf('audio/') === 0) return 'audio';
    if (FILE_TYPES[ext]) return 'file';
    return null;
  }
  function contentTypeOf(file) {
    return file.type || FILE_TYPES[extOf(file.name)] || 'application/octet-stream';
  }
  function storageExt(file, kind) {
    if (kind === 'image') return IMAGE_EXT[file.type] || 'jpg';
    if (kind === 'video') return VIDEO_EXT[file.type] || extOf(file.name) || 'mp4';
    return extOf(file.name) || 'bin';
  }
  function isPinActive(id) {
    var p = pinMap[id];
    return !!p && new Date(p.expires).getTime() > Date.now();
  }
  function refreshPinFlags() {
    chats.forEach(function (c) {
      c.messages.forEach(function (m) {
        if (m.id && m.type !== 'system' && m.type !== 'deleted') m.pinned = isPinActive(m.id);
      });
    });
  }
  function byCreated(a, b) {
    return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
  }
  // Text shown in the chat list, the reply bar and the pinned bar
  function previewOf(msg) {
    if (msg.type === 'deleted') return '🚫 This message was deleted';
    if (msg.type === 'contact') return '👤 ' + (msg.fileName || 'Contact');
    if (msg.type === 'audio') return '🎵 ' + (msg.fileName || 'Audio');
    if (msg.type === 'sticker') return msg.text || '🙂';
    if (msg.type === 'event') return '📅 Event';
    if (msg.type === 'poll') return '📊 Poll';
    if (msg.type === 'voice') return '🎤 Voice message';
    if (msg.type === 'image') return msg.text ? '📷 ' + msg.text : '📷 Photo';
    if (msg.type === 'video') return msg.text ? '🎥 ' + msg.text : '🎥 Video';
    if (msg.type === 'file') return msg.text ? '📎 ' + msg.text : '📎 ' + (msg.fileName || 'Document');
    return msg.text || '';
  }
  function toMsg(row) {
    var mine = row.sender_id === me.id;
    var isDeleted = !!row.deleted_at;
    var kind = 'text';
    if (isDeleted) kind = 'deleted';
    else if (row.attachment_url && ['image', 'video', 'file', 'voice', 'contact', 'audio', 'sticker', 'event', 'poll'].indexOf(row.attachment_type) !== -1) {
      kind = row.attachment_type;
    }
    return {
      id: row.id,
      sender: mine ? 'me' : 'other',
      type: kind,
      url: (kind === 'text' || kind === 'deleted') ? null : row.attachment_url,
      text: isDeleted ? '' : (row.content || ''),
      fileName: row.attachment_name || '',
      fileSize: row.attachment_size ? fmtBytes(Number(row.attachment_size)) : '',
      duration: row.attachment_duration || null,
      time: fmtTime(row.created_at),
      status: mine ? (row.is_read ? 'read' : 'sent') : 'read',
      dateKey: new Date(row.created_at).toDateString(),
      createdAt: row.created_at,
      replyTo: row.reply_to_id || null,
      reactions: isDeleted ? [] : (reactMap[row.id] || []),
      pinned: !isDeleted && isPinActive(row.id),
      edited: !!row.edited_at
    };
  }
  function groupAvatarUrl(name) {
    var letter = (String(name || 'G').trim().charAt(0) || 'G').toUpperCase().replace(/[&<>"']/g, 'G');
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#00a884"/>' +
      '<text x="32" y="42" font-family="Arial,sans-serif" font-size="26" font-weight="700" text-anchor="middle" fill="#fff">' +
      letter + '</text></svg>');
  }
  function makeGroupChat(g, memberCount) {
    return {
      id: g.id, type: 'group', name: g.name, avatar: g.avatar_url || '👥', color: '#00a884', gmeta: g,
      lastMessage: 'Group created', time: 'now', unread: 0,
      online: false, status: '', members: memberCount || 0, messages: []
    };
  }
  // In a group, messages from other members show the sender's name
  function groupMsg(row, isGroup, profs) {
    var m = toMsg(row);
    if (isGroup && row.sender_id !== me.id) {
      var pr = profs[row.sender_id];
      m.sender = pr ? nameOf(pr) : 'Member';
      m.senderId = row.sender_id;
    }
    return m;
  }
  function makeChat(p) {
    var st = statusOf(p);
    return {
      id: p.id, type: 'single', name: nameOf(p), avatar: avatarOf(p),
      lastMessage: 'Start a conversation...', time: 'now', unread: 0,
      online: st === 'online' || st === 'active', status: st, messages: []
    };
  }
  function moveToTop(chat) {
    var i = chats.indexOf(chat);
    if (i > 0) { chats.splice(i, 1); chats.unshift(chat); }
  }
  function lastRealMsg(chat) {
    for (var i = chat.messages.length - 1; i >= 0; i--) {
      if (chat.messages[i].type !== 'system') return chat.messages[i];
    }
    return null;
  }
  async function loadProfiles(ids) {
    var need = ids.filter(function (id, i) { return id && !cache[id] && ids.indexOf(id) === i; });
    if (need.length) {
      var r = await sb.from('profiles').select('id,full_name,username,avatar_url,last_active_at').in('id', need);
      (r.data || []).forEach(function (p) { cache[p.id] = p; });
    }
    var out = {};
    ids.forEach(function (id) { if (cache[id]) out[id] = cache[id]; });
    return out;
  }

  /* ---------- pin notice (system line inside the chat) ---------- */
  function findChatByMsg(mid) {
    for (var i = 0; i < chats.length; i++) {
      if (chats[i].messages.some(function (m) { return m.id === mid; })) return chats[i];
    }
    return null;
  }
  function addPinNotice(mid, byId, at) {
    var chat = findChatByMsg(mid);
    if (!chat) return null;
    var sysId = 'pin_' + mid;
    chat.messages = chat.messages.filter(function (m) { return m.id !== sysId; });
    var who = byId === me.id ? 'You' : nameOf(cache[byId] || {});
    chat.messages.push({
      id: sysId, type: 'system', sender: 'system', status: 'read', reactions: [], pinned: false,
      text: who + ' pinned a message',
      createdAt: at, dateKey: new Date(at).toDateString(), time: fmtTime(at)
    });
    chat.messages.sort(byCreated);
    return chat;
  }
  function removePinNotice(mid) {
    var chat = findChatByMsg(mid);
    if (!chat) return null;
    chat.messages = chat.messages.filter(function (m) { return m.id !== 'pin_' + mid; });
    return chat;
  }

  /* ---------- initial load ---------- */
  async function init() {
    sb = await getSb();
    var s = await sb.auth.getSession();
    me = s && s.data && s.data.session ? s.data.session.user : null;
    if (!me) return;

    var mine = await sb.from('profiles').select('full_name,username,avatar_url').eq('id', me.id).maybeSingle();
    USER.id = me.id;
    if (mine.data) { USER.name = nameOf(mine.data); USER.username = mine.data.username || USER.username; USER.avatar = avatarOf(mine.data); }

    // Groups I belong to (group messages have no receiver, so they are loaded by group_id)
    var grpMap = {}, memCount = {};
    var gm = await sb.from('group_members').select('group_id,role').eq('user_id', me.id);
    var myGids = (gm.data || []).map(function (x) { return x.group_id; });
    var myRoles = {};
    (gm.data || []).forEach(function (x) { myRoles[x.group_id] = x.role; });
    if (myGids.length) {
      var gq = await sb.from('groups').select('id,name,description,avatar_url,only_admins_send,only_admins_edit,created_by').in('id', myGids);
      (gq.data || []).forEach(function (g) { g.myRole = myRoles[g.id] || 'member'; grpMap[g.id] = g; });
      var gc2 = await sb.from('group_members').select('group_id').in('group_id', myGids);
      (gc2.data || []).forEach(function (x) { memCount[x.group_id] = (memCount[x.group_id] || 0) + 1; });
    }
    var orf = 'sender_id.eq.' + me.id + ',receiver_id.eq.' + me.id;
    if (myGids.length) orf += ',group_id.in.(' + myGids.join(',') + ')';

    var r = await sb.from('messages')
      .select('id,sender_id,receiver_id,group_id,content,is_read,created_at,reply_to_id,edited_at,deleted_at,attachment_url,attachment_type,attachment_name,attachment_size,attachment_duration')
      .or(orf)
      .order('created_at', { ascending: false }).limit(1000);
    if (r.error) throw r.error;
    var rows = (r.data || []).slice().reverse();

    var ids = rows.map(function (row) { return row.id; });

    // Messages hidden by "Delete for me" (012 SQL)
    hiddenSet = {};
    if (ids.length) {
      var hd = await sb.from('message_hidden').select('message_id').eq('user_id', me.id).in('message_id', ids);
      (hd.data || []).forEach(function (x) { hiddenSet[x.message_id] = true; });
    }
    rows = rows.filter(function (row) { return !hiddenSet[row.id]; });
    ids = rows.map(function (row) { return row.id; });

    // Reactions
    reactMap = {};
    if (ids.length) {
      var rx = await sb.from('message_reactions').select('message_id,user_id,emoji').in('message_id', ids);
      (rx.data || []).forEach(function (x) {
        (reactMap[x.message_id] = reactMap[x.message_id] || []).push({ emoji: x.emoji, userId: x.user_id });
      });
    }

    // Pins. Expired rows are kept so the notice stays in history; the bar only shows active pins.
    pinMap = {};
    var pinRows = [];
    if (ids.length) {
      var pn = await sb.from('message_pins').select('message_id,expires_at,pinned_by,created_at').in('message_id', ids);
      pinRows = pn.data || [];
      pinRows.forEach(function (p) {
        pinMap[p.message_id] = { expires: p.expires_at, by: p.pinned_by, at: p.created_at };
      });
      await loadProfiles(pinRows.map(function (p) { return p.pinned_by; }));
    }

    var byUser = {}, order = [];
    rows.forEach(function (row) {
      var other = row.group_id ? row.group_id : (row.sender_id === me.id ? row.receiver_id : row.sender_id);
      if (!byUser[other]) { byUser[other] = []; order.push(other); }
      byUser[other].push(row);
    });

    var fol = await sb.from('follows').select('following_id').eq('follower_id', me.id).limit(12);
    var followIds = (fol.data || []).map(function (x) { return x.following_id; });

    var profs = await loadProfiles(order.concat(followIds, rows.filter(function (r2) { return r2.group_id && r2.sender_id !== me.id; }).map(function (r2) { return r2.sender_id; })));

    order.forEach(function (id) {
      var isG = !!grpMap[id];
      var p = profs[id] || { id: id };
      var chat = isG ? makeGroupChat(grpMap[id], memCount[id] || 0) : makeChat(p);
      var list = byUser[id];
      chat.messages = list.map(function (row) { return groupMsg(row, isG, profs); });
      var last = list[list.length - 1];
      chat.lastMessage = (last.sender_id === me.id ? 'You: ' : '') + previewOf(toMsg(last));
      chat.time = rel(last.created_at);
      chat.lastAt = new Date(last.created_at).getTime();
      chat.unread = isG ? 0 : list.filter(function (x) { return x.sender_id !== me.id && !x.is_read; }).length;
      chats.push(chat);
    });
    // Groups with no messages yet still appear in the list
    myGids.forEach(function (g) {
      if (!byUser[g] && grpMap[g]) chats.push(makeGroupChat(grpMap[g], memCount[g] || 0));
    });
    chats.sort(function (a, b) { return (b.lastAt || 0) - (a.lastAt || 0); });

    // Pin notices in history
    pinRows.forEach(function (p) { addPinNotice(p.message_id, p.pinned_by, p.created_at); });

    followIds.forEach(function (id) {
      var p = profs[id];
      if (p) ACTIVE_USERS.push({ id: id, name: nameOf(p), avatar: avatarOf(p), status: statusOf(p) });
    });

    subscribe();
  }

  /* ---------- realtime ---------- */
  function subscribe() {
    channel = sb.channel('messages-' + me.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: 'receiver_id=eq.' + me.id }, onIncoming)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: 'receiver_id=eq.' + me.id }, onMsgUpdate)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: 'sender_id=eq.' + me.id }, onMsgUpdate)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, onGroupIncoming)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'group_members', filter: 'user_id=eq.' + me.id }, onMembershipAdded)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'message_reactions' }, onReactionChange)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'message_reactions' }, onReactionChange)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'message_pins' }, onPinChange)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'message_pins' }, onPinChange)
      .subscribe(function (status) {
        console.log('Realtime messages:', status);
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn('Realtime not active. Run SQL files 004 to 012 in Supabase.');
        }
      });
  }
  // Group messages from other members (realtime delivers only rows I am allowed to read)
  async function onGroupIncoming(payload) {
    var row = payload && payload.new;
    if (!row || !row.group_id || row.sender_id === me.id) return;
    var chat = chats.find(function (c) { return c.id === row.group_id; });
    if (!chat) { await loadGroupChat(row.group_id); chat = chats.find(function (c) { return c.id === row.group_id; }); }
    if (!chat) return;
    if (chat.messages.some(function (m) { return m.id === row.id; })) return;
    var profs = await loadProfiles([row.sender_id]);
    var msg = groupMsg(row, true, profs);
    chat.messages.push(msg);
    chat.lastMessage = msg.sender + ': ' + previewOf(msg);
    chat.time = 'Just now';
    moveToTop(chat);
    if (currentChatId === chat.id) { renderMessages(chat); scrollToBottom(); }
    renderChats();
  }
  // Someone added me to a group: add the group to my list
  async function onMembershipAdded(payload) {
    var row = payload && payload.new;
    if (!row || !row.group_id) return;
    if (chats.some(function (c) { return c.id === row.group_id; })) return;
    await loadGroupChat(row.group_id);
    renderChats();
  }
  async function loadGroupChat(gid) {
    var g = await sb.from('groups').select('id,name,description,avatar_url,only_admins_send,only_admins_edit,created_by').eq('id', gid).single();
    if (g.error || !g.data) return;
    var mr = await sb.from('group_members').select('role').eq('group_id', gid).eq('user_id', me.id).single();
    g.data.myRole = mr.data ? mr.data.role : 'member';
    var cnt = await sb.from('group_members').select('user_id').eq('group_id', gid);
    var chat = makeGroupChat(g.data, (cnt.data || []).length);
    chat.lastMessage = 'You were added to this group';
    chats.unshift(chat);
  }

  async function onIncoming(payload) {
    var row = payload && payload.new;
    if (!row || row.receiver_id !== me.id) return;
    var chat = chats.find(function (c) { return c.id === row.sender_id; });
    if (!chat) {
      var map = await loadProfiles([row.sender_id]);
      chat = makeChat(map[row.sender_id] || { id: row.sender_id });
      chats.unshift(chat);
    }
    if (chat.messages.some(function (m) { return m.id === row.id; })) return;
    var msg = toMsg(row);
    chat.messages.push(msg);
    chat.lastMessage = previewOf(msg);
    chat.time = 'Just now';
    moveToTop(chat);
    if (currentChatId === chat.id) {
      renderMessages(chat);
      scrollToBottom();
      markRead(chat.id);
    } else {
      chat.unread = (chat.unread || 0) + 1;
    }
    renderChats();
  }
  // Handles "seen" (is_read), "edited" (content / edited_at) and "deleted for everyone" (deleted_at) updates
  function onMsgUpdate(payload) {
    var row = payload && payload.new;
    if (!row) return;
    var otherId = row.sender_id === me.id ? row.receiver_id : row.sender_id;
    var chat = chats.find(function (c) { return c.id === otherId; });
    if (!chat) return;
    var msg = chat.messages.find(function (m) { return m.id === row.id; });
    if (!msg) return;
    var changed = false;

    if (row.deleted_at && msg.type !== 'deleted') {
      applyDeletedLocal(chat, msg);
      renderChats();
      if (currentChatId === chat.id) renderMessages(chat);
      return;
    }

    if (row.sender_id === me.id && row.is_read && msg.status !== 'read') {
      msg.status = 'read';
      changed = true;
    }
    if (row.edited_at && msg.type !== 'deleted' && (msg.text !== row.content || !msg.edited)) {
      msg.text = row.content;
      msg.edited = true;
      changed = true;
      var last = lastRealMsg(chat);
      if (last && last.id === msg.id) {
        chat.lastMessage = (row.sender_id === me.id ? 'You: ' : '') + previewOf(msg);
        renderChats();
      }
    }
    if (changed && currentChatId === chat.id) renderMessages(chat);
  }
  function onReactionChange(payload) {
    var row = payload.eventType === 'DELETE' ? payload.old : payload.new;
    if (!row || !row.message_id) return;
    var chat = null, msg = null;
    for (var i = 0; i < chats.length; i++) {
      msg = chats[i].messages.find(function (m) { return m.id === row.message_id; });
      if (msg) { chat = chats[i]; break; }
    }
    if (!msg) return;
    msg.reactions = msg.reactions || [];
    if (payload.eventType === 'INSERT') {
      if (!msg.reactions.some(function (r) { return r.emoji === row.emoji && r.userId === row.user_id; })) {
        msg.reactions.push({ emoji: row.emoji, userId: row.user_id });
      }
    } else if (payload.eventType === 'DELETE') {
      msg.reactions = msg.reactions.filter(function (r) {
        return !(r.emoji === row.emoji && r.userId === row.user_id);
      });
    }
    if (currentChatId === chat.id) renderMessages(chat);
  }
  function onPinChange(payload) {
    var isDelete = payload.eventType === 'DELETE';
    var row = isDelete ? payload.old : payload.new;
    if (!row || !row.message_id) return;
    if (isDelete) {
      delete pinMap[row.message_id];
      removePinNotice(row.message_id);
      refreshPinFlags();
      rerenderCurrent();
      return;
    }
    pinMap[row.message_id] = { expires: row.expires_at, by: row.pinned_by, at: row.created_at };
    var ready = cache[row.pinned_by] ? Promise.resolve() : loadProfiles([row.pinned_by]);
    ready.then(function () {
      addPinNotice(row.message_id, row.pinned_by, row.created_at);
      refreshPinFlags();
      rerenderCurrent();
    });
  }
  async function markRead(otherId) {
    var mc = chats.find(function (c) { return c.id === otherId; });
    if (mc && mc.type === 'group') return;
    try {
      await sb.from('messages').update({ is_read: true })
        .eq('sender_id', otherId).eq('receiver_id', me.id).eq('is_read', false);
    } catch (e) { console.warn('markRead failed', e); }
  }

  /* ---------- DB layer used by the page ---------- */
  // Accepts text messages, and attachment messages (image, video, file, voice) with message.url set.
  // For attachments, message.text is the optional caption.
  DB.sendMessage = async function (chatId, message) {
    var chat = chats.find(function (c) { return c.id === chatId; });
    if (!chat || !sb || !me) return null;

    var kind = message.type || 'text';
    var isAttachment = ['image', 'video', 'file', 'voice', 'contact', 'audio', 'sticker', 'event', 'poll'].indexOf(kind) !== -1 && !!message.url;
    if (kind !== 'text' && !isAttachment) {
      toast('This attachment type is coming soon.');
      return null;
    }
    var text = String(message.text || '').trim();
    if (!isAttachment && !text) return null;
    if (text.length > MAX_LEN) { toast('Message is too long (max ' + MAX_LEN + ' characters).', 'error'); return null; }

    var row = { sender_id: me.id, receiver_id: chatId, content: text, reply_to_id: message.replyTo || null };
    var sendChat = chats.find(function (c) { return c.id === chatId; });
    if (sendChat && sendChat.type === 'group') { row.receiver_id = null; row.group_id = chatId; }
    if (isAttachment) {
      row.attachment_url = attachPath(message.url) || message.url;   // store the storage path, not a public URL
      row.attachment_type = kind;
      row.attachment_name = message.fileName || null;
      row.attachment_size = message.fileSizeBytes || null;
      row.attachment_duration = message.duration != null ? Math.round(message.duration) : null;
    }

    var r = await sb.from('messages').insert(row).select('id,created_at').single();
    if (r.error) {
      console.error('send failed', r.error);
      toast('Message could not be sent. Please try again.', 'error');
      return null;
    }
    message.id = r.data.id;
    message.type = isAttachment ? kind : 'text';
    message.text = text;
    message.status = 'sent';
    message.time = fmtTime(r.data.created_at);
    message.dateKey = new Date(r.data.created_at).toDateString();
    message.createdAt = r.data.created_at;
    message.fileSize = message.fileSizeBytes ? fmtBytes(message.fileSizeBytes) : '';
    message.reactions = [];
    message.pinned = false;
    message.edited = false;
    chat.messages.push(message);
    chat.lastMessage = 'You: ' + previewOf(message);
    chat.time = 'Just now';
    moveToTop(chat);
    return message;
  };
  DB.subscribeToChat = function () { return { unsubscribe: function () {} }; };

  // Only the newest bubble plays the entry animation; re-renders do not replay it (no blink)
  function markLastAsNew() {
    if (!chatMessages) return;
    var all = chatMessages.querySelectorAll('.msg-wrapper');
    if (all.length) all[all.length - 1].classList.add('is-new');
  }

  // Optimistic send: the message appears at once (with a clock), then is saved in the background
  window.sendMessage = async function () {
    var text = chatInput.value.trim();
    if (!text || !currentChatId) return;
    var chat = chats.find(function (c) { return c.id === currentChatId; });
    if (!chat) return;

    var replyId = replyingTo ? replyingTo.id : null;
    var tempId = uid('tmp');
    var pending = {
      id: tempId, sender: 'me', text: text, time: nowTime(), type: 'text', status: 'sending',
      replyTo: replyId, dateKey: new Date().toDateString(), createdAt: new Date().toISOString(),
      reactions: [], pinned: false, edited: false
    };

    // Clear the box and show the message right away; keep focus so the keyboard stays open
    chatInput.value = '';
    chatInput.style.height = 'auto';
    cancelReply();
    chat.messages.push(pending);
    renderMessages(chat);
    markLastAsNew();
    chatInput.focus();
    scrollToBottom();

    // DB.sendMessage adds the saved copy to chat.messages itself, so pass a separate object
    var payload = { id: uid('m'), sender: 'me', text: text, time: nowTime(), type: 'text', status: 'sending', replyTo: replyId };
    var saved = null;
    try {
      saved = await DB.sendMessage(chat.id, payload);
    } catch (e) {
      console.error('send failed', e);
    }

    // Remove the pending copy; on success the saved one is already in the list
    chat.messages = chat.messages.filter(function (m) { return m.id !== tempId; });
    if (!saved) {
      // Failed: give the text back so nothing is lost
      if (currentChatId === chat.id && !chatInput.value) chatInput.value = text;
      renderMessages(chat);
      return;
    }
    renderMessages(chat);
    renderChats();
    scrollToBottom();
  };

  // Disable the simulated status and auto-reply functions from messages.html
  window.simulateMessageStatus = function () {};
  window.maybeSimulateReply = function () {};

  var origOpen = window.openChat;
  window.openChat = function (id) { origOpen(id); markRead(id); };

  window.openChatByUserId = async function (userId) {
    if (me && userId === me.id) { toast("You can't message yourself.", 'error'); return; }
    var chat = chats.find(function (c) { return c.id === userId; });
    if (!chat) {
      var map = await loadProfiles([userId]);
      if (!map[userId]) { toast('User not found.', 'error'); return; }
      chat = makeChat(map[userId]);
      chats.unshift(chat);
      renderChats();
    }
    window.openChat(chat.id);
  };

  /* ---------- delete: "for everyone" (sender, 15 minutes) and "for me" (own screen only) ---------- */
  function canDeleteForEveryone(msg) {
    if (msg.sender !== 'me') return false;
    if (msg.type === 'deleted' || msg.type === 'system') return false;
    if (!msg.createdAt) return false;
    return (Date.now() - new Date(msg.createdAt).getTime()) < DELETE_WINDOW_MS;
  }

  // Turns a message into the "deleted" state in local memory (my own delete and realtime updates)
  function applyDeletedLocal(chat, msg) {
    msg.type = 'deleted';
    msg.deleted = true;
    msg.text = '';
    msg.url = null;
    msg.reactions = [];
    msg.pinned = false;
    msg.edited = false;
    delete pinMap[msg.id];
    removePinNotice(msg.id);
    var last = lastRealMsg(chat);
    if (last && last.id === msg.id) {
      chat.lastMessage = (msg.sender === 'me' ? 'You: ' : '') + previewOf(msg);
    }
  }

  // Removes a message from my chat list only (no change for the other user)
  function applyHiddenLocal(chat, msg) {
    hiddenSet[msg.id] = true;
    chat.messages = chat.messages.filter(function (m) { return m.id !== msg.id && m.id !== 'pin_' + msg.id; });
    var last = lastRealMsg(chat);
    chat.lastMessage = last ? (last.sender === 'me' ? 'You: ' : '') + previewOf(last) : 'Start a conversation...';
  }

  async function deleteForEveryone(chat, msg) {
    var r = await sb.from('messages')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', msg.id).eq('sender_id', me.id).is('deleted_at', null).select('id');
    if (r.error || !r.data || !r.data.length) {
      toast('Could not delete for everyone. Check that SQL 011 is run, and that 15 minutes have not passed.', 'error');
      return;
    }
    applyDeletedLocal(chat, msg);
    renderMessages(chat);
    renderChats();
    toast('Deleted for everyone');
  }

  async function deleteForMe(chat, msg) {
    var r = await sb.from('message_hidden').insert({ message_id: msg.id, user_id: me.id });
    if (r.error && r.error.code !== '23505') {   // 23505 = already hidden, which is fine
      toast('Could not delete for you. Check that SQL 012 is run.', 'error');
      return;
    }
    applyHiddenLocal(chat, msg);
    renderMessages(chat);
    renderChats();
    toast('Deleted for you');
  }

  // Opens the "Delete message" sheet with the two options (WhatsApp style)
  window.deleteMessage = function (msg) {
    var chat = curChat();
    if (!chat || !sb || !me) return;
    if (msg.type === 'deleted' || msg.type === 'system') return;

    var canEveryone = canDeleteForEveryone(msg);
    var old = document.getElementById('delSheetOverlay');
    if (old) old.remove();

    var ov = document.createElement('div');
    ov.id = 'delSheetOverlay';
    ov.className = 'modal-overlay active';
    ov.style.zIndex = '1100';
    ov.innerHTML =
      '<div class="modal-box" style="max-width:340px;padding:20px 18px;">' +
        '<h3 style="font-family:var(--font-heading);font-size:1.05rem;margin-bottom:14px;text-align:center;">Delete message?</h3>' +
        (canEveryone
          ? '<button type="button" data-act="everyone" style="display:block;width:100%;padding:12px;margin-bottom:10px;border-radius:12px;border:1px solid var(--border-color);background:none;color:var(--like-red);font-weight:600;cursor:pointer;">Delete for everyone</button>'
          : '<p style="font-size:0.8rem;color:var(--text-secondary);text-align:center;margin-bottom:10px;">Delete for everyone is only available within 15 minutes of sending.</p>') +
        '<button type="button" data-act="me" style="display:block;width:100%;padding:12px;margin-bottom:10px;border-radius:12px;border:1px solid var(--border-color);background:none;color:var(--accent);font-weight:600;cursor:pointer;">Delete for me</button>' +
        '<button type="button" data-act="cancel" style="display:block;width:100%;padding:10px;background:none;border:none;color:var(--text-secondary);font-weight:600;cursor:pointer;">Cancel</button>' +
      '</div>';

    ov.addEventListener('click', function (e) {
      if (e.target === ov || e.target.closest('[data-act="cancel"]')) { ov.remove(); return; }
      if (e.target.closest('[data-act="everyone"]')) { ov.remove(); deleteForEveryone(chat, msg); return; }
      if (e.target.closest('[data-act="me"]')) { ov.remove(); deleteForMe(chat, msg); return; }
    });
    document.body.appendChild(ov);
  };

  /* ---------- attachments: pick, preview, then send ---------- */
  var previewUrl = null;   // object URL of the file shown in the preview (revoked on close)

  function closePreview() {
    var ov = document.getElementById('imgPreviewOverlay');
    if (ov) ov.remove();
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
  }

  // Checks the picked file, then opens the preview screen
  function handleFilePicked(file) {
    var chat = curChat();
    if (!file) return;
    if (!chat) { toast('Open a chat first'); return; }
    var kind = kindOf(file);
    if (!kind) {
      toast('This file type is not supported. Choose a photo, video, PDF, Word, Excel, PowerPoint or text file.', 'error');
      return;
    }
    if (file.size > LIMITS[kind]) {
      toast('File is too large (max ' + (LIMITS[kind] / MB) + ' MB).', 'error');
      return;
    }
    showAttachmentPreview(file, chat.id, kind);
  }

  // Full-screen preview with optional caption and Cancel / Send buttons (WhatsApp style)
  function showAttachmentPreview(file, chatId, kind) {
    closePreview();
    previewUrl = URL.createObjectURL(file);
    var duration = null;

    var titles = { image: 'Send photo', video: 'Send video', file: 'Send document' };
    var body;
    if (kind === 'image') {
      body = '<img id="attPreviewMedia" alt="Photo preview" style="max-width:100%;max-height:100%;object-fit:contain;border-radius:10px;">';
    } else if (kind === 'video') {
      body = '<video id="attPreviewMedia" controls playsinline style="max-width:100%;max-height:100%;border-radius:10px;background:#000;"></video>';
    } else {
      body =
        '<div style="display:flex;flex-direction:column;align-items:center;gap:12px;color:#e9edef;text-align:center;padding:24px;">' +
          '<i class="fas fa-file-lines" style="font-size:4rem;color:#00a884;"></i>' +
          '<div style="font-size:1rem;font-weight:600;word-break:break-all;">' + escapeHtml(file.name) + '</div>' +
          '<div style="font-size:0.85rem;opacity:0.7;">' + escapeHtml(fmtBytes(file.size)) + '</div>' +
        '</div>';
    }

    var ov = document.createElement('div');
    ov.id = 'imgPreviewOverlay';
    ov.style.cssText = 'position:fixed;inset:0;background:#0b141a;z-index:1200;display:flex;flex-direction:column;';
    ov.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;color:#e9edef;">' +
        '<button type="button" data-act="cancel" aria-label="Cancel" style="background:none;border:none;color:#e9edef;font-size:1.3rem;cursor:pointer;padding:6px 10px;"><i class="fas fa-xmark"></i></button>' +
        '<span style="font-size:0.95rem;font-weight:600;">' + titles[kind] + '</span>' +
        '<span style="width:40px;"></span>' +
      '</div>' +
      '<div style="flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:8px 16px;">' + body + '</div>' +
      '<div style="padding:12px 16px 18px;display:flex;align-items:center;gap:10px;">' +
        '<input id="attPreviewCaption" type="text" maxlength="' + MAX_LEN + '" placeholder="Add a caption..." ' +
          'style="flex:1;padding:12px 16px;border-radius:999px;border:none;background:#202c33;color:#e9edef;font-size:0.95rem;outline:none;">' +
        '<button type="button" data-act="send" aria-label="Send" ' +
          'style="width:48px;height:48px;border-radius:50%;border:none;background:#00a884;color:#fff;font-size:1.1rem;cursor:pointer;flex-shrink:0;">' +
          '<i class="fas fa-paper-plane"></i></button>' +
      '</div>';

    document.body.appendChild(ov);

    var media = document.getElementById('attPreviewMedia');
    if (kind === 'video') {
      // Read the duration once the browser knows it, before the src is set
      media.addEventListener('loadedmetadata', function () {
        if (isFinite(media.duration)) duration = media.duration;
      });
    }
    if (media) media.src = previewUrl;

    var captionInput = document.getElementById('attPreviewCaption');
    setTimeout(function () { captionInput.focus(); }, 50);

    ov.addEventListener('click', function (e) {
      if (e.target.closest('[data-act="cancel"]')) { closePreview(); return; }
      var btn = e.target.closest('[data-act="send"]');
      if (!btn || btn.disabled) return;
      btn.disabled = true;
      btn.style.opacity = '0.5';
      var caption = captionInput.value.trim();
      sendAttachment(file, chatId, kind, caption, duration).then(function (ok) {
        if (ok) closePreview();
        else { btn.disabled = false; btn.style.opacity = '1'; }
      });
    });
    captionInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        var sendBtn = ov.querySelector('[data-act="send"]');
        if (sendBtn) sendBtn.click();
      }
    });
  }

  /* ---------- upload progress (real percent) ---------- */
  var progEl = null;
  function showUpload(label, pct) {
    if (!progEl) {
      progEl = document.createElement('div');
      progEl.id = 'gmUpProg';
      progEl.style.cssText = 'position:fixed;left:12px;right:12px;bottom:78px;z-index:3000;background:var(--bg-card);' +
        'border:1px solid var(--border-color);border-radius:14px;padding:10px 14px;box-shadow:var(--shadow-lg);' +
        'font-size:0.85rem;color:var(--text-primary);max-width:520px;margin:0 auto;';
      document.body.appendChild(progEl);
    }
    var p = Math.max(0, Math.min(100, pct | 0));
    progEl.innerHTML = '<div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span>' +
      String(label).replace(/[<>&]/g, '') + '</span><b>' + p + '%</b></div>' +
      '<div style="height:6px;border-radius:4px;background:var(--bg-input);overflow:hidden;">' +
      '<div style="height:100%;width:' + p + '%;background:var(--accent);transition:width .15s linear;"></div></div>';
  }
  function hideUpload() {
    if (progEl) { progEl.remove(); progEl = null; }
  }
  window.gmShowUpload = showUpload;
  window.gmHideUpload = hideUpload;

  // Upload with progress. Same result shape as the Supabase storage upload: { data, error }
  window.gmUploadFile = function (bucket, path, file, contentType, onProgress) {
    return new Promise(function (resolve) {
      try {
        sb.auth.getSession().then(function (s) {
          var token = s.data && s.data.session ? s.data.session.access_token : '';
          var url = sb.supabaseUrl + '/storage/v1/object/' + bucket + '/' +
            path.split('/').map(encodeURIComponent).join('/');
          var xhr = new XMLHttpRequest();
          xhr.open('POST', url, true);
          xhr.setRequestHeader('Authorization', 'Bearer ' + token);
          xhr.setRequestHeader('apikey', sb.supabaseKey);
          xhr.setRequestHeader('x-upsert', 'false');
          xhr.setRequestHeader('Cache-Control', 'max-age=3600');
          xhr.setRequestHeader('Content-Type', contentType || 'application/octet-stream');
          xhr.upload.onprogress = function (e) {
            if (e.lengthComputable && onProgress) onProgress(Math.round(e.loaded / e.total * 100));
          };
          xhr.onload = function () {
            if (xhr.status >= 200 && xhr.status < 300) resolve({ data: { path: path }, error: null });
            else resolve({ error: { statusCode: xhr.status, message: xhr.responseText || 'Upload failed' } });
          };
          xhr.onerror = function () { resolve({ error: { message: 'Network error' } }); };
          xhr.send(file);
        }).catch(function (e) { resolve({ error: { message: (e && e.message) || 'Upload failed' } }); });
      } catch (e) {
        resolve({ error: { message: (e && e.message) || 'Upload failed' } });
      }
    });
  };

  // Uploads the file, then saves the message with the optional caption. Returns true on success.
  async function sendAttachment(file, chatId, kind, caption, duration) {
    if (!sb || !me) return false;
    var path = me.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '.' + storageExt(file, kind);
    var sendingLabel = kind === 'video' ? 'Sending video' : (kind === 'voice' ? 'Sending voice message' : (kind === 'image' ? 'Sending photo' : 'Sending file'));
    showUpload(sendingLabel, 0);
    // Retry only on network errors (no HTTP status). Each attempt uses a new path so a
    // half-finished earlier upload can never cause a "file already exists" error.
    var up = null;
    for (var attempt = 1; attempt <= 3; attempt++) {
      if (attempt > 1) {
        path = me.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '.' + storageExt(file, kind);
      }
      up = await window.gmUploadFile(ATTACH_BUCKET, path, file, contentTypeOf(file), function (p) { showUpload(sendingLabel, p); });
      if (!up.error || up.error.statusCode || up.error.status) break;
      console.warn('upload attempt ' + attempt + ' failed (network):', up.error);
      if (attempt < 3) {
        toast('Connection problem, retrying (' + (attempt + 1) + '/3)...');
        await new Promise(function (resolve) { setTimeout(resolve, 1500 * attempt); });
      }
    }
    hideUpload();
    if (up.error) {
      // Show the real reason so the cause is visible (size, permission, or type)
      var code = up.error.statusCode || up.error.status || '';
      console.error('upload failed', up.error);
      toast('Upload failed' + (code ? ' (' + code + ')' : '') + ': ' + (up.error.message || 'unknown error'), 'error');
      return false;
    }
    var pub = sb.storage.from(ATTACH_BUCKET).getPublicUrl(path);

    var saved = await DB.sendMessage(chatId, {
      id: uid('m'), sender: 'me', type: kind, url: pub.data.publicUrl, text: caption || '',
      fileName: file.name, fileSizeBytes: file.size, duration: duration,
      time: nowTime(), status: 'sending', replyTo: replyingTo ? replyingTo.id : null
    });
    if (!saved) return false;
    cancelReply();
    var chat = chats.find(function (c) { return c.id === chatId; });
    if (currentChatId === chatId && chat) {
      renderMessages(chat);
      scrollToBottom();
    }
    renderChats();
    return true;
  }

  // Called by the hidden gallery input in messages.html (photos and videos)
  window.onGalleryFileSelected = function (event) {
    var input = event.target;
    var file = input.files && input.files[0];
    input.value = '';
    handleFilePicked(file);
  };

  // Called by the hidden document input in messages.html (PDF, Word, Excel, PowerPoint, text)
  window.onDocumentFileSelected = function (event) {
    var input = event.target;
    var file = input.files && input.files[0];
    input.value = '';
    handleFilePicked(file);
  };

  // Attachment menu buttons. Camera, location and contact are not implemented yet.
  window.handleAttachment = function (type) {
    toggleAttachmentMenu();
    if (!curChat()) { toast('Open a chat first'); return; }
    if (type === 'gallery') { document.getElementById('galleryInput').click(); return; }
    if (type === 'file') { document.getElementById('documentInput').click(); return; }
    if (type === 'contact') { window.shareContactPicker(); return; }
    if (type === 'location') { window.shareLocation(); return; }
    var labels = { camera: 'Camera', location: 'Location sharing' };
    toast((labels[type] || 'This option') + ' coming soon.');
  };

  /* ---------- copy ---------- */
  window.copyMessage = function (msg) {
    var text = msg.text || '';
    if (!text) { toast('This message has no text to copy.', 'error'); return; }
    if (!navigator.clipboard) { toast('Copy is not supported here.', 'error'); return; }
    navigator.clipboard.writeText(text)
      .then(function () { toast('Copied to clipboard'); })
      .catch(function () { toast('Could not copy the message.', 'error'); });
  };

  /* ---------- edit: own text messages only, and only once ---------- */
  window.editMessage = function (msg) {
    if (!curChat() || !msg || msg.sender !== 'me' || msg.type === 'system') return;
    if (msg.type !== 'text') { toast('Only text messages can be edited.', 'error'); return; }
    if (msg.edited) { toast('This message can only be edited once.', 'error'); return; }
    showEditModal(msg);
  };

  function showEditModal(msg) {
    var old = document.getElementById('editOverlay');
    if (old) old.remove();
    var ov = document.createElement('div');
    ov.id = 'editOverlay';
    ov.className = 'modal-overlay active';
    ov.style.zIndex = '1100';
    ov.innerHTML =
      '<div class="modal-box" style="max-width:420px;">' +
        '<h3 style="font-family:var(--font-heading);font-size:1.05rem;margin-bottom:6px;">Edit message</h3>' +
        '<p style="font-size:0.85rem;color:var(--text-secondary);margin-bottom:12px;">A message can be edited only once.</p>' +
        '<textarea id="editText" rows="3" maxlength="' + MAX_LEN + '" style="width:100%;padding:10px 12px;border-radius:12px;' +
          'border:1px solid var(--border-color);background:var(--bg-input);color:var(--text-primary);font-size:0.9rem;resize:vertical;"></textarea>' +
        '<div style="display:flex;justify-content:flex-end;gap:18px;margin-top:14px;">' +
          '<button type="button" data-act="cancel" style="background:none;border:none;color:var(--text-secondary);font-weight:600;cursor:pointer;padding:8px;">Cancel</button>' +
          '<button type="button" data-act="save" style="background:none;border:none;color:var(--accent);font-weight:700;cursor:pointer;padding:8px;">Save</button>' +
        '</div>' +
      '</div>';
    var ta = ov.querySelector('#editText');
    ta.value = msg.text || '';

    ov.addEventListener('click', async function (e) {
      if (e.target === ov || e.target.closest('[data-act="cancel"]')) { ov.remove(); return; }
      if (!e.target.closest('[data-act="save"]')) return;

      var txt = ta.value.trim();
      if (!txt) { toast('Message cannot be empty.', 'error'); return; }
      if (txt.length > MAX_LEN) { toast('Message is too long (max ' + MAX_LEN + ' characters).', 'error'); return; }
      if (txt === msg.text) { ov.remove(); return; }

      // Update only when edited_at is still null, so a second edit is never saved
      var r = await sb.from('messages')
        .update({ content: txt, edited_at: new Date().toISOString() })
        .eq('id', msg.id).eq('sender_id', me.id).is('edited_at', null).select('id');
      if (r.error || !r.data || !r.data.length) {
        toast('Could not edit. It may already be edited, or SQL 008 is not run yet.', 'error');
        return;
      }
      ov.remove();

      msg.text = txt;
      msg.edited = true;
      var chat = curChat();
      if (chat) {
        var last = lastRealMsg(chat);
        if (last && last.id === msg.id) chat.lastMessage = 'You: ' + previewOf(msg);
        renderMessages(chat);
        renderChats();
      }
      toast('Message edited');
    });

    document.body.appendChild(ov);
    setTimeout(function () { ta.focus(); }, 50);
  }

  /* ---------- reply ---------- */
  window.startReply = function (msgId) {
    var chat = curChat();
    if (!chat) return;
    var msg = chat.messages.find(function (m) { return m.id === msgId; });
    if (!msg || msg.type === 'deleted') return;
    replyingTo = msg;
    replyAuthor.textContent = msg.sender === 'me' ? 'You' : chat.name;
    replyText.textContent = previewOf(msg) || '📎 Attachment';
    replyBar.classList.add('active');
    chatInput.focus();
  };

  /* ---------- reactions ---------- */
  window.addReaction = async function (msgId, emoji) {
    var chat = curChat();
    if (!chat || !sb || !me) return;
    var msg = chat.messages.find(function (m) { return m.id === msgId; });
    if (!msg || msg.type === 'deleted') return;
    msg.reactions = msg.reactions || [];
    var mine = msg.reactions.some(function (r) { return r.emoji === emoji && r.userId === me.id; });
    if (mine) {
      var d = await sb.from('message_reactions').delete()
        .match({ message_id: msgId, user_id: me.id, emoji: emoji });
      if (d.error) { toast('Reaction could not be removed.', 'error'); return; }
      msg.reactions = msg.reactions.filter(function (r) { return !(r.emoji === emoji && r.userId === me.id); });
    } else {
      var ins = await sb.from('message_reactions').insert({ message_id: msgId, user_id: me.id, emoji: emoji });
      if (ins.error) { toast('Reaction could not be saved.', 'error'); return; }
      msg.reactions.push({ emoji: emoji, userId: me.id });
    }
    renderMessages(chat);
  };
  window.toggleReactionPicker = function (msgId) {
    var w = document.querySelector('.msg-wrapper[data-msg-id="' + msgId + '"]');
    if (w) w.classList.toggle('touch-active');
  };

  /* ---------- forward: any message type (text, photo, video, file, voice, contact), pick a chat ---------- */
  window.forwardMessage = function (msg) {
    if (!msg || msg.type === 'deleted') { toast('This message cannot be forwarded.', 'error'); return; }
    if (msg.type === 'text' && !msg.text) { toast('This message cannot be forwarded.', 'error'); return; }
    if (!chats.length) { toast('No chats to forward to.', 'error'); return; }

    var old = document.getElementById('fwdOverlay');
    if (old) old.remove();

    var ov = document.createElement('div');
    ov.id = 'fwdOverlay';
    ov.className = 'modal-overlay active';
    ov.style.zIndex = '1100';
    ov.innerHTML =
      '<div class="modal-box" style="max-width:360px;max-height:70vh;overflow-y:auto;">' +
        '<h3 style="font-family:var(--font-heading);font-size:1.05rem;margin-bottom:6px;">Forward to</h3>' +
        '<p style="font-size:0.85rem;color:var(--text-secondary);margin-bottom:12px;">Select a chat to send this message.</p>' +
        '<div>' +
          chats.map(function (c) {
            return '<button type="button" class="chat-item" data-id="' + escapeHtml(c.id) + '" style="width:100%;">' +
              '<img class="ci-avatar" src="' + escapeHtml(c.avatar) + '" alt="">' +
              '<div class="ci-info"><div class="ci-name">' + escapeHtml(c.name) + '</div></div>' +
            '</button>';
          }).join('') +
        '</div>' +
        '<div style="display:flex;justify-content:flex-end;margin-top:12px;">' +
          '<button type="button" data-act="cancel" style="background:none;border:none;color:var(--text-secondary);font-weight:600;cursor:pointer;padding:8px;">Cancel</button>' +
        '</div>' +
      '</div>';

    ov.addEventListener('click', async function (e) {
      if (e.target === ov || e.target.closest('[data-act="cancel"]')) { ov.remove(); return; }
      var btn = e.target.closest('button[data-id]');
      if (!btn) return;
      var target = chats.find(function (c) { return c.id === btn.dataset.id; });
      ov.remove();
      if (!target) return;

      // Media forwards keep the same storage path, so the new receiver can open the file
      // through the attachment policy (a message row now exists for them).
      var isMedia = msg.type !== 'text';
      var saved = await DB.sendMessage(target.id, {
        id: uid('m'), sender: 'me', text: msg.text || '', time: nowTime(),
        type: msg.type, url: isMedia ? msg.url : null,
        fileName: msg.fileName || '', fileSizeBytes: null, duration: msg.duration || null,
        status: 'sending', replyTo: null
      });
      if (!saved) return;
      if (currentChatId === target.id) {
        renderMessages(target);
        scrollToBottom();
      }
      renderChats();
      toast('Forwarded to ' + target.name);
    });

    document.body.appendChild(ov);
  };

  /* ---------- pin: duration dialog, pinned bar, system notice ---------- */
  function showPinDuration(msg) {
    var old = document.getElementById('pinDurOverlay');
    if (old) old.remove();
    var opts = [
      { label: '24 hours', hours: 24 },
      { label: '7 days', hours: 168 },
      { label: '30 days', hours: 720 }
    ];
    var ov = document.createElement('div');
    ov.id = 'pinDurOverlay';
    ov.className = 'modal-overlay active';
    ov.style.zIndex = '1100';
    ov.innerHTML =
      '<div class="modal-box" style="max-width:340px;">' +
        '<h3 style="font-family:var(--font-heading);font-size:1.05rem;margin-bottom:6px;">Choose how long your pin lasts</h3>' +
        '<p style="font-size:0.85rem;color:var(--text-secondary);margin-bottom:14px;">You can unpin at any time.</p>' +
        opts.map(function (o, i) {
          return '<label style="display:flex;align-items:center;gap:12px;padding:10px 4px;cursor:pointer;font-size:0.92rem;">' +
            '<input type="radio" name="pinDur" value="' + o.hours + '"' + (i === 1 ? ' checked' : '') +
            ' style="accent-color:var(--accent);width:18px;height:18px;"> ' + o.label + '</label>';
        }).join('') +
        '<div style="display:flex;justify-content:flex-end;gap:18px;margin-top:14px;">' +
          '<button type="button" data-act="cancel" style="background:none;border:none;color:var(--text-secondary);font-weight:600;cursor:pointer;padding:8px;">Cancel</button>' +
          '<button type="button" data-act="pin" style="background:none;border:none;color:var(--accent);font-weight:700;cursor:pointer;padding:8px;">Pin</button>' +
        '</div>' +
      '</div>';
    ov.addEventListener('click', function (e) {
      if (e.target === ov || e.target.closest('[data-act="cancel"]')) { ov.remove(); return; }
      if (e.target.closest('[data-act="pin"]')) {
        var checked = ov.querySelector('input[name="pinDur"]:checked');
        var hours = checked ? parseInt(checked.value, 10) : 168;
        ov.remove();
        doPin(msg, hours);
      }
    });
    document.body.appendChild(ov);
  }

  async function doPin(msg, hours) {
    var chat = curChat();
    if (!chat || !sb || !me) return;
    var expires = new Date(Date.now() + hours * 3600 * 1000).toISOString();
    await sb.from('message_pins').delete().eq('message_id', msg.id);
    var ins = await sb.from('message_pins')
      .insert({ message_id: msg.id, pinned_by: me.id, expires_at: expires })
      .select('created_at').single();
    if (ins.error) { toast('Could not pin the message. (Run 006 SQL in Supabase)', 'error'); return; }
    var at = ins.data && ins.data.created_at ? ins.data.created_at : new Date().toISOString();
    pinMap[msg.id] = { expires: expires, by: me.id, at: at };
    addPinNotice(msg.id, me.id, at);
    refreshPinFlags();
    renderMessages(chat);
    toast('Message pinned');
  }

  async function doUnpin(msg) {
    var d = await sb.from('message_pins').delete().eq('message_id', msg.id).select('message_id');
    if (d.error || !d.data || !d.data.length) { toast('Could not unpin the message.', 'error'); return; }
    delete pinMap[msg.id];
    removePinNotice(msg.id);
    refreshPinFlags();
    rerenderCurrent();
    toast('Message unpinned');
  }

  window.pinMessage = function (msg) {
    if (!curChat() || !sb || !me) return;
    if (msg.type === 'deleted') return;
    if (msg.pinned) doUnpin(msg);
    else showPinDuration(msg);
  };

  /* ---------- pinned bar (under the header) ---------- */
  // Newest pin first, so the most recent pin is shown first
  function getActivePins() {
    var chat = curChat();
    if (!chat) return [];
    return chat.messages
      .filter(function (m) { return m.id && m.type !== 'system' && m.type !== 'deleted' && isPinActive(m.id); })
      .sort(function (a, b) { return byCreated(b, a); });
  }

  function ensureBanner() {
    var bar = document.getElementById('pinBanner');
    if (bar) return bar;
    if (!document.getElementById('pinBannerStyle')) {
      var st = document.createElement('style');
      st.id = 'pinBannerStyle';
      st.textContent =
        '#pinBanner{display:none;align-items:center;gap:10px;padding:8px 12px 8px 14px;background:var(--bg-card);' +
        'border-bottom:1px solid var(--border-color);flex-shrink:0;}' +
        '#pinBanner.active{display:flex;}' +
        '#pinBanner .pb-rail{display:flex;flex-direction:column;gap:3px;flex-shrink:0;}' +
        '#pinBanner .pb-seg{width:3px;height:14px;border-radius:2px;background:var(--text-muted);opacity:0.5;transition:background 0.2s,opacity 0.2s;}' +
        '#pinBanner .pb-seg.active{background:var(--accent);opacity:1;}' +
        '#pinBanner .pb-icon{color:var(--text-secondary);font-size:0.85rem;flex-shrink:0;}' +
        '#pinBanner .pb-body{flex:1;min-width:0;overflow:hidden;cursor:pointer;display:flex;}' +
        '#pinBanner .pb-text{font-size:0.88rem;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;width:100%;}' +
        '#pinBanner .pb-text.pb-anim{animation:pbSlide 0.35s ease;}' +
        '@keyframes pbSlide{from{transform:translateY(100%);opacity:0;}to{transform:translateY(0);opacity:1;}}' +
        '#pinBanner button[data-act="unpin"]{background:none;border:none;color:var(--text-secondary);cursor:pointer;padding:6px 8px;border-radius:50%;flex-shrink:0;}' +
        '#pinBanner button[data-act="unpin"]:hover{color:var(--like-red);background:var(--accent-light);}';
      document.head.appendChild(st);
    }
    bar = document.createElement('div');
    bar.id = 'pinBanner';
    bar.addEventListener('click', function (e) {
      var pins = getActivePins();
      if (!pins.length) return;
      var idx = Math.min(bannerIdx, pins.length - 1);
      var cur = pins[idx];

      if (e.target.closest('[data-act="unpin"]')) { doUnpin(cur); return; }

      // Jump to the current pin, then show the next one on the next click
      jumpTo(cur.id);
      bannerIdx = (idx + 1) % pins.length;
      updatePinBanner();
    });
    document.getElementById('chatHeader').insertAdjacentElement('afterend', bar);
    return bar;
  }

  function updatePinBanner() {
    var bar = ensureBanner();
    var chat = curChat();

    // Reset the bar index when a different chat is opened
    if (!chat || bannerChatId !== chat.id) {
      bannerIdx = 0;
      bannerChatId = chat ? chat.id : null;
      bar.dataset.msgId = '';
    }

    var pins = getActivePins();
    if (!pins.length) {
      bar.classList.remove('active');
      bar.innerHTML = '';
      bar.dataset.msgId = '';
      return;
    }
    if (bannerIdx >= pins.length) bannerIdx = 0;
    var cur = pins[bannerIdx];

    // Play the slide animation when the displayed pin changes
    var changed = bar.dataset.msgId !== cur.id;
    bar.dataset.msgId = cur.id;

    var rail = pins.map(function (p, i) {
      return '<span class="pb-seg' + (i === bannerIdx ? ' active' : '') + '"></span>';
    }).join('');

    bar.innerHTML =
      '<div class="pb-rail">' + rail + '</div>' +
      '<i class="fas fa-thumbtack pb-icon"></i>' +
      '<div class="pb-body"><span class="pb-text' + (changed ? ' pb-anim' : '') + '">' +
        escapeHtml(previewOf(cur) || 'Attachment') + '</span></div>' +
      '<button type="button" data-act="unpin" aria-label="Unpin"><i class="fas fa-xmark"></i></button>';
    bar.classList.add('active');
  }

  function jumpTo(msgId) {
    var w = document.querySelector('.msg-wrapper[data-msg-id="' + msgId + '"]');
    if (!w) { toast('Message is not loaded in this chat.', 'error'); return; }
    w.scrollIntoView({ behavior: 'smooth', block: 'center' });
    var b = w.querySelector('.chat-message');
    if (b) {
      b.classList.add('current-match');
      setTimeout(function () { b.classList.remove('current-match'); }, 1500);
    }
  }

  // Keep the latest message visible: after a render, and after the pinned bar changes the chat height
  function keepLatestVisible(chat) {
    if (!chat || chat.id !== currentChatId || !stickToBottom) { chatMessages.style.opacity = '1'; return; }
    // Hold the view at the bottom for a short time while the chat settles, then show it
    var end = Date.now() + 700;
    (function step() {
      chatMessages.scrollTop = chatMessages.scrollHeight;
      if (Date.now() < end) requestAnimationFrame(step);
      else chatMessages.style.opacity = '1';
    })();
  }
  // Refresh the pinned bar after every render
  var _renderOrig = window.renderMessages;
  window.renderMessages = function (chat) {
    _renderOrig(chat);
    updatePinBanner();
    keepLatestVisible(chat);
  };
  // Opening a chat always starts at the latest message
  if (typeof window.openChat === 'function') {
    var _openChatOrig = window.openChat;
    window.openChat = function (id) {
      stickToBottom = true;
      markChatNotificationsRead(id);
      // Hide the list until it is positioned at the latest message (no visible jump)
      chatMessages.style.opacity = '0';
      setTimeout(function () { chatMessages.style.opacity = '1'; }, 3000);
      return _openChatOrig.apply(this, arguments);
    };
  }

  // Check every minute so expired pins are removed from the bar
  setInterval(function () {
    refreshPinFlags();
    rerenderCurrent();
  }, 60000);

  /* ---------- private attachments ----------
     chat-attachments is a private bucket. The database keeps only the storage path, and each
     attachment is shown through a short-lived signed URL. Older rows that still hold a full
     public URL are converted to a path when they are shown. */
  var SIGN_TTL = 3600;                       // seconds
  var SIGN_REFRESH_MS = 50 * 60 * 1000;      // re-sign before it expires
  var ATTACH_KINDS = ['image', 'video', 'file', 'voice', 'audio'];

  function attachPath(raw) {
    if (!raw) return null;
    var k = raw.indexOf('/' + ATTACH_BUCKET + '/');
    if (k !== -1) return decodeURIComponent(raw.slice(k + ATTACH_BUCKET.length + 2).split('?')[0]);
    if (/^(blob:|data:|https?:)/.test(raw)) return null;
    return raw;   // already a storage path
  }
  function needsSign(m) {
    return ATTACH_KINDS.indexOf(m.type) !== -1 && !!attachPath(m.url) &&
      (!m._signedAt || Date.now() - m._signedAt > SIGN_REFRESH_MS);
  }
  // One request for all attachments in the chat (faster than one request per file)
  async function signMessages(chat) {
    var todo = chat.messages.filter(needsSign);
    if (!todo.length) return;
    var paths = todo.map(function (m) { return attachPath(m.url); });
    var r = await sb.storage.from(ATTACH_BUCKET).createSignedUrls(paths, SIGN_TTL);
    if (r.error) { console.error('attachment sign failed:', r.error); return; }
    (r.data || []).forEach(function (item, i) {
      var m = todo[i];
      m._signedAt = Date.now();   // mark as checked, so a missing file is not retried on every render
      if (item && item.signedUrl && !item.error) m.url = item.signedUrl;
    });
  }
  // Wrap the render chain: sign any attachment first, then draw the chat as usual
  var renderBeforeSign = window.renderMessages;
  window.renderMessages = function (chat) {
    applyGroupPerms(chat);
    applyChatTheme(chat);
    if (!chat || !sb) return renderBeforeSign(chat);
    var pendingSign = chat.messages.some(needsSign);
    var pendingPolls = !pollsLoadedFor[chat.id] && chat.messages.some(function (m) { return m.type === 'poll'; });
    // Text-only chats show at once. Chats with attachments wait for their signed URLs,
    // so no media is ever drawn with a raw storage path.
    if (!pendingSign) renderBeforeSign(chat);
    if (!pendingSign && !pendingPolls) return;
    Promise.all([
      pendingSign ? signMessages(chat) : null,
      pendingPolls ? loadPollVotes(chat).catch(function (e) { console.error(e); }).then(function () { pollsLoadedFor[chat.id] = true; }) : null
    ]).then(function () {
      if (currentChatId === chat.id) renderBeforeSign(chat);
    });
  };

  /* ---------- features not implemented yet: show an honest toast ---------- */
  function soon(label) { return function () { toast(label + ' coming soon.'); }; }
  window.openCameraCapture = soon('Camera');
  /* ---------- location sharing: sends a Google Maps link as a text message ---------- */
  window.shareLocation = function () {
    var chatId = currentChatId;
    if (!chatId) { toast('Open a chat first'); return; }
    if (!navigator.geolocation) { toast('Location is not supported on this device.', 'error'); return; }
    toast('Getting your location...');
    navigator.geolocation.getCurrentPosition(function (pos) {
      var lat = pos.coords.latitude.toFixed(6), lng = pos.coords.longitude.toFixed(6);
      sendLocationText(chatId, 'https://www.google.com/maps?q=' + lat + ',' + lng);
    }, function (err) {
      toast(err && err.code === 1
        ? 'Allow location access in your browser to share your location.'
        : 'Could not get your location.', 'error');
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  };

  async function sendLocationText(chatId, url) {
    var saved = await DB.sendMessage(chatId, {
      id: uid('m'), sender: 'me', type: 'text', text: '📍 My location: ' + url,
      time: nowTime(), status: 'sending', replyTo: replyingTo ? replyingTo.id : null
    });
    if (!saved) { toast('Could not send the location.', 'error'); return; }
    cancelReply();
    var chat = chats.find(function (c) { return c.id === chatId; });
    if (currentChatId === chatId && chat) { renderMessages(chat); scrollToBottom(); }
    renderChats();
  }
  /* ---------- full emoji picker (chat emoji button + sticker sheet) ---------- */
  var EMOJI_CATS = [
    { name: 'Smileys', icon: '😀', list: ['😀','😃','😄','😁','😆','😅','😂','🤣','😊','😇','🙂','🙃','😉','😌','😍','🥰','😘','😗','😙','😚','😋','😛','😜','🤪','😝','🤑','🤗','🤭','🤫','🤔','🤐','🤨','😐','😑','😶','😏','😒','🙄','😬','🤥','😔','😪','🤤','😴','😷','🤒','🤕','🤢','🤮','🤧','🥵','🥶','🥴','😵','🤯','🤠','🥳','😎','🤓','🧐','😕','😟','🙁','😮','😲','😳','🥺','😨','😰','😥','😢','😭','😱','😖','😞','😓','😩','😫','🥱','😤','😡','😠','🤬','😈','👿','💀','💩','🤡','👻','👽','🤖','😺','😸','😹','😻','😼','😽','🙀','😿','😾','🙈','🙉','🙊'] },
    { name: 'Hearts', icon: '❤️', list: ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❣️','💕','💞','💓','💗','💖','💘','💝','💟','💌','💋','💯','💢','💥','💫','💦','💨','💬','💭','💤','✨','⭐','🌟'] },
    { name: 'People', icon: '👋', list: ['👋','🤚','🖐️','✋','🖖','👌','🤌','🤏','✌️','🤞','🤟','🤘','🤙','👈','👉','👆','👇','☝️','👍','👎','✊','👊','🤛','🤜','👏','🙌','👐','🤲','🤝','🙏','✍️','💅','🤳','💪','🦵','🦶','👂','👃','🧠','👀','👅','👄','👶','🧒','👦','👧','🧑','👨','👩','🧔','👴','👵','🙍','🙎','🙅','🙆','💁','🙋','🙇','🤦','🤷','🏃','🚶','🧘','🏋️','🤸','🏊','🚴','⛹️'] },
    { name: 'Animals', icon: '🐶', list: ['🐶','🐱','🐭','🐹','🐰','🦊','🐻','🐼','🐨','🐯','🦁','🐮','🐷','🐸','🐵','🐔','🐧','🐦','🦆','🦅','🦉','🦋','🐌','🐞','🐜','🐢','🐍','🦖','🐙','🦀','🐠','🐟','🐬','🐳','🦈','🌸','🌹','🌻','🌼','🌷','🌱','🌲','🌳','🌴','🌵','🍀','🍁','🍂','🌊','🌙','☀️','🌈','⚡','❄️','🔥','🌧️','☁️'] },
    { name: 'Food', icon: '🍎', list: ['🍏','🍎','🍐','🍊','🍋','🍌','🍉','🍇','🍓','🍈','🍒','🍑','🥭','🍍','🥥','🥝','🍅','🥑','🥦','🥬','🥒','🌶️','🌽','🥕','🥔','🍠','🥐','🍞','🥖','🥨','🧀','🥚','🍳','🥞','🥓','🥩','🍗','🍖','🌭','🍔','🍟','🍕','🥪','🌮','🌯','🥗','🥘','🍝','🍜','🍲','🍛','🍣','🍱','🥟','🍤','🍙','🍚','🍘','🍦','🍰','🎂','🧁','🍩','🍪','🍫','🍬','🍭','🍮','🍯','☕','🍵','🥤','🥛','🍺','🍻','🥂','🍷'] },
    { name: 'Activities', icon: '⚽', list: ['⚽','🏀','🏈','⚾','🎾','🏐','🏉','🎱','🏓','🏸','🥅','🏒','🏏','🥊','🥋','🎯','🏆','🥇','🥈','🥉','🏅','🎮','🎲','🧩','🎨','🎬','🎤','🎧','🎼','🎹','🥁','🎷','🎺','🎸','🎻','🎉','🎊','🎈','🎁','🎀'] },
    { name: 'Travel', icon: '🚗', list: ['🚗','🚕','🚙','🚌','🚎','🏎️','🚓','🚑','🚒','🚲','🛴','✈️','🚀','🛸','🚁','⛵','🚤','🏠','🏡','🏢','🏥','🏦','🏨','🏫','🏪','🏰','🗼','🗽','⛰️','🏖️','🏝️','🌋','🗻','🏕️','🌆','🌃','🌉','🌌'] },
    { name: 'Objects', icon: '📱', list: ['📱','💻','⌚','📷','📹','🔋','💡','🔦','📚','📖','✏️','📝','📌','📎','✂️','🔑','🔒','🔓','🧲','💰','💵','💳','⏰','⌛','📅','📈','📉','🛒','🔔','🔕','📢','📣'] },
    { name: 'Symbols', icon: '✅', list: ['✅','❌','❓','❗','⚠️','⭕','🚫','🔴','🟠','🟡','🟢','🔵','🟣','⚫','⚪','➕','➖','➗','✖️','♻️','🔁','🆗','🆕','🆒','🔝','🔜','🔙','▶️','⏸️','⏹️','⏺️','⏭️','⏮️','🔀','🔊','🔇','🏁','🚩','🏳️','🏴','🎌'] }
  ];
  var EMOJI_NAMES = {
    '😀':'smile grin happy','😃':'smile happy','😄':'smile happy','😁':'grin beam','😆':'laugh lol','😅':'sweat nervous','😂':'laugh joy lol tears','🤣':'rofl laugh','😊':'blush smile','😇':'angel','🙂':'smile','😉':'wink','😍':'love heart eyes','🥰':'love hearts','😘':'kiss','😋':'yum tasty','😜':'wink tongue','🤪':'crazy','🤗':'hug','🤔':'think','😐':'neutral','😏':'smirk','🙄':'eye roll','😬':'grimace','😴':'sleep zzz','😷':'mask sick','🤒':'sick','🤢':'nausea','🤮':'vomit','🥵':'hot','🥶':'cold','🤯':'mind blown','🤠':'cowboy','🥳':'party','😎':'cool sunglasses','🤓':'nerd','😕':'confused','😢':'cry sad','😭':'sob cry','😱':'scream shock','😡':'angry mad','🤬':'curse angry','😈':'devil','💀':'skull dead','💩':'poop','🤡':'clown','👻':'ghost','👽':'alien','🤖':'robot','🙈':'monkey see','🙏':'pray please thanks','👍':'thumbs up like ok','👎':'thumbs down dislike','👏':'clap applause','🙌':'celebrate hands','💪':'muscle strong gym','👋':'wave hi hello','✌️':'peace victory','👌':'ok perfect','🤝':'handshake deal','👀':'eyes look','🧠':'brain','🏋️':'lifting gym weights','🏃':'run','🧘':'yoga meditate','🏊':'swim','🚴':'cycle bike','❤️':'love red heart','🧡':'orange heart','💛':'yellow heart','💚':'green heart','💙':'blue heart','💜':'purple heart','🖤':'black heart','🤍':'white heart','💔':'broken heart','💕':'hearts love','💯':'hundred perfect 100','💥':'boom explosion','💫':'dizzy star','✨':'sparkle stars','⭐':'star','🌟':'star glow','🔥':'fire hot lit','🌈':'rainbow','☀️':'sun','🌙':'moon','🌸':'flower blossom','🌹':'rose','🌱':'plant grow','🍀':'clover luck','🐶':'dog puppy','🐱':'cat kitty','🐼':'panda','🦁':'lion','🐯':'tiger','🐻':'bear','🦊':'fox','🐰':'rabbit bunny','🐵':'monkey','🐷':'pig','🐸':'frog','🐢':'turtle','🦋':'butterfly','🐍':'snake','🐬':'dolphin','🐳':'whale','🍎':'apple','🍌':'banana','🍓':'strawberry','🍕':'pizza','🍔':'burger','🍟':'fries','🌮':'taco','🍣':'sushi','🍰':'cake','🎂':'birthday cake','🍩':'donut','🍫':'chocolate','☕':'coffee','🍵':'tea','🍺':'beer','🍷':'wine','🥗':'salad healthy','🥚':'egg','🍗':'chicken','🥩':'meat steak','🥤':'drink','⚽':'football soccer','🏀':'basketball','🏆':'trophy win','🥇':'gold medal','🎮':'game controller','🎬':'movie clapper','🎤':'microphone sing','🎧':'headphones music','🎸':'guitar','🎉':'party tada celebrate','🎁':'gift present','🎈':'balloon','🚗':'car','✈️':'plane flight','🚀':'rocket space','🏠':'home house','🏖️':'beach','📱':'phone mobile','💻':'laptop','📷':'camera photo','📚':'books','💡':'idea light bulb','🔒':'lock','🔑':'key','💰':'money bag','💵':'dollar cash','📅':'calendar date','⏰':'alarm clock time','🛒':'cart shop','✅':'check done yes','❌':'cross no wrong','❓':'question','❗':'exclamation','⚠️':'warning','🚫':'forbidden no','🔴':'red circle','🟢':'green circle','🏁':'finish flag','🚩':'flag red'
  };

  var RECENT_KEY = 'gymingle_recent_emoji';
  function getRecent() {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch (e) { return []; }
  }
  function pushRecent(e) {
    try {
      var r = getRecent().filter(function (x) { return x !== e; });
      r.unshift(e);
      localStorage.setItem(RECENT_KEY, JSON.stringify(r.slice(0, 24)));
    } catch (err) { /* storage can be blocked; recent list is optional */ }
  }

  // WhatsApp-style picker: search, Emoji / GIF / Sticker switch, sections with headers,
  // and a category bar at the bottom. Emoji artwork is Google Noto (the same style as Android WhatsApp),
  // loaded as PNG from a CDN; if an image cannot load, the plain emoji text is shown instead.
  // opts.mode: 'composer' (inserts into the message box) or 'sticker' (sends a sticker)
  // opts.onSticker: called when the Sticker switch is tapped in composer mode
  var SECTION_LABELS = {
    Smileys: 'Smileys & Emotion', Hearts: 'Hearts', People: 'People & Body', Animals: 'Animals & Nature',
    Food: 'Food & Drink', Activities: 'Activities', Travel: 'Travel & Places', Objects: 'Objects', Symbols: 'Symbols'
  };
  function notoUrl(e) {
    var code = Array.from(e).map(function (c) { return c.codePointAt(0).toString(16); })
      .filter(function (h) { return h !== 'fe0f'; }).join('-');
    return 'https://cdn.jsdelivr.net/npm/emoji-datasource-google@15.1.2/img/google/64/' + code + '.png';
  }
  function emojiCell(e, onPick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', e);
    b.style.cssText = 'height:52px;background:none;border:none;cursor:pointer;border-radius:10px;padding:0;display:flex;align-items:center;justify-content:center;';
    b.addEventListener('mouseenter', function () { b.style.background = 'rgba(255,255,255,0.08)'; });
    b.addEventListener('mouseleave', function () { b.style.background = 'none'; });
    var img = document.createElement('img');
    img.src = notoUrl(e);
    img.alt = e;
    img.width = 40;
    img.height = 40;
    img.loading = 'lazy';
    img.style.cssText = 'width:40px;height:40px;pointer-events:none;';
    img.onerror = function () { b.textContent = e; };
    b.appendChild(img);
    b.addEventListener('click', function () { pushRecent(e); onPick(e); });
    return b;
  }
  function emojiGridEl(list, onPick) {
    var g = document.createElement('div');
    g.style.cssText = 'display:grid;grid-template-columns:repeat(8,1fr);gap:4px;';
    list.forEach(function (e) { g.appendChild(emojiCell(e, onPick)); });
    return g;
  }

  function buildEmojiPanel(container, onPick, opts) {
    opts = opts || {};
    container.innerHTML = '';
    container.style.background = '#202c33';
    container.style.color = '#e9edef';
    container.style.borderRadius = '14px';
    container.style.overflow = 'hidden';
    container.style.boxSizing = 'border-box';
    if (opts.mode === 'composer') {
      container.style.width = 'min(420px, calc(100vw - 24px))';
      container.style.boxShadow = '0 8px 28px rgba(0,0,0,0.45)';
    }

    var sections = [{ label: 'Recents', icon: '🕘', list: getRecent() }].concat(EMOJI_CATS.map(function (c) {
      return { label: SECTION_LABELS[c.name] || c.name, icon: c.icon, list: c.list };
    }));

    // Top row: search, and the Emoji / GIF / Sticker switch
    var top = document.createElement('div');
    top.style.cssText = 'display:flex;align-items:center;gap:10px;padding:12px 12px 8px;';
    var box = document.createElement('div');
    box.style.cssText = 'display:flex;align-items:center;gap:8px;background:#111b21;border-radius:8px;padding:0 10px;flex:1;min-width:0;';
    var icon = document.createElement('i');
    icon.className = 'fas fa-magnifying-glass';
    icon.style.cssText = 'color:#8696a0;font-size:0.85rem;';
    var search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'Search emoji';
    search.style.cssText = 'flex:1;min-width:0;border:none;background:transparent;color:#e9edef;padding:11px 0;font-size:1rem;outline:none;font-family:inherit;';
    box.appendChild(icon);
    box.appendChild(search);

    var seg = document.createElement('div');
    seg.style.cssText = 'display:flex;border:1px solid #3b4a54;border-radius:999px;overflow:hidden;flex-shrink:0;';
    function segButton(html, label, isActive, disabled, onClick) {
      var b = document.createElement('button');
      b.type = 'button';
      b.title = label;
      b.innerHTML = html;
      b.disabled = !!disabled;
      b.style.cssText = 'border:none;cursor:' + (disabled ? 'not-allowed' : 'pointer') + ';padding:9px 14px;font-size:1.05rem;' +
        'background:' + (isActive ? '#2a3942' : 'transparent') + ';color:' + (disabled ? '#54656f' : (isActive ? '#00a884' : '#8696a0')) + ';';
      if (!disabled && onClick) b.addEventListener('click', onClick);
      return b;
    }
    var isSticker = opts.mode === 'sticker';
    seg.appendChild(segButton('<i class="far fa-face-smile"></i>', 'Emoji', !isSticker, false, function () {}));
    seg.appendChild(segButton('<span style="font-size:0.75rem;font-weight:700;">GIF</span>', 'GIF (needs a Giphy key)', false, true));
    seg.appendChild(segButton('<i class="far fa-note-sticky"></i>', 'Stickers', isSticker, false, function () {
      if (!isSticker && opts.onSticker) opts.onSticker();
    }));
    top.appendChild(box);
    top.appendChild(seg);

    // Scrollable area: sections (or flat search results)
    var grid = document.createElement('div');
    grid.style.cssText = 'position:relative;height:380px;overflow-y:auto;padding:0 10px 8px;box-sizing:border-box;';

    // Bottom bar: jump to a section
    var bar = document.createElement('div');
    bar.style.cssText = 'display:flex;justify-content:space-around;align-items:center;padding:8px 8px 10px;border-top:1px solid #2a3942;';

    function drawSections() {
      grid.innerHTML = '';
      var q = search.value.trim().toLowerCase();
      if (q) {
        var items = [];
        sections.forEach(function (s) {
          s.list.forEach(function (e) {
            if ((EMOJI_NAMES[e] || '').indexOf(q) !== -1 && items.indexOf(e) === -1) items.push(e);
          });
        });
        if (!items.length) {
          var none = document.createElement('div');
          none.textContent = 'No emoji found';
          none.style.cssText = 'text-align:center;color:#8696a0;padding:28px 8px;font-size:0.85rem;';
          grid.appendChild(none);
          return;
        }
        grid.appendChild(emojiGridEl(items, onPick));
        return;
      }
      sections.forEach(function (s, i) {
        if (!s.list.length) return;
        var h = document.createElement('div');
        h.dataset.sec = String(i);
        h.textContent = s.label;
        h.style.cssText = 'position:sticky;top:0;z-index:1;background:#202c33;color:#8696a0;font-size:0.9rem;font-weight:600;padding:14px 4px 8px;';
        grid.appendChild(h);
        grid.appendChild(emojiGridEl(s.list, onPick));
      });
      if (!sections[0].list.length) {
        var empty = document.createElement('div');
        empty.textContent = 'No recent emoji yet. Pick one from a category below.';
        empty.style.cssText = 'text-align:center;color:#8696a0;padding:10px 8px 0;font-size:0.8rem;';
        grid.insertBefore(empty, grid.firstChild);
      }
    }

    sections.forEach(function (s, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.title = s.label;
      b.style.cssText = 'background:none;border:none;cursor:pointer;padding:6px 8px;border-radius:10px;opacity:0.85;display:flex;align-items:center;justify-content:center;';
      var ic = document.createElement('img');
      ic.src = notoUrl(s.icon);
      ic.alt = s.label;
      ic.width = 30;
      ic.height = 30;
      ic.style.cssText = 'width:30px;height:30px;pointer-events:none;';
      ic.onerror = function () { b.textContent = s.icon; };
      b.appendChild(ic);
      b.addEventListener('click', function () {
        if (search.value) { search.value = ''; drawSections(); }
        var hdr = grid.querySelector('[data-sec="' + i + '"]');
        if (hdr) grid.scrollTop = hdr.offsetTop - 2;
        else grid.scrollTop = 0;
      });
      bar.appendChild(b);
    });

    search.addEventListener('input', drawSections);
    container.appendChild(top);
    container.appendChild(grid);
    container.appendChild(bar);
    drawSections();
  }

  // Chat emoji button: opens the full picker and inserts the chosen emoji into the message box
  var composerPanelBuilt = false;
  window.insertEmoji = function (e) {
    var el = chatInput;
    var start = el.selectionStart != null ? el.selectionStart : el.value.length;
    var end = el.selectionEnd != null ? el.selectionEnd : start;
    el.value = el.value.slice(0, start) + e + el.value.slice(end);
    el.selectionStart = el.selectionEnd = start + e.length;
    el.focus();
    el.dispatchEvent(new Event('input'));
  };
  window.toggleEmojiPicker = function () {
    if (!emojiPickerOpen) {
      // Rebuild on every open so the Recents section shows the latest emoji
      buildEmojiPanel(emojiPicker, function (e) { window.insertEmoji(e); }, {
        mode: 'composer',
        onSticker: function () {
          if (emojiPickerOpen) window.toggleEmojiPicker();
          window.openStickerPicker();
        }
      });
    }
    emojiPickerOpen = !emojiPickerOpen;
    emojiPicker.classList.toggle('active', emojiPickerOpen);
    if (emojiPickerOpen && attachmentOpen) toggleAttachmentMenu();
  };

  /* ---------- attachment menu extras: audio, sticker, event, poll ----------
     Sticker, event and poll store their details in the message text as JSON (or the emoji).
     Poll votes live in the poll_votes table, one vote per person per poll. */
  var pollVotes = {};        // message id -> [{ u: userId, i: optionIndex }]
  var pollsLoadedFor = {};   // chat id -> true once its poll votes were loaded
  window.pollVotes = pollVotes;
  Object.defineProperty(window, 'myUserId', { get: function () { return me ? me.id : null; } });


  function openSheet(id, build) {
    var old = document.getElementById(id);
    if (old) old.remove();
    var ov = document.createElement('div');
    ov.id = id;
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';
    var box = document.createElement('div');
    box.style.cssText = 'background:#1f1f2b;color:#fff;border-radius:16px;width:100%;max-width:380px;max-height:80vh;overflow-y:auto;padding:16px;box-shadow:0 10px 30px rgba(0,0,0,0.4);';
    ov.appendChild(box);
    document.body.appendChild(ov);
    function close() { ov.remove(); }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    build(box, close);
  }
  function sheetTitle(text) {
    var h = document.createElement('div');
    h.textContent = text;
    h.style.cssText = 'font-weight:700;font-size:1.05rem;margin-bottom:12px;';
    return h;
  }
  function sheetInput(placeholder, type) {
    var el = document.createElement('input');
    el.type = type || 'text';
    el.placeholder = placeholder;
    el.style.cssText = 'width:100%;margin-bottom:10px;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.15);background:rgba(255,255,255,0.06);color:#fff;font-size:0.95rem;outline:none;box-sizing:border-box;font-family:inherit;';
    return el;
  }
  function sheetButton(label, primary) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'padding:10px 16px;border:none;border-radius:10px;font-weight:600;cursor:pointer;background:' + (primary ? '#F97316' : 'transparent') + ';color:' + (primary ? '#fff' : '#bbb') + ';';
    return b;
  }
  function sheetRow(buttons) {
    var row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;margin-top:6px;';
    buttons.forEach(function (b) { row.appendChild(b); });
    return row;
  }

  // Twemoji (CC-BY 4.0) image for an emoji: real-looking, colored sticker artwork from a CDN
  function twemojiUrl(emoji) {
    var code = Array.from(emoji).map(function (c) { return c.codePointAt(0).toString(16); })
      .filter(function (h) { return h !== 'fe0f'; }).join('-');
    return 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/' + code + '.svg';
  }

  // Sends a message of a rich type (poll, event, sticker); its details go in `text`
  // urlOverride: for stickers, the image URL (the emoji is kept in `text` as a fallback)
  async function sendRich(chatId, type, text, urlOverride) {
    var saved = await DB.sendMessage(chatId, {
      id: uid('m'), sender: 'me', type: type, url: urlOverride || type, text: text,
      fileName: '', fileSizeBytes: null, duration: null,
      time: nowTime(), status: 'sending', replyTo: replyingTo ? replyingTo.id : null
    });
    if (!saved) return null;
    if (type === 'poll') pollVotes[saved.id] = [];
    cancelReply();
    var chat = chats.find(function (c) { return c.id === chatId; });
    if (currentChatId === chatId && chat) { renderMessages(chat); scrollToBottom(); }
    renderChats();
    return saved;
  }

  window.pickAudio = function () {
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'audio/*';
    inp.onchange = function () { if (inp.files && inp.files[0]) handleFilePicked(inp.files[0]); };
    inp.click();
  };

  window.openStickerPicker = function () {
    var chatId = currentChatId;
    if (!chatId) { toast('Open a chat first'); return; }
    openSheet('stickerSheet', function (box, close) {
      box.appendChild(sheetTitle('Stickers'));
      var holder = document.createElement('div');
      box.appendChild(holder);
      buildEmojiPanel(holder, function (e) { close(); sendRich(chatId, 'sticker', e, notoUrl(e)); }, { mode: 'sticker' });
    });
  };

  window.openEventForm = function () {
    var chatId = currentChatId;
    if (!chatId) { toast('Open a chat first'); return; }
    openSheet('eventSheet', function (box, close) {
      box.appendChild(sheetTitle('Create event'));
      var t = sheetInput('Event title'); t.maxLength = 80;
      var w = sheetInput('', 'datetime-local');
      var p = sheetInput('Place (optional)'); p.maxLength = 120;
      box.appendChild(t); box.appendChild(w); box.appendChild(p);
      var cancel = sheetButton('Cancel', false);
      var ok = sheetButton('Send', true);
      cancel.addEventListener('click', close);
      ok.addEventListener('click', function () {
        var name = t.value.trim();
        if (!name) { toast('Please enter an event title', 'error'); return; }
        close();
        sendRich(chatId, 'event', JSON.stringify({ title: name, when: w.value || '', place: p.value.trim() }));
      });
      box.appendChild(sheetRow([cancel, ok]));
      setTimeout(function () { t.focus(); }, 50);
    });
  };

  window.openPollForm = function () {
    var chatId = currentChatId;
    if (!chatId) { toast('Open a chat first'); return; }
    openSheet('pollSheet', function (box, close) {
      box.appendChild(sheetTitle('Create poll'));
      var q = sheetInput('Ask a question'); q.maxLength = 160;
      box.appendChild(q);
      var opts = [];
      for (var i = 0; i < 4; i++) {
        var o = sheetInput('Option ' + (i + 1) + (i < 2 ? '' : ' (optional)'));
        o.maxLength = 80;
        opts.push(o);
        box.appendChild(o);
      }
      var cancel = sheetButton('Cancel', false);
      var ok = sheetButton('Create', true);
      cancel.addEventListener('click', close);
      ok.addEventListener('click', function () {
        var question = q.value.trim();
        var list = opts.map(function (o) { return o.value.trim(); }).filter(Boolean);
        if (!question) { toast('Please enter a question', 'error'); return; }
        if (list.length < 2) { toast('Please enter at least two options', 'error'); return; }
        close();
        sendRich(chatId, 'poll', JSON.stringify({ question: question, options: list }));
      });
      box.appendChild(sheetRow([cancel, ok]));
    });
  };

  async function loadPollVotes(chat) {
    var ids = chat.messages.filter(function (m) { return m.type === 'poll'; }).map(function (m) { return m.id; });
    if (!ids.length) return;
    var r = await sb.from('poll_votes').select('message_id,user_id,option_index').in('message_id', ids);
    if (r.error) throw r.error;
    ids.forEach(function (id) { pollVotes[id] = []; });
    (r.data || []).forEach(function (v) {
      pollVotes[v.message_id] = pollVotes[v.message_id] || [];
      pollVotes[v.message_id].push({ u: v.user_id, i: v.option_index });
    });
  }

  window.votePoll = async function (msgId, optionIndex) {
    if (!sb || !me) return;
    var r = await sb.from('poll_votes').upsert(
      { message_id: msgId, user_id: me.id, option_index: optionIndex },
      { onConflict: 'message_id,user_id' }
    );
    if (r.error) { console.error('vote failed:', r.error); toast('Could not save your vote.', 'error'); return; }
    var chat = chats.find(function (c) { return c.id === currentChatId; });
    if (!chat) return;
    try { await loadPollVotes(chat); } catch (e) { console.error(e); }
    renderMessages(chat);
  };

  /* ---------- contact sharing: send a Gymingle profile card ----------
     The card stores the shared user's id in attachment_url and their name in attachment_name.
     Tapping the card opens that user's profile. */
  window.openContactProfile = function (userId) {
    if (!userId) return;
    window.location.href = 'profile.html?id=' + encodeURIComponent(userId);
  };

  // People the user can share: chat partners plus people they follow
  async function loadContactCandidates() {
    var seen = {}, list = [];
    chats.forEach(function (c) {
      if (c.type === 'single' && !seen[c.id]) {
        seen[c.id] = true;
        list.push({ id: c.id, name: c.name || 'User', avatar: c.avatar || '' });
      }
    });
    var f = await sb.from('follows').select('following_id').eq('follower_id', me.id);
    if (f.error) throw f.error;
    var ids = (f.data || []).map(function (x) { return x.following_id; })
      .filter(function (id) { return id && id !== me.id && !seen[id]; });
    if (ids.length) {
      var p = await sb.from('profiles').select('id, full_name, username, avatar_url').in('id', ids);
      if (p.error) throw p.error;
      (p.data || []).forEach(function (x) {
        if (seen[x.id]) return;
        seen[x.id] = true;
        list.push({ id: x.id, name: x.full_name || x.username || 'User', avatar: x.avatar_url || '' });
      });
    }
    return list;
  }

  async function sendContact(chatId, person) {
    var saved = await DB.sendMessage(chatId, {
      id: uid('m'), sender: 'me', type: 'contact', url: person.id, text: '',
      fileName: person.name, fileSizeBytes: null, duration: null,
      time: nowTime(), status: 'sending', replyTo: replyingTo ? replyingTo.id : null
    });
    if (!saved) return;
    cancelReply();
    var chat = chats.find(function (c) { return c.id === chatId; });
    if (currentChatId === chatId && chat) { renderMessages(chat); scrollToBottom(); }
    renderChats();
  }

  window.shareContactPicker = function () {
    var chatId = currentChatId;
    if (!chatId || !sb || !me) { toast('Open a chat first'); return; }
    if (document.getElementById('contactPicker')) return;

    var ov = document.createElement('div');
    ov.id = 'contactPicker';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';
    var box = document.createElement('div');
    box.style.cssText = 'background:#1f1f2b;color:#fff;border-radius:16px;width:100%;max-width:380px;max-height:80vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,0.4);';

    var head = document.createElement('div');
    head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:14px 16px;font-weight:600;';
    var title = document.createElement('span');
    title.textContent = 'Share a contact';
    var close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '×';
    close.style.cssText = 'background:none;border:none;color:#fff;font-size:1.4rem;cursor:pointer;';
    head.appendChild(title);
    head.appendChild(close);

    var search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'Search name...';
    search.style.cssText = 'margin:0 16px 10px;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.15);background:rgba(255,255,255,0.06);color:#fff;font-size:0.95rem;outline:none;';

    var listEl = document.createElement('div');
    listEl.style.cssText = 'overflow-y:auto;padding:0 8px 12px;';
    var status = document.createElement('div');
    status.style.cssText = 'padding:24px;text-align:center;opacity:0.7;font-size:0.9rem;';
    status.textContent = 'Loading contacts...';
    listEl.appendChild(status);

    box.appendChild(head);
    box.appendChild(search);
    box.appendChild(listEl);
    ov.appendChild(box);
    document.body.appendChild(ov);

    function closeIt() { ov.remove(); }
    close.addEventListener('click', closeIt);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeIt(); });

    var people = [];
    function draw() {
      var q = search.value.trim().toLowerCase();
      listEl.innerHTML = '';
      var shown = people.filter(function (p) { return !q || p.name.toLowerCase().indexOf(q) !== -1; });
      if (!shown.length) {
        var none = document.createElement('div');
        none.style.cssText = 'padding:24px;text-align:center;opacity:0.7;font-size:0.9rem;';
        none.textContent = people.length ? 'No match.' : 'No contacts yet. Follow someone or start a chat first.';
        listEl.appendChild(none);
        return;
      }
      shown.forEach(function (p) {
        var row = document.createElement('button');
        row.type = 'button';
        row.style.cssText = 'display:flex;align-items:center;gap:12px;width:100%;padding:10px 8px;border:none;background:none;color:#fff;cursor:pointer;text-align:left;border-radius:10px;font-family:inherit;font-size:0.95rem;';
        var av = document.createElement('span');
        av.style.cssText = 'width:42px;height:42px;border-radius:50%;flex-shrink:0;overflow:hidden;background:rgba(255,255,255,0.15);display:flex;align-items:center;justify-content:center;';
        if (p.avatar) {
          var img = document.createElement('img');
          img.src = p.avatar;
          img.alt = '';
          img.style.cssText = 'width:100%;height:100%;object-fit:cover;';
          av.appendChild(img);
        } else {
          av.innerHTML = '<i class="fas fa-user"></i>';
        }
        var nm = document.createElement('span');
        nm.textContent = p.name;
        nm.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
        row.appendChild(av);
        row.appendChild(nm);
        row.addEventListener('click', function () { closeIt(); sendContact(chatId, p); });
        listEl.appendChild(row);
      });
    }
    search.addEventListener('input', draw);

    loadContactCandidates().then(function (list) {
      people = list;
      draw();
    }).catch(function (err) {
      console.error('contact list failed:', err);
      status.textContent = 'Could not load contacts.';
    });
    setTimeout(function () { search.focus(); }, 50);
  };
  window.startCall = soon('Calls');
  window.openGroupModal = function () {
    if (!sb || !me) { toast('Please wait, loading...'); return; }
    openSheet('groupSheet', function (box, close) {
      box.appendChild(sheetTitle('New group'));
      var nameIn = sheetInput('Group name'); nameIn.maxLength = 60;
      box.appendChild(nameIn);
      var listEl = document.createElement('div');
      listEl.style.cssText = 'max-height:260px;overflow-y:auto;margin-bottom:8px;';
      var status = document.createElement('div');
      status.textContent = 'Loading contacts...';
      status.style.cssText = 'text-align:center;opacity:0.7;padding:16px 0;font-size:0.9rem;';
      listEl.appendChild(status);
      box.appendChild(listEl);
      var chosen = {};
      loadContactCandidates().then(function (people) {
        listEl.innerHTML = '';
        if (!people.length) { status.textContent = 'No contacts yet. Follow someone or start a chat first.'; listEl.appendChild(status); return; }
        people.forEach(function (p) {
          var row = document.createElement('label');
          row.style.cssText = 'display:flex;align-items:center;gap:12px;padding:8px 4px;cursor:pointer;font-size:0.95rem;';
          var cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.style.cssText = 'accent-color:#00a884;width:18px;height:18px;';
          cb.addEventListener('change', function () { if (cb.checked) chosen[p.id] = p; else delete chosen[p.id]; });
          var nm = document.createElement('span');
          nm.textContent = p.name;
          row.appendChild(cb); row.appendChild(nm);
          listEl.appendChild(row);
        });
      }).catch(function (e) { console.error(e); status.textContent = 'Could not load contacts.'; });

      var cancel = sheetButton('Cancel', false);
      var ok = sheetButton('Create', true);
      cancel.addEventListener('click', close);
      ok.addEventListener('click', async function () {
        var name = nameIn.value.trim();
        var ids = Object.keys(chosen);
        if (!name) { toast('Please enter a group name', 'error'); return; }
        if (!ids.length) { toast('Choose at least one member', 'error'); return; }
        ok.disabled = true;
        var g = await sb.from('groups').insert({ name: name, created_by: me.id }).select('id,name').single();
        if (g.error || !g.data) { console.error(g.error); toast('Could not create the group. (Run 019 SQL)', 'error'); ok.disabled = false; return; }
        var mem = [{ group_id: g.data.id, user_id: me.id, role: 'admin' }].concat(ids.map(function (u) { return { group_id: g.data.id, user_id: u, role: 'member' }; }));
        var mi = await sb.from('group_members').insert(mem);
        if (mi.error) { console.error(mi.error); toast('Group created, but members could not be added.', 'error'); ok.disabled = false; return; }
        close();
        var chat = makeGroupChat(Object.assign({}, g.data, { myRole: 'admin', only_admins_send: false, only_admins_edit: true, created_by: me.id }), mem.length);
        chat.lastMessage = 'Group created';
        chats.unshift(chat);
        renderChats();
        if (window.openChat) window.openChat(chat.id);
        toast('Group "' + name + '" created');
      });
      box.appendChild(sheetRow([cancel, ok]));
      setTimeout(function () { nameIn.focus(); }, 50);
    });
  };

  /* ---------- group admin tools: permissions, group info, photo, members ---------- */
  function canSendIn(chat) {
    var g = chat && chat.gmeta;
    return !g || !g.only_admins_send || g.myRole === 'admin';
  }
  function canEditGroup(chat) {
    var g = chat && chat.gmeta;
    return !!g && (g.myRole === 'admin' || !g.only_admins_edit);
  }
  // Disables the message box in a group when only admins may send
  function applyGroupPerms(chat) {
    if (!chat || chat.id !== currentChatId) return;
    if (chat.type === 'group') {
      var ok = canSendIn(chat);
      chatInput.disabled = !ok;
      chatInput.placeholder = ok ? 'Type a message...' : 'Only admins can send messages';
    } else if (chatInput.disabled) {
      chatInput.disabled = false;
      chatInput.placeholder = 'Type a message...';
    }
  }
  // Real pencil icon (Font Awesome), used for editing name and description
  function penIcon(css) {
    var i = document.createElement('i');
    i.className = 'fas fa-pen';
    i.style.cssText = css || 'font-size:0.9rem;';
    return i;
  }
  function gEl(tag, css, text) {
    var n = document.createElement(tag);
    if (css) n.style.cssText = css;
    if (text != null) n.textContent = text;
    return n;
  }
  async function fetchGroupMembers(gid) {
    var r = await sb.from('group_members').select('user_id,role').eq('group_id', gid);
    if (r.error) throw r.error;
    var rows = r.data || [];
    var profs = await loadProfiles(rows.map(function (x) { return x.user_id; }));
    return rows.map(function (x) {
      var p = profs[x.user_id] || { id: x.user_id };
      return { id: x.user_id, role: x.role, name: nameOf(p), avatar: avatarOf(p) };
    }).sort(function (a, b) {
      var ra = a.role === 'admin' ? 0 : 1, rb = b.role === 'admin' ? 0 : 1;
      return ra - rb || a.name.localeCompare(b.name);
    });
  }
  // Saves group fields to the database (RLS allows admins only)
  async function groupUpdate(chat, patch) {
    var r = await sb.from('groups').update(patch).eq('id', chat.id).select('id');
    if (r.error || !r.data || !r.data.length) { toast('Only group admins can change this.', 'error'); return false; }
    Object.assign(chat.gmeta, patch);
    if (patch.name) logGroupEvent(chat.id, 'changed the group name to "' + patch.name + '"');
    if (patch.avatar_url) logGroupEvent(chat.id, 'changed the group photo');
    if (patch.description !== undefined) logGroupEvent(chat.id, 'updated the group description');
    if (patch.only_admins_send !== undefined) logGroupEvent(chat.id, 'set sending messages to ' + (patch.only_admins_send ? 'only admins' : 'all members'));
    if (patch.only_admins_edit !== undefined) logGroupEvent(chat.id, 'set editing group info to ' + (patch.only_admins_edit ? 'only admins' : 'all members'));
    if (patch.name) chat.name = patch.name;
    if (patch.avatar_url) chat.avatar = patch.avatar_url;
    renderChats();
    if (currentChatId === chat.id) window.openChat(chat.id);
    return true;
  }
  /* ---------- picture viewer and photo cropper ---------- */
  function openImageViewer(src, title) {
    if (!src) return;
    var old = document.getElementById('imgViewer');
    if (old) old.remove();
    var ov = document.createElement('div');
    ov.id = 'imgViewer';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.92);z-index:10000;display:flex;flex-direction:column;';
    var bar = document.createElement('div');
    bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;color:#e9edef;';
    var t = document.createElement('span');
    t.textContent = title || '';
    t.style.cssText = 'font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
    var x = document.createElement('button');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close');
    x.innerHTML = '<i class="fas fa-xmark"></i>';
    x.style.cssText = 'background:none;border:none;color:#e9edef;font-size:1.3rem;cursor:pointer;padding:6px 10px;flex-shrink:0;';
    bar.appendChild(t);
    bar.appendChild(x);
    var stage = document.createElement('div');
    stage.style.cssText = 'flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:8px;';
    var img = document.createElement('img');
    img.src = src;
    img.alt = title || '';
    img.style.cssText = 'max-width:100%;max-height:100%;object-fit:contain;border-radius:8px;';
    stage.appendChild(img);
    ov.appendChild(bar);
    ov.appendChild(stage);
    document.body.appendChild(ov);
    function close() { ov.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    x.addEventListener('click', close);
    ov.addEventListener('click', function (e) { if (e.target === stage || e.target === ov) close(); });
    document.addEventListener('keydown', onKey);
  }

  // Square crop with drag and zoom. Calls onCropped(blob) with a 512x512 JPEG.
  function openCropper(file, onCropped) {
    var url = URL.createObjectURL(file);
    openSheet('cropSheet', function (box, close) {
      box.style.maxWidth = '380px';
      box.appendChild(sheetTitle('Crop photo'));
      var SIZE = 300;
      var frame = document.createElement('div');
      frame.style.cssText = 'position:relative;width:' + SIZE + 'px;height:' + SIZE + 'px;max-width:100%;margin:0 auto;overflow:hidden;border-radius:50%;background:#111b21;touch-action:none;cursor:move;';
      var im = document.createElement('img');
      im.src = url;
      im.draggable = false;
      im.style.cssText = 'position:absolute;left:0;top:0;max-width:none;user-select:none;pointer-events:none;';
      frame.appendChild(im);
      box.appendChild(frame);
      var zoom = document.createElement('input');
      zoom.type = 'range'; zoom.min = '1'; zoom.max = '3'; zoom.step = '0.01'; zoom.value = '1';
      zoom.style.cssText = 'width:100%;margin:14px 0 6px;accent-color:#00a884;';
      box.appendChild(zoom);
      box.appendChild(gEl('div', 'text-align:center;color:#8696a0;font-size:0.8rem;margin-bottom:6px;', 'Drag to move, slide to zoom'));

      var st = { x: 0, y: 0, scale: 1, base: 1, nw: 0, nh: 0, drag: null };
      function clamp() {
        var W = st.nw * st.scale, H = st.nh * st.scale;
        st.x = Math.min(0, Math.max(SIZE - W, st.x));
        st.y = Math.min(0, Math.max(SIZE - H, st.y));
      }
      function paint() {
        im.style.width = (st.nw * st.scale) + 'px';
        im.style.height = (st.nh * st.scale) + 'px';
        im.style.left = st.x + 'px';
        im.style.top = st.y + 'px';
      }
      im.onload = function () {
        st.nw = im.naturalWidth; st.nh = im.naturalHeight;
        st.base = SIZE / Math.min(st.nw, st.nh);
        st.scale = st.base;
        st.x = (SIZE - st.nw * st.scale) / 2;
        st.y = (SIZE - st.nh * st.scale) / 2;
        zoom.value = '1';
        clamp(); paint();
      };
      zoom.addEventListener('input', function () {
        var cx = SIZE / 2, cy = SIZE / 2;
        var old = st.scale;
        st.scale = st.base * parseFloat(zoom.value);
        var ix = (cx - st.x) / old, iy = (cy - st.y) / old;
        st.x = cx - ix * st.scale;
        st.y = cy - iy * st.scale;
        clamp(); paint();
      });
      frame.addEventListener('pointerdown', function (e) {
        st.drag = { px: e.clientX, py: e.clientY, x: st.x, y: st.y };
        frame.setPointerCapture(e.pointerId);
      });
      frame.addEventListener('pointermove', function (e) {
        if (!st.drag) return;
        st.x = st.drag.x + (e.clientX - st.drag.px);
        st.y = st.drag.y + (e.clientY - st.drag.py);
        clamp(); paint();
      });
      frame.addEventListener('pointerup', function () { st.drag = null; });
      frame.addEventListener('pointercancel', function () { st.drag = null; });

      var cancel = sheetButton('Cancel', false);
      var ok = sheetButton('Save', true);
      cancel.addEventListener('click', function () { URL.revokeObjectURL(url); close(); });
      ok.addEventListener('click', function () {
        var canvas = document.createElement('canvas');
        canvas.width = 512; canvas.height = 512;
        var ctx = canvas.getContext('2d');
        var sx = (-st.x) / st.scale, sy = (-st.y) / st.scale;
        var sw = SIZE / st.scale, sh = SIZE / st.scale;
        ctx.drawImage(im, sx, sy, sw, sh, 0, 0, 512, 512);
        canvas.toBlob(function (blob) {
          URL.revokeObjectURL(url);
          close();
          if (blob) onCropped(blob);
        }, 'image/jpeg', 0.9);
      });
      box.appendChild(sheetRow([cancel, ok]));
    });
  }

  function pickGroupPhoto(chat, refresh) {
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.onchange = function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      openCropper(f, async function (blob) {
        if (blob.size > 3 * 1024 * 1024) { toast('Photo is too large', 'error'); return; }
        var path = me.id + '/group-' + chat.id + '-' + Date.now() + '.jpg';
        var up = await sb.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' });
        if (up.error) { toast('Could not upload the photo: ' + up.error.message, 'error'); return; }
        var pub = sb.storage.from('avatars').getPublicUrl(path);
        if (await groupUpdate(chat, { avatar_url: pub.data.publicUrl })) { toast('Group photo updated'); refresh(); }
      });
    };
    inp.click();
  }

  // Tap a picture in the header or the info panel to view it full size
  ['chatAvatar', 'cipAvatar'].forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.style.cursor = 'pointer';
    el.addEventListener('click', function () {
      var c = curChat();
      if (c && /^(https?:|data:image\/)/.test(c.avatar)) openImageViewer(c.avatar, c.name);
    });
  });

  function editTextSheet(title, initial, onSave) {
    openSheet('editTextSheet', function (box, close) {
      box.appendChild(sheetTitle(title));
      var inp = sheetInput('');
      inp.value = initial || '';
      inp.maxLength = 120;
      box.appendChild(inp);
      var cancel = sheetButton('Cancel', false);
      var ok = sheetButton('Save', true);
      cancel.addEventListener('click', close);
      ok.addEventListener('click', async function () {
        var v = inp.value.trim();
        close();
        await onSave(v);
      });
      box.appendChild(sheetRow([cancel, ok]));
      setTimeout(function () { inp.focus(); }, 50);
    });
  }
  // Group change history: each change is logged by the person who made it
  var myNameCache = null;
  async function myName() {
    if (myNameCache) return myNameCache;
    try {
      var p = await loadProfiles([me.id]);
      myNameCache = (p[me.id] && nameOf(p[me.id])) || 'Someone';
    } catch (e) { myNameCache = 'Someone'; }
    return myNameCache;
  }
  async function logGroupEvent(gid, text) {
    try {
      var who = await myName();
      await sb.from('group_events').insert({ group_id: gid, actor_id: me.id, text: who + ' ' + text });
    } catch (e) { console.error('group event failed:', e); }
  }

  async function addMembersSheet(chat, memberIds, refresh) {
    var people;
    try {
      people = (await loadContactCandidates()).filter(function (p) { return memberIds.indexOf(p.id) === -1; });
    } catch (e) { toast('Could not load contacts.', 'error'); return; }
    if (!people.length) { toast('No one else to add. Follow people or start a chat first.', 'error'); return; }
    openSheet('addMembersSheet', function (box, close) {
      box.appendChild(sheetTitle('Add members'));
      var listEl = gEl('div', 'max-height:260px;overflow-y:auto;margin-bottom:8px;');
      var chosen = {};
      people.forEach(function (p) {
        var row = gEl('label', 'display:flex;align-items:center;gap:12px;padding:8px 4px;cursor:pointer;font-size:0.95rem;');
        var cb = gEl('input', 'accent-color:#00a884;width:18px;height:18px;');
        cb.type = 'checkbox';
        cb.addEventListener('change', function () { if (cb.checked) chosen[p.id] = true; else delete chosen[p.id]; });
        row.appendChild(cb);
        row.appendChild(gEl('span', '', p.name));
        listEl.appendChild(row);
      });
      box.appendChild(listEl);
      var cancel = sheetButton('Cancel', false);
      var ok = sheetButton('Add', true);
      cancel.addEventListener('click', close);
      ok.addEventListener('click', async function () {
        var ids = Object.keys(chosen);
        if (!ids.length) { toast('Choose at least one member', 'error'); return; }
        var r = await sb.from('group_members').insert(ids.map(function (u) { return { group_id: chat.id, user_id: u, role: 'member' }; }));
        if (r.error) { console.error(r.error); toast('Could not add members.', 'error'); return; }
        chat.members = (chat.members || 0) + ids.length;
        var added = people.filter(function (p) { return chosen[p.id]; }).map(function (p) { return p.name; });
        logGroupEvent(chat.id, 'added ' + added.join(', '));
        close();
        toast('Members added');
        renderChats();
        refresh();
      });
      box.appendChild(sheetRow([cancel, ok]));
    });
  }
  async function removeMember(chat, uid, name, refresh) {
    if (!confirm('Remove ' + name + ' from the group?')) return;
    var r = await sb.from('group_members').delete().eq('group_id', chat.id).eq('user_id', uid).select('user_id');
    if (r.error || !r.data || !r.data.length) { toast('Only group admins can remove members.', 'error'); return; }
    chat.members = Math.max(0, (chat.members || 1) - 1);
    logGroupEvent(chat.id, 'removed ' + name);
    renderChats();
    toast(name + ' removed');
    refresh();
  }
  async function makeAdmin(chat, uid, name, refresh) {
    var r = await sb.from('group_members').update({ role: 'admin' }).eq('group_id', chat.id).eq('user_id', uid).select('user_id');
    if (r.error || !r.data || !r.data.length) { toast('Only group admins can do this.', 'error'); return; }
    logGroupEvent(chat.id, 'made ' + name + ' a group admin');
    toast(name + ' is now a group admin');
    refresh();
  }
  async function leaveGroup(chat) {
    if (!confirm('Leave this group?')) return;
    await logGroupEvent(chat.id, 'left the group');
    var r = await sb.from('group_members').delete().eq('group_id', chat.id).eq('user_id', me.id).select('user_id');
    if (r.error || !r.data || !r.data.length) { toast('Could not leave the group.', 'error'); return; }
    closeGroupInfo();
    var i = chats.indexOf(chat);
    if (i !== -1) chats.splice(i, 1);
    renderChats();
    if (currentChatId === chat.id) window.location.reload();
    else toast('You left the group');
  }

  // Remove an admin's admin role (they stay in the group as a member)
  async function dismissAdmin(chat, uid, name, refresh) {
    var r = await sb.from('group_members').update({ role: 'member' }).eq('group_id', chat.id).eq('user_id', uid).select('user_id');
    if (r.error || !r.data || !r.data.length) { toast('Only group admins can do this.', 'error'); return; }
    logGroupEvent(chat.id, 'dismissed ' + name + ' as a group admin');
    toast(name + ' is no longer a group admin');
    refresh();
  }

  // WhatsApp-style menu for a member: tap the row to choose an action
  function showMemberMenu(anchor, chat, m, refresh) {
    var old = document.getElementById('memberMenu');
    if (old) old.remove();
    var menu = document.createElement('div');
    menu.id = 'memberMenu';
    menu.style.cssText = 'position:absolute;right:16px;top:calc(100% - 6px);z-index:20;background:#1f2c34;color:#e9edef;border:1px solid #2a3942;border-radius:8px;box-shadow:0 6px 18px rgba(0,0,0,0.4);min-width:200px;padding:4px 0;';
    function item(label, icon, color, onClick) {
      var b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = 'display:flex;align-items:center;gap:14px;width:100%;background:none;border:none;padding:12px 16px;color:' + color + ';font-size:0.95rem;cursor:pointer;text-align:left;font-family:inherit;';
      var i = document.createElement('i');
      i.className = 'fas ' + icon;
      i.style.cssText = 'width:18px;text-align:center;';
      b.appendChild(i);
      b.appendChild(document.createElement('span')).textContent = label;
      b.addEventListener('click', function (e) { e.stopPropagation(); menu.remove(); onClick(); });
      return b;
    }
    menu.appendChild(item('Message', 'fa-comment', '#e9edef', function () {
      closeGroupInfo();
      window.openChatByUserId(m.id);
    }));
    var iAmAdmin = chat.gmeta && chat.gmeta.myRole === 'admin';
    var isCreator = chat.gmeta && chat.gmeta.created_by === m.id;
    if (iAmAdmin && !isCreator) {
      if (m.role !== 'admin') {
        menu.appendChild(item('Make group admin', 'fa-user-shield', '#e9edef', function () { makeAdmin(chat, m.id, m.name, refresh); }));
      } else {
        menu.appendChild(item('Dismiss as group admin', 'fa-user-large-slash', '#e9edef', function () { dismissAdmin(chat, m.id, m.name, refresh); }));
      }
      menu.appendChild(item('Remove', 'fa-user-minus', '#ef5350', function () { removeMember(chat, m.id, m.name, refresh); }));
    }
    anchor.appendChild(menu);
    setTimeout(function () {
      function outside(ev) {
        if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', outside); }
      }
      document.addEventListener('click', outside);
    }, 0);
  }

  // Group info screen: full screen on mobile, like WhatsApp (photo, actions, Members / Settings tabs)
  var giState = { chatId: null, tab: 'members', showSearch: false, q: '' };
  window.openGroupInfo = async function (chatId) {
    var chat = chats.find(function (c) { return c.id === chatId; });
    if (!chat || chat.type !== 'group' || !sb) return;
    var ov = document.getElementById('groupInfoOverlay');
    if (!ov) return;
    var members;
    try { members = await fetchGroupMembers(chat.id); }
    catch (e) { console.error(e); toast('Could not load members.', 'error'); return; }
    chat.members = members.length;
    if (giState.chatId !== chat.id) { giState = { chatId: chat.id, tab: 'members', showSearch: false, q: '' }; }
    var g = chat.gmeta || {};
    var admin = g.myRole === 'admin';
    var canEdit = canEditGroup(chat);
    var refresh = function () { window.openGroupInfo(chat.id); };

    var MUTED = '#8696a0', TEXT = '#e9edef', LINE = '#222d34', PANEL = '#111b21', ACCENT = '#00a884';

    ov.innerHTML = '';
    ov.style.padding = '0';
    ov.classList.add('active');
    var box = gEl('div', 'width:100%;height:100%;overflow-y:auto;box-sizing:border-box;background:' + PANEL + ';color:' + TEXT + ';font-family:inherit;');
    box.className = 'modal-box';
    ov.appendChild(box);

    // Top bar
    var top = gEl('div', 'display:flex;align-items:center;padding:12px 12px 4px;');
    var back = gEl('button', 'background:none;border:none;color:' + TEXT + ';font-size:1.1rem;cursor:pointer;padding:6px 8px;');
    back.innerHTML = '<i class="fas fa-arrow-left"></i>';
    back.setAttribute('aria-label', 'Back');
    back.addEventListener('click', closeGroupInfo);
    top.appendChild(back);
    box.appendChild(top);

    // Photo, name, members
    var hero = gEl('div', 'text-align:center;padding:8px 20px 20px;');
    var av = gEl('div', 'width:120px;height:120px;border-radius:50%;margin:0 auto;background:#2a3942;display:flex;align-items:center;justify-content:center;font-size:3.2rem;position:relative;');
    if (/^https?:/.test(chat.avatar)) {
      var img = gEl('img', 'width:100%;height:100%;border-radius:50%;object-fit:cover;cursor:pointer;');
      img.src = chat.avatar;
      img.addEventListener('click', function () { openImageViewer(chat.avatar, chat.name); });
      av.appendChild(img);
    } else {
      av.textContent = chat.avatar || '👥';
    }
    if (admin) {
      var cam = gEl('button', 'position:absolute;bottom:0;right:-2px;width:36px;height:36px;border-radius:50%;border:2px solid ' + PANEL + ';background:#2a3942;color:' + TEXT + ';cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:0.9rem;');
      cam.innerHTML = '<i class="fas fa-camera"></i>';
      cam.title = 'Change group photo';
      cam.addEventListener('click', function (e) { e.stopPropagation(); pickGroupPhoto(chat, refresh); });
      av.appendChild(cam);
    }
    hero.appendChild(av);

    var nameRow = gEl('div', 'display:flex;align-items:center;justify-content:center;gap:8px;margin-top:14px;font-size:1.2rem;font-weight:600;');
    nameRow.appendChild(gEl('span', 'overflow:hidden;text-overflow:ellipsis;', chat.name));
    if (canEdit) {
      var pen = gEl('button', 'background:none;border:none;color:' + MUTED + ';cursor:pointer;padding:4px;display:flex;align-items:center;');
      pen.appendChild(penIcon('font-size:0.85rem;'));
      pen.title = 'Edit group name';
      pen.addEventListener('click', function () {
        editTextSheet('Group name', chat.name, async function (v) {
          if (!v) return;
          if (await groupUpdate(chat, { name: v })) refresh();
        });
      });
      nameRow.appendChild(pen);
    }
    hero.appendChild(nameRow);
    hero.appendChild(gEl('div', 'color:' + MUTED + ';font-size:0.85rem;margin-top:4px;', 'Group · ' + members.length + (members.length === 1 ? ' member' : ' members')));
    box.appendChild(hero);

    // Two quiet actions
    function actionBtn(icon, label, onClick) {
      var w = gEl('div', 'display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;min-width:84px;');
      var cir = gEl('div', 'width:52px;height:52px;border-radius:50%;background:#1f2c34;display:flex;align-items:center;justify-content:center;font-size:1.05rem;color:' + TEXT + ';');
      cir.innerHTML = '<i class="fas ' + icon + '"></i>';
      w.appendChild(cir);
      w.appendChild(gEl('span', 'font-size:0.8rem;color:' + MUTED + ';', label));
      w.addEventListener('click', onClick);
      return w;
    }
    var acts = gEl('div', 'display:flex;justify-content:center;gap:28px;padding:0 12px 18px;border-bottom:1px solid ' + LINE + ';');
    if (admin) acts.appendChild(actionBtn('fa-user-plus', 'Add member', function () { addMembersSheet(chat, members.map(function (m) { return m.id; }), refresh); }));
    acts.appendChild(actionBtn('fa-magnifying-glass', 'Search', function () { giState.showSearch = !giState.showSearch; refresh(); }));
    box.appendChild(acts);

    // Tabs
    var tabs = gEl('div', 'display:flex;border-bottom:1px solid ' + LINE + ';');
    [['members', 'Members'], ['settings', 'Settings']].forEach(function (t) {
      var on = giState.tab === t[0];
      var b = gEl('button', 'flex:1;background:none;border:none;padding:14px 0 12px;font-size:0.95rem;font-weight:500;cursor:pointer;font-family:inherit;color:' + (on ? ACCENT : MUTED) + ';border-bottom:2px solid ' + (on ? ACCENT : 'transparent') + ';', t[1]);
      b.addEventListener('click', function () { giState.tab = t[0]; refresh(); });
      tabs.appendChild(b);
    });
    box.appendChild(tabs);

    if (giState.tab === 'members') {
      var mh = gEl('div', 'display:flex;align-items:center;justify-content:space-between;padding:14px 16px 6px;color:' + MUTED + ';font-size:0.8rem;text-transform:uppercase;letter-spacing:0.04em;');
      mh.appendChild(gEl('span', '', members.length + (members.length === 1 ? ' member' : ' members')));
      var sb2 = gEl('button', 'background:none;border:none;color:' + MUTED + ';cursor:pointer;padding:2px 4px;font-size:0.9rem;');
      sb2.innerHTML = '<i class="fas fa-magnifying-glass"></i>';
      sb2.addEventListener('click', function () { giState.showSearch = !giState.showSearch; refresh(); });
      mh.appendChild(sb2);
      box.appendChild(mh);

      if (giState.showSearch) {
        var qin = gEl('input', 'width:calc(100% - 32px);margin:0 16px 8px;padding:9px 12px;border-radius:8px;border:1px solid ' + LINE + ';background:#1f2c34;color:' + TEXT + ';font-size:0.9rem;outline:none;box-sizing:border-box;font-family:inherit;');
        qin.placeholder = 'Search members';
        qin.value = giState.q;
        qin.addEventListener('input', function () { giState.q = qin.value; drawMembers(); });
        box.appendChild(qin);
      }

      var list = gEl('div', '');
      box.appendChild(list);
      function drawMembers() {
        list.innerHTML = '';
        var q = (giState.q || '').trim().toLowerCase();
        members.filter(function (m) { return !q || m.name.toLowerCase().indexOf(q) !== -1; }).forEach(function (m) {
          var isMe = m.id === me.id;
          var isCreatorM = !!(chat.gmeta && chat.gmeta.created_by === m.id);
          var canTap = !isMe;
          var r = gEl('div', 'position:relative;display:flex;align-items:center;gap:12px;padding:10px 16px;' + (canTap ? 'cursor:pointer;' : ''));
          var ai = gEl('img', 'width:44px;height:44px;border-radius:50%;object-fit:cover;flex-shrink:0;');
          ai.src = m.avatar;
          ai.alt = '';
          r.appendChild(ai);
          var info = gEl('div', 'flex:1;min-width:0;');
          info.appendChild(gEl('div', 'font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;', isMe ? 'You' : m.name));
          r.appendChild(info);
          if (m.role === 'admin') {
            r.appendChild(gEl('span', 'flex-shrink:0;border:1px solid #3b4a54;color:' + MUTED + ';border-radius:4px;padding:2px 6px;font-size:0.7rem;', 'Admin'));
          }
          if (canTap) {
            r.addEventListener('click', function (e) { e.stopPropagation(); showMemberMenu(r, chat, m, refresh); });
          }
          list.appendChild(r);
        });
        if (!list.childNodes.length) list.appendChild(gEl('div', 'text-align:center;color:' + MUTED + ';padding:24px;font-size:0.9rem;', 'No members found'));
      }
      drawMembers();
    } else {
      // Settings tab
      function sectionLabel(t) { return gEl('div', 'padding:18px 16px 6px;color:' + MUTED + ';font-size:0.75rem;text-transform:uppercase;letter-spacing:0.04em;', t); }
      function row(title, sub, right, onClick) {
        var r = gEl('div', 'display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;' + (onClick ? 'cursor:pointer;' : ''));
        var t = gEl('div', 'min-width:0;');
        t.appendChild(gEl('div', 'font-size:0.95rem;', title));
        if (sub) t.appendChild(gEl('div', 'font-size:0.8rem;color:' + MUTED + ';margin-top:2px;', sub));
        r.appendChild(t);
        if (right) r.appendChild(right);
        if (onClick) r.addEventListener('click', onClick);
        return r;
      }
      function textAction(label) { return gEl('span', 'color:' + ACCENT + ';font-size:0.85rem;flex-shrink:0;', label); }

      box.appendChild(sectionLabel('Description'));
      box.appendChild(row(g.description || (canEdit ? 'Add a group description' : 'No description'), null,
        canEdit ? penIcon('color:' + MUTED + ';font-size:0.8rem;') : null,
        canEdit ? function () {
          editTextSheet('Group description', g.description || '', async function (v) {
            if (await groupUpdate(chat, { description: v || null })) refresh();
          });
        } : null));

      box.appendChild(sectionLabel('Permissions'));
      box.appendChild(row('Send messages', g.only_admins_send ? 'Only admins' : 'All members',
        admin ? textAction('Change') : null,
        admin ? function () { groupUpdate(chat, { only_admins_send: !g.only_admins_send }).then(function (ok) { if (ok) refresh(); }); } : null));
      box.appendChild(row('Edit group info', g.only_admins_edit ? 'Only admins' : 'All members',
        admin ? textAction('Change') : null,
        admin ? function () { groupUpdate(chat, { only_admins_edit: !g.only_admins_edit }).then(function (ok) { if (ok) refresh(); }); } : null));
      box.appendChild(sectionLabel('Chat'));
      var mediaCount = chat.messages.filter(function (m) { return ['image', 'video', 'file', 'audio', 'voice'].indexOf(m.type) !== -1; }).length;
      box.appendChild(row('Media, links and docs', mediaCount ? String(mediaCount) : null, null, function () { openMediaSheet(chat); }));
      box.appendChild(row('Starred messages', null, null, function () { openStarredSheet(chat); }));
      box.appendChild(row('Chat theme', themeName(chat.id), null, function () { openThemeSheet(chat); }));
      box.appendChild(row('Member changes', null, null, function () { openEventsSheet(chat); }));
      box.appendChild(row('Export chat', null, null, function () { exportChat(chat); }));
      box.appendChild(row('Clear chat', 'Removes messages from this device only', null, function () { clearChatForMe(chat); }));
    }

    // Footer: exit the group (text action, not a large button)
    var foot = gEl('div', 'padding:20px 16px 28px;border-top:1px solid ' + LINE + ';margin-top:12px;');
    var exit = gEl('button', 'background:none;border:none;color:#ef5350;font-size:0.95rem;cursor:pointer;padding:6px 0;font-family:inherit;', 'Exit group');
    exit.addEventListener('click', function () { leaveGroup(chat); });
    foot.appendChild(exit);
    box.appendChild(foot);
  };

  // The (i) button opens the group info for group chats
  var origToggleInfo = window.toggleConvInfoPanel;
  window.toggleConvInfoPanel = function () {
    var c = curChat();
    if (c && c.type === 'group') { window.openGroupInfo(c.id); return; }
    if (origToggleInfo) origToggleInfo();
  };

  /* ---------- phase 1: starred, media, chat theme, export, clear, group history ---------- */
  var THEMES = [
    { name: 'Default', bg: '' }, { name: 'Teal', bg: '#0b3b38' }, { name: 'Slate', bg: '#1b2a33' },
    { name: 'Sand', bg: '#3b3424' }, { name: 'Plum', bg: '#2e1f3b' }, { name: 'Rose', bg: '#3b1f27' }
  ];
  function themeKey(id) { return 'gymingle_theme_' + id; }
  function getTheme(id) {
    try { return localStorage.getItem(themeKey(id)) || ''; } catch (e) { return ''; }
  }
  function applyChatTheme(chat) {
    if (!chat || chat.id !== currentChatId) return;
    chatMessages.style.background = getTheme(chat.id);
  }
  function setTheme(chat, bg) {
    try { if (bg) localStorage.setItem(themeKey(chat.id), bg); else localStorage.removeItem(themeKey(chat.id)); } catch (e) {}
    applyChatTheme(chat);
    toast('Theme updated');
  }
  function themeName(id) {
    var bg = getTheme(id);
    var t = THEMES.find(function (x) { return x.bg === bg; });
    return t ? t.name : 'Default';
  }

  // Starred messages (only real saved messages can be starred)
  var starredSet = {}, starredLoaded = false;
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  async function loadStarred() {
    if (starredLoaded) return;
    var r = await sb.from('starred_messages').select('message_id').eq('user_id', me.id);
    if (r.error) throw r.error;
    (r.data || []).forEach(function (x) { starredSet[x.message_id] = true; });
    starredLoaded = true;
  }
  window.toggleStar = async function (msg) {
    if (!msg || !sb || !me || msg.type === 'deleted') return;
    if (!UUID_RE.test(msg.id || '')) { toast('Please wait until the message is saved.', 'error'); return; }
    try { await loadStarred(); } catch (e) { toast('Could not load starred messages.', 'error'); return; }
    if (starredSet[msg.id]) {
      var d = await sb.from('starred_messages').delete().eq('user_id', me.id).eq('message_id', msg.id).select('message_id');
      if (d.error || !d.data || !d.data.length) { toast('Could not unstar this message.', 'error'); return; }
      delete starredSet[msg.id];
      toast('Removed from starred');
    } else {
      var ins = await sb.from('starred_messages').insert({ user_id: me.id, message_id: msg.id });
      if (ins.error) { toast('Could not star this message.', 'error'); return; }
      starredSet[msg.id] = true;
      toast('Message starred');
    }
  };

  function openStarredSheet(chat) {
    loadStarred().then(function () {
      var items = chat.messages.filter(function (m) { return starredSet[m.id]; });
      openSheet('starredSheet', function (box) {
        box.appendChild(sheetTitle('Starred messages'));
        if (!items.length) {
          box.appendChild(gEl('div', 'text-align:center;color:#8696a0;padding:20px;font-size:0.9rem;', 'No starred messages in this chat.'));
          return;
        }
        items.forEach(function (m) {
          var r = gEl('div', 'padding:10px 4px;border-bottom:1px solid #222d34;font-size:0.9rem;');
          r.appendChild(gEl('div', 'color:#8696a0;font-size:0.75rem;margin-bottom:3px;', (m.sender === 'me' ? 'You' : (m.sender || chat.name)) + (m.time ? ' · ' + m.time : '')));
          r.appendChild(gEl('div', 'overflow-wrap:anywhere;', previewOf(m) || ''));
          box.appendChild(r);
        });
      });
    }).catch(function () { toast('Could not load starred messages.', 'error'); });
  }

  // Media, links and docs from the messages already loaded in this chat
  function openMediaSheet(chat) {
    var media = chat.messages.filter(function (m) { return ['image', 'video', 'file', 'audio', 'voice'].indexOf(m.type) !== -1 && m.url; });
    var links = chat.messages.filter(function (m) { return m.type === 'text' && /https?:\/\//.test(m.text || ''); });
    openSheet('mediaSheet', function (box) {
      box.style.maxWidth = '420px';
      box.appendChild(sheetTitle('Media, links and docs'));
      if (!media.length && !links.length) {
        box.appendChild(gEl('div', 'text-align:center;color:#8696a0;padding:20px;font-size:0.9rem;', 'Nothing shared in this chat yet.'));
        return;
      }
      var visual = media.filter(function (m) { return m.type === 'image' || m.type === 'video'; });
      if (visual.length) {
        var grid = gEl('div', 'display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-bottom:12px;');
        visual.forEach(function (m) {
          var cell = gEl('div', 'position:relative;aspect-ratio:1;background:#111b21;border-radius:6px;overflow:hidden;cursor:pointer;');
          if (m.type === 'image') {
            var im = gEl('img', 'width:100%;height:100%;object-fit:cover;');
            im.src = m.url;
            cell.appendChild(im);
            cell.addEventListener('click', function () { openImageViewer(m.url, ''); });
          } else {
            var v = document.createElement('video');
            v.src = m.url;
            v.preload = 'metadata';
            v.muted = true;
            v.style.cssText = 'width:100%;height:100%;object-fit:cover;';
            cell.appendChild(v);
            var pl = document.createElement('i');
            pl.className = 'fas fa-play';
            pl.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:#fff;font-size:1rem;text-shadow:0 1px 4px #000;';
            cell.appendChild(pl);
            cell.addEventListener('click', function () { window.open(m.url, '_blank', 'noopener'); });
          }
          grid.appendChild(cell);
        });
        box.appendChild(grid);
      }
      media.filter(function (m) { return m.type !== 'image' && m.type !== 'video'; }).forEach(function (m) {
        var a = document.createElement('a');
        a.href = m.url;
        a.target = '_blank';
        a.rel = 'noopener';
        a.style.cssText = 'display:flex;align-items:center;gap:10px;padding:10px 4px;color:inherit;text-decoration:none;border-bottom:1px solid #222d34;font-size:0.9rem;';
        var i = document.createElement('i');
        i.className = 'fas fa-file';
        i.style.cssText = 'color:#8696a0;';
        a.appendChild(i);
        a.appendChild(gEl('span', 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', m.fileName || m.type));
        box.appendChild(a);
      });
      if (links.length) {
        box.appendChild(gEl('div', 'padding:12px 4px 6px;color:#8696a0;font-size:0.75rem;text-transform:uppercase;letter-spacing:0.04em;', 'Links'));
        links.forEach(function (m) {
          var url = (m.text.match(/https?:\/\/\S+/) || [''])[0];
          var a = document.createElement('a');
          a.href = url;
          a.target = '_blank';
          a.rel = 'noopener';
          a.style.cssText = 'display:block;padding:8px 4px;color:#00a884;font-size:0.9rem;word-break:break-all;text-decoration:none;border-bottom:1px solid #222d34;';
          a.textContent = url;
          box.appendChild(a);
        });
      }
    });
  }

  // Chat theme picker
  function openThemeSheet(chat) {
    openSheet('themeSheet', function (box, close) {
      box.appendChild(sheetTitle('Chat theme'));
      var cur = getTheme(chat.id);
      var grid = gEl('div', 'display:grid;grid-template-columns:repeat(3,1fr);gap:10px;');
      THEMES.forEach(function (t) {
        var b = gEl('button', 'height:64px;border-radius:12px;border:2px solid ' + (cur === t.bg ? '#00a884' : 'transparent') + ';background:' + (t.bg || '#0b141a') + ';color:#e9edef;cursor:pointer;font-size:0.8rem;font-family:inherit;', t.name);
        b.addEventListener('click', function () { setTheme(chat, t.bg); close(); });
        grid.appendChild(b);
      });
      box.appendChild(grid);
    });
  }

  // Export the loaded messages of this chat as a text file
  function exportChat(chat) {
    var lines = ['Chat: ' + chat.name, 'Exported: ' + new Date().toLocaleString(), ''];
    chat.messages.forEach(function (m) {
      if (m.type === 'deleted' || m.type === 'system') return;
      var who = m.sender === 'me' ? 'You' : (m.sender || chat.name);
      var body = m.type === 'text' ? (m.text || '') : ('[' + m.type + (m.fileName ? ': ' + m.fileName : '') + ']' + (m.text ? ' ' + m.text : ''));
      lines.push('[' + (m.time || '') + '] ' + who + ': ' + body);
    });
    var blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (chat.name || 'chat').replace(/[^\w\- ]+/g, '').trim() + '-chat.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('Chat exported');
  }

  // Clear the chat for me only (uses message_hidden, like "Delete for me")
  async function clearChatForMe(chat) {
    if (!confirm('Clear all messages in this chat? This only removes them for you.')) return;
    var ids = chat.messages.filter(function (m) { return UUID_RE.test(m.id || ''); }).map(function (m) { return m.id; });
    for (var i = 0; i < ids.length; i += 200) {
      var part = ids.slice(i, i + 200).map(function (id) { return { message_id: id, user_id: me.id }; });
      var r = await sb.from('message_hidden').upsert(part, { onConflict: 'message_id,user_id', ignoreDuplicates: true });
      if (r.error) { console.error(r.error); toast('Could not clear the chat.', 'error'); return; }
    }
    chat.messages = [];
    chat.lastMessage = '';
    renderChats();
    if (currentChatId === chat.id) renderMessages(chat);
    toast('Chat cleared for you');
  }

  // Group change history
  async function openEventsSheet(chat) {
    var r = await sb.from('group_events').select('text, created_at').eq('group_id', chat.id).order('created_at', { ascending: false }).limit(200);
    if (r.error) { console.error(r.error); toast('Could not load member changes.', 'error'); return; }
    var evs = r.data || [];
    openSheet('eventsSheet', function (box) {
      box.appendChild(sheetTitle('Member changes'));
      if (!evs.length) {
        box.appendChild(gEl('div', 'text-align:center;color:#8696a0;padding:20px;font-size:0.9rem;', 'No changes yet.'));
        return;
      }
      evs.forEach(function (ev) {
        var row = gEl('div', 'padding:10px 4px;border-bottom:1px solid #222d34;font-size:0.9rem;');
        row.appendChild(gEl('div', '', ev.text));
        row.appendChild(gEl('div', 'color:#8696a0;font-size:0.75rem;margin-top:3px;', new Date(ev.created_at).toLocaleString()));
        box.appendChild(row);
      });
    });
  }

  /* ---------- 1-1 voice and video calls (WebRTC; signalling through Supabase Realtime) ----------
     Each person listens on their own channel "calls:<userId>". Signals (invite, accept,
     decline, sdp, ice, end) are sent to the other person's channel. Media goes peer to peer. */
  var RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };
  var rtcPC = null, rtcId = null, rtcPeer = null, rtcKind = null, rtcInbound = null, rtcRing = null;
  var rtcPendingIce = [], rtcOut = {}, rtcInbox = null, rtcRemote = null;
  var rtcIsCaller = false, rtcRetried = false;

  function isRtcBusy() {
    return !!(rtcPC && rtcPC.connectionState !== 'closed' && rtcPC.connectionState !== 'failed');
  }

  // Bridge for call-extras.js (switch to video and screen share use the live connection)
  window.gmRtc = {
    reset: function () {
      // Clears a finished or broken call so the next call is not treated as busy
      if (rtcPC && (rtcPC.connectionState === 'closed' || rtcPC.connectionState === 'failed')) {
        rtcPC = null;
        rtcId = null;
        rtcPeer = null;
        rtcInbound = null;
      }
    },
    get pc() { return rtcPC; },
    get id() { return rtcId; },
    get peer() { return rtcPeer; },
    get kind() { return rtcKind; },
    setKind: function (k) { rtcKind = k; },
    get stream() { return activeCallStream; },
    send: rtcSend,
    attachRemote: attachRemote
  };

  function rtcNewId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }

  function peerLine(uid) {
    if (!rtcOut[uid]) {
      var ch = sb.channel('calls:' + uid);
      rtcOut[uid] = { ch: ch, ready: new Promise(function (res) {
        ch.subscribe(function (st) { if (st === 'SUBSCRIBED') res(); });
      }) };
    }
    return rtcOut[uid];
  }
  async function rtcSend(uid, payload) {
    var o = peerLine(uid);
    await o.ready;
    o.ch.send({ type: 'broadcast', event: 'call', payload: payload });
  }

  function startInbox() {
    if (rtcInbox || !sb || !me) return;
    rtcInbox = sb.channel('calls:' + me.id);
    rtcInbox.on('broadcast', { event: 'call' }, function (msg) { handleRtcSignal(msg.payload); });
    rtcInbox.subscribe();
  }

  function showCallScreen(name, status, outgoing) {
    document.getElementById('callTypeLabel').textContent = (rtcKind === 'video' ? 'Video Call' : 'Voice Call');
    document.getElementById('callName').textContent = name || 'User';
    document.getElementById('callStatus').textContent = status;
    document.getElementById('callMuteBtn').innerHTML = '<i class="fas fa-microphone"></i>';
    document.getElementById('callMuteBtn').classList.remove('active-toggle');
    document.getElementById('callCameraBtn').style.display = rtcKind === 'video' ? 'flex' : 'none';
    document.getElementById('callCameraBtn').innerHTML = '<i class="fas fa-video"></i>';
    document.getElementById('callAvatarImg').style.display = 'none';
    var fb = document.getElementById('callAvatarFallback');
    fb.style.display = 'flex';
    fb.style.background = 'var(--accent)';
    fb.textContent = (name || 'U').charAt(0).toUpperCase();
    document.getElementById('callVideoStage').classList.toggle('active', rtcKind === 'video');
    document.getElementById('callOverlay').classList.add('active');
    callMuted = false;
    callCameraOff = false;
  }

  function attachRemote() {
    if (!rtcRemote) return;
    var a = document.getElementById('remoteAudioEl');
    if (!a) {
      a = document.createElement('audio');
      a.id = 'remoteAudioEl';
      a.autoplay = true;
      document.body.appendChild(a);
    }
    a.srcObject = rtcRemote;
    if (rtcKind === 'video') {
      var stage = document.getElementById('callVideoStage');
      var v = document.getElementById('remoteVideoEl');
      if (!v) {
        v = document.createElement('video');
        v.id = 'remoteVideoEl';
        v.className = 'remote-video';
        v.autoplay = true;
        v.playsInline = true;
        stage.insertBefore(v, stage.firstChild);
      }
      v.srcObject = rtcRemote;
    }
  }

  // Camera and mic. If the camera is busy (another app or browser uses it), continue with voice only.
  async function getLocalMedia() {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: rtcKind === 'video' });
    } catch (e) {
      if (rtcKind === 'video' && (e.name === 'NotReadableError' || e.name === 'NotFoundError' || e.name === 'OverconstrainedError' || e.name === 'AbortError')) {
        toast('Camera is busy. Continuing with voice only.');
        return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      }
      throw e;
    }
  }

  // Creates the connection and local media (called by the caller on accept, and by the callee on accept)
  async function createRtc() {
    rtcPC = new RTCPeerConnection(RTC_CONFIG);
    activeCallStream = await getLocalMedia();
    activeCallStream.getTracks().forEach(function (t) { rtcPC.addTrack(t, activeCallStream); });
    var hasVideo = activeCallStream.getVideoTracks().length > 0;
    document.getElementById('localVideo').srcObject = hasVideo ? activeCallStream : null;
    document.getElementById('callCameraBtn').style.display = hasVideo ? 'flex' : 'none';
    rtcRemote = new MediaStream();
    rtcPC.ontrack = function (e) { rtcRemote.addTrack(e.track); attachRemote(); };
    rtcPC.onicecandidate = function (e) {
      if (e.candidate && rtcId) rtcSend(rtcPeer, { t: 'ice', callId: rtcId, candidate: e.candidate });
    };
    rtcPC.onconnectionstatechange = function () {
      if (!rtcPC) return;
      var st = rtcPC.connectionState;
      if (st === 'connected') { rtcRetried = false; onRtcConnected(); }
      if (st === 'disconnected') {
        // Often a short network blip: give it a few seconds, then try to reconnect
        setTimeout(function () { if (rtcPC && rtcPC.connectionState === 'disconnected') restartRtc(); }, 3000);
      }
      if (st === 'failed') {
        if (!rtcRetried) { rtcRetried = true; restartRtc(); }
        else { toast('Could not keep the call connected. Check your network.', 'error'); window.endCall(); }
      }
    };
  }

  function onRtcConnected() {
    if (callTimerHandle) return;
    clearTimeout(rtcRing);
    rtcRing = null;
    callSeconds = 0;
    document.getElementById('callStatus').textContent = '00:00';
    callTimerHandle = setInterval(function () {
      callSeconds++;
      document.getElementById('callStatus').textContent = formatDuration(callSeconds);
    }, 1000);
  }

  // Caller only: negotiate again with a new ICE connection
  async function restartRtc() {
    if (!rtcPC || !rtcIsCaller || !rtcId) return;
    try {
      var o = await rtcPC.createOffer({ iceRestart: true });
      await rtcPC.setLocalDescription(o);
      rtcSend(rtcPeer, { t: 'sdp', callId: rtcId, sdp: rtcPC.localDescription });
    } catch (e) { console.error('reconnect failed:', e); }
  }

  function flushRtcIce() {
    rtcPendingIce.forEach(function (c) { rtcPC.addIceCandidate(c).catch(function () {}); });
    rtcPendingIce = [];
  }

  async function handleRtcSignal(p) {
    if (!p || !me) return;
    if (window.gmRtcHook && window.gmRtcHook(p)) return;
    if (String(p.t || '').charAt(0) === 'g') return handleGroupSignal(p);
    if (gcall && p.callId === gcall.id && p.t === 'decline') { toast('Someone declined the call'); return; }
    if (p.t === 'invite') {
      if (isRtcBusy()) { rtcSend(p.from, { t: 'decline', callId: p.callId, busy: true }).catch(function () {}); return; }
      if (!claimCall(p.callId)) return;
      rtcInbound = p;
      showIncoming(p);
      return;
    }
    if (p.callId !== rtcId) return;
    if (p.t === 'accept') {
      // The other person accepted: send the offer (once)
      if (rtcPC) return;
      try {
        await createRtc();
        var offer = await rtcPC.createOffer();
        await rtcPC.setLocalDescription(offer);
        rtcSend(rtcPeer, { t: 'sdp', callId: rtcId, sdp: rtcPC.localDescription });
        document.getElementById('callStatus').textContent = 'Connecting…';
      } catch (e) { console.error(e); toast('Could not start the call (' + (e.name || 'error') + ').', 'error'); window.endCall(); }
    } else if (p.t === 'sdp') {
      if (!rtcPC) return;
      await rtcPC.setRemoteDescription(p.sdp);
      flushRtcIce();
      if (p.sdp.type === 'offer') {
        var ans = await rtcPC.createAnswer();
        await rtcPC.setLocalDescription(ans);
        rtcSend(rtcPeer, { t: 'sdp', callId: rtcId, sdp: rtcPC.localDescription });
      }
    } else if (p.t === 'ice') {
      if (rtcPC && rtcPC.remoteDescription) rtcPC.addIceCandidate(p.candidate).catch(function () {});
      else rtcPendingIce.push(p.candidate);
    } else if (p.t === 'decline') {
      toast(p.busy ? 'The person is on another call.' : 'Call declined');
      cleanupRtc();
    } else if (p.t === 'end') {
      toast('Call ended');
      cleanupRtc();
    }
  }

  // Only one open tab shows a given call (same rule as js/call-inbox.js)
  var CALL_LOCK = 'gm_call_lock';
  var callTab = null;
  function myCallTab() {
    if (!callTab) {
      try { callTab = sessionStorage.getItem('gm_tab'); } catch (e) {}
      if (!callTab) {
        callTab = Math.random().toString(36).slice(2);
        try { sessionStorage.setItem('gm_tab', callTab); } catch (e) {}
      }
    }
    return callTab;
  }
  function claimCall(callId) {
    try {
      var cur = JSON.parse(localStorage.getItem(CALL_LOCK) || 'null');
      if (cur && cur.callId === callId && cur.owner !== myCallTab() && Date.now() - cur.t < 45000) return false;
      localStorage.setItem(CALL_LOCK, JSON.stringify({ callId: callId, owner: myCallTab(), t: Date.now() }));
      return true;
    } catch (e) { return true; }
  }
  function releaseCall() {
    try { localStorage.removeItem(CALL_LOCK); } catch (e) {}
  }
  // Another tab answered or declined this call: close the sheet here too
  window.addEventListener('storage', function (e) {
    if (e.key === CALL_LOCK && !e.newValue) {
      var sh = document.getElementById('incomingCallSheet');
      if (sh) sh.remove();
      if (window.GymingleSound) window.GymingleSound.stopRing();
    }
  });

  function showIncoming(p) {
    if (window.GymingleSound) window.GymingleSound.startRing();
    var stopAll = function () {
      if (window.GymingleSound) window.GymingleSound.stopRing();
      releaseCall();
    };
    openSheet('incomingCallSheet', function (box, close) {
      box.appendChild(sheetTitle(p.kind === 'video' ? 'Incoming video call' : 'Incoming voice call'));
      box.appendChild(gEl('div', 'color:#8696a0;margin-bottom:14px;', p.fromName || 'Someone'));
      var dec = sheetButton('Decline', false);
      var acc = sheetButton('Accept', true);
      dec.addEventListener('click', function () {
        close();
        stopAll();
        rtcInbound = null;
        rtcSend(p.from, { t: 'decline', callId: p.callId }).catch(function () {});
      });
      acc.addEventListener('click', async function () {
        close();
        stopAll();
        await acceptRtc(p);
      });
      box.appendChild(sheetRow([dec, acc]));
    });
    // Not answered in 45 seconds: decline automatically
    setTimeout(function () {
      if (rtcInbound === p) {
        stopAll();
        rtcInbound = null;
        var sh = document.getElementById('incomingCallSheet');
        if (sh) sh.remove();
        rtcSend(p.from, { t: 'decline', callId: p.callId }).catch(function () {});
      }
    }, 45000);
  }

  // Opening a chat marks its message notifications as read (badge follows)
  async function markChatNotificationsRead(otherId) {
    if (!sb || !me || !otherId) return;
    var r = await sb.from('notifications').update({ is_read: true })
      .eq('user_id', me.id).eq('actor_id', otherId).eq('type', 'message').eq('is_read', false);
    if (r.error) console.error('mark chat notifications read failed:', r.error);
    if (window.refreshUnreadBadge) window.refreshUnreadBadge();
  }

  // Call that arrived on another page: open it here so the user can answer
  function checkPendingCall() {
    var raw = null;
    try { raw = sessionStorage.getItem('gm_pending_call'); } catch (e) {}
    if (!raw) return;
    try { sessionStorage.removeItem('gm_pending_call'); } catch (e) {}
    var o = null;
    try { o = JSON.parse(raw); } catch (e) { return; }
    if (!o || !o.p || Date.now() - o.t > 45000) return;
    if (rtcId || rtcInbound || gcall || gInbound) return;
    // The user already tapped "Answer" on the banner, so accept now (no second prompt)
    rtcInbound = null;
    acceptRtc(o.p);
  }

  async function acceptRtc(p) {
    rtcInbound = null;
    rtcId = p.callId;
    rtcPeer = p.from;
    rtcKind = p.kind;
    rtcIsCaller = false;
    callType = p.kind;
    showCallScreen(p.fromName, 'Connecting…', false);
    try {
      await createRtc();
    } catch (e) {
      toast('Could not answer (' + (e.name || 'error') + '). Allow microphone access and try again.', 'error');
      rtcSend(p.from, { t: 'decline', callId: p.callId }).catch(function () {});
      cleanupRtc();
      return;
    }
    rtcSend(p.from, { t: 'accept', callId: p.callId }).catch(function () {});
  }

  window.startCall = async function (type) {
    var chat = curChat();
    if (!chat) { toast('Open a chat first'); return; }
    if (chat.type !== 'single') { startGroupCallPick(type, chat); return; }
    if (rtcId || rtcInbound) { toast('You are already in a call.', 'error'); return; }
    rtcId = rtcNewId();
    rtcPeer = chat.id;
    rtcKind = type;
    rtcIsCaller = true;
    rtcRetried = false;
    callType = type;
    callSeconds = 0;
    showCallScreen(chat.name, 'Calling…', true);
    try {
      await rtcSend(rtcPeer, { t: 'invite', callId: rtcId, from: me.id, fromName: await myName(), kind: type });
    } catch (e) {
      toast('Could not reach the other person.', 'error');
      cleanupRtc();
      return;
    }
    // No answer within 45 seconds: stop ringing
    rtcRing = setTimeout(function () {
      if (rtcId && !callTimerHandle) { toast('No answer'); window.endCall(); }
    }, 45000);
  };

  function cleanupRtc() {
    clearTimeout(rtcRing);
    rtcRing = null;
    clearInterval(callTimerHandle);
    callTimerHandle = null;
    if (rtcPC) { try { rtcPC.close(); } catch (e) {} rtcPC = null; }
    if (activeCallStream) { activeCallStream.getTracks().forEach(function (t) { t.stop(); }); activeCallStream = null; }
    rtcRemote = null;
    var a = document.getElementById('remoteAudioEl');
    if (a) a.srcObject = null;
    var v = document.getElementById('remoteVideoEl');
    if (v) v.remove();
    var lv = document.getElementById('localVideo');
    if (lv) lv.srcObject = null;
    document.getElementById('callOverlay').classList.remove('active');
    var sh = document.getElementById('incomingCallSheet');
    if (sh) sh.remove();
    rtcId = null;
    rtcPeer = null;
    rtcKind = null;
    rtcPendingIce = [];
    rtcIsCaller = false;
    rtcRetried = false;
    callSeconds = 0;
  }

  /* ---------- group calls: up to 4 people (each pair connects directly) ---------- */
  var GCALL_MAX = 4;
  var gcall = null;      // { id, groupId, name, kind, initiator, members, peers: {uid: {pc, remote, name, pendingIce}}, joined }
  var gInbound = null, gRing = null;

  function gSend(uid, payload) { return rtcSend(uid, payload); }

  function gMakePC(uid, name) {
    var pc = new RTCPeerConnection(RTC_CONFIG);
    gcall.peers[uid] = { pc: pc, remote: new MediaStream(), name: name || '', pendingIce: [] };
    activeCallStream.getTracks().forEach(function (t) { pc.addTrack(t, activeCallStream); });
    pc.ontrack = function (e) { gcall.peers[uid].remote.addTrack(e.track); gRenderTiles(); };
    pc.onicecandidate = function (e) {
      if (e.candidate && gcall) gSend(uid, { t: 'gice', callId: gcall.id, from: me.id, candidate: e.candidate });
    };
    pc.onconnectionstatechange = function () {
      if (!gcall || !gcall.peers[uid]) return;
      if (pc.connectionState === 'connected') onRtcConnected();
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') gDropPeer(uid);
    };
    return pc;
  }

  function gDropPeer(uid) {
    if (!gcall || !gcall.peers[uid]) return;
    try { gcall.peers[uid].pc.close(); } catch (e) {}
    delete gcall.peers[uid];
    gRenderTiles();
    if (gcall.joined && Object.keys(gcall.peers).length === 0 && !gcall.initiator) {
      toast('The call has ended');
      gCleanup();
    }
  }

  function gRenderTiles() {
    if (!gcall) return;
    var ids = Object.keys(gcall.peers);
    // Voice for everyone
    ids.forEach(function (uid) {
      var a = document.getElementById('gaudio-' + uid);
      if (!a) {
        a = document.createElement('audio');
        a.id = 'gaudio-' + uid;
        a.autoplay = true;
        document.body.appendChild(a);
      }
      a.srcObject = gcall.peers[uid].remote;
    });
    document.querySelectorAll('audio[id^="gaudio-"]').forEach(function (a) {
      if (ids.indexOf(a.id.slice(7)) === -1) a.remove();
    });
    // Video grid
    var stage = document.getElementById('callVideoStage');
    if (gcall.kind === 'video') {
      var grid = document.getElementById('gcallGrid');
      if (!grid) {
        grid = document.createElement('div');
        grid.id = 'gcallGrid';
        grid.style.cssText = 'position:absolute;inset:0;display:grid;gap:4px;padding:4px;box-sizing:border-box;';
        stage.insertBefore(grid, stage.firstChild);
      }
      grid.innerHTML = '';
      grid.style.gridTemplateColumns = ids.length <= 1 ? '1fr' : '1fr 1fr';
      ids.forEach(function (uid) {
        var cell = document.createElement('div');
        cell.style.cssText = 'position:relative;background:#000;border-radius:8px;overflow:hidden;';
        var v = document.createElement('video');
        v.autoplay = true;
        v.playsInline = true;
        v.srcObject = gcall.peers[uid].remote;
        v.style.cssText = 'width:100%;height:100%;object-fit:cover;';
        cell.appendChild(v);
        var nm = document.createElement('div');
        nm.textContent = gcall.peers[uid].name || '';
        nm.style.cssText = 'position:absolute;left:6px;bottom:6px;background:rgba(0,0,0,0.5);color:#fff;border-radius:6px;padding:2px 6px;font-size:0.75rem;';
        cell.appendChild(nm);
        grid.appendChild(cell);
      });
    }
    gShowStatus();
  }

  function gShowStatus() {
    if (!gcall) return;
    var n = Object.keys(gcall.peers).length + 1;
    if (!callTimerHandle) document.getElementById('callStatus').textContent = n + ' in call';
  }

  function gShowScreen(name, status) {
    showCallScreen(name, status, false);
    document.getElementById('callVideoStage').classList.toggle('active', gcall.kind === 'video');
  }

  // Start a group call: pick up to 3 people (4 in total)
  async function startGroupCallPick(type, chat) {
    if (gcall || rtcId || rtcInbound || gInbound) { toast('You are already in a call.', 'error'); return; }
    var members;
    try { members = await fetchGroupMembers(chat.id); }
    catch (e) { toast('Could not load members.', 'error'); return; }
    var others = members.filter(function (m) { return m.id !== me.id; });
    if (!others.length) { toast('No one else is in this group.'); return; }
    openSheet('gcallPick', function (box, close) {
      box.appendChild(sheetTitle(type === 'video' ? 'Group video call' : 'Group voice call'));
      box.appendChild(gEl('div', 'color:#8696a0;font-size:0.85rem;margin-bottom:10px;', 'Choose up to 3 people (4 in total)'));
      var chosen = {}, count = 0;
      others.forEach(function (m) {
        var row = gEl('label', 'display:flex;align-items:center;gap:12px;padding:8px 4px;cursor:pointer;font-size:0.95rem;');
        var cb = gEl('input', 'accent-color:#00a884;width:18px;height:18px;');
        cb.type = 'checkbox';
        cb.addEventListener('change', function () {
          if (cb.checked) {
            if (count >= GCALL_MAX - 1) { cb.checked = false; toast('A group call can have up to 4 people.', 'error'); return; }
            chosen[m.id] = true; count++;
          } else { delete chosen[m.id]; count--; }
        });
        row.appendChild(cb);
        row.appendChild(gEl('span', '', m.name));
        box.appendChild(row);
      });
      var cancel = sheetButton('Cancel', false);
      var ok = sheetButton('Call', true);
      cancel.addEventListener('click', close);
      ok.addEventListener('click', function () {
        var ids = Object.keys(chosen);
        if (!ids.length) { toast('Choose at least one person', 'error'); return; }
        close();
        beginGroupCall(type, chat, ids);
      });
      box.appendChild(sheetRow([cancel, ok]));
    });
  }

  async function beginGroupCall(type, chat, ids) {
    gcall = { id: rtcNewId(), groupId: chat.id, name: chat.name, kind: type, initiator: true,
      members: [me.id].concat(ids), peers: {}, joined: false };
    rtcKind = type;
    callType = type;
    callSeconds = 0;
    try { activeCallStream = await getLocalMedia(); }
    catch (e) { toast('Could not start the call (' + (e.name || 'error') + ').', 'error'); gcall = null; return; }
    gcall.joined = true;
    gShowScreen(chat.name, 'Ringing…');
    var fromName = await myName();
    ids.forEach(function (uid) {
      gSend(uid, { t: 'ginvite', callId: gcall.id, groupId: chat.id, groupName: chat.name,
        from: me.id, fromName: fromName, kind: type, members: gcall.members }).catch(function () {});
    });
    // Nobody joins within 45 seconds: stop
    gRing = setTimeout(function () {
      if (gcall && Object.keys(gcall.peers).length === 0) { toast('No one answered'); gLeave(); }
    }, 45000);
  }

  function showGroupIncoming(p) {
    openSheet('gcallIncoming', function (box, close) {
      box.appendChild(sheetTitle(p.kind === 'video' ? 'Incoming group video call' : 'Incoming group voice call'));
      box.appendChild(gEl('div', 'color:#8696a0;margin-bottom:14px;', (p.groupName || 'Group') + ' · from ' + (p.fromName || 'someone')));
      var dec = sheetButton('Decline', false);
      var acc = sheetButton('Accept', true);
      dec.addEventListener('click', function () {
        close();
        gInbound = null;
        gSend(p.from, { t: 'decline', callId: p.callId }).catch(function () {});
      });
      acc.addEventListener('click', function () { close(); gAccept(p); });
      box.appendChild(sheetRow([dec, acc]));
    });
    setTimeout(function () {
      if (gInbound === p) {
        gInbound = null;
        var sh = document.getElementById('gcallIncoming');
        if (sh) sh.remove();
        gSend(p.from, { t: 'decline', callId: p.callId }).catch(function () {});
      }
    }, 45000);
  }

  async function gAccept(p) {
    gInbound = null;
    gcall = { id: p.callId, groupId: p.groupId, name: p.groupName, kind: p.kind, initiator: false,
      members: p.members || [p.from], peers: {}, joined: false };
    rtcKind = p.kind;
    callType = p.kind;
    callSeconds = 0;
    try { activeCallStream = await getLocalMedia(); }
    catch (e) {
      toast('Could not answer (' + (e.name || 'error') + ').', 'error');
      gSend(p.from, { t: 'decline', callId: p.callId }).catch(function () {});
      gcall = null;
      return;
    }
    gcall.joined = true;
    gShowScreen(p.groupName || 'Group', 'Connecting…');
    var fromName = await myName();
    // Everyone already in the call creates a connection to me
    gcall.members.filter(function (u) { return u !== me.id; }).forEach(function (u) {
      gSend(u, { t: 'gjoin', callId: gcall.id, from: me.id, fromName: fromName }).catch(function () {});
    });
  }

  // Someone joined: the people already in the call send them an offer
  async function gOnJoin(p) {
    if (!gcall || p.callId !== gcall.id || !gcall.joined || gcall.peers[p.from]) return;
    if (Object.keys(gcall.peers).length + 1 >= GCALL_MAX) return;
    var pc = gMakePC(p.from, p.fromName);
    var offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    gSend(p.from, { t: 'gsdp', callId: gcall.id, from: me.id, sdp: pc.localDescription });
  }

  async function gOnSdp(p) {
    if (!gcall || p.callId !== gcall.id) return;
    if (!gcall.peers[p.from]) {
      if (p.sdp.type !== 'offer') return;
      gMakePC(p.from, '');
    }
    var peer = gcall.peers[p.from];
    await peer.pc.setRemoteDescription(p.sdp);
    peer.pendingIce.forEach(function (c) { peer.pc.addIceCandidate(c).catch(function () {}); });
    peer.pendingIce = [];
    if (p.sdp.type === 'offer') {
      var ans = await peer.pc.createAnswer();
      await peer.pc.setLocalDescription(ans);
      gSend(p.from, { t: 'gsdp', callId: gcall.id, from: me.id, sdp: peer.pc.localDescription });
    }
  }

  function gOnIce(p) {
    if (!gcall || p.callId !== gcall.id || !gcall.peers[p.from]) return;
    var peer = gcall.peers[p.from];
    if (peer.pc.remoteDescription) peer.pc.addIceCandidate(p.candidate).catch(function () {});
    else peer.pendingIce.push(p.candidate);
  }

  function handleGroupSignal(p) {
    if (p.t === 'ginvite') {
      if (gcall || rtcId || rtcInbound || gInbound) {
        gSend(p.from, { t: 'decline', callId: p.callId, busy: true }).catch(function () {});
        return;
      }
      gInbound = p;
      showGroupIncoming(p);
    } else if (p.t === 'gjoin') { gOnJoin(p); }
    else if (p.t === 'gsdp') { gOnSdp(p); }
    else if (p.t === 'gice') { gOnIce(p); }
    else if (p.t === 'gbye') { gDropPeer(p.from); }
  }

  // Leave the group call (the call goes on for the others)
  function gLeave() {
    if (!gcall) return;
    var secs = callSeconds;
    var wasInitiator = gcall.initiator;
    var groupId = gcall.groupId;
    var kind = gcall.kind;
    Object.keys(gcall.peers).forEach(function (uid) { gSend(uid, { t: 'gbye', callId: gcall.id, from: me.id }).catch(function () {}); });
    gCleanup();
    if (wasInitiator && secs > 0) {
      var c = chats.find(function (x) { return x.id === groupId; });
      DB.sendMessage(groupId, {
        id: uid('m'), sender: 'me', type: 'text',
        text: 'Group ' + (kind === 'video' ? 'video' : 'voice') + ' call · ' + formatDuration(secs),
        time: nowTime(), status: 'sending', replyTo: null
      }).then(function (saved) {
        if (saved && c && currentChatId === groupId) { renderMessages(c); scrollToBottom(); }
        renderChats();
      });
    }
  }

  function gCleanup() {
    clearTimeout(gRing);
    gRing = null;
    if (gcall) {
      Object.keys(gcall.peers).forEach(function (uid) { try { gcall.peers[uid].pc.close(); } catch (e) {} });
      gcall = null;
    }
    document.querySelectorAll('audio[id^="gaudio-"]').forEach(function (a) { a.remove(); });
    var grid = document.getElementById('gcallGrid');
    if (grid) grid.remove();
    cleanupRtc();
  }

  // Ends the call on both sides and logs the duration in the chat
  window.endCall = function () {
    if (gcall) { gLeave(); return; }
    var secs = callSeconds;
    var peer = rtcPeer;
    var kind = rtcKind;
    if (rtcId && peer) rtcSend(peer, { t: 'end', callId: rtcId }).catch(function () {});
    cleanupRtc();
    var c = chats.find(function (x) { return x.id === peer; });
    if (secs > 0 && c && c.type === 'single') {
      DB.sendMessage(peer, {
        id: uid('m'), sender: 'me', type: 'text',
        text: (kind === 'video' ? 'Video' : 'Voice') + ' call · ' + formatDuration(secs),
        time: nowTime(), status: 'sending', replyTo: null
      }).then(function (saved) {
        if (saved && currentChatId === peer) { renderMessages(c); scrollToBottom(); }
        renderChats();
      });
    }
  };

  /* ---------- chat backup to Google Drive (inside the messenger) ---------- */
  var backupUi = null;   // progress popup elements

  function showBackupProgress(title) {
    var old = document.getElementById('backupProgressOv');
    if (old) old.remove();
    var ov = document.createElement('div');
    ov.id = 'backupProgressOv';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px;';
    var box = gEl('div', 'background:#1f1f2b;color:#fff;border-radius:16px;width:100%;max-width:380px;padding:20px;box-shadow:0 10px 30px rgba(0,0,0,0.4);');
    var h = gEl('div', 'font-weight:700;font-size:1.05rem;margin-bottom:14px;', title || 'Backing up your chats');
    var track = gEl('div', 'height:10px;background:rgba(255,255,255,0.12);border-radius:999px;overflow:hidden;');
    var bar = gEl('div', 'height:100%;width:0%;background:#00a884;transition:width 0.3s ease;');
    track.appendChild(bar);
    var row = gEl('div', 'display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:10px;font-size:0.9rem;');
    var txt = gEl('span', 'color:#8696a0;min-width:0;', 'Starting...');
    var pct = gEl('span', 'font-weight:600;flex-shrink:0;', '0%');
    row.appendChild(txt);
    row.appendChild(pct);
    var doneArea = gEl('div', 'margin-top:14px;');
    box.appendChild(h);
    box.appendChild(track);
    box.appendChild(row);
    box.appendChild(doneArea);
    ov.appendChild(box);
    document.body.appendChild(ov);
    backupUi = { ov: ov, h: h, bar: bar, txt: txt, pct: pct, doneArea: doneArea };
  }

  function updateBackupProgress(p, t) {
    if (!backupUi) return;
    backupUi.bar.style.width = p + '%';
    backupUi.pct.textContent = p + '%';
    backupUi.txt.textContent = t;
  }

  function closeBackupProgress() {
    if (backupUi) backupUi.ov.remove();
    backupUi = null;
  }

  function finishBackupProgress(r) {
    if (!backupUi) return;
    updateBackupProgress(100, 'Completed');
    backupUi.h.textContent = 'Backup complete';
    backupUi.doneArea.appendChild(gEl('div', 'color:#e9edef;font-size:0.9rem;white-space:pre-line;', r.summary));
    var ok = sheetButton('Close', true);
    ok.addEventListener('click', closeBackupProgress);
    backupUi.doneArea.appendChild(sheetRow([ok]));
  }

  function failBackupProgress(e) {
    if (!backupUi) return;
    backupUi.h.textContent = 'Backup failed';
    backupUi.bar.style.background = '#ef5350';
    backupUi.txt.textContent = (e && e.message) || 'Something went wrong';
    var ok = sheetButton('Close', false);
    ok.addEventListener('click', closeBackupProgress);
    backupUi.doneArea.appendChild(sheetRow([ok]));
  }

  // Runs a backup and shows progress, then a completion popup and a notification
  async function runBackupFlow(withMedia, title) {
    showBackupProgress(title);
    try {
      var r = await window.GymingleBackup.run(!!withMedia, updateBackupProgress);
      finishBackupProgress(r);
      toast('Chat backup complete');
      if (window.Notification && Notification.permission === 'granted') {
        new Notification('Gymingle', { body: 'Chat backup complete (' + r.messages + ' messages)' });
      }
    } catch (e) {
      console.error(e);
      failBackupProgress(e);
    }
  }

  // On open: if an automatic backup is due, start it (if connected) or show a one-tap banner
  function checkScheduledBackup() {
    if (!window.GymingleBackup) return;
    var sc = window.GymingleBackup.schedule.get();
    if (!window.GymingleBackup.schedule.isDue(sc)) return;
    if (window.GymingleBackup.isConnected()) { runBackupFlow(sc.withMedia, 'Automatic backup'); return; }

    var bar = gEl('div', 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:9000;background:#1f1f2b;color:#e9edef;border:1px solid #2a3942;border-radius:12px;padding:10px 14px;display:flex;align-items:center;gap:12px;box-shadow:0 8px 24px rgba(0,0,0,0.4);font-size:0.9rem;max-width:92vw;');
    bar.id = 'backupDueBar';
    bar.appendChild(gEl('span', '', 'Your automatic chat backup is due.'));
    var go = sheetButton('Back up now', true);
    go.style.padding = '8px 12px';
    go.addEventListener('click', function () {
      bar.remove();
      window.GymingleBackup.connect()
        .then(function () { runBackupFlow(sc.withMedia, 'Automatic backup'); })
        .catch(function (e) { toast(e.message || 'Could not connect to Google Drive', 'error'); });
    });
    var later = gEl('button', 'background:none;border:none;color:#8696a0;cursor:pointer;font-family:inherit;padding:6px;', 'Later');
    later.addEventListener('click', function () { bar.remove(); });
    bar.appendChild(go);
    bar.appendChild(later);
    document.body.appendChild(bar);
  }

  window.openBackupSheet = function () {
    if (!window.GymingleBackup) { toast('Backup is not loaded. Refresh the page.', 'error'); return; }
    var B = window.GymingleBackup;
    openSheet('backupSheet', function (box, close) {
      box.appendChild(sheetTitle('Chat backup'));
      box.appendChild(gEl('div', 'color:#8696a0;font-size:0.85rem;margin-bottom:12px;',
        'Your chats are saved to your Google Drive folder "Gymingle Backups".'));
      var status = gEl('div', 'color:#8696a0;font-size:0.85rem;margin-bottom:10px;',
        B.isConnected() ? 'Connected to Google Drive' : 'Not connected to Google Drive');
      box.appendChild(status);
      var connectBtn = sheetButton('Connect Google Drive', false);
      box.appendChild(connectBtn);

      function radio(name, value, title, sub, checked) {
        var lab = gEl('label', 'display:flex;gap:12px;align-items:flex-start;padding:10px;border:1px solid #2a3942;border-radius:10px;margin-top:8px;cursor:pointer;');
        var r = gEl('input', 'margin-top:3px;accent-color:#00a884;');
        r.type = 'radio';
        r.name = name;
        r.value = value;
        r.checked = !!checked;
        var t = gEl('div', 'font-size:0.92rem;');
        t.appendChild(gEl('b', '', title));
        if (sub) t.appendChild(gEl('div', 'color:#8696a0;font-size:0.8rem;margin-top:2px;', sub));
        lab.appendChild(r);
        lab.appendChild(t);
        return lab;
      }
      function sectionLabel(t) {
        return gEl('div', 'padding:16px 0 2px;color:#8696a0;font-size:0.75rem;text-transform:uppercase;letter-spacing:0.04em;', t);
      }

      var scopeName = 'msgBackupScope' + Date.now();
      function currentScopeMedia() {
        var el = box.querySelector('input[name="' + scopeName + '"]:checked');
        return !!el && el.value === 'media';
      }

      box.appendChild(sectionLabel('What to include'));
      box.appendChild(radio(scopeName, 'text', 'Text only', 'All messages, group details and members. Small and fast.', true));
      box.appendChild(radio(scopeName, 'media', 'Text + photos, videos and files', 'Also saves every photo, video, voice message and file. Can be large.', false));

      box.appendChild(sectionLabel('Automatic backup'));
      var sc = B.schedule.get();
      var schedName = 'msgSchedule' + Date.now();
      [['off', 'Off', ''], ['daily', 'Every 24 hours', ''], ['d15', 'Every 15 days', ''], ['d30', 'Every 30 days', '']].forEach(function (o) {
        var lab = radio(schedName, o[0], o[1], o[2], sc.freq === o[0]);
        lab.querySelector('input').addEventListener('change', function () {
          var cur = B.schedule.get();
          cur.freq = o[0];
          cur.withMedia = currentScopeMedia();
          B.schedule.set(cur);
          if (o[0] !== 'off' && window.Notification && Notification.permission === 'default') {
            Notification.requestPermission();
          }
          toast(o[0] === 'off' ? 'Automatic backup is off' : 'Automatic backup: ' + o[1]);
        });
        box.appendChild(lab);
      });
      box.appendChild(gEl('div', 'color:#8696a0;font-size:0.8rem;margin-top:8px;',
        'Runs when you open the messenger after the time is up. Google asks you to tap once to start.'));
      box.appendChild(gEl('div', 'color:#8696a0;font-size:0.8rem;margin-top:4px;',
        'Last backup: ' + (sc.lastRun ? new Date(sc.lastRun).toLocaleString() : 'never')));

      var startBtn = sheetButton('Start backup now', true);
      startBtn.style.marginTop = '16px';
      box.appendChild(startBtn);

      connectBtn.addEventListener('click', function () {
        status.textContent = 'Connecting...';
        B.connect().then(function () {
          status.textContent = 'Connected to Google Drive';
        }).catch(function (e) { status.textContent = e.message || String(e); });
      });
      startBtn.addEventListener('click', function () {
        var media = currentScopeMedia();
        close();
        (B.isConnected() ? Promise.resolve() : B.connect())
          .then(function () { return runBackupFlow(media, 'Backing up your chats'); })
          .catch(function (e) { toast(e.message || 'Could not connect to Google Drive', 'error'); });
      });
    });
  };

  // Backup option in the Conversation Info panel (visible even when the chat list is hidden)
  (function addBackupOption() {
    var report = Array.from(document.querySelectorAll('button, div, li, a')).find(function (el) {
      return el.children.length <= 2 && el.textContent.trim() === 'Report';
    });
    if (!report || document.getElementById('convBackupOpt')) return;
    var opt = report.cloneNode(false);
    opt.id = 'convBackupOpt';
    opt.style.color = '';
    opt.innerHTML = '<i class="fas fa-cloud-arrow-up"></i> <span>Backup chats</span>';
    opt.addEventListener('click', function () { window.openBackupSheet(); });
    report.parentElement.insertBefore(opt, report);
  })();

  // Backup button above the chat search box
  (function addBackupButton() {
    var input = document.querySelector('input[placeholder="Search messages..."]');
    if (!input || document.getElementById('chatBackupBtn')) return;
    var anchor = input.parentElement;
    var row = gEl('div', 'display:flex;justify-content:flex-end;margin:0 0 6px;');
    var b = gEl('button', 'background:none;border:none;color:#8696a0;font-size:0.82rem;cursor:pointer;padding:4px 6px;display:flex;align-items:center;gap:6px;font-family:inherit;');
    b.id = 'chatBackupBtn';
    b.title = 'Back up all chats to Google Drive';
    b.innerHTML = '<i class="fas fa-cloud-arrow-up"></i> Backup';
    b.addEventListener('click', function () { window.openBackupSheet(); });
    row.appendChild(b);
    anchor.parentElement.insertBefore(row, anchor);
  })();

  /* ---------- mobile keyboard: while the message box is focused, hide the bottom menu
     and bring the box into view once (no forced scrolling, so the list does not jump) ---------- */
  (function keyboardFocus() {
    if (!chatInput) return;
    var st = document.createElement('style');
    st.textContent = '@media (max-width: 768px){ body.kb-open .bottom-nav, body.kb-open .mobile-bottom-nav, body.kb-open nav.bottom-nav { display: none !important; } }';
    document.head.appendChild(st);
    var hideTimer = null;
    // Send button: taking the pointer down must not move focus away from the box (keeps the keyboard open)
    document.addEventListener('pointerdown', function (e) {
      var t = e.target;
      if (t && t.closest && t.closest('#sendBtn') && document.activeElement === chatInput) {
        e.preventDefault();
      }
    }, true);
    document.addEventListener('mousedown', function (e) {
      var t = e.target;
      if (t && t.closest && t.closest('#sendBtn') && document.activeElement === chatInput) {
        e.preventDefault();
      }
    }, true);
    // Tapping a button in the message bar (Send, etc.) must not take focus away from the box,
    // otherwise the keyboard closes. The click still works.
    var composer = chatInput.closest('form, .composer, .chat-input-row, .input-bar, .chat-input') || chatInput.parentElement;
    if (composer) {
      composer.addEventListener('pointerdown', function (e) {
        if (e.target.closest && e.target.closest('button') && document.activeElement === chatInput) {
          e.preventDefault();
        }
      });
      composer.addEventListener('mousedown', function (e) {
        if (e.target.closest && e.target.closest('button') && document.activeElement === chatInput) {
          e.preventDefault();
        }
      });
    }
    chatInput.addEventListener('focus', function () {
      clearTimeout(hideTimer);
      document.body.classList.add('kb-open');
      setTimeout(function () {
        try { chatInput.scrollIntoView({ block: 'end', behavior: 'auto' }); } catch (e) { /* ignore */ }
      }, 350);
    });
    chatInput.addEventListener('blur', function () {
      hideTimer = setTimeout(function () { document.body.classList.remove('kb-open'); }, 250);
    });
  })();

  /* ---------- start ---------- */
  init().then(function () {
    whenReady(function () {
      startInbox();
      checkPendingCall();
      checkScheduledBackup();
      renderActiveUsers();
      renderChats();
      var want = new URLSearchParams(window.location.search).get('user');
      if (want) window.openChatByUserId(want);
    });
  }).catch(function (e) {
    console.error('Messages load failed:', e);
    whenReady(function () { toast('Could not load your chats. Please refresh.', 'error'); });
  });
})();