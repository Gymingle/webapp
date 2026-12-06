# CLAUDE.md - Gymingle Project Memory

Read this file at the start of every session. It describes the project, where the code lives, what is built, what is being built now (phases), and how to work with the user.

---

## 1. Project overview

**Gymingle** is a fitness social web app (Instagram-style social feed and messenger, plus a Tinder-style "Mingle" section for finding training partners).

- Frontend: static HTML, CSS and vanilla JavaScript (no framework, no build step)
- Backend: Supabase (Auth, Postgres, Realtime, Storage, Row Level Security). Project URL is in `js/config.js`
- Auth: email and password, and Google sign-in (Supabase). Google Drive backup uses a separate Google sign-in (Google Identity Services, scope `drive.file`)
- Icons: Font Awesome 6.4.0 (CDN). Fonts: Inter, Montserrat (Google Fonts), Noto Color Emoji
- Emoji artwork (picker, stickers): Google Noto images from jsDelivr
- Calls: WebRTC (Google public STUN). No TURN server yet
- Local dev: VS Code + Live Server, `http://127.0.0.1:5500/gymingle-app/`
- Supabase: only the publishable (anon) key is in the frontend. Never put the service role key or the Google client secret in code, files, or chat
- Google OAuth Web client ID is public and lives in `js/backup-sync.js`

### Accounts and hosting (IMPORTANT)
- Main Gmail for the project: `codeappz978@gmail.com` (GitHub, Netlify, Google Cloud). Supabase team/owner: the Gymingle team
- Netlify team: `gymingle-gsu0nxe's team`

| What | Where | Netlify project | Repo / folder on the PC |
|---|---|---|---|
| Website `https://gymingle.com` | Repo `Gymingle/gymingleo` (root = website) | `gymingle` | `D:\gymingle-final\gymingleo` |
| Web app `https://webapp.gymingle.com` (also `gymingle-webapp.netlify.app`) | Repo `Gymingle/webapp` (web app is in `gymingle-app-main/gymingle-app/`) | `gymingle-webapp` (base + publish dir `gymingle-app-main/gymingle-app`) | `D:\gymingle-final\webapp` |
| Development source (latest code) | Repo `msohaib9700/gymingle-app` | - | `D:\gymingle-final\we-main` (web app in `gymingle-app/`) |

- The web app code must be the same in `we-main` and `webapp`. Edit in `we-main` (or in the file you are given), then copy to `webapp` (`gymingle-app-main\gymingle-app\...`) and commit in both.
- `webapp` deploys to `webapp.gymingle.com` automatically after each push to `Gymingle/webapp`.
- `gymingleo` deploys to `gymingle.com` automatically after each push to `Gymingle/gymingleo`.
- Do NOT use `D:\gymingle-final\we-main_fixed`, `D:\we-main-backup`, or any folder in `Downloads` for Git work. Downloads copies are only for reading.
- Do NOT create a nested `gymingle-app/gymingle-app/` folder.
- Git warnings about CRLF/LF and about `README.md` vs `readme.md` in `gymingleo` are harmless. Do not commit `README.md` changes that the user did not intend.

