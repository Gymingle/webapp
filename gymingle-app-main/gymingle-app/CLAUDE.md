# CLAUDE.md - Gymingle Project Memory

Read this file at the start of every session. It describes what has been built, what is pending, how the repo is laid out, and how to work with the user.

---

## 1. Project overview

**Gymingle** is a fitness social web app (Instagram-style). Users sign up, build a profile, post fitness content (image or video), like and comment, follow other users, find training partners in Mingle, get notifications in Tingles, and message each other: one-to-one and group chats, with text, media, stickers, polls, events, voice and video calls, and Google Drive chat backup.

- Frontend: static HTML, CSS and vanilla JavaScript (no framework, no build step)
- Backend: Supabase (Auth, Postgres, Realtime, Storage, Row Level Security)
- Auth: email/password and Google sign-in (Supabase). Google Drive backup uses a separate Google sign-in (Google Identity Services)
- Icons: Font Awesome 6.4.0 (CDN)
- Fonts: Inter and Montserrat (Google Fonts); Google Noto Color Emoji for emoji in chat
- Emoji artwork (picker, stickers): Google Noto images from jsDelivr (emoji-datasource-google)
- Calls: WebRTC (STUN: Google public servers). No TURN server yet.
- Local dev: VS Code + Live Server, open `http://127.0.0.1:5500/gymingle-app/`
- Theme: light and dark, saved in `localStorage` under key `gymingle_theme`
- Supabase: only the publishable (anon) key is in the frontend (`js/config.js`). Never put the service role key in frontend code.
- Google OAuth: the Web client ID is in `js/backup-sync.js` (it is public, not a secret). The client secret must never be pasted anywhere in the project or chat.

### Repo and folders (IMPORTANT)
- Git repo root: `D:\gymingle-final\we-main`
- GitHub remote: `https://github.com/msohaib9700/gymingle-app.git` (private), branch `main`
- The app lives in `gymingle-app/` inside the repo root. The root `README.md` (GitHub front page) is kept in sync with `gymingle-app/README.md`.
- Do NOT use `D:\gymingle-final\we-main_fixed` or `D:\we-main-backup`. They are old copies, not connected to GitHub.
- Do NOT create a nested `gymingle-app/gymingle-app/` folder.
- Windows CRLF/LF warnings in Git are harmless.
- Latest pushed commit (at the time of this file): `79e7c6a Update CLAUDE.md: backup tests done`.

The user works **step by step**. Each step is completed and tested before moving to the next.

### Accounts
- Main Gmail (keep, do not delete): `m.sohaib9700@gmail.com`
- Supabase Auth test users (to be removed when the project is cleaned): `darkcode550@gmai.com`, `darkcode550@gmail.com`, `m.sohaibarif9700@gmail.com`
- Main account user id: `e23994e8-efdc-49ea-96bd-723054a4551b`

### Pending decision: clean start
The user is considering either:
- (a) deleting test users and test data from the current Supabase project, or
- (b) creating a new Supabase project and a new GitHub repo (`gymingle-web-app`, private) under the main Gmail, then re-running migrations 000 to 021, updating `js/config.js`, and setting Google sign-in and Supabase Auth redirect URLs again.

Before any deletion: back up the local folder (zip). Do not delete the main Gmail user. Ask the user which option they choose before running any delete SQL.

---

## 2. Project structure

