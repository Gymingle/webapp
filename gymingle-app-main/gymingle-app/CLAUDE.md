# CLAUDE.md - Gymingle Project Memory

Read this file at the start of every session. It describes what is built, what is verified, how the repo is laid out, and how to work with the user.

---

## 1. Project overview

**Gymingle** is a fitness social web app, Instagram-style, with a Tinder-style "Mingle" section for finding training partners.

- Features: sign up and profile, posts (image or video), likes, comments, reposts, saves, follow, private accounts, blocks, stories (24 hours), Tingles (notifications), search, Mingle, messenger (one-to-one and group chats, calls, polls, events, voice, media, backup to Google Drive).
- Frontend: static HTML, CSS and vanilla JavaScript. No framework, no build step.
- Backend: Supabase (Auth, Postgres, Realtime, Storage, Row Level Security).
- Auth: email and password, and Google sign-in (Supabase). Google Drive backup uses a separate Google sign-in (Google Identity Services, scope `drive.file`).
- Icons: Font Awesome 6.4.0 (CDN). Fonts: Inter, Montserrat (Google Fonts). Emoji artwork: Google Noto (jsDelivr).
- Calls: WebRTC with Google public STUN. No TURN server yet.
- Local dev: VS Code + Live Server, `http://127.0.0.1:5500/gymingle-app/`.
- Theme: light and dark, saved in localStorage under `gymingle_theme`.
- Secrets: only the Supabase publishable (anon) key and the public Google Web client ID are in the frontend. Never put the service role key or the Google client secret in code, files or chat.

### Repo, hosting and accounts (IMPORTANT)
- The only web app repo: `Gymingle/webapp` on GitHub, branch `main`. Local folder: `D:\gymingle-final\webapp`. The app code is in `gymingle-app-main\gymingle-app\` inside that folder.
- Website repo: `Gymingle/gymingleo`. Local folder: `D:\gymingle-final\gymingleo`. Deploys to `https://gymingle.com`.
- Old repo `msohaib9700/gymingle-app` and folder `D:\gymingle-final\we-main` are RETIRED. Never commit there.
- Do NOT use `we-main_fixed`, `we-main-backup`, or any folder in Downloads for Git work. Downloads copies are only for reading.
- Netlify: project `gymingle-webapp` serves `https://webapp.gymingle.com` (also `gymingle-webapp.netlify.app`). Base and publish directory: `gymingle-app-main/gymingle-app`. Auto deploy on each push.
- Netlify project `gymingle` serves `https://gymingle.com` from `Gymingle/gymingleo`.
- GitHub login: the project's main Gmail account only. If push returns 403 "Permission denied to <other account>", the wrong GitHub login is saved in Windows. Fix: `cmdkey /delete:git:https://github.com`, then push again and sign in with the project account in the browser.
- Google Cloud project "gymingle": Drive API enabled, OAuth consent in Testing, Web client with authorized origins `http://127.0.0.1:5500` and `https://webapp.gymingle.com`.
- Supabase Auth redirect URLs must include `https://webapp.gymingle.com/**` and `https://gymingle-webapp.netlify.app/**`. Site URL `https://webapp.gymingle.com`.
- Test accounts exist in Supabase. Their details are not stored in this file. Never delete the project owner's account.

### Pending decision: clean start
The user may later choose: (a) delete test users and test data from the current Supabase project, or (b) create a new Supabase project and re-run migrations 000 to 031 there. Before any delete: back up the local folder (zip), confirm with the user, and never delete the owner account. Ask first; do not run delete SQL without a clear yes.

---

## 2. Repo layout