### Folder layout of the web app (`gymingle-app/`)
```
gymingle-app/
├── CLAUDE.md
├── README.md
├── login.html              Login (email/password, Google). Redirects by profile state
├── register.html           Registration (4 steps: account, about you, photo with crop, password for Google users)
├── forgot-password.html    Sends reset email
├── reset-password.html     New password page (from the email link)
├── dashboard.html          Home feed
├── search.html             Search (users, hashtags, locations)
├── mingle.html             Mingle cards (Tinder-style section)
├── messages.html           Messenger (chat list, chat, group info, call screen, emoji panel, backup popups)
├── backup.html             Standalone backup page
├── profile.html            Own profile and profile.html?id=<userId>
├── create.html             Create post
├── notifications.html      Tingles (notifications)
├── saved.html              Saved posts
├── settings.html           Edit profile and settings
├── admin.html              Admin placeholder (not a real admin yet)
├── index.html              Redirects to login.html
├── service-worker.js       Exists, NOT registered by any page
├── css/                    style.css, components.css, responsive.css, auth CSS
├── images/                 Gylogo.png, gymlogo black.png
├── js/
│   ├── config.js           GymingleConfig: Supabase client (getClient, loadSupabase, initSupabase)
│   ├── auth-guard.js       Blocks pages without login AND blocks accounts whose profile is not complete
│   ├── auth.js             OLD login/signup helpers (no longer used by login.html or register.html)
│   ├── dashboard-sync.js   Feed, likes, comments, follow menu, sidebar stats
│   ├── create-sync.js      Create post, media upload to 'posts' bucket
│   ├── profile-sync.js     Own/other profile, settings save, avatar upload
│   ├── search-sync.js      Search, typing search, tabs, recent searches
│   ├── saved-sync.js       Saved tab helpers
│   ├── mingle-sync.js      Mingle profiles, like/skip, match popup, filters
│   ├── forgot-password.js  Reset link request
│   ├── attach-menu.js      Attachment popup (Document, Photos & videos, Camera, Audio, Contact, Location, Poll, Event, Sticker). Scrollable
│   ├── camera-capture.js   Camera photo overlay
│   ├── voice-record.js     Voice messages
│   ├── notifications-sync.js  Tingles: load, mark read, follow back, realtime
│   ├── unread-badge.js     Tingles badge (sidebar .nav-badge and top bar .notif-badge)
│   ├── messages-sync.js    All chat logic (messages, attachments, groups, calls, emoji, location, backup UI)
│   ├── backup-sync.js      Google Drive backup (connect, run with progress, schedule)
│   └── (unused stubs: feed.js, messages.js, profile.js, notifications.js, discovery.js, recommendations.js, scoring.js, similarity.js, user-vector.js, ui-helpers.js, utils.js)
└── supabase/migrations/    000 to 022 (see section 3)
```

Script load order (important):
- `messages.html`: `config.js`, `auth-guard.js`, `unread-badge.js`, Google sign-in script, `backup-sync.js`, `messages-sync.js`, `voice-record.js`, `camera-capture.js`, `attach-menu.js`
- `login.html` and `register.html`: `config.js` only (they have their own inline script; no auth-guard, because they are the pages that unfinished accounts are sent to)
- `backup.html`: Google sign-in script, `config.js`, `auth-guard.js`, `backup-sync.js`
- Other app pages: `config.js`, `auth-guard.js`, `unread-badge.js`, page script

---

## 2. Work process rules

- The user works **step by step** and tests every step on a real browser before moving on. Do not give big bundles without asking.
- Every change is a complete file or a complete function. Say which file, and where it goes.
- Check JavaScript with `node --check` and check inline scripts of HTML files before delivery.
- After any code change: Ctrl + F5 in the browser. After each step: give the Git commands.
- The user works in PowerShell on Windows. Rules that prevent past problems:
  - Never paste `<placeholders>` into commands. Use real paths.
  - Do not paste large blocks of code into the terminal. Edit files in VS Code and save with `Ctrl + S`.
  - `fc` is an alias in PowerShell (Format-Custom). Use `Compare-Object` instead.
  - Lines starting with `M ` or `?? ` are git output, not commands. Do not run them.
  - Use `git status -s` before every commit. Files must show `M` or `??` there, or nothing will be committed.
  - Use `git add -A gymingle-app-main` (in `webapp`) or `git add -A gymingle-app` (in `we-main`) to add everything that changed in the app folder.
  - Give Git commands one per line, with the repo folder changed first (`cd`).
- Before a commit, check the files really are in the repo folder: open the repo folder in VS Code (File > Open Folder), not the Downloads copy. The VS Code window title and Explorer root must show `webapp` or `gymingleo` with the repo folder path, not `webapp-main` or `gymingleo-main`.
- Copy-Item from Downloads works only if the file is there. Check with `Test-Path` first.
- If a file was edited in the wrong folder, the commit will show "nothing to commit". Check `git status -s` first.
- Do not force push. If push is rejected, run `git pull --rebase origin main` first and show `git log` before anything else.
- Do not ask the user for passwords, tokens, or secrets. Login through the browser only.

---

## 3. Supabase database