```
README.md                          Root README (GitHub front page), same content as gymingle-app/README.md
gymingle-app/
├── CLAUDE.md                      This file
├── README.md                      Project README (features, setup, testing, limits, roadmap)
├── index.html / login.html / forgot-password.html / reset-password.html
├── dashboard.html                 Home feed (real data)
├── search.html                    User search (typing search, tabs, real results)
├── mingle.html                    Mingle cards (PROFILE_DATA filled by mingle-sync.js)
├── messages.html                  Messenger UI (chat list, Backup button, chat view, Conversation Info, group info, call overlay, emoji panel, backup popups)
├── backup.html                    Standalone backup page (same backup code as the messenger)
├── profile.html                   Own profile (+ profile.html?id=<userId>); post modal with Edit/Delete buttons (Delete calls window.deletePost from profile-sync.js)
├── create.html                    Create post
├── notifications.html             Tingles (real notifications)
├── saved.html                     Saved posts (real saved_posts data, own avatar in bottom nav, real Tingles count)
├── settings.html                  Settings (edit profile; save handled by profile-sync.js)
├── admin.html                     Admin placeholder (read-only counts, not a full admin)
├── service-worker.js              Exists, NOT registered by any page
├── css/                           style.css, components.css, responsive.css, auth CSS
├── images/                        Gylogo.png, gymlogo black.png
├── js/
│   ├── config.js                  GymingleConfig: loads Supabase, getClient(), initSupabase()
│   ├── auth.js / auth-guard.js    Login helpers; auth-guard redirects and handles logout (handleLogout)
│   ├── dashboard-sync.js          Feed, likes, comments, follow menu, sidebar stats
│   ├── create-sync.js             Create post, media upload to 'posts' bucket
│   ├── profile-sync.js            Own/other profile, settings save, avatar upload, post grid (image + video), post modal open, owner-only post delete (DB row first, then Storage files)
│   ├── search-sync.js             Search users/hashtags/locations, typing search, tabs, recent searches
│   ├── saved-sync.js              Saved tab helpers (profile/dashboard)
│   ├── mingle-sync.js             Real profiles, like/skip, match popup, filters
│   ├── forgot-password.js         Reset link request
│   ├── attach-menu.js             Attachment popup: Document, Photos & videos, Camera, Audio, Contact, Poll, Event, New sticker
│   ├── camera-capture.js          Camera photo overlay, preview, send to chat
│   ├── voice-record.js            Voice messages (recording bar, bubble with waveform)
│   ├── notifications-sync.js      Tingles: load, mark read, follow back, realtime, click opens chat/profile
│   ├── unread-badge.js            Tingles badge with real unread count (sidebar .nav-badge and top bar .notif-badge)
│   ├── messages-sync.js           Everything in chat (see section 4): messages, attachments, groups, calls, emoji, contacts, backup UI
│   ├── backup-sync.js             Google Drive backup: connect, run (progress), schedule, backup.html wiring
│   └── (older stubs, not used: feed.js, messages.js, profile.js, notifications.js,
│        discovery.js, recommendations.js, scoring.js, similarity.js, user-vector.js, ui-helpers.js, utils.js)
└── supabase/migrations/
    ├── 000_base_tables.sql           Creates core tables ONLY if missing (safe on live DB)
    ├── 001_profiles.sql              profiles table and base RLS
    ├── 002_rls_existing_tables.sql   RLS for posts, comments, likes, follows, etc.
    ├── 003_mingle.sql                mingle_swipes table
    ├── 004_messages_realtime.sql     realtime for messages, delete rule, indexes
    ├── 005_replies_reactions.sql     reply_to_id, message_reactions table
    ├── 006_message_pins.sql          message_pins table
    ├── 007_edit_message.sql          edited_at, sender can update content
    ├── 008_edit_once.sql             edit allowed only when edited_at is null
    ├── 009_chat_images.sql           attachment columns, chat-attachments bucket
    ├── 010_chat_media.sql            attachment name/size/duration, 50 MB limit
    ├── 011_delete_for_everyone.sql   deleted_at, sender soft delete within 15 minutes
    ├── 012_message_hidden.sql        message_hidden table (delete for me, clear chat for me)
    ├── 013_profile_fields.sql        dob, hashtags, is_private, teach, learn, links; interests text[]
    ├── 014_storage_avatars_posts.sql 'avatars' and 'posts' buckets + owner-folder policies
    ├── 015_notifications.sql         notifications table, RLS, triggers (like, comment, follow, message, match)
    ├── 016_private_chat_attachments.sql  chat-attachments PRIVATE; read only for sender/receiver
    ├── 017_notifications_fixes.sql   notifications columns; attachment previews (Photo, Video, ...)
    ├── 018_poll_votes.sql            poll_votes table (one vote per person per poll message)
    ├── 019_groups.sql                groups, group_members, group messages (group_id), group notifications, group RLS
    ├── 020_group_admins.sql          group admins (role), description, photo, only-admins settings, admin RLS
    └── 021_group_phase1.sql          starred_messages (per user), group_events (group change history)
```

Script load order in `messages.html`: `config.js`, `auth-guard.js`, `unread-badge.js`, Google sign-in (`accounts.google.com/gsi/client`), `backup-sync.js`, `messages-sync.js`, `voice-record.js`, `camera-capture.js`, `attach-menu.js`.
Script load order in `backup.html`: Google sign-in, `config.js`, `auth-guard.js`, `backup-sync.js`.
Script load order in `saved.html`: inline script, then `config.js`, `auth-guard.js`, `unread-badge.js`.
Script load order in `notifications.html`: `config.js`, `auth-guard.js`, `unread-badge.js`, `notifications-sync.js`.
Script load order in `mingle.html`: `config.js`, `auth-guard.js`, `unread-badge.js`, `mingle-sync.js`.
Script load order in `dashboard.html`: `config.js`, `auth-guard.js`, `unread-badge.js`, `dashboard-sync.js`, `saved-sync.js`.
Script load order in `profile.html`: `config.js`, `auth-guard.js`, `unread-badge.js`, `profile-sync.js`, `saved-sync.js`.

