# CLAUDE.md - Gymingle Project Memory

Read this file at the start of every session. It describes what is built, what is verified, how the repo is laid out, and how to work with the user.

---

## 1. Project overview

**Gymingle** is a fitness social web app. Instagram-style social networking is the main concept. Tinder-style swipe functionality exists only in the Mingle section.

- Features: sign up and profile, posts (photos and videos, carousel, music), likes, comments, reposts, saves, follow, private accounts, blocks, stories (24 hours), Tingles (notifications), browser push notifications, search, Mingle, messenger (one-to-one and group chats, voice and video calls, polls, events, voice notes, media, backup to Google Drive).
- Frontend: static HTML, CSS and vanilla JavaScript. No framework, no build step.
- Backend: Supabase (Auth, Postgres, Realtime, Storage, Row Level Security, Edge Functions, Database Webhooks).
- Auth: email and password, and Google sign-in (Supabase). Google Drive backup uses a separate Google sign-in (scope `drive.file`).
- Icons: Font Awesome 6.4.0 (CDN). Fonts: Inter, Montserrat (Google Fonts). Emoji artwork: Google Noto (jsDelivr).
- Calls: WebRTC with Google public STUN. No TURN server yet.
- Push: Web Push (VAPID) with a service worker (`sw.js`) and a Supabase Edge Function (`send-push`).
- Theme: light and dark, saved in localStorage under `gymingle_theme`.
- Secrets: only the Supabase publishable (anon) key and the public VAPID key are in the frontend. Never put the service role key, the VAPID private key, or the webhook secret value in code, files or chat.

### Repo, hosting and accounts (IMPORTANT)
- The only web app repo: `Gymingle/webapp` on GitHub, branch `main`. Local folder: `D:\gymingle-final\webapp`. App code is in `gymingle-app-main\gymingle-app\` inside that folder.
- Website repo: `Gymingle/gymingleo`. Local folder: `D:\gymingle-final\gymingleo`. Deploys to `https://gymingle.com`.
- Old repo `msohaib9700/gymingle-app` and folder `D:\gymingle-final\we-main` are RETIRED. Never commit there.
- Do NOT use `we-main_fixed`, `we-main-backup`, or any folder in Downloads for Git work. Downloads is only for reading files.
- Netlify: project `gymingle-webapp` serves `https://webapp.gymingle.com` (also `gymingle-webapp.netlify.app`). Base and publish directory: `gymingle-app-main/gymingle-app`. Auto deploy on each push. Deploy takes about 1 to 2 minutes.
- Netlify project `gymingle` serves `https://gymingle.com` from `Gymingle/gymingleo`.
- Clean URLs: `webapp.gymingle.com/search` works (the `.html` is optional).
- GitHub login: the project's main Gmail account only. If push returns 403 "Permission denied to <other account>", run `cmdkey /delete:git:https://github.com`, push again and sign in with the project account.
- Supabase project id: `swqjbmcxunilpfhebrqj` (org `msohaib9700's Org`, project `gymingle`, branch `main`).
- Google Cloud project "gymingle": Drive API enabled, OAuth consent in Testing, Web client with authorized origins `http://127.0.0.1:5500` and `https://webapp.gymingle.com`.
- Supabase Auth redirect URLs include `https://webapp.gymingle.com/**` and `https://gymingle-webapp.netlify.app/**`. Site URL `https://webapp.gymingle.com`.
- Test accounts exist in Supabase. Their details are NOT stored in this file. Never delete the project owner's account.

### Pending decision: clean start
The user may later choose: (a) delete test users and test data from the current Supabase project, or (b) create a new Supabase project and re-run migrations 000 to 034 there (then redo Secrets, the Edge Function, the webhook and the Google redirect URLs). Before any delete: back up the local folder (zip), confirm with the user, and never delete the owner account. Ask first; do not run delete SQL without a clear yes.

---

## 2. Repo layout

