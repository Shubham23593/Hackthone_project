# HABITERRA

HABITERRA is a campus productivity application for students. It combines task planning, focused study sessions, learning review, progress analytics, and a persistent reward world in one application.

live link: https://habiterra-platform.vercel.app/

## Problem

Students often manage assignments, study time, learning review, and personal routines across separate tools. It can be difficult to choose a useful next task, sustain a study routine, and understand whether planned work matches the time actually available.

## Solution

HABITERRA provides one account-based workspace for planning and tracking study activity. It helps students organize tasks, run focus sessions, review learning material, and reflect on productivity patterns. Completing work can earn in-app coins and progress in a customizable island world.

## Main Features

- Email and password registration, sign-in, and password reset.
- Onboarding for student goals and availability.
- Task creation, prioritization, postponement, completion, and AI-assisted task breakdown.
- Focus sessions linked to tasks, with pause, resume, completion, and progress tracking.
- Smart Notes for typed or uploaded plain-text/Markdown notes, Gemini-assisted flashcard suggestions, recall quizzes, and topic mastery review.
- Consistency check-ins and recovery missions.
- Analytics for focus, task completion, workload, and productivity patterns.
- Day, week, and month task planning with schedule proposals, conflict checks, manual block locking, and availability-aware planning.
- Transparent workload guidance based on due work, time availability, priorities, postponements, recent activity, and check-ins.
- Reviewable AI task breakdowns with editable, ordered subtasks and dependency links.
- Study pattern summaries for focus, task estimates, postponements, weekly activity, flashcard reviews, and quizzes.
- Home daily missions and a Knowledge Garden that grows from actual flashcard reviews and quiz attempts.
- An accountability mentor and recommendations grounded in student activity.
- An in-app wallet, achievements, marketplace, inventory, and persistent world builder.
- Google Calendar two-way sync and `.ics` import/export for individual calendars.
- Server-timed Web Push reminders for scheduled blocks and focus timer completion, including when the HABITERRA tab is closed.

## Decision Logic and AI

The application uses server-side rules and analytics to calculate task priorities, focus and workload summaries, study recommendations, learning review timing, rewards, and city placement validity. Analytics include explainable rules and trend calculations based on stored student activity.

Scheduling proposals account for task urgency, estimates, dependencies, existing commitments, and the student's check-in energy. Students review proposed schedule changes, and manually locked blocks are protected. The workload score is a planning aid, not a medical assessment. Missed days and rest do not reduce island energy, consistency score, coins, inventory, or earned streak progress. Daily mission rewards are calculated on the server and use unique wallet transaction keys; project subtasks receive smaller coin rewards than standalone tasks.

Knowledge Garden growth is stored on the existing world record. Flashcard reviews add one point; quizzes add three points when at least 60% correct and one point otherwise. Garden points only increase. Achievement thresholds are awarded once per account. Daily mission rewards are awarded once per user, local date, and mission key.

Gemini is used for selected features such as mentor responses, task breakdown, and narrative explanations of calculated metrics. These requests use `GEMINI_API_KEY` on the backend. Where a feature has a deterministic fallback, the application can return fallback results when the key is absent or the AI service is unavailable. AI responses do not directly change the wallet or world state; state-changing actions are handled through application APIs.

## Technology

- **Frontend:** Next.js App Router, React, TypeScript, Tailwind CSS, TanStack Query, React Hook Form, Zod, Framer Motion, and Recharts.
- **Backend:** Node.js, Express, TypeScript, Mongoose, and MongoDB.
- **Authentication:** Email and password with bcrypt password hashing and signed authentication cookies. Google sign-in is not implemented.
- **AI:** Google GenAI SDK with Gemini, configured through a server-side API key.

## Repository Structure

```text
frontend/
  src/app/             Application routes and pages
  src/components/      Shared UI and world canvas components
  src/lib/              API client, asset registry, and utilities
  public/assets/        Local visual assets
backend/
  src/controllers/      HTTP request handlers
  src/models/           Mongoose data models
  src/routes/           API route registration
  src/services/         Application, analytics, and AI logic
  src/validators/       Request validation schemas
  src/tests/            Backend integration tests
```

## Run Locally

### Requirements

- Node.js and npm
- MongoDB running locally, or an accessible MongoDB connection string

### Backend

In a terminal:

```bash
cd backend
npm install
```

Copy `backend/.env.example` to `backend/.env` and set the values for your environment. Then start the API:

```bash
npm run dev
```

By default, the API listens on `http://localhost:5000`, and its health endpoint is `http://localhost:5000/api/health`.

### Frontend

In another terminal:

```bash
cd frontend
npm install
```