```
gymingle-app-main/gymingle-app/
├── CLAUDE.md                     This file
├── README.md
├── login.html                    Login (email/password, Google). Show/hide password eye. Routes by profile state
├── register.html                 Registration: 1 account, 2 about you, 3 photo with square crop, 4 password (Google users only)
├── forgot-password.html          Sends reset email
├── reset-password.html           New password page (from the email link)
├── dashboard.html                Home feed (mobile: Instagram-style top bar, stories row, bottom menu; laptop: stories + centred feed + right column)
├── search.html                   Search users, hashtags, locations
├── mingle.html                   Mingle cards (swipe left and right, like, skip, filters)
├── messages.html                 Messenger
├── backup.html                   Standalone Google Drive backup page
├── profile.html                  Own profile, and profile.html?id=<userId> for others (Follow, Requested, Message, Block)
├── create.html                   Create post
├── notifications.html            Tingles
├── saved.html                    Saved posts
├── settings.html                 Edit profile, Tag & Grow, Mingle visibility, change password, follow requests, blocked accounts, logout
├── admin.html                    Placeholder (not a real admin page)
├── index.html                    Redirects to login.html
├── service-worker.js             Exists, NOT registered by any page
├── css/                          style.css, components.css, responsive.css, auth CSS, glass.css (glass bars on all app pages)
├── images/                       Gylogo.png, gymlogo black.png
├── js/
│   ├── config.js                 GymingleConfig: loadSupabase, initSupabase, getClient
│   ├── auth-guard.js             Login check, profile_complete gate, loads the shared scripts below on every app page
│   ├── ui-polish.js              Mobile sizing for messenger header, icons and composer (loaded everywhere, rules only where elements exist)
│   ├── msg-badge.js              Unread messages count on every Messages icon (sidebar, top bar, bottom menu)
│   ├── quick-post.js             Create (+) opens Camera / Gallery sheet, caption, Share. Hides bottom menu on Tingles only
│   ├── stories.js                Stories: add photo or video, row with seen rings, full-screen viewer (phone) and centred card with side previews (laptop), pause, sound, views, likes, share to followers, reply to inbox, Viewers list
│   ├── home-mobile.js            Home layout: mobile top bar (+, logo, heart with dot), stories row, bottom menu; laptop centred feed
│   ├── post-actions.js           Home posts: like, comment, repost, share with counts; repost cards (X reposted, reposter avatar badge, comment box); share sheet (followers, copy link, add to story)
│   ├── post-viewer.js            Instagram-style post view (photo left, details right; full screen on phones)
│   ├── side-panel.js             Mobile right-side menu (Settings, Account, Saved, Notifications, Privacy, Logout)
│   ├── live-inbox.js             Live alert card on any page for new notifications and messages
│   ├── call-inbox.js             Incoming call banner on any page (Answer opens messenger, Decline)
│   ├── dashboard-sync.js         Feed data, likes, comments, sidebar stats, post 3-dot menu
│   ├── create-sync.js            Create post, uploads to 'posts' bucket
│   ├── profile-sync.js           Own/other profile, settings save, Tag & Grow, Follow/Request/Block, post grid and modal, post delete
│   ├── settings-extras.js        Settings: Mingle visibility, change password (current password checked), follow requests, blocked accounts
│   ├── search-sync.js            Search
│   ├── saved-sync.js             Saved posts (dashboard bookmark, profile Saved tab, opens post viewer)
│   ├── mingle-sync.js            Mingle profiles, swipe, like/skip, match, filters, Show on Mingle filter
│   ├── notifications-sync.js     Tingles: load, mark all read on open, follow back, realtime
│   ├── unread-badge.js           Tingles badge with real unread count
│   ├── forgot-password.js        Reset link request
│   ├── attach-menu.js            Messenger attachment popup (scrollable)
│   ├── camera-capture.js         Camera photo overlay
│   ├── voice-record.js           Voice messages: recording bar with live waveform, custom player bubble
│   ├── messages-sync.js          All chat logic: messages, attachments, upload progress card, groups, calls, emoji, backup UI, keyboard handling
│   ├── backup-sync.js            Google Drive backup (connect, progress, schedule)
│   └── (unused stubs, not loaded: feed.js, messages.js, profile.js, notifications.js, discovery.js, recommendations.js, scoring.js, similarity.js, user-vector.js, ui-helpers.js, utils.js)
└── supabase/migrations/          000 to 031 (see section 3)
```

Script load notes:
- All app pages load `config.js`, then `auth-guard.js`. `auth-guard.js` loads these on every page: `ui-polish.js`, `msg-badge.js`, `quick-post.js`, `stories.js`, `home-mobile.js`, `post-actions.js`, `live-inbox.js`, `call-inbox.js`, `post-viewer.js`, `side-panel.js`, and `glass.css`. Each of these only acts on the pages it is for.
- `login.html` and `register.html` do NOT load `auth-guard.js` (they are the pages for unfinished accounts). They have inline scripts.
- `messages.html` also loads: Google sign-in script, `backup-sync.js`, `messages-sync.js`, `voice-record.js`, `camera-capture.js`, `attach-menu.js`. Load order matters.
- `dashboard.html` loads `dashboard-sync.js` and `saved-sync.js`. `profile.html` loads `profile-sync.js` and `saved-sync.js`.

