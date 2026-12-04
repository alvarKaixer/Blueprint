<div align="center">

<img src="public/fey.gif" alt="Fey — The Blueprint Mascot" width="128" />

# The Blueprint

**The social study companion built for students to study smarter, share notes, and make friends on campus.**

[![React 19](https://img.shields.io/badge/React-19-0066CC?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-0D2558?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-1D4ED8?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-0284C7?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres-059669?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Vercel](https://img.shields.io/badge/Vercel-Ready-091A3E?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/)

</div>

---

## Screenshots

<p align="center">
  <img src="docs/screenshots/welcome-desktop.png" alt="The Blueprint — Desktop Web Experience" width="76%" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/welcome-mobile.png" alt="The Blueprint — Mobile PWA Experience" width="20%" />
</p>

<p align="center">
  <em>Full-screen responsive web app &amp; installable mobile PWA with Fey, 3D architectural blueprint visuals, and smooth blur-spring animations.</em>
</p>

---

## Key Features

### Social Campus & Messaging
- **Home Social Feed**: Post updates about your day or study grind with **text, compressed photos, or short videos**, choose **Everyone** or **Friends Only** visibility, tag study vibes, like posts (with a **Liked by** viewer), and comment.
- **24-Hour Stories**: Share **Photo, Video, or Gradient Text Stories** from Home or Profile with a full-screen Instagram-style Story Viewer, ambient backdrop, and keyboard navigation.
- **1-on-1 Direct Messages, Circle Group Chats & Global Lounge**:
  - Share **pictures, downloadable files (PDF, `.pptx`, `.docx`, etc.), clickable links, and study decks**.
  - Full modern messaging controls: **Reply, Edit, Unsend, Emoji Reactions (`❤️ 😂 🔥 👍 😮 👏`), and Live Typing Indicators**.
  - **Live Shared Circle Decks**: Open and study shared decks right inside a Circle GC while seeing **who is studying the deck live**.
- **Global User Search & Profiles Everywhere**: Tap any user anywhere to view their **custom Banner, Bio, School, Course, Online / Last Online status**, recent posts, add them as a friend, or send a DM.
- **Special Role Badges & Dev Powers**: Verified checkmarks for **`DEV`**, **`VIP`**, **`MOD`**, and **`Verified`** roles, with in-app role & XP management for developers.

### Community Decks & Study Engine
- **Community Decks Library**: Publish your decks to **Public** or **My University Only**, browse by **⭐ Top Starred** or **Newest**, study live with flashcards/notes, and save copies straight to your Subjects.
- **PDF, PowerPoint & Notes Studio**: Drag-and-drop **PDFs (up to 50 MB)**, **`.pptx` slides**, **photos**, or **Quizlet terms** to generate structured Study Guides and Active-Recall Flashcards.
- **Feynman Voice & Text Practice with Fey**: Teach concepts out loud to **Fey** (natural English + Filipino/Taglish neural voice), get instant Gap Reports, and take Mastery Quizzes.
- **Study Reels**: Swipe through TikTok-style vertical study cards generated from your notes with optional live narration.
- **Blueprint Tower Battles**: Turn any deck into a playable 3-stage challenge (solo, 1v1 duels, or Circle Group Battles).
- **Blueprint 3D Flip-Clock Pomodoro**: Mechanical split-flap timer (`Focus 25`, `Deep 50`, `Break 5`, `Rest 15`) with Zen fullscreen mode, completion chime, and automatic `+30 XP` rewards.
- **Philippine Schools Onboarding & Leaderboards**: Searchable PH universities & high schools with live student counts, **My School** campus rankings, Friends, Global, and Schools leaderboards.

---

## Architecture

```text
Blueprint/
├── api/
│   └── index.js                   # Vercel serverless entry point
├── docs/
│   └── screenshots/               # Desktop & mobile README previews
├── public/
│   ├── avatars/                   # 8 collectible Fey avatar skins
│   ├── fey*.gif                   # Animated Fey mascot states
│   ├── manifest.webmanifest       # PWA manifest
│   └── sw.js                      # Service worker
├── server/
│   ├── index.js                   # Express API server & route orchestration
│   ├── aiRouter.js                # Multi-provider AI router (Groq / Gemini / OpenRouter)
│   ├── auth.js                    # Scrypt password hashing & HMAC session tokens
│   ├── db.js                      # Core users, materials, topics & sessions persistence
│   ├── socialDb.js                # Friends, circles, global chat, leaderboards & presence
│   ├── feedDb.js                  # Home social feed, likes, comments & 24h stories
│   ├── dmDb.js                    # 1-on-1 private direct messages
│   ├── communityDecksDb.js        # Public & campus shared decks with stars
│   ├── chatExtras.js              # Reply, edit, unsend, reactions & live typing state
│   ├── studyTools.js              # PDF/PPTX extraction, chunking & study generators
│   ├── ttsPool.js                 # Lightweight neural English & Taglish TTS
│   ├── prompts.js                 # Structured AI prompt builders
│   └── demoBrain.js               # Zero-key offline fallback brain
├── src/
│   ├── App.tsx                    # Main full-screen shell, tabs, profile & modals
│   ├── index.css                  # Blueprint theme, 3D flip-clock & blur-spring motion
│   ├── types.ts                   # Shared TypeScript interfaces
│   ├── components/
│   │   ├── StudyFeed.tsx          # Home social feed, 24h stories & Liked-by modal
│   │   ├── CommunityDecksHub.tsx  # Public & university decks library with stars
│   │   ├── SocialHub.tsx          # Decks, DMs, Circles, Global Chat, Friends & Ranks
│   │   ├── DirectMessageModal.tsx # 1-on-1 private chat window
│   │   ├── SharedDeckModal.tsx    # Live collaborative flashcard & notes viewer
│   │   ├── ChatMessageActions.tsx # Reply, edit, unsend, reactions & typing indicator
│   │   ├── UserProfileModal.tsx   # User profile pop-up, Add Friend, DM & Dev powers
│   │   ├── GlobalUserSearchModal.tsx # Global student search
│   │   ├── FlipPomodoro.tsx       # Blueprint-themed 3D split-flap Pomodoro timer
│   │   ├── StudyToolsStudio.tsx   # PDF / PPTX / Notes -> Guides & Flashcards
│   │   ├── DoomscrollFeed.tsx     # Vertical TikTok-style Study Reels
│   │   ├── BlueprintGame.tsx      # Interactive Blueprint Tower game
│   │   ├── BlueprintWorld3D.tsx   # Three.js architectural background world
│   │   ├── FeynmanStage.tsx       # Voice/text Feynman study session with Fey
│   │   ├── WelcomeModal.tsx       # Animated onboarding & PH school selector
│   │   └── ...                    # Avatar picker, quizzes, gap reports & settings
│   └── lib/
│       ├── api.ts                 # Typed frontend API client
│       ├── mediaHelpers.tsx       # Image compression, URL linkifier, banners & presence
│       ├── phInstitutions.ts      # Philippine universities & high schools catalog
│       ├── offlineBrain.ts        # Compact in-browser WebGPU offline mode (~320 MB)
│       ├── voice.ts               # Neural TTS playback & speech recognition
│       ├── motion.tsx             # Scroll reveal & 3D tilt utilities
│       ├── folders.ts             # Subject folder management
│       └── levels.ts              # XP & Architect rank progression
└── supabase/
    └── schema.sql                 # Complete idempotent PostgreSQL schema
```

---

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment
Copy `.env.example` to `.env` and fill in your keys:
```env
# AI Providers (at least one recommended; falls back to Demo Brain if omitted)
GROQ_API_KEY=
GEMINI_API_KEY=
OPENROUTER_API_KEY=

# Supabase (optional — automatically falls back to local JSON if omitted)
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=

# Session Signing Secret
AUTH_SECRET=change-me-to-a-long-random-secret
```

### 3. Setup Supabase (Optional Cloud Sync)
Paste [`supabase/schema.sql`](supabase/schema.sql) into your **Supabase SQL Editor** and run it once.

### 4. Run Locally
```bash
npm run dev
```
- **Web App**: `http://localhost:5173`
- **API Server**: `http://localhost:3001`

### 5. Production Build & Vercel Deploy
```bash
npm run build
```
The repository includes [`vercel.json`](vercel.json) and [`api/index.js`](api/index.js) for zero-config deployment to Vercel.