Tables and columns in use (summary):
- `profiles`: id, username (unique, auto), full_name, bio, avatar_url, dob (date), age, gender, country, city, phone, phone_country, interests (text[]), hashtags (text[]), teach (text[]), learn (text[]), links (jsonb), sections (text[]: mingle, messages, community), profile_complete (boolean, default false), is_private, role, verified (unused: must be removed from UI), last_active_at, created_at, updated_at
- `follows`: follower_id, following_id, created_at
- `posts`: id, user_id, content, image_url, media, location, link, comments_off, hide_likes, created_at
- `likes`, `comments`, `saved_posts`, `mingle_swipes` (swipes: likes and skips)
- `messages`: id, sender_id, receiver_id (NULL for group messages), group_id, content, is_read, created_at, reply_to_id, edited_at, deleted_at, attachment_url (storage PATH for new files), attachment_type ('image','video','file','voice','audio','sticker','event','poll','contact','text'), attachment_name, attachment_size, attachment_duration
- `message_reactions`, `message_pins`, `message_hidden`, `poll_votes`, `starred_messages`
- `groups`, `group_members` (role admin/member), `group_events`
- `notifications`: user_id, actor_id, type ('like','comment','follow','message','match'), post_id, body, is_read, created_at

Storage buckets: `avatars` (public, path `<user_id>/...`), `posts` (public), `chat-attachments` (PRIVATE, path `<sender_id>/...`, read via signed URLs).

Migrations (in `supabase/migrations/`):
- 000 to 021: applied on the live project (000 and 013 to 021 confirmed by the user).
- **022_registration.sql**: adds `phone`, `phone_country`, `sections`, `profile_complete`; marks all existing profiles complete. **Status: written, to be run in SQL Editor and confirmed by the user.**

Helper functions: `is_group_member`, `is_group_admin`, `can_send_group`, `notify_on_message` (group-aware), and the registration gate reads `profiles.profile_complete`.

Rules:
- RLS on all tables. Notifications are created ONLY by database triggers.
- Users can edit only their own rows.
- New migrations go in `supabase/migrations/` with the next number. SQL is run by the user in the Supabase SQL Editor (saving the file does not change the database).
- Run order on a new project: 000 to 022.

---

## 4. Auth and registration (built, needs final testing)

- **login.html**: email and password, plus "Continue with Google". Forgot password link. After login, a finished profile goes to `dashboard.html`; an unfinished one goes to `register.html`.
- **register.html**: 
  1. Account: Google button, or email + password + confirm (min 8 characters, message "Password must be at least 8 characters long."). Email confirmation is ON. After email signup the user sees "Check your email".
  2. About you: full name, date of birth (18+ check), gender, country (auto-picks the dial code), city, contact number with country code, interests (chips, at least one), sections (Mingle, Messages, Community; at least one). Community section has no page yet.
  3. Profile photo: required. Choose, then crop to a square (drag and zoom) with "Use photo". Uploads a 512 x 512 JPEG to `avatars/<user_id>/avatar-<time>.jpg`.
  4. Password: only for Google sign-ups (they set it at the end). Email sign-ups already set it in step 1.
  - The account becomes complete (`profile_complete = true`) only when step 3 (or 4) is saved. If the user leaves early, the account stays incomplete.