---

## 3. Supabase migrations

Run in the Supabase SQL Editor, in order. Saving a file does NOT change the database. Status on the live project: 000 to 031 have been run and verified.

| No. | File | What it does |
|---|---|---|
| 000 | base_tables | Core tables, only if missing |
| 001 | profiles | profiles table and base RLS |
| 002 | rls_existing_tables | RLS for posts, comments, likes, follows |
| 003 | mingle | mingle_swipes |
| 004 | messages_realtime | realtime for messages, indexes, delete rule |
| 005 | replies_reactions | reply_to_id, message_reactions |
| 006 | message_pins | message_pins |
| 007 | edit_message | edited_at, sender can update content |
| 008 | edit_once | edit allowed only once |
| 009 | chat_images | attachment columns, chat-attachments bucket |
| 010 | chat_media | attachment name, size, duration; 50 MB limit |
| 011 | delete_for_everyone | deleted_at, sender delete within 15 minutes |
| 012 | message_hidden | delete for me, clear chat for me |
| 013 | profile_fields | dob, hashtags, is_private, teach, learn, links, interests |
| 014 | storage_avatars_posts | avatars and posts buckets, owner-folder policies |
| 015 | notifications | notifications table, RLS, triggers (like, comment, follow, message, match) |
| 016 | private_chat_attachments | chat-attachments made private |
| 017 | notifications_fixes | notification columns, attachment previews |
| 018 | poll_votes | one vote per person per poll |
| 019 | groups | groups, group_members, group messages, group RLS |
| 020 | group_admins | admin roles, group settings, admin RLS |
| 021 | group_phase1 | starred_messages, group_events |
| 022 | registration | phone, phone_country, sections, profile_complete; existing profiles marked complete |
| 023 | tag_and_grow | tag_grow_text, tag_grow_show (max 140 characters) |
| 024 | notifications_phase3 | mingle_like notification type; mingle like trigger |
| 025 | mingle_likes | mingle_like_count function (no longer shown in the UI; safe to leave) |
| 026 | privacy_social | show_on_mingle; follow_requests; blocks; private-account posts rule; accept_follow_request; follow_request notification |
| 027 | notifications_update | UPDATE policy so users can mark their own notifications read |
| 028 | stories | stories table (24 h), story_views, privacy and block rules |
| 029 | story_likes | story_likes (owner sees count only) |
| 030 | post_shares | stories.post_id and caption; post_shares table (message and story kinds) |
| 031 | reposts | reposts table (public read, own insert not on own post, own delete) |

Important tables and columns (summary):
- `profiles`: id, username, full_name, avatar_url, bio, dob, age, gender, country, city, phone, phone_country, interests (text[]), hashtags, teach (text[]), learn (text[]), links, sections (text[]), profile_complete, is_private, show_on_mingle, tag_grow_text, tag_grow_show, created_at
- `posts`: id, user_id, content, image_url, media (jsonb array), location, link, comments_off, hide_likes, created_at
- `follows`, `likes`, `comments`, `saved_posts`, `mingle_swipes`
- `follow_requests`: requester_id, target_id, status, created_at
- `blocks`: blocker_id, blocked_id
- `stories`: id, user_id, media_url, media_type ('image' or 'video'), caption, post_id, created_at (visible 24 hours)
- `story_views`, `story_likes`
- `post_shares`: post_id, user_id, kind ('message' or 'story')
- `reposts`: user_id, post_id, created_at
- `messages`: sender_id, receiver_id (null for group), group_id, content, is_read, attachment_url, attachment_type, attachment_name, attachment_size, attachment_duration, reply_to_id, edited_at, deleted_at, created_at
- `notifications`: user_id, actor_id, type ('like', 'comment', 'follow', 'message', 'match', 'mingle_like', 'follow_request'), post_id, body, is_read, created_at
- `groups`, `group_members`, `group_events`, `starred_messages`, `message_reactions`, `message_pins`, `message_hidden`, `poll_votes`