---

## 3. Supabase database

Tables in use:
- `profiles`: id, full_name, username, avatar_url, bio, dob, age, gender, city, country, location, latitude, longitude, fitness_goal, interests (text[]), hashtags (text[]), teach (text[]), learn (text[]), links (jsonb), is_private, role, last_active_at, created_at
- `follows`: follower_id, following_id, created_at
- `posts`: id, user_id, content, image_url, media, location, link, comments_off, hide_likes, created_at. `image_url` holds the public URL of the file (image or video). `media` may hold extra media (string, array, or object with url); profile-sync reads both and detects video by type or file extension (mp4, webm, mov, ogg, m4v).
- `likes`, `comments` (profile-sync counts them by `post_id`; confirm this column name in the live schema), `saved_posts`, `mingle_swipes`
- `messages`: id, sender_id, receiver_id (NULL for group messages), group_id (set for group messages), content, is_read, created_at, reply_to_id, edited_at, deleted_at, attachment_url (storage PATH for new messages; old rows may hold a full public URL; for sticker/event/poll/contact it holds a short marker or the user id), attachment_type ('image', 'video', 'file', 'voice', 'audio', 'sticker', 'event', 'poll', 'contact', 'text'), attachment_name, attachment_size, attachment_duration
- `message_reactions`, `message_pins`, `message_hidden` (see migrations 005, 006, 012)
- `poll_votes`: message_id, user_id, option_index
- `starred_messages`: user_id, message_id (private to each user)
- `groups`: id, name, description, avatar_url, created_by, only_admins_send, only_admins_edit, created_at
- `group_members`: group_id, user_id, role ('admin' or 'member'), joined_at
- `group_events`: group_id, actor_id, text, created_at (group change history)
- `notifications`: id, user_id (receiver), actor_id, type ('like', 'comment', 'follow', 'message', 'match'), post_id, body, is_read, created_at

Storage buckets:
- `avatars` (public): profile photos and group photos, path `<user_id>/...`
- `posts` (public): post media (images and videos), path `<user_id>/...`. Post delete removes files from here by parsing the path from the public URL (`/storage/v1/object/public/posts/<path>`).
- `chat-attachments` (PRIVATE since 016): path `<sender_id>/...`. Read only by the sender and receiver (or group members for group messages), through signed URLs created by the app (batch, one request per chat; backup uses 600 s links).

Helper functions (security definer): `is_group_member(gid)`, `is_group_admin(gid)`, `can_send_group(gid)`, `notify_on_message()` (group-aware).

Rules:
- All tables use Row Level Security.
- Notifications are created ONLY by database triggers. The browser can read its own, mark `is_read`, and delete them.
- Group admins: rename, change photo and description, change the two "only admins" settings, add members, remove members, make admin, dismiss admin (not the creator). Members can leave. Only members can read group messages. Admin-only sending is enforced in the database.
- Users can edit their own text once. They can delete for everyone only their own messages, within 15 minutes. "Delete for me" and "Clear chat" insert into `message_hidden`.
- Post delete needs: a DELETE policy on `posts` for the owner (`user_id = auth.uid()`), and a DELETE policy on `storage.objects` for the `posts` bucket for the owner's folder. Both are NOT yet confirmed. Check with `select policyname, cmd from pg_policies where tablename in ('posts', 'likes', 'comments');`.
- Post delete relies on `likes` and `comments` being removed by cascade or allowed by policy. Not yet confirmed.
- SQL is saved in `supabase/migrations/` and run manually in Supabase **SQL Editor**. Saving the file does NOT update the database.
- Run order on a new project: 000, then 001 to 021 in order. On the live project: 000 and 013 to 021 have been run.
- The backup feature does NOT need new SQL (it only reads existing tables and buckets).
- The schema verification query (checks tables, columns, functions, buckets) was given to the user. Result NOT yet received.

---

## 4. Progress