```
gymingle-app-main/gymingle-app/
├── CLAUDE.md                       This file
├── README.md
├── login.html                      Login (email/password, Google, show/hide password). Routes by profile state
├── register.html                   Registration: account, about you (18+), photo with square crop, password (Google users)
├── forgot-password.html / reset-password.html
├── dashboard.html                  Home feed. Mobile: Instagram-style top bar, stories row, bottom bar. Laptop: stories row + centred feed + right column
├── search.html                     Search (history, results, tabs). Route: /search
├── mingle.html                     Mingle (Tinder-style swipe, singles only)
├── messages.html                   Messenger (chats, calls, groups, attachments, backup UI)
├── backup.html                     Standalone Google Drive backup page
├── profile.html                    Own profile, and profile.html?id=<userId> for others
├── create.html                     Create post (Create sheet is also opened from the + button)
├── notifications.html              Tingles
├── saved.html                      Saved posts
├── settings.html                   Edit profile, relationship status, Tag & Grow, Mingle switch, password, follow requests, blocked, logout
├── admin.html                      Placeholder
├── index.html                      Redirects to login.html
├── sw.js                           Service worker (APP ROOT, required for push). Shows push notifications, Answer/Decline for calls, opens the right page on tap
├── manifest.json                   Web app manifest (install to Home Screen, iPhone)
├── service-worker.js               Old file, NOT registered (unused)
├── css/                            style.css, components.css, responsive.css, auth CSS, glass.css
├── images/                         Gylogo.png, gymlogo black.png
├── js/
│   ├── config.js                   GymingleConfig: loadSupabase, initSupabase, getClient
│   ├── auth-guard.js               Login check, profile_complete gate. Loads the shared scripts below on every app page (in this order)
│   ├── push-client.js              Registers sw.js, asks for notification permission (button tap), saves the push subscription, iPhone Home Screen hint, window.gmPushCall
│   ├── ui-polish.js                Mobile sizing, laptop icon sidebar that expands on hover
│   ├── msg-badge.js                Unread messages badge on Messages links
│   ├── quick-post.js               Create sheet (+): camera / gallery modal, caption, location box, share
│   ├── stories.js                  Stories: add photo/video, row with seen rings, viewer (phone full screen; laptop centred card with side previews), pause, sound, views, likes, share to followers, reply to inbox, viewers list
│   ├── home-mobile.js              Home layout: mobile top bar, stories row, bottom bar; laptop centred feed
│   ├── post-actions.js             Home post action row (like, comment, repost, share with counts); repost cards; share sheet
│   ├── call-ended.js               "Call ended" screen (photo, name, duration)
│   ├── call-extras.js              1-1 call extras: switch to video, screen share (with Stop sharing), draggable self view with hide arrow, Ready-to-call pre-call screen (laptop new tab), full-screen video, phone split screen, call push
│   ├── call-status.js              Ringing / On another call / Calling label (presence + push delivered + last active fallback)
│   ├── bottom-nav.js               ONE bottom bar on every page: Home, Mingle, Messages, Search, Profile (active icon follows the page)
│   ├── post-media.js               Photo carousel (swipe, dots, counter) and video player (play/pause, progress, mute, full screen, autoplay muted) for feed and post view; music bar
│   ├── post-viewer.js              Instagram-style post view (photo left, details right; full screen on phones)
│   ├── post-text.js                #hashtags as links, locations as links (search)
│   ├── music-picker.js             Create box: Add music (library or audio upload); saves music with the post
│   ├── side-panel.js               Global Menu (side panel) button on pages without their own ☰ (removed on Search)
│   ├── live-inbox.js               In-app alert card for new notifications and messages
│   ├── call-inbox.js               Incoming call banner on any page (Answer / Decline)
│   ├── dashboard-sync.js           Feed data, likes, comments, sidebar stats
│   ├── create-sync.js              Create page upload
│   ├── profile-sync.js             Profile page: data, Follow / Message / Block, post grid, post modal, owner delete, settings save, avatar upload
│   ├── profile-status.js           Relationship status pill under the bio (every profile)
│   ├── profile-style.js            Teach & Grow: small bold heading and compact tags
│   ├── profile-actions.js          Other users' profile: Block moved into a ⋯ menu (with Copy link); posts hidden for private accounts
│   ├── settings-relationship.js    Settings: relationship status; Mingle switch only for Single
│   ├── search-sync.js              Search: history (save, delete one, clear all), results (accounts, hashtags, locations, posts), follow, cleanup of Menu and header icons on this page
│   ├── saved-sync.js               Saved posts
│   ├── mingle-sync.js              Mingle profiles, swipe, like/skip, match, filters (only Show on Mingle users)
│   ├── notifications-sync.js       Tingles: load, mark read, follow back, realtime
│   ├── unread-badge.js             Tingles badge (real count)
│   ├── attach-menu.js              Messenger attachment popup
│   ├── camera-capture.js           Camera photo overlay (messenger)
│   ├── voice-record.js             Voice messages (recording bar with waveform, custom player)
│   ├── messages-sync.js            All chat logic: messages, attachments, groups, calls (1-1 and group), emoji, backup UI, keyboard handling; exposes window.gmRtc and window.gmRtcHook for call-extras
│   ├── backup-sync.js              Google Drive backup (connect, progress, schedule)
│   ├── forgot-password.js          Reset link request
│   └── (unused stubs: feed.js, messages.js, profile.js, notifications.js, discovery.js, recommendations.js, scoring.js, similarity.js, user-vector.js, ui-helpers.js, utils.js)
├── supabase/
│   ├── migrations/                 000 to 034 (see section 3)
│   └── functions/send-push/        Edge Function code (index.ts). Deployed as `send-push`
```

