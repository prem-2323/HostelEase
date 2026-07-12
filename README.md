# 🏠 HostelEase — Smart Hostel Management System

## 📌 Problem Statement

Managing a large hostel manually is chaotic. Students struggle with marking attendance, checking mess menus, applying for leave, and reporting issues. Wardens and admins have no centralized dashboard to monitor room occupancy, approve/reject leave requests, or broadcast announcements. Gatekeepers lack a digital system to verify student identities and track entry/exit. Existing solutions are either too expensive, too complex, or lack essential features like **face recognition**, **GPS-based attendance**, and **role-based dashboards**.

Traditional pen-and-paper or basic digital systems lead to:

- **Attendance fraud** — students mark attendance without being physically present
- **Delayed leave approvals** — paper forms get lost or stuck
- **No real-time communication** — announcements are pinned on physical boards
- **Inefficient gate management** — no way to verify if a student has valid leave
- **No complaint anonymity** — students fear reporting issues
- **Mess menu confusion** — no centralized digital menu or voting

## 💡 Solution

**HostelEase** is a full-stack, role-based hostel management mobile/web application that digitizes and automates the entire hostel workflow. It provides three distinct interfaces — one for **Students**, one for **Admins**, and one for **Gatekeepers** — all connected to a single backend.

### How it solves each problem:

| Problem | Solution |
|---------|----------|
| Attendance fraud | **GPS geofencing** + optional **face recognition** ensures students are physically inside the hostel premises |
| Leave management | Students apply digitally; admins approve/reject instantly; PDF passes auto-generated |
| Communication | Real-time **announcements** board visible to all students |
| Gate verification | Gatekeeper scans student ID / leave pass; face recognition verifies identity |
| Anonymous complaints | Students can submit complaints anonymously; admins see and resolve them |
| Mess menu | Digital mess menu with **daily voting** so students can choose preferred dishes |
| Role-based access | Three separate navigation stacks — each user sees only what their role needs |

## ✨ Features

### 👨‍🎓 Student
- Register / Login with JWT authentication
- GPS-based attendance marking (geofenced to hostel location)
- Face recognition for attendance & gate pass verification
- Digital mess menu with daily dish voting
- Apply for leave (single / multiple days)
- View leave status and download PDF pass
- Submit anonymous complaints
- View announcements from admin
- Profile management & password change

### 🛡️ Admin
- Dashboard with overview cards (students, rooms, pending leaves, complaints)
- Manage rooms (add, capacity, occupancy tracking)
- Manage announcements (create, edit, delete)
- Approve / Reject leave requests with remarks
- View and resolve complaints
- View attendance reports
- Manage hostel settings & unique hostel code
- Student list with search & filters

### 🚪 Gatekeeper
- View today's expected leave/outing students
- Verify student identity via face recognition
- Mark entry/exit with timestamps
- Face registration for new students at gate
- View active leave passes

### 🔐 Cross-Cutting
- **JWT-based authentication** with role-based navigation
- **Face recognition** using face-api.js (TensorFlow.js)
- **GPS geofencing** for attendance validation
- **PDF generation** for leave passes (pdfkit)
- **QR code** support (optional)
- **WebSockets** for real-time updates
- **Responsive** — works on Web, Android, and iOS

## 🏗️ Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | Expo (React Native), TypeScript, React Navigation, TanStack React Query, Reanimated |
| **Backend** | Express.js, TypeScript, Mongoose, JWT (jsonwebtoken + bcryptjs) |
| **Database** | MongoDB (primary), PostgreSQL via Drizzle ORM (schema defined) |
| **Face Recognition** | face-api.js, TensorFlow.js, canvas, sharp |
| **Real-time** | WebSocket (ws) |
| **PDF** | pdfkit |
| **Misc** | Helmet, Morgan, Express Rate Limit, Zod validation |

## 📁 Project Structure

```
├── client/                     # Expo / React Native frontend
│   ├── components/             # Reusable UI components (16)
│   ├── config/                 # API configuration
│   ├── constants/              # Hostel codes, theme, colors
│   ├── contexts/               # AuthContext (login/logout/register)
│   ├── hooks/                  # Custom hooks (5)
│   ├── lib/                    # Utility modules (query-client, logger)
│   ├── navigation/             # 4 navigators (Admin, Gatekeeper, Student, Root)
│   ├── screens/
│   │   ├── admin/              # 16 admin screens
│   │   ├── student/            # 10 student screens
│   │   ├── gatekeeper/         # 3 gatekeeper screens
│   │   └── AuthScreen.tsx      # Login / Register screen
│   └── theme/                  # Design system tokens
├── server/                     # Express.js backend
│   ├── config/                 # Environment config, validation
│   ├── middleware/             # Auth middleware, role guard, security
│   ├── models/                 # 23 Mongoose models (User, Room, Attendance, etc.)
│   ├── routes/                 # 20 route modules (auth, attendance, leave, etc.)
│   ├── services/               # Face recognition, gate curfew monitor, etc.
│   ├── scripts/                # Utility & seed scripts
│   ├── templates/              # Landing page HTML
│   └── public/                 # Static assets (menu images)
├── shared/                     # Shared Zod schemas & Drizzle ORM schema
└── server/weights/             # Face recognition model binaries
```

## 🚀 Getting Started

### Prerequisites

- **Node.js** >= 20
- **MongoDB** (local or Atlas)
- **npm**

### Installation

```bash
# 1. Clone the repository
git clone <repo-url>
cd HostelEase

# 2. Install dependencies
npm install

# 3. Create .env file
# (MONGODB_URI, JWT_SECRET, PORT=5001)
```

### Running Locally

```bash
# Start both frontend and backend
npm run all:dev

# Or start them separately:
npm run dev          # Frontend (Expo) on http://localhost:8081
npm run server:dev   # Backend on http://localhost:5001
```

### Seeding Test Users

```bash
npx tsx server/scripts/seed-test-users.ts
```

Test credentials after seeding:

| Role | Register ID | Password |
|------|-------------|----------|
| Student | `STU001` | `password123` |
| Admin | `ADM001` | `password123` |
| Gatekeeper | `GTK001` | `password123` |

### Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Expo dev server |
| `npm run server:dev` | Start backend with hot-reload |
| `npm run all:dev` | Run both concurrently |
| `npm run server:build` | Build backend for production |
| `npm run server:prod` | Run production backend |
| `npm run lint` | Run ESLint |
| `npm run check:types` | TypeScript type-check |

## 📊 Architecture

```
┌──────────────┐      ┌──────────────┐      ┌──────────┐
│   Frontend    │─────▶│   Backend    │─────▶│ MongoDB  │
│  (Expo / RN)  │      │  (Express)   │      │          │
│  :8081        │◀────│  :5001       │◀────│          │
└──────────────┘      └──────────────┘      └──────────┘
       │                      │
       │              ┌───────┴────────┐
       │              │  Face Recog.   │
       │              │  (face-api.js) │
       │              └────────────────┘
       │
  ┌────┴────┐
  │  JWT    │
  │  Auth   │
  └─────────┘
```

- **Frontend** communicates with backend via REST APIs (localhost:5001)
- **Database** stores users, rooms, attendance, leave requests, complaints, etc.
- **Face recognition** models run server-side for identity verification
- **GPS geofencing** runs client-side to verify attendance location
- **JWT tokens** manage session and role-based access

## 📎 Proof / Reference Document

https://drive.google.com/file/d/1GnmGQiKT5ZncIJnBsJWra1Q-wwBJD_DB/view?usp=sharing

## 📄 License

This project is licensed under the MIT License.