### Done
- Supabase setup, config, client; email and Google login; auth guard; logout
- Forgot password: reset link request fixed. Works in Chrome; Edge needed Tracking Prevention set to Basic and the newest link.
- Profile and settings save (interests saved as an array); avatar upload
- Create post (image and video), home feed, likes, comments, follow and unfollow, other users' profile
- Profile posts grid: images and videos (video shows a play icon). Tap a post to open the modal. Owner sees Edit and Delete; other users do not. Delete: confirmation, DB row first, then Storage files, then grid and count update. Code written; NOT yet tested by the user.
- Mingle: real profiles, like/skip in `mingle_swipes`, match popup, filters
- Search: real users, hashtags, locations; typing search; tabs; recent searches
- Saved page: real `saved_posts`, own avatar in bottom nav, real Tingles count in top bar
- Tingles (notifications): real data, previews, read on click, follow back, realtime, sidebar badge with real unread count. Click opens chat or profile.
- Dashboard More menu fixed
- `saved.html`: `/* global GymingleConfig, handleLogout */` added to the inline script (removes the VS Code "undefined" warning).

**Messages (one-to-one):**
- Text send, chat list, realtime, seen ticks, unread count, online / last seen
- Reply, reactions, copy, edit once, forward (all types), pin (24h / 7d / 30d), delete for everyone (15 min) and delete for me
- Photo, camera, video (inline player, thumbnail), documents, voice messages, audio files
- Attachments are private: stored as path, shown through signed URLs (one batch request per chat)
- Text chats render at once; chats with attachments wait for signed URLs (no raw storage path is requested)
- Chat opens at the latest message; list is hidden until positioned at the bottom. Scrolling is instant (no smooth scroll). Date chip is not sticky.
- Stickers: emoji stickers as Google Noto images (no bubble for stickers and for 1-3 emoji messages)
- Emoji picker: WhatsApp-style layout (search, Emoji/GIF/Sticker switch, section headers, category bar, Recents), Google Noto artwork. Chat text emoji use Noto Color Emoji (fallback font; icons are excluded from the font rule)
- Contact sharing, Poll (votes in `poll_votes`), Event (card)
- Member tap menu: Message (everyone); Make admin / Dismiss admin / Remove (admins only; creator protected)
- Pinned bar: latest message is kept visible when it shows

**Groups:**
- Create group (name, choose members from chats and follows); creator is admin
- Group chat list entry with 👥 icon, or group photo when set
- Group messages: sender name shown; realtime for members; notifications to members except sender
- Group info screen (full screen, mobile style): photo (tap to view full size; camera button to change, with crop and zoom), name and description (pencil icon), members list with "Admin" tag, Add member, Search, Settings tab
- Settings: Send messages (All members / Only admins), Edit group info (All members / Only admins) — enforced in DB
- Chat section in Settings: Media, links and docs; Starred messages; Chat theme (6 colors, local); Member changes (history); Export chat (text file); Clear chat (for me only); Exit group

**Calls:**
- 1-1 voice and video calls: WebRTC, signalling through Supabase Realtime broadcast (channels `calls:<userId>`). Invite, accept, decline, busy, 45 s no-answer, end, duration logged in chat.
- If camera is busy, the call continues with voice. Dropped connections retry once (caller side).
- Group voice and video calls: up to 4 people (you + 3). Mesh: each pair connects directly. Pick members, invite, join anytime, leave without ending the call for others, video grid with names, duration logged by the starter.

**Google Drive backup (inside the messenger and on backup.html):**
- Backup button in the chat list (search box row) and "Backup chats" in the Conversation Info options (visible even in narrow windows).
- Connect Google Drive (Google sign-in, scope `drive.file`: the app sees only the files it creates).
- Choose: Text only, or Text + photos, videos and files (media is copied into a `media` subfolder; files over 50 MB are skipped and counted).
- Backup covers all one-to-one chats and groups (messages, group details, members, names). Saved to `Gymingle Backups/backup-<date>-<type>/chats.json`.
- Progress popup with percentage bar and current step (loading messages, preparing, saving media n of N, uploading). Completion popup with summary, a toast, and a browser notification when permission is granted.
- Automatic schedule (saved on the device in localStorage key `gymingle_backup_schedule`): Off, Every 24 hours, Every 15 days, Every 30 days. Includes the media choice from the sheet.
- Important limit: the browser must be open. When a backup is due, the messenger shows a banner "Back up now" (one click starts it, because Google needs a click for sign-in). Tokens expire after 1 hour.
- Google Cloud project "gymingle": Drive API enabled, OAuth consent screen (Testing, test users added), scope drive.file, OAuth Web client with authorized origin `http://127.0.0.1:5500`.
- Restore from a backup is NOT built yet.