Storage buckets:
- `avatars` (public): profile and group photos, path `<user_id>/...`
- `posts` (public): post media and story media. Story media path `<user_id>/stories/...`. Post delete removes files by path.
- `chat-attachments` (PRIVATE): path `<sender_id>/...`. Read through signed URLs (one batch per chat; backup uses 600-second links).

Rules:
- RLS on all tables. Notifications are created only by database triggers. The browser can read, mark read and delete its own.
- Private accounts: posts and stories visible only to approved followers. Blocked pairs see nothing of each other (`is_blocked_pair` function).
- Users can edit their own message text only once. Delete for everyone only within 15 minutes, only own messages.
- Group admins: rename, photo, description, two "only admins" settings, add/remove members, make/dismiss admin (not the creator). Admin-only sending is enforced in the database.
- Reposts: you cannot repost your own post (enforced in the insert policy).
- Story likes: the owner sees only the count; others cannot see who liked.

---

## 4. Features and status

### Verified (tested by the user and working)

**Account and onboarding**
- Sign up (email and Google), login, logout, forgot password and reset
- Registration: 4 steps (account, about you with 18+ check, required photo with square crop, password for Google users). Account becomes complete only at the end
- Show/hide password eye on login and registration
- Auth guard: unfinished accounts cannot open app pages
- Settings: edit profile, interests, Tag & Grow text (shows on profile when turned on), Account Privacy (Public/Private), Show my profile on Mingle, change password (current password checked first), follow requests (accept/decline), blocked accounts (unblock), log out

**Profile**
- Counts (posts, followers, following) start at "–" and show real numbers; new accounts show 0
- Other user's profile: Follow, Following, Requested (private accounts), Message, Block/Unblock. No Share button. No blue verification badge
- Private account: posts hidden with a lock message until follow is approved
- Teach & Grow tags show on the profile (main section and tab)
- Posts grid (images and videos), post modal, post delete (owner)
- Profile post modal likes and comments counts

**Home (dashboard)**
- Mobile: Instagram-style top bar (+ create, logo, heart with unread dot), stories row, flat full-width posts, bottom menu (Home, Mingle, Messages, Search, Profile)
- Laptop: stories row above a centred feed (470 px), right column with profile, stats, Teach & Grow and trending
- Glass (blur) top and bottom bars
- Post photos keep their shape (not cut)
- Messages icon with unread count (laal badge) on Home
- Create (+) opens Camera / Gallery sheet with caption and Share
- Post action row: like, comment, repost, share, each with count; bookmark on the right
- Share: send to followers (inbox), add to story, copy link
- Repost: shows in followers' feed with "X reposted" and the reposter's photo badge; not in your own home; tap again to undo. Repost cards have a comment box
- Post view (Instagram style): photo left, details right; full screen on phones

**Stories**
- Add photo or video; visible 24 hours; no limit on count
- Row on Home with seen (grey) and unseen (gradient) rings
- Viewer: progress bars, tap or arrow to move, auto next, pause, sound for videos, reply box
- Views recorded; owner sees Viewers list and like count
- Like (♡) and share (➤) buttons on others' stories; share goes to chosen followers' inbox
- Reply goes to the owner's inbox
- Private accounts and blocked users respected

**Mingle**
- Real profiles, swipe left (skip) and right (like), drag on card (also from the photo arrows), like and skip buttons
- Buttons and interests tags display correctly on phones
- Match notification
- Only complete profiles shown; users who turned off "Show my profile on Mingle" are hidden
- Filter icon visible on top right

**Tingles (notifications)**
- Real data: follow, like, comment, message, match, Mingle like, follow request
- Opening the page marks all as read; badge follows
- Live alert card on any page for new notifications and messages
- Tap opens chat or profile

**Search**: users, hashtags, locations; typing search; tabs; recent searches

**Saved**: real saved posts, opens post view

