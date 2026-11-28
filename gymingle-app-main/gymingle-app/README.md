# Gymingle

Gymingle is a fitness social web app, similar to Instagram, with a built-in messenger. Users sign up, build a profile, share fitness posts, follow each other, find training partners in **Mingle**, get notifications in **Tingles**, and chat one-to-one or in groups with text, media, stickers, polls, events, and voice or video calls.

- **Frontend:** static HTML, CSS and vanilla JavaScript (no framework, no build step)
- **Backend:** Supabase (Auth, Postgres, Realtime, Storage, Row Level Security)
- **Calls:** WebRTC, with signalling through Supabase Realtime
- **Icons:** Font Awesome 6.4.0 · **Fonts:** Inter, Montserrat, Noto Color Emoji (Google Fonts)

---

## Features

### Accounts
- Email and password sign-up and login, Google sign-in
- Forgot password and reset link
- Profile (name, username, bio, date of birth, interests, hashtags, teach and learn, links, privacy)
- Avatar upload

### Feed and social
- Create posts with images and videos
- Home feed with likes and comments
- Follow and unfollow, other users' profiles
- Saved posts
- Search users, hashtags and locations (typing search, tabs, recent searches)

### Mingle
- Swipe-style cards from real profiles, like and skip, mutual match popup
- Filters: gender, age, distance, fitness goal, interests

### Tingles (notifications)
- Likes, comments, follows, messages and matches
- Message previews (text, Photo, Video, Voice message, and more)
- Mark as read, follow back, click to open the chat or profile
- Sidebar badge with the real unread count

### Messenger
- **One-to-one chat:** realtime messages, read ticks, online status, reply, reactions, edit once, forward, pin (24 h / 7 d / 30 d), delete for everyone (15 minutes) or for me
- **Media:** photos, camera photos, videos with thumbnails, documents (PDF, Word, Excel, PowerPoint, text), voice messages, audio files
- **Private attachments:** files are shown through short-lived signed links
- **Stickers and emoji:** WhatsApp-style emoji picker (search, categories, Recents) with Google Noto artwork; emoji stickers; bubble-less stickers and large emoji
- **Polls:** question and options, one vote per person, percentages
- **Events:** title, date and time, place
- **Contact sharing:** send a Gymingle profile card
- **Groups:**
  - Create a group and choose members
  - Group photo with crop and zoom, view full-size pictures
  - Description and name editing
  - Admins: make admin, dismiss admin, remove members, add members
  - Privacy: only admins can send messages, only admins can edit group info (enforced in the database)
  - Media, links and docs, starred messages, chat theme, member change history, export chat, clear chat for me, exit group
- **Calls:**
  - Voice and video calls, one-to-one
  - Group voice and video calls for up to 4 people (each pair connects directly)
  - Call duration is logged in the chat

### Other
- Light and dark theme
- Chat opens at the latest message; the date chip shows the day of the messages
- Camera capture, voice recording with waveform

---

## Project structure

```
README.md                       This file
gymingle-app/
├── CLAUDE.md                   Project memory and working notes
├── index.html, login.html, forgot-password.html, reset-password.html
├── dashboard.html              Home feed
├── search.html                 Search
├── mingle.html                 Mingle cards
├── messages.html               Messenger (chat, group info, call screen, emoji panel)
├── profile.html                Own and other profiles
├── create.html                 Create post
├── notifications.html          Tingles
├── saved.html                  Saved posts
├── settings.html               Edit profile
├── admin.html                  Admin placeholder (read-only counts)
├── service-worker.js           Exists, not registered yet
├── css/                        Stylesheets
├── images/                     Logos
├── js/
│   ├── config.js               Supabase client setup
│   ├── auth-guard.js           Redirects logged-out users, logout
│   ├── messages-sync.js        Chat logic: messages, attachments, groups, calls, emoji
│   ├── notifications-sync.js   Tingles
│   ├── mingle-sync.js          Mingle
│   ├── search-sync.js          Search
│   ├── profile-sync.js         Profile and settings
│   ├── dashboard-sync.js       Feed
│   └── ...                     Other page scripts and older stubs
└── supabase/migrations/        Database files, run in order (see Setup)
```

