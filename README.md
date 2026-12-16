# Smart Campus – AI Powered Event & Placement Management System

A full-stack college event, placement drive, QR + GPS attendance, automated absent-student reminder, and Claude AI voice-enabled assistant platform built with **React, Node.js/Express, and MySQL**.

---

## Project Structure

```text
smart-campus/
  frontend/
    src/
      components/   # Modal, ProtectedRoute, QrGeneratorModal
      context/      # AuthContext, ThemeContext (Light/Dark)
      hooks/        # useSpeechAssistant (Web Speech API)
      layouts/      # DashboardLayout (sidebar, notifications, profile)
      pages/        # Admin, Student, Events, Placements, Attendance, QR Scanner, AI Chat
      services/     # Axios API client with JWT & session expiration handling
      styles/       # global.css design system
  backend/
    config/         # MySQL connection pool
    controllers/    # auth, student, event, placement, admin, attendance, notification, ai
    jobs/           # node-cron automated absent-student reminder job
    middleware/     # JWT authenticate, role RBAC, rate limiters
    routes/         # Express REST endpoints
    services/       # emailService (Nodemailer), claudeService (Anthropic + Mock AI)
    utils/          # geo.js (Haversine), auditLogger.js, setupDb.js
  database/
    schema.sql      # smart_campus_db (10 tables with FKs, indexes, unique keys)
    seed.sql        # Sample Admin, Coordinator, 6 Students, Events, Placements
  README.md
```

---

## Step-by-Step Setup in VS Code

### 1. Open Project in VS Code
Open the folder:
`C:\Users\kotac\.gemini\antigravity\scratch\smart-campus`

### 2. Configure Environment Variables
1. Open `backend/.env` (created from `backend/.env.example`) and set your MySQL password:
   ```env
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=YOUR_MYSQL_PASSWORD
   DB_NAME=smart_campus_db
   JWT_SECRET=replace_with_a_strong_secret
   QR_SECRET=replace_with_a_qr_signing_secret
   ANTHROPIC_API_KEY=
   ```
   - Leave `ANTHROPIC_API_KEY=` blank to use **Mock AI Mode**, or paste your Anthropic key for live Claude responses.
   - Leave `SMTP_USER=` / `SMTP_PASS=` blank to use safe **Email Preview Mode** in the backend console, or fill in Gmail App Password credentials for real emails.

2. Verify `frontend/.env` contains:
   ```env
   VITE_API_URL=http://localhost:5000/api
   ```

### 3. Initialize & Seed MySQL Database
In a VS Code terminal:
```powershell
cd backend
npm install
node utils/setupDb.js
```

### 4. Start Backend & Frontend (Two VS Code Terminals)
**Terminal 1 (Backend API + Cron):**
```powershell
cd backend
npm run dev
```

**Terminal 2 (React Frontend):**
```powershell
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** in Chrome or Edge.

---

## Demo Accounts (Seeded Password: `Password@123`)

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@smartcampus.edu` | `Password@123` |
| **Placement Coordinator** | `coordinator@smartcampus.edu` | `Password@123` |
| **Student** | `aarav.sharma@smartcampus.edu` | `Password@123` |
| **Student** | `priya.patel@smartcampus.edu` | `Password@123` |

---

## How to Demonstrate Key Features

1. **QR + GPS Attendance:**
   - Sign in as Admin/Coordinator, open an **ACTIVE** event or placement, click **Use My Current GPS Location** if testing from your laptop, save, and click **QR Code** → **Generate Signed QR**.
   - Sign in as Student (`aarav.sharma@smartcampus.edu`), open **QR + GPS Scanner**, scan the QR (or paste the signed token), allow browser location permission, and click **Verify & Mark Present**.
   - Try scanning from far away or with an expired/duplicate token to verify backend rejection + **Attendance & Audit Logs**.
2. **Automated Absent Student Reminders:**
   - Seeded Event #3 (`Smart Campus Hackathon Briefing`) is `CLOSED` with registered students who have not marked attendance.
   - Click **Run Absent Reminder Job Now** on the Admin Dashboard (or wait for the 5-minute `node-cron` schedule) to mark them `ABSENT`, generate deduplicated notifications, and log email previews.
3. **Claude AI + Web Speech Voice Assistant:**
   - Open **AI Voice Assistant**, click **Speak** (grant microphone permission in Chrome/Edge) or type a question, and toggle **Read Aloud**.