**Messenger**
- One-to-one and group text chat, realtime, seen ticks, unread count, online and last seen
- Reply, reactions, copy, edit once, forward, pin, delete for everyone (15 min) and for me
- Photo, camera, video (inline player), documents, voice messages (recording bar with live waveform, custom player), audio files
- Attachments private, shown through signed URLs
- Upload progress card with real percent (photo, video, voice)
- Stickers, emoji picker (WhatsApp-style), contact sharing, poll (votes), event
- Location sharing (Google Maps link message)
- Groups: create, photo (crop and zoom), name and description, admins (make, dismiss, remove, add), Send messages and Edit info settings (enforced), starred messages, media list, chat theme, member change history, export chat, clear chat (for me), exit group
- Opening a chat marks its message notifications read
- Mobile: header icons aligned, composer above keyboard, keyboard stays open after sending, Send button works, sent message appears at once, no blinking, bottom menu hidden while keyboard is open
- Calls: 1-1 voice and video (WebRTC), invite, accept, decline, busy, 45 s no-answer, duration in chat. Group calls up to 4 people (mesh). Incoming call banner on any page (Answer / Decline)
- Video call screen larger on laptops with full face visible

**Google Drive backup (messenger and backup.html)**
- Connect Google Drive; choose text only or text + media (files over 50 MB skipped and counted)
- Covers one-to-one chats and groups; saved in `Gymingle Backups/backup-<date>-<type>/chats.json`
- Progress popup with percent and step; completion popup and browser notification
- Automatic schedule (Off, every 24 hours, 15 days, 30 days). Browser must be open; "Back up now" banner when due

**Website** `gymingle.com`: prototype buttons link to the web app; founder section replaced with "coming soon"

### Built but limits to remember
- Stories and reposts expire or appear per the rules above; stories are removed from view after 24 hours (files stay in storage).
- Group member removal and group name/photo changes show after reload (not realtime).
- Group reactions and polls: 1-1 only for reactions.
- TURN server not set up: calls may fail on strict networks.
- Backup needs the browser open; tokens last 1 hour.
- Community section: option exists in registration but no page yet.

### Not built yet
- Restore from a Drive backup (load `chats.json` back into the app)
- Fully automatic backup on the server (Supabase Edge Function with a Google refresh token; the client secret must be stored only as a Supabase secret)
- Profile "Reposts" tab (reposts show in followers' feeds only)
- Mute chat notifications
- Chat block (blocked users can still message)
- Full country list (about 250; currently about 100)
- Admin page with real server-side checks
- Realtime for group member removal and group name/photo changes
- Stub JS files cleanup and service worker registration (optional)

---

## 5. Working process

- The user works step by step. Test each step before moving on. Keep each step small.
- Give complete files (`present_files`). For a large file, give the exact block with start and end markers only when asked.
- Check every JS file with `node --check`, and inline scripts in HTML files, before delivery.
- After a code change: tell the user to save, then press **Ctrl + F5**.
- Commit flow in PowerShell (one command at a time; no `<placeholders>`):
  ```
  cd D:\gymingle-final\webapp
  git add -A gymingle-app-main
  git status -s
  git commit -m "Short English message"
  git push origin main
  ```
  Check: `git --no-pager log --oneline -1 origin/main`
- Website commit: `cd D:\gymingle-final\gymingleo`, `git add index.html blog.html`, commit, push.
- Always check `git status -s` before a commit. Lines starting with `M` or `??` are git output, not commands.
- Before commit, confirm the VS Code window shows the repo path (`webapp`), not `webapp-main` in Downloads.
- Use `Copy-Item` from Downloads only after `Test-Path` returns True.
- Never force push. If rejected: `git pull --rebase origin main`, then show `git log` first.
- Migrations: put SQL in `gymingle-app/supabase/migrations/` with the next number; the user runs it in the Supabase SQL Editor and confirms.
- Before a delete (data, users, posts, files): confirm with the user and remind them to back up first.

---

## 6. Rules for Claude

- Reply to the user in **Roman Urdu** (Urdu in Latin letters). Keep replies short and step by step.
- All code, SQL and file comments must be in English.
- Ask only one question at a time, only when really needed.
- Before changing a feature, check the real HTML and JS files. Do not guess element ids, classes or column names. If a file is missing, ask for it.
- When a screenshot or video is shared, first say what works and what does not, then give the fix. For video, extract frames with ffmpeg and review them.
- Be honest about what was not tested and about limits.
- Do not invent features the user did not ask for. When a feature is large, split it into steps and ask which step first.
- Do not show or ask for secrets (service role key, Google client secret, passwords, tokens).
- Do not mention the internal memory system or any memory snapshot to the user.
- When a step is complete, update section 4 of this file.