Copy `frontend/.env.example` to `frontend/.env.local` if you need to change the API address. Then start the web application:

```bash
npm run dev
```

By default, open `http://localhost:3000`.

## Configuration

### Backend (`backend/.env`)

| Variable | Purpose | Default or requirement |
|---|---|---|
| `PORT` | API listening port | `5000` |
| `NODE_ENV` | Runtime environment | `development` |
| `MONGODB_URI` | MongoDB connection string | Local `habiterra` database |
| `JWT_SECRET` | Secret used to sign authentication tokens | Required in production; use a private random value |
| `JWT_EXPIRES_IN` | Token lifetime | `7d` |
| `FRONTEND_URL` | Allowed frontend origin for credentialed API requests | `http://localhost:3000` |
| `GEMINI_API_KEY` | Gemini API key for optional AI features | Optional; AI-backed features may use fallbacks |
| `COOKIE_SECURE` | Whether authentication cookies require HTTPS | `false` locally; enable for HTTPS deployment |
| `BACKEND_PUBLIC_URL` | Public backend origin used for the Google OAuth callback | `http://localhost:5000` locally |
| `GOOGLE_CALENDAR_CLIENT_ID` | Google OAuth web client ID | Optional until Calendar is connected |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | Google OAuth web client secret | Optional until Calendar is connected |
| `GOOGLE_CALENDAR_REDIRECT_URI` | Exact callback URL registered in Google Cloud | Defaults to `${BACKEND_PUBLIC_URL}/api/calendar/google/callback` |
| `VAPID_PUBLIC_KEY` | Web Push application server public key | Generate once and keep stable |
| `VAPID_PRIVATE_KEY` | Web Push application server private key | Keep private; never commit |
| `VAPID_SUBJECT` | Contact for Web Push providers | A `mailto:` address or HTTPS URL |

### Frontend (`frontend/.env.local`)

| Variable | Purpose | Default |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Backend API base URL | `http://localhost:5000/api` |

Do not commit `.env`, `.env.local`, or secret API keys. The example files contain placeholders only.

### Google Calendar and server reminders

To enable Google Calendar, create an OAuth client in Google Cloud with the Calendar Events scope and add the callback URL shown by `BACKEND_PUBLIC_URL` to its authorized redirect URIs. Set the three `GOOGLE_CALENDAR_*` variables on the backend. Users connect from **Settings → Calendar & reminders**. Google events become busy blocks; scheduled HABITERRA tasks are created or updated in the Google primary calendar. The backend automatically syncs connected accounts about every five minutes, and users can also start a sync immediately from Settings.

To enable reminders, create a VAPID P-256 key pair and set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` on the backend. Each user enables notifications in Settings once per device. The long-running backend checks scheduled task starts/ends and active focus timers every 15 seconds and sends a push through the device's service worker. The backend must run as an always-on Node process; serverless instances that stop between requests cannot run the reminder worker. Push delivery requires HTTPS in production and browser/device notification permission. The local development VAPID pair is stored only in the ignored `backend/.env` file and is not part of this repository.

## Tests and Checks

From `backend/`:

```bash
npm run typecheck
npm test
```

The backend test suite contains API journey, intelligence, and reward integration tests. It expects MongoDB to be available at the test connection configured in the test files.

From `frontend/`:

```bash
npm run lint
npx tsc --noEmit
```

The world coordinate conversion regression cases are in `frontend/src/lib/worldCoordinates.test.ts`.

GitHub Actions runs the backend and frontend audits, type checks, tests, and production build on pushes and pull requests to `main`.

## Deployment Notes

The repository contains the application source and local-development instructions. A public deployment URL and hosting-provider configuration are not defined here. To deploy the application, provide a reachable MongoDB database, configure the backend environment variables, set `FRONTEND_URL` to the deployed web origin, set `NEXT_PUBLIC_API_URL` to the deployed API base URL, and use HTTPS with secure cookies. Keep all private keys on the backend.

## Assumptions and Scope

- HABITERRA is designed for individual student productivity workflows; institutional single sign-on and campus system integrations are not included.
- Email/password accounts are the supported authentication method.
- Password reset tokens are returned only in development. Production email delivery is not configured, so production password reset requires an email provider integration before it can deliver reset links.
- Productivity insights are based on activity recorded in HABITERRA and should be interpreted as planning aids, not academic or health assessments.
- Smart Notes uploads currently accept `.txt`, `.md`, and `.markdown` files; PDF and Word document text extraction is not included.
- AI features are optional and may use deterministic fallback behavior when Gemini is not configured or unavailable.
- In-app coins and world items are application rewards, not monetary currency.