### Script load order (auth-guard.js, every app page)
1. `push-client.js`
2. `ui-polish.js`, `msg-badge.js`, `quick-post.js`, `stories.js`, `home-mobile.js`, `post-actions.js`, `call-ended.js`, `call-extras.js`, `bottom-nav.js` (last of the older group, so it wins), `post-media.js`, `settings-relationship.js`, `post-text.js`, `profile-style.js`, `profile-actions.js`, `music-picker.js`, `profile-status.js`, `call-status.js`
- Also `live-inbox.js`, `call-inbox.js`, `post-viewer.js`, `side-panel.js`, `glass.css` are loaded by auth-guard.
- `login.html` and `register.html` do NOT load auth-guard.js (they are for unfinished accounts).
- `messages.html` also loads Google sign-in, `backup-sync.js`, `messages-sync.js`, `voice-record.js`, `camera-capture.js`, `attach-menu.js`.
- Scripts that act on one page check the page path first (e.g. `profile-*.js`, `settings-relationship.js`, `search-sync.js` is loaded by search.html).

---

## 3. Supabase

### Migrations (run in the Supabase SQL Editor, in order)
Saving a file does NOT change the database. Status on the live project: 000 to 034 have been run and verified.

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
| 024 | notifications_phase3 | mingle_like notification type and trigger |
| 025 | mingle_likes | mingle_like_count function (not used in UI; safe) |
| 026 | privacy_social | show_on_mingle; follow_requests; blocks; private posts rule; accept_follow_request; follow_request notification |
| 027 | notifications_update | UPDATE policy so users can mark their notifications read |
| 028 | stories | stories table (24 h), story_views, privacy and block rules |
| 029 | story_likes | story_likes (owner sees count only) |
| 030 | post_shares | stories.post_id and caption; post_shares (message and story kinds) |
| 031 | reposts | reposts table (public read, own insert not on own post, own delete) |
| 032 | push | push_subscriptions (own rows only), push_log (service role only; makes each push send once) |
| 033 | relationship_status | profiles.relationship_status (single, in_relationship, married, prefer_not_to_say); trigger turns show_on_mingle off for non-single; existing non-single profiles removed from Mingle |
| 034 | music | music_tracks (library, read-only for users); posts.music_url, music_title, music_artist |