- **auth-guard.js**: every app page checks `profile_complete`. Incomplete accounts are sent to `register.html`. If the check itself fails, the page opens and an error is logged (to avoid locking everyone out during a database problem).
- Password rules (all screens): minimum 8 characters, no strength labels.
- Known open issues (from the user's tests):
  - A manual sign-up reported "account not created". Cause not confirmed yet. Next checks: the error text shown on the page, whether the email appears in Supabase > Authentication > Users, its status (Waiting for verification or Confirmed), Site URL and Redirect URLs in Supabase, and email rate limits.
  - Supabase Dashboard > Users showed "password authentication failed for user postgres" once. If it still happens, reset the database password in Project Settings > Database (store the new one privately).
- Supabase Redirect URLs must include `https://webapp.gymingle.com/**` and `https://gymingle-webapp.netlify.app/**`. Site URL should be `https://webapp.gymingle.com`.

---

## 5. Progress

### Done (working or tested by the user)
- Core auth: login, signup, Google login, logout, auth guard
- Forgot password request (`forgot-password.html`). Reset page exists; the full flow still needs testing (see Phase 1)
- Profile and settings save (interests as an array)
- Create post (image and video), home feed, likes, comments, follow and unfollow, other profiles
- Mingle: like/skip saved in `mingle_swipes`, match popup, filters (swipe gesture not done yet)
- Search: users, hashtags, locations; tabs; recent searches
- Saved page: real `saved_posts`, own avatar in bottom nav, real Tingles count
- Tingles: real notifications, previews, mark read, follow back, realtime, sidebar badge
- Messenger (one-to-one): text, reply, reactions, edit once, forward, pin, delete for everyone (15 min) and for me, photo, camera, video, documents, voice, audio; private attachments with signed URLs (one batch request per chat); instant scroll to latest message; date chip not sticky; stickers as Google Noto images; emoji picker (WhatsApp-style layout, Recents, sections); contact sharing; polls (votes); events
- **Location sharing**: attach menu Location sends a Google Maps link message (`📍 My location: https://www.google.com/maps?q=...`). Works on mobile and laptop
- Attach menu: one list for mobile and laptop, scrollable
- Groups: create, group photo (crop and zoom), name and description edit, admins (make, dismiss, remove, add members), privacy settings (only admins can send, only admins can edit info), member menu (Message, admin actions), group media, starred messages, chat theme, member change history, export chat, clear chat for me, exit group
- Calls: one-to-one voice and video (WebRTC, signalling via Supabase Realtime); group voice and video for up to 4 people (mesh)
- Google Drive backup: connect, text or text + media, progress popup with percentage, completion popup and notification, automatic schedule (24 h, 15 d, 30 d) with a "Back up now" banner when due (browser must be open)
- Website `gymingle.com`: "Try the prototype" and hero "Explore the Prototype" buttons link to `https://webapp.gymingle.com/`; "Meet the founder" removed; "Gymingle Web App is coming soon" section added
- Web app deployed on Netlify (`gymingle-webapp.netlify.app`) and custom domain `webapp.gymingle.com` (SSL and DNS working)
- Google Cloud project "gymingle" (Drive API enabled, OAuth consent in Testing, `webapp.gymingle.com` origin pending in some places)

### Written, not yet tested or confirmed
- Registration flow (login.html, register.html, auth-guard gate, migration 022) — needs 022 run in Supabase and end-to-end tests
- Crop step in registration (register.html)
- Backup progress, completion popup, schedule (tested only partly)

---

## 6. Phases plan (agreed with the user)

The user gave a large list of requirements (forgot password, Instagram-style home, right side settings, profile fixes, Tag & Grow, Follow/Message, notifications, Tinder-style Mingle, messenger, glass/blur navigation, final checks). Work them in these phases. Finish and test one phase before starting the next.

**Phase 1 - Account basics (first, in progress next)**
- Forgot password: the complete flow works (request email, email link opens reset page, new password + confirm (min 8), success, login with new password). Test email delivery (Supabase Auth email settings / SMTP if rate limited).
- Profile counters: followers, following, posts show the real numbers; new accounts show 0; no wrong temporary numbers while the profile loads (show a placeholder or loader until real data is in).
- Remove the blue verification badge everywhere (profile, cards, search, messages) and remove the `verified` feature from the UI.
- Profile actions: remove the Share button where it is wrong. Show **Follow / Following** and **Message** (Instagram style) on other users' profiles. Follow creates or removes the `follows` row.
- Message button opens the one-to-one chat with that user.

**Phase 2 - Settings and navigation**
- Right-side panel on mobile (slides in from the right): Settings, Account management, Saved posts, Notifications, Privacy and security, Log out. Every item must work (Saved opens real saved posts; Log out signs out and returns to login).
- Logout must be inside Settings (also keep it reachable from the panel).
- "Tag & Grow" (name can be changed): a settings option where the user writes a short custom text and chooses whether it shows on the profile. Optional, off by default. Store in a new column (migration 023).

**Phase 3 - Notifications and counters**
- Notifications created by database triggers for: new follower, like, comment, message, and other relevant actions (mention, match). Check each trigger.
- Counters update correctly (Tingles badge, chat unread, profile counts).

**Phase 4 - Instagram-style home and layout**
- Home page layout like Instagram: feed column, right column (suggestions), bottom menu on mobile, side menu on laptop and desktop.
- Modern icons (Home, Search, Heart/Mingle, Messages, Create, Profile).
- Glass effect: nav bars and top bars with slight transparency and `backdrop-filter: blur(...)`, subtle, not fully solid.
- Responsive on mobile, laptop and desktop. Images keep their aspect ratio.

**Phase 5 - Mingle (Tinder-style)**
- Swipe left (skip) and right (like) with touch and mouse drag. Buttons also work.
- Images fit without distortion (object-fit cover/contain, correct aspect).
- Likes count: when people like a profile, the total is stored and shown on that profile (for example 2 likes, then 3). Count comes from `mingle_swipes`. Keep it in sync everywhere it is shown.
- Mingle and the social feed must not interfere with each other.

**Phase 6 - Full test and polish**
- Test every button and icon on mobile, laptop and desktop.
- Check counters, following, messaging, liking, saving, sharing, password reset, settings, swipe, and responsive layout.
- Remove leftover unused code and stub files if they cause confusion.

**Ongoing (not phased)**
- Restore from Google Drive backup (after Phase 6 or when the user asks).
- Mute chat notifications.
- TURN server for calls on strict networks.
- Call security (private signalling channels).
- Realtime updates for group member removal and group photo/name changes.
- Full country list (about 250) for the registration dropdowns (currently about 100).
- Community section page (registration has the option already).
- Admin page with real server-side checks.

---

## 7. Known issues and notes

- `messages.html` has many functions in one inline script. `messages-sync.js` overrides some of them (for example `window.renderMessages`, `window.openChat`, `window.openGroupInfo`, `window.startCall`, `window.endCall`, `window.shareLocation`, `window.handleAttachment`). The render chain: pin wrapper, then signing/poll wrapper, then voice-record wrapper, then inline `renderMessages`. If a feature behaves like an old version, look for an older definition or a wrong script order.
- Chat position: inline `renderMessages` scrolls to the bottom. `keepLatestVisible` (messages-sync) and `stickToBottom` (messages.html) control it.
- `messages.html` CSS: the chat font rule must skip icons (`*:not(i)`), or Font Awesome icons show as empty boxes.
- Mobile messenger: `messages.html` has mobile rules at the end of its `<style>` (keep the message box above the bottom menu). A rule hides the bottom menu while a chat is open (`:has()` selector; needs modern Chrome).
- `saved.html`: inline script uses `GymingleConfig` and `handleLogout` from other files; a `/* global */` comment silences the editor warning.
- Group member removal and group name/photo changes show after reload (not realtime).
- Member change history and group info load when the screen opens.
- Message history in the chat loads the latest 1000 rows. Backup and export use loaded messages.
- Calls on the same PC: two browsers share the same camera and mic. Test on two devices.
- Google sign-in for backup works only from an authorized origin. `https://webapp.gymingle.com` must be in the Google Cloud authorized JavaScript origins.
- Backup schedule needs the browser open. Google token lasts 1 hour.
- Chrome on Windows: the Tracking Prevention warnings in Console are not app errors.
- Edge: "Ask Edge to help me write" can be turned off in `edge://settings`.
- Never commit secrets. Only the anon key and the public Google client ID are in the code.

---

## 8. Commands used most (for the user)

Commit in the webapp repo (`D:\gymingle-final\webapp`):
```
cd D:\gymingle-final\webapp
git add -A gymingle-app-main
git status -s
git commit -m "Short message in English"
git push origin main
```

Commit in the source repo (`D:\gymingle-final\we-main`):
```
cd D:\gymingle-final\we-main
git add -A gymingle-app
git status -s
git commit -m "Short message in English"
git push origin main
```

Website repo (`D:\gymingle-final\gymingleo`):
```
cd D:\gymingle-final\gymingleo
git add index.html blog.html
git commit -m "Short message in English"
git push origin main
```

Check the latest commit on GitHub:
```
git --no-pager log --oneline -1 origin/main
```

---

## 9. Working rules for Claude

- Reply to the user in **Roman Urdu** (Urdu written in Latin letters). Keep explanations short and step by step.
- All code, SQL and file comments must be in English.
- Give complete files (or the exact function to replace, with its start and end markers). Name the target path in both repos when the same code is needed in both.
- Be honest about what was not tested. Never claim a feature works until the user has confirmed it.
- Ask one question at a time, only when really needed.
- Do not reveal secrets or ask for them.
- Do not mention the internal memory system or any memory snapshot to the user.
- When a step is complete, update section 5 (Progress) here.