### Tested by the user (working)
- Messages: text and photo send, photo shows in chat, realtime reactions, pinned bar
- Tingles: notifications, unread badge, click opens chat
- Group creation, group avatar, group info layout, member menu
- 1-1 voice call connects (call log shows duration); video call connected, then needed the retry fixes
- Chat list, emoji picker layout
- README on GitHub (root and gymingle-app copies)
- Google Drive backup, fully tested: `Gymingle Backups` folder created, `chats.json` file contents, media subfolder, progress popup, completion popup, browser notification, automatic schedule banner
- Profile page: image posts show in the grid, own profile loads, follow/unfollow path exists in code

### Not verified yet (test before calling done)
- Profile post delete (owner): DB row removed, Storage file removed, grid and count update. Needs the DELETE policies confirmed first.
- Profile video posts: thumbnail with play icon and playback in the modal. If a video stays blank, check the `image_url` and `media` values of that row.
- Profile post modal: likes and comments counts (depends on `post_id` column in `likes` and `comments`)
- Other user's profile: Edit and Delete hidden in the modal; Follow works
- Video call stability after the retry changes; group calls (3 or 4 people)
- Group admin actions across accounts (make admin, dismiss, remove) and admin-only sending
- Group photo crop and upload; picture viewer
- Starred messages, media list, chat theme, export, clear chat, member change history
- Polls (vote from second account), events, stickers from the picker
- Mingle like/skip and match notification
- Notifications `type` check constraint on the live table
- Password reset redirect URLs in Supabase Auth settings
- Schema verification query result (tables, columns, functions, buckets)

### Known small issues (not blocking)
- `saved.html` CSS warning: "Also define the standard property 'line-clamp'" at about Ln 438. Only a VS Code compatibility hint; can add `line-clamp: 2;` after `-webkit-line-clamp`.

### Next planned steps
1. **Decide clean start:** option (a) delete test users and data, or (b) new Supabase project and new GitHub repo. Backup first.
2. **Test profile post delete and video grid** (after confirming DELETE policies).
3. **Restore from backup:** choose a backup folder in Drive and load its `chats.json` back (messages page or backup.html).
4. **Fully automatic backup (server side):** Supabase Edge Function with a Google refresh token (needs a client secret stored only as a Supabase secret, never in frontend code), scheduled with pg_cron. Until then, backups run when the messenger is opened and the user taps once.
5. Group video/voice call tests (3 or 4 people) and remaining "Not verified" items above.
6. Mute chat notifications (client side, per chat).
7. TURN server for calls on strict networks (paid service or self-hosted).
8. Call and group call security (private channels with auth; currently anyone who knows a user id can ring them, but the call connects only after the person accepts).
9. Group call reconnect like 1-1 calls; realtime updates for member removal and group name/photo changes (currently after reload).
10. Group events and member changes: realtime (currently loaded when the info screen opens).
11. Reactions and polls inside groups (reactions are 1-1 only for now).
12. Admin page: real admin only, with server-side checks.
13. Remove unused stub JS files; register the service worker if needed.
14. Run the two-account end-to-end checklist before public release.

---

## 5. Known issues and notes