### Tables in use (summary)
- `profiles`: id, username, full_name, avatar_url, bio, dob, gender, country, city, phone, phone_country, interests (text[]), hashtags (text[]), teach (text[]), learn (text[]), links (jsonb), sections (text[]), profile_complete, is_private, show_on_mingle, relationship_status, tag_grow_text, tag_grow_show, last_active_at, role, created_at
- `posts`: id, user_id, content, image_url, media (jsonb array, photos and videos), location, link, comments_off, hide_likes, music_url, music_title, music_artist, created_at
- `follows`, `likes`, `comments`, `saved_posts`, `mingle_swipes`, `reposts`, `post_shares`
- `follow_requests`: requester_id, target_id, status. `blocks`: blocker_id, blocked_id
- `stories`: id, user_id, media_url, media_type, caption, post_id, created_at. `story_views`, `story_likes`
- `push_subscriptions`: user_id, endpoint (unique), p256dh, auth, user_agent. `push_log`: ref (primary key, e.g. `n:<id>` for notifications, `c:<callId>` for calls)
- `messages`: sender_id, receiver_id, group_id, content, is_read, attachment_url, attachment_type, attachment_name, attachment_size, attachment_duration, reply_to_id, edited_at, deleted_at, created_at
- `notifications`: user_id, actor_id, type (like, comment, follow, message, match, mingle_like, follow_request), post_id, body, is_read, created_at
- `groups`, `group_members`, `group_events`, `starred_messages`, `message_reactions`, `message_pins`, `message_hidden`, `poll_votes`
- `music_tracks`: id, title, artist, url, duration_sec (library added by the owner in the Supabase Table Editor)

### Storage buckets
- `avatars` (public): profile and group photos, path `<user_id>/...`
- `posts` (public): post media, story media (`<user_id>/stories/...`), uploaded music (`<user_id>/music/...`). Post delete removes the post's photo and video files (music files are not removed yet).
- `chat-attachments` (PRIVATE): path `<sender_id>/...`. Read through signed URLs.