---

## Setup

### 1. Supabase project
1. Create a project at https://supabase.com.
2. In **Project Settings > API**, copy the **Project URL** and the **anon (publishable) key**.
3. Put them in `gymingle-app/js/config.js`. **Never** put the `service_role` key in frontend code.

### 2. Database
Run the SQL files in `gymingle-app/supabase/migrations/` in the **SQL Editor**, in this order:

`000_base_tables` → `001_profiles` → `002_rls_existing_tables` → `003_mingle` → `004_messages_realtime` → `005_replies_reactions` → `006_message_pins` → `007_edit_message` → `008_edit_once` → `009_chat_images` → `010_chat_media` → `011_delete_for_everyone` → `012_message_hidden` → `013_profile_fields` → `014_storage_avatars_posts` → `015_notifications` → `016_private_chat_attachments` → `017_notifications_fixes` → `018_poll_votes` → `019_groups` → `020_group_admins` → `021_group_phase1`

Saving a file does not change the database. Each file must be run in the SQL Editor.

### 3. Auth settings
- In **Authentication > URL Configuration**, add your local and live redirect URLs, for example `http://127.0.0.1:5500/gymingle-app/reset-password.html`.
- For Google sign-in, enable the Google provider and add the redirect URL.
- For reliable email delivery, set up a custom SMTP provider (the built-in email service has a low hourly limit).

### 4. Run locally
1. Open the repo folder in VS Code.
2. Open `gymingle-app/` and start **Live Server** ("Go Live").
3. Visit `http://127.0.0.1:5500/gymingle-app/`.

Use a clean browser profile or Ctrl + F5 after code changes.

---

## Testing

Use **two accounts** (or two devices) for chat, notifications, groups and calls.

- Sign up, login, forgot password
- Profile and settings save, avatar upload, post with image or video
- Search, Saved, Mingle like/skip and match
- One-to-one chat: text, photo, video, voice, sticker, poll, event, reply, reaction, pin, delete
- Tingles: notification and click to open the chat
- Group: create, group photo crop, admins, privacy settings, member menu, group media, starred messages
- Calls: one-to-one voice and video; group voice and video with 3 people
- Edge and Chrome (Edge may need Tracking Prevention set to Basic)

---

## Known limitations
- Calls use Google's public STUN servers only. Calls on strict networks (corporate or some mobile carriers) need a TURN server.
- Group call invites can be sent to anyone who knows a user id; a call only connects after the person accepts. Stronger call security (private channels) is planned.
- Member removals and group name or photo changes appear after reload.
- Group change history and member lists load when the group info screen opens.
- Chats load the latest 1000 messages.
- Chat theme, starred messages and mute are stored on the device (localStorage) or per user.
- Chat backup to Google Drive is planned, not built yet.
- The admin page is a placeholder.

---

## Roadmap
1. Testing of all features with two accounts
2. Google Drive backup of chats (text first, media optional)
3. Mute chat notifications
4. TURN server for calls
5. Realtime group updates
6. Full admin panel with server-side checks

---

## Security notes
- Only the anon key is used in the browser; access is controlled by Row Level Security.
- Chat attachments are private and shown through signed links.
- Group admin rules are enforced in the database, not only in the app.
- Do not commit secret keys or passwords to the repository.

---

## Contributing and Git
- Work on `main`. Commit with a short message, then push: `git push origin main`.
- Keep backups (GitHub commits) before large changes.
- Each database change goes in `supabase/migrations/` with the next number.

---

## Credits
- Icons: Font Awesome
- Emoji artwork: Google Noto Color Emoji (open source, via emoji-datasource-google)
- Backend: Supabase