- `messages.html` has many UI functions in one inline `<script>`. `messages-sync.js` overrides some of them (`window.renderMessages`, `window.openChat`, `window.openGroupInfo`, `window.toggleConvInfoPanel`, `window.startCall`, `window.endCall`, `window.toggleEmojiPicker`, `window.insertEmoji`, `window.openGroupModal`, `window.openContactProfile`, `window.shareContactPicker`, `window.forwardMessage`, `window.pinMessage`, `window.editMessage`, `window.copyMessage`). The render chain is: pin wrapper -> signing/poll wrapper -> voice-record wrapper -> inline renderMessages. If a feature behaves like an old version, check for an older definition or a wrong script load order.
- Inline `renderMessages` always scrolls to the bottom at the end. Use `keepLatestVisible` (messages-sync) and `stickToBottom` (messages.html) for the chat position.
- `messages.html` CSS: the chat font rule excludes icons (`*:not(i)`). Without this, Font Awesome icons show as empty boxes.
- Group info, call and backup overlays are created by JS (`openSheet`, `openGroupInfo`, `showBackupProgress`) and by the inline call overlay (`#callOverlay`).
- Replacing a whole JS file can leave stray lines. Check the end of the file (`})();`) and run `node --check` before delivery.
- Message history loads the latest 1000 rows only in the chat. Export and Media use the messages already loaded. Backup reads all messages (paged).
- Member changes and group info data are loaded when the info screen opens (not realtime).
- Group membership removal: the removed member sees the group until reload.
- Profile post modal: `profile.html` has `#modalImage` and `.modal-btn.delete` / `.modal-btn.edit`. `profile-sync.js` creates a `#modalVideo` element next to the image when a video post is opened. `window.deletePost` is set only on profile pages.
- VS Code "Problems" count on `saved.html`: was a warning about the inline script's use of `GymingleConfig` and `handleLogout`. Silenced with `/* global GymingleConfig, handleLogout */`.
- Browser warnings (Tracking Prevention, lazy image notices) are not app errors.
- Edge: "Ask Edge to help me write" can be turned off in `edge://settings` (Writing assistance). This is a browser setting.
- Emoji artwork, call connections and Google sign-in need the internet.
- Calls on the same PC: two browsers share the camera and mic. Use two devices for real tests.
- Google sign-in for backup works only from an authorized origin (`http://127.0.0.1:5500` for local work). Add the live domain before publishing.
- Pages use `localStorage` for the theme, chat themes and backup schedule. This works on Live Server but not inside claude.ai artifacts.
- Never put the Supabase service role key or the Google client secret in frontend code. Only the anon key and the Google Web client ID (public) are in the browser.
- Git: the user pushes from `D:\gymingle-final\we-main`:
  `git add gymingle-app/...` / `git commit -m "..."` / `git push origin main`.
  If push says "rejected (non-fast-forward)", run `git pull --rebase origin main` first. Do not force push unless the user agrees after seeing `git log`.
  If push says "Repository not found", fix the Windows Git login (Credential Manager, or GitHub sign-in in VS Code with a Personal Access Token with `repo` scope).
- The root `README.md` and `gymingle-app/README.md` must both be committed when the README changes. Git shows `M` next to each file that is not committed yet.
- PowerShell: long multi-line commands pasted into the terminal can break it. Run commands one at a time. Use `git --no-pager` for logs.
- Commit messages in this project are short English lines.
- Live Server: edits show after save + Ctrl + F5. Terminal is only needed for GitHub commits.

---

## 6. Working rules for Claude

- Reply to the user in **Roman Urdu** (Urdu written in Latin letters). Keep explanations short, clear and step by step.
- All code, SQL and file comments must be in English. Only chat replies are in Roman Urdu.
- Give **complete files** or **complete functions** when code changes are needed. Avoid "add this line here" instructions. For large files, give the exact block to replace with its start and end markers. When the user asks for the full file, give the full file, not a block.
- Deliver code as files (present_files). Check syntax with `node --check` and check inline scripts of HTML files before delivery.
- When SQL is needed, give a file under `gymingle-app/supabase/migrations/` with the next number, and tell the user to run it in the Supabase SQL Editor (exact text, no markdown fences). Note the order and what must already be run.
- Before adding a feature that touches existing UI (buttons, modals, posts), check the actual HTML and JS files the user has shared. Do not guess element ids or column names. If a file is missing, ask for it.
- After any code change, tell the user to save and press **Ctrl + F5** in the browser. After each completed step, give the Git commands (`git add`, `git commit -m "..."`, `git push origin main`) with a short commit message.
- When the user asks for terminal commands, give them as one copy-paste line (joined with `;`) unless they ask for separate steps. Include `cd D:\gymingle-final\we-main` at the start.
- Check the Git state before a commit (`git status -s`) and after a push (`git --no-pager log --oneline -1 origin/main`).
- Never tell the user to force push without showing them the log first.
- Ask only one question at a time, and only when really needed.
- Do not show or ask for secret keys (Supabase service role key, Google client secret).
- Test each step before moving on. Ask the user for the console error or a screenshot when something fails.
- When the user shares a screenshot or a video, first identify what works and what does not, then give the fix. For videos, extract frames (ffmpeg) and review them. Audio speech cannot be transcribed here.
- Be honest about limits (for example: browser must be open for scheduled backups; Google tokens expire in 1 hour).
- Before any delete (data, users, posts, files), confirm with the user and remind them to back up first. Never touch the main Gmail account.
- Do not invent features the user did not ask for. Keep the scope of each step small. When a feature is large, split it into phases and ask which phase first.
- When a step is complete, update section 4 (Progress) with the new status.
- Remind the user to keep backups (GitHub commits count) before big changes.
- Do not mention the internal memory system or any memory snapshot to the user.