### Edge Function and webhook (push)
- Edge Function name: **`send-push`** (URL `https://swqjbmcxunilpfhebrqj.supabase.co/functions/v1/send-push`). Code file: `supabase/functions/send-push/index.ts`. **Verify JWT: OFF** (the function checks auth itself).
- Secrets (names only, values are never written here): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:admin@gymingle.com`), `WEBHOOK_SECRET`. The Supabase automatic keys are used for URL, anon and service role.
- Database Webhook name: **`push-notifications`**, table `notifications`, event INSERT, type Supabase Edge Function `send-push`, POST, timeout 5000 ms. Header `x-webhook-secret` must equal the `WEBHOOK_SECRET` secret.
- The webhook sends a push for every new notification row (messages, likes, comments, follows, matches, follow requests, Mingle likes).
- Calls: the app calls `send-push` directly (`kind: "call"`), signed in as the caller. The push says "Incoming voice call" or "Incoming video call" with Answer and Decline buttons.
- Old functions (`quick-action`, `quick-service`) are not used. Delete them when the user agrees.

### Rules
- All tables use Row Level Security.
- Notifications are created ONLY by database triggers (and the push is sent by the webhook). The browser can read its own, mark `is_read`, and delete them.
- Private accounts: posts and stories visible only to approved followers. Blocked pairs see nothing of each other (`is_blocked_pair`).
- Users edit their own text once. Delete for everyone only own messages, within 15 minutes.
- Group admins: rename, photo, description, the two "only admins" settings, add/remove members, make/dismiss admin (not the creator). Admin-only sending is enforced in the database.
- Reposts: you cannot repost your own post (insert policy).
- Story likes: owner sees only the count.
- Mingle: only users with `show_on_mingle = true` and `relationship_status = 'single'` are shown (trigger enforces the status).
- SQL is run manually in Supabase SQL Editor. Saving a file does not update the database.
- The Google Drive backup needs no SQL.

---

## 4. Progress

### Verified by the user (working)

**Account and onboarding**
- Sign up (email and Google), login, logout, forgot password and reset
- Registration: 4 steps; account complete only at the end
- Show/hide password on login and registration
- Auth guard: unfinished accounts cannot open app pages
- Settings: edit profile, interests, Tag & Grow (shows on profile when on), Account Privacy, Show on Mingle, relationship status (Mingle only for Single), change password, follow requests, blocked accounts, logout

**Profile**
- Counts start at "–" and show real numbers
- Other user's profile: Follow / Following / Requested, Message as main actions; Block in a ⋯ menu (with Copy profile link)
- Private account (not followed): lock note, posts grid hidden; posts appear after follow
- Relationship status pill under the bio on every profile
- Teach & Grow: small bold heading, compact tags
- Posts grid (images and videos), post modal, owner delete, likes and comments counts in the modal, avatar upload

**Home (Instagram structure)**
- Mobile: top bar (+, logo, heart with dot), stories row, flat posts, bottom bar (Home, Mingle, Messages, Search, Profile)
- Laptop: stories row above a centred feed; right column with profile, stats, Teach & Grow, trending; icon sidebar that expands on hover
- One bottom bar on every page, same icons everywhere; Tingles and Messenger keep it (hidden only while typing in a chat)
- Create (+) opens a centred modal: Take photo or video, Choose from gallery, Cancel. Caption and location box, Add music
- Photo carousel (swipe, dots, counter, laptop arrows) and video player (play/pause, progress, time, mute, full screen; muted autoplay when on screen)
- Post action row: like, comment, repost, share, each with count; bookmark on the right
- Share: send to followers (inbox), add to story, copy link
- Repost: shows in followers' feed with "X reposted" and reposter photo badge; not in your own home; tap again to undo; repost cards have a comment box
- Post view (Instagram style): photo left, details right; full screen on phones
- Hashtags in captions are blue links to search; location under a post is a link to search
- Music: library or uploaded audio, played under the photo or video

**Stories**
- Add photo or video; visible 24 hours; no count limit
- Row with seen (grey) and unseen (gradient) rings
- Viewer: progress bars, tap or arrow to move, auto next, pause, sound, reply box
- Views recorded; owner sees Viewers and like count
- Like (♡) and share (➤) on others' stories; share goes to chosen followers' inbox
- Reply goes to the owner's inbox
- Private accounts and blocked users respected

**Mingle**
- Real profiles, swipe left (skip) and right (like), drag on card or photo arrows, like and skip buttons
- Match notification
- Only singles with Show on Mingle shown

**Search**
- Search history appears when the search bar is used; each name saved; ✕ deletes one entry; Clear All
- Results: accounts (photo, name, @username, Follow), hashtags, locations, posts grid
- Only the Gymingle logo in the header; no Menu button; same bottom bar

**Tingles**
- Real data: follow, like, comment, message, match, Mingle like, follow request
- Opening the page marks all read; badge follows
- Live alert card on any page; tap opens chat or profile

**Saved**: real saved posts, opens post view

**Messenger**
- One-to-one and group text chat, realtime, seen ticks, unread count, online and last seen ("Active now")
- Reply, reactions, copy, edit once, forward, pin, delete for everyone (15 min) and for me
- Photo, camera, video, documents, voice messages (recording bar with waveform), audio files
- Attachments private, shown through signed URLs
- Upload progress card with real percent
- Stickers, emoji picker, contact sharing, poll, event, location link
- Groups: create, photo (crop and zoom), name, description, admins, settings (enforced), starred messages, media list, chat theme, member history, export, clear chat (for me), exit
- Mobile: header and composer sized and centred, keyboard stays open after sending, Send works, sent message appears at once, bottom bar hidden only while typing

**Calls**
- 1-1 voice and video (WebRTC): invite, accept, decline, busy, 45 s no-answer, duration in chat
- Laptop: call opens in a NEW TAB with "Ready to call?" (camera preview, name, Start call, Cancel)
- Call screen: "Ringing..." when the other person's device got the push (or they are online); "On another call" when busy; "Calling..." otherwise
- Switch voice to video during a call (laptop and phone)
- Screen share (laptop): browser picker (tab, window, entire screen), "Stop sharing" bar, one self view; stop from the browser also works; duplicate webcam fixed
- Self view (PiP): draggable, hide/show arrow (laptop); phone: split screen (other person top, me bottom), controls always visible
- Video call: full-size video on laptop and phone; translucent controls
- Phone controls in one row (video, mic, speaker, share hidden on phone, end)
- "Call ended" screen with photo, name, duration
- Incoming call banner on any page (Answer / Decline)
- Group calls up to 4 people (mesh)
- Busy state fixed: a stuck old call no longer blocks new calls; finished calls are cleaned up
- Console errors from the pre-call screen fixed

**Push notifications (browser)**
- Service worker (sw.js) at app root; permission asked on a button tap; subscription saved per device
- Messages and other notifications arrive when the site is closed (verified)
- Incoming call push arrives with Answer and Decline (verified)
- Notification tap opens the right chat or page
- No duplicates: one push per event (push_log)
- iPhone: Add to Home Screen hint (iOS web push needs the Home Screen app, iOS 16.4+)

**Google Drive backup**
- Connect Google Drive; text only or text + media (files over 50 MB skipped and counted)
- Covers one-to-one chats and groups; saved in `Gymingle Backups/backup-<date>-<type>/chats.json`
- Progress and completion popups; browser notification; automatic schedule (browser must be open; "Back up now" banner)

**Website** `gymingle.com`: prototype links to the web app; founder section replaced with "coming soon"

### Built, with limits to remember
- Stories expire from view after 24 hours (files stay in storage).
- Group member removal and group name/photo changes show after reload (not realtime).
- Reactions and polls in groups: 1-1 only for reactions.
- TURN server not set up: calls may fail on strict networks.
- Backup needs the browser open; Google tokens last 1 hour.
- Incoming call screen in the app appears only when the receiver's webapp tab is open. A notification alone does not open the call (tapping it opens the app, but the live invite has already gone). Planned fix: a `call_invites` table and pending-call check (not started; the user said no for now).
- Presence (online dot, "On another call") needs the other person's webapp page to be open. A fallback uses last_active_at (2 minutes).
- Music library is empty until the owner adds tracks in Supabase (`music_tracks`). Music files uploaded by users are not removed from storage on post delete.
- Profile grid tiles show the first photo only (no carousel icon yet).
- Community section: option in registration but no page.

### Not built yet
- Incoming call screen when the app is closed (`call_invites` table and pending-call check)
- Restore from a Drive backup
- Fully automatic backup on the server (Edge Function with a Google refresh token; client secret only in Supabase secrets)
- Profile "Reposts" tab
- Mute chat notifications; chat block (blocked users can still message)
- Full country list (about 250; currently about 100)
- Admin page with real server-side checks
- Realtime for group member removal and group name/photo changes
- Online dot in the chat list; TURN server
- Remove the leftover `quick-action` Edge Function (not used)
- Profile layout as full Instagram (header, buttons and grid positions) needs profile.html and profile-sync.js changes

---

## 5. Working process

- The user works step by step. Test each step before moving on. Keep each step small.
- Give complete files (`present_files`). For a large file, give the exact block only when asked.
- Check every JS file with `node --check`, and inline scripts in HTML files, before delivery.
- After a code change: save, then press **Ctrl + F5** (or Ctrl + Shift + R on pages that still show old code).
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
- `git status -s` lines starting with `M` or `??` are git output, not commands. Do not paste them into PowerShell.
- Never force push. If rejected: `git pull --rebase origin main`, then show `git log` first.
- Migrations: put SQL in `gymingle-app/supabase/migrations/` with the next number; the user runs it in the Supabase SQL Editor and confirms.
- Edge Function code: `supabase/functions/send-push/index.ts`; deploy in the Supabase dashboard (Edge Functions > send-push > Code > Deploy updates). Verify JWT OFF.
- When testing, check Logs first (Edge Functions > send-push > Logs) and the browser console (F12), and ask for the exact text of an error.
- Before a delete (data, users, posts, files): confirm with the user and remind them to back up first.

---

## 6. Rules for Claude

- Reply to the user in **Roman Urdu** (Urdu in Latin letters). Keep replies short, step by step, and easy to follow.
- All code, SQL and file comments must be in English.
- Ask only one question at a time, only when really needed.
- Before changing a feature, check the real HTML and JS files. Do not guess element ids, classes or column names. If a file is missing, ask for it.
- When a screenshot or console output is shared, first say what works and what does not, then give the fix.
- Be honest about what was not tested and about limits. Say clearly when something cannot be tested from here (device and browser tests, Supabase dashboard actions).
- Do not invent features the user did not ask for. When a feature is large, split it into steps and ask which step first.
- Do not show or ask for secrets (service role key, VAPID private key, webhook secret value, Google client secret, passwords, tokens). If one is pasted in chat, advise the user to rotate it.
- Do not mention the internal memory system or any memory snapshot to the user.
- When a step is complete, update section 4 of this file.