# Tutorly Frontend Server - Technical Documentation

---

**Document**: 03_Nodejs_Frontend.md  
**Last Updated**: November 23, 2026  
**Version**: 1.0.0  
**Author**: Tutrly Development Team  

---

## 📋 Table of Contents
- [Overview](#overview)
- [Quick Reference](#quick-reference)
- [System Architecture](#system-architecture)
- [Technology Stack](#technology-stack)
- [Application Structure](#application-structure)
- [Architectural Pattern](#architectural-pattern)
- [Core Components](#core-components)
- [Request Flow](#request-flow)
- [Authentication System](#authentication-system)
- [Session Management](#session-management)
- [API Integration](#api-integration)
- [Setup and Configuration](#setup-and-configuration)
- [Routes and Endpoints](#routes-and-endpoints)
- [Tailwind CSS (Local Build)](#tailwind-css-local-build)

---

## Overview

The **Tutorly Frontend Server** is a Node.js/Express.js web application that serves as the user-facing interface for the Tutorly tutoring management system. It acts as an intermediary between users (tutors and admins) and the Java Backend API, providing authentication, session management, and a rich web interface.

### Main Features
- ✅ Dual authentication system (Tutors and Admins)
- ✅ Session-based authentication with bcrypt password hashing
- ✅ Role-based access control (STAFF, GENERIC, ADMIN)
- ✅ Dynamic web interface with EJS templating
- ✅ Excel report generation for lessons and statistics
- ✅ Real-time data synchronization Java Backend API
- ✅ Comprehensive logging system with color-coded output
- ✅ Responsive design with modern CSS
- ✅ Client-side JavaScript for interactive features
- ✅ **Progressive Web App (PWA)** capabilities, with service worker caching and offline resilience
- ✅ **Internationalization (i18n)**: automatic English/Italian translation based on the browser's language, no manual switcher
- ✅ Calendar weekly-repeat prenotations and continuous multi-day/all-day notes
- ✅ Student evaluations (test marks) with per-student progress chart and running average
- ✅ STAFF-only Student Profile page: per-subject/tutor marks chart with toggleable lines, hours breakdown, prenotation management, and lesson-package (Pack) tracking with auto-assignment
- ✅ Availability page: tutor weekly schedules managed by STAFF, with GENERIC/STAFF-submitted presence/absence exception requests subject to STAFF approval - see [Availability Page](#availability-page)
- ✅ Ticketing page: admin support-ticket board (pick up, close with an optional comment) and a read-only, submit-capable board for STAFF/GENERIC tutors - see [Ticketing Page](#ticketing-page)

---

## Quick Reference

### Common Commands

| Command | Description |
|---------|-------------|
| `npm start` | Start server (HTTP on port 3000) |
| `npm run https` | Start server with HTTPS (port 3443) |
| `npm run dev` | Start with auto-reload (HTTP) |
| `npm run dev:https` | Start with auto-reload (HTTPS) |
| `npm test` | Run tests |
| `npm run generate-cert` | Generate self-signed SSL certificates |

### Key Routes

Tutor and admin sessions are two entirely separate session types (`tutorSession`/`isAuthenticated` vs. `adminSession`/`isAdmin`) - no route below is reachable from both. "Tutor" means any logged-in tutor-session role (`GENERIC`/`STAFF`/`GUEST`) unless narrowed.

| Route | Method | Description | Authentication |
|-------|--------|-------------|----------------|
| `/` | GET | Home page (redirects to /login or /home) | - |
| `/login` | GET | Tutor login page | Public |
| `/login` | POST | Process tutor login | Public |
| `/adminLogin` | GET | Admin login page | Public |
| `/adminLogin` | POST | Process admin login | Public |
| `/home` | GET | Dashboard | Tutor (incl. GUEST) |
| `/lessons` | GET | Lessons management | Tutor, not GUEST (`blockGuest`) |
| `/calendar` | GET | Calendar view | Tutor (incl. GUEST) |
| `/availability` | GET | Tutor weekly availability + exception requests | Tutor, not GUEST (`blockGuest`) |
| `/reports` | GET | Evaluations (student marks/tests, with per-student stats chart) | Tutor, not GUEST (`blockGuest`) |
| `/student/:id` | GET | Student profile (marks chart, hours, prenotations, lesson packages) | STAFF (any student), or GUEST (only their own assigned student) - see [GUEST Role Access Control](#guest-role-access-control) |
| `/admin` | GET | Admin panel | Admin only |
| `/staffPanel` | GET | Staff management | STAFF only (GENERIC is redirected to `/home`, GUEST blocked by `blockGuest`) |
| `/logout` | GET | Logout | Tutor |

### API Routes (Internal)

There is no generic `/api/students`/`/api/users` list route on the Node side - Node fetches those directly from the Java API server-side when rendering a page, rather than exposing its own passthrough route the browser could call. The rows below are real, representative examples; see the per-feature "API Endpoints - ..." sections further down for the full, accurate list.

| Route | Method | Description | Access |
|-------|--------|-------------|--------|
| `/api/lessons` | POST | Create new lesson | Tutor, not GUEST (`blockGuestApi`) |
| `/api/lessons/:id` | DELETE | Delete lesson | Tutor, not GUEST (`blockGuestApi`) |
| `/api/reports/lessons-by-month?month=YYYY-MM` | GET | Export lessons to Excel | STAFF only (`isStaff`) |

### Configuration Files

| File | Purpose | Location |
|------|---------|----------|
| `package.json` | Dependencies and scripts | Root directory |
| `config.js` | App configuration | `server_utilities/` |
| `.env` | Environment variables (if used) | Root directory |
| `certs/localhost.pem` | SSL certificate | `certs/` directory |
| `certs/localhost-key.pem` | SSL private key | `certs/` directory |

### Default Ports

- **HTTP**: 3000 (redirects to HTTPS if enabled)
- **HTTPS**: 3443
- **Java API**: 8443 (backend connection)

### Session Configuration

| User Type | Session Duration | Secret Location |
|-----------|-----------------|-----------------|
| Tutor | 30 days | `TUTOR_SESSION_SECRET` in config.js |
| Admin | 1 hour | `ADMIN_SESSION_SECRET` in config.js |

### Quick Troubleshooting

| Issue | Solution |
|-------|----------|
| Cannot connect to backend | Verify Java API is running on port 8443 |
| Session expires immediately | Check session configuration in config.js |
| SSL certificate error | Regenerate certificates with `npm run generate-cert` |
| Port 3000/3443 in use | Change PORT in config.js or kill existing process |
| Login fails | Check bcrypt password hashing, verify user exists in DB |

### Environment Variables

```bash
# Optional environment configuration
NODE_ENV=development       # or 'production'
PORT=3000                  # HTTP port
HTTPS_PORT=3443           # HTTPS port
USE_HTTPS=true            # Enable HTTPS
```

---

## System Architecture

> **📖 For the complete system architecture**, see [00_Project_Overview.md - System Architecture](00_Project_Overview.md#system-architecture)

### Node.js Express Server Internal Architecture

This section details the internal structure of the Node.js frontend component:

```
┌────────────────────────────────────────────────────────────────┐
│                  NODE.JS EXPRESS SERVER                        │
│                  (Frontend/Middle Tier)                        │
│                                                                │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │              MIDDLEWARE LAYER                            │  │
│  │  - Session Management (express-session)                  │  │
│  │  - Authentication (isAuthenticated, isAdmin, isStaff)    │  │
│  │  - Request Logging                                       │  │
│  │  - Static File Serving                                   │  │
│  └──────────────────────────────────────────────────────────┘  │
│                             │                                  │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │              ROUTE HANDLERS                              │  │
│  │  - Authentication Routes (/login, /logout)               │  │
│  │  - Dashboard Routes (/home)                              │  │
│  │  - Lesson Management (/lessons, /calendar)               │  │
│  │  - Admin Panel (/admin, /staffPanel)                     │  │
│  │  - API Endpoints (/api/*)                                │  │
│  └────────────────┬─────────────────────────────────────────┘  │
│                   │                                            │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │              SERVICE LAYER                               │  │
│  │  - authService: User authentication                      │  │
│  │  - javaApiService: Backend API communication             │  │
│  │  - passwordService: Password hashing/verification        │  │
│  │  - logger: Centralized logging                           │  │
│  │  - excel: Report generation                              │  │
│  └────────────────┬─────────────────────────────────────────┘  │
│                   │                                            │
└───────────────────┼────────────────────────────────────────────┘
                    │ HTTPS + API Key
                    ▼
              Java Backend API (Port 8443)
```

### Component Interaction Flow

```
User Browser ←→ Express Server ←→ Java API ←→ PostgreSQL
     │               │                │            │
     │               │                │            │
  [HTML/CSS]    [Middleware]      [REST API]   [Database]
  [JavaScript]  [Services]        [JPA/Hibernate]
     │               │                │
     │               │                │
  [EJS Views]   [Route Handlers] [Controllers]
```

---

## Technology Stack

> **📖 For the complete technology stack overview**, see [00_Project_Overview.md - Technology Stack](00_Project_Overview.md#technology-stack)

### Node.js Frontend Specific Technologies

**Core:**
- **Node.js 18+** - JavaScript runtime (LTS recommended)  
- **Express.js 4.18.2** - Web application framework  
- **EJS 3.1.10** - Templating engine

**Authentication & Security:**
- **bcrypt 6.0.0** - Password hashing  
- **express-session 1.18.2** - Session management  
- **API Key Authentication** - X-API-Key header-based authentication

**Utilities:**
- **ExcelJS 4.4.0** - Excel report generation  
- **Native HTTPS Module** - SSL/TLS support  
- **Vanilla JavaScript** - Client-side interactivity

**Development:**
- **npm** - Package manager  
- **nodemon 3.0.1** - Auto-restart during development

---

## Application Structure

### Directory Tree

```
Nodejs/
├── src/
│   └── index.js                    # Main Express server and route definitions
│
├── server_utilities/               # Service modules (business logic)
│   ├── authService.js              # User authentication (tutor/admin)
│   ├── authMiddleware.js           # Authentication middleware
│   ├── javaApiService.js           # Java Backend API client
│   ├── passwordService.js          # Password hashing with bcrypt
│   ├── logger.js                   # Centralized logging system
│   ├── adminLogger.js              # Admin login attempt logging
│   ├── userService.js              # User management utilities
│   ├── excel.js                    # Excel report generation
│   ├── i18n.js                     # Language detection and translation lookup
│   └── config.js                   # Application configuration
│
├── locales/                        # i18n dictionaries
│   ├── en.json                     # English translations
│   └── it.json                     # Italian translations
│
├── config/                         # Static reference data + center-specific content
│   ├── subjects.json               # Fixed subject list (Evaluations page dropdown)
│   └── privacy-notice.md           # Center's own privacy notice (Markdown), /privacy page
│
├── views/                          # EJS templates (server-rendered HTML)
│   ├── login.ejs                   # Tutor login page
│   ├── adminLogin.ejs              # Admin login page
│   ├── home.ejs                    # Tutor home dashboard
│   ├── lessons.ejs                 # Lesson management interface
│   ├── calendar.ejs                # Calendar view with notes
│   ├── reports.ejs                 # Evaluations (student marks/tests)
│   ├── student.ejs                 # Student profile (STAFF only)
│   ├── admin.ejs                   # Admin panel
│   ├── staffPanel.ejs              # Staff panel (STAFF role only)
│   ├── 404.ejs                     # Error page
│   └── partials/                   # Shared EJS includes
│       ├── pwa-setup.ejs           # PWA manifest/service-worker registration
│       ├── theme-init.ejs          # Inline light/dark theme bootstrap (runs before first paint)
│       ├── theme-toggle.ejs        # Icon-only theme toggle button (desktop headers)
│       └── theme-toggle-mobile.ejs # Full-width theme toggle row (mobile menus)
│
├── public/                         # Static files (client-side)
│   ├── css/                        # Stylesheets
│   │   ├── login.css               # Login page styles
│   │   ├── adminLogin.css          # Admin login styles
│   │   ├── home.css                # Home dashboard styles
│   │   ├── lessons.css             # Lesson management styles
│   │   ├── calendar.css            # Calendar view styles
│   │   ├── reports.css             # Evaluations page styles
│   │   ├── student.css             # Student profile page styles
│   │   ├── admin.css               # Admin panel styles
│   │   ├── staffPanel.css          # Staff panel styles
│   │   ├── theme.css               # Light/dark theme CSS variables (all pages)
│   │   └── tailwind.css            # Built Tailwind utility CSS - generated by `npm run build:css`, not hand-edited (see below)
│   │
│   └── js/                         # Client-side JavaScript
│       ├── adminLogin.js           # Admin login form handling
│       ├── admin.js                # Admin panel interactions
│       ├── homeScript.js           # Home page interactions
│       ├── lessonsScript.js        # Lesson management logic
│       ├── calendarScript.js       # Calendar interactions
│       ├── reports.js              # Evaluations page logic
│       ├── student.js              # Student profile page logic
│       ├── staffPanel.js           # Staff panel functionality
│       ├── modalShared.js          # Shared modal utilities
│       ├── theme.js                # Theme toggle behavior (all pages)
│       ├── i18n.js                 # Client-side t() translation helper
│       └── 404.js                  # Error page interactions
│
├── certs/                          # SSL certificates (gitignored)
│   ├── localhost-key.pem           # Private key for HTTPS
│   └── localhost.pem               # Self-signed certificate
│
├── migrations/                     # Database migration scripts
│   └── hashExistingPasswords.js    # Migrate plain-text passwords to bcrypt
│
├── css-src/                        # Tailwind source (input to the build)
│   └── tailwind.css                # `@tailwind base/components/utilities` directives only
│
├── admin_login_attempts.txt        # Admin login attempt log file
├── generate-ssl-cert.sh            # Script to generate SSL certificates
├── package.json                    # Node.js dependencies and scripts
├── tailwind.config.js              # Tailwind config - color palette, content globs to scan, custom fontFamily
├── .env.example                    # Environment variables template
└── .gitignore                      # Git ignore rules
```

---

## Architectural Pattern

The application follows an **MVC-inspired architecture** adapted for server-side rendering with Express.js:

### Layer Breakdown

```
┌───────────────────────────────────────────────────────────────┐
│                        PRESENTATION LAYER                     │
│                                                               │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────┐       │
│  │  EJS Views   │   │ Static Files │   │  Client JS   │       │
│  │  (Server)    │   │  (CSS/HTML)  │   │  (Browser)   │       │
│  └──────────────┘   └──────────────┘   └──────────────┘       │
└───────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌───────────────────────────────────────────────────────────────┐
│                       CONTROLLER LAYER                        │
│                                                               │
│  ┌──────────────────────────────────────────────────────┐     │
│  │              Route Handlers (index.js)               │     │
│  │                                                      │     │
│  │  - Authentication Routes (login, logout)             │     │
│  │  - View Routes (home, lessons, calendar)             │     │
│  │  - API Routes (CRUD operations)                      │     │
│  │  - Admin Routes (admin panel, staff panel)           │     │
│  └──────────────────────────────────────────────────────┘     │
└───────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌───────────────────────────────────────────────────────────────┐
│                       MIDDLEWARE LAYER                        │
│                                                               │
│  ┌────────────────┐   ┌──────────────┐   ┌──────────────┐     │
│  │ isAuthenticated|   │  isAdmin     │   │  isStaff     │     │
│  │ (Session Check)|   │ (Role Check) │   │ (Role Check) │     │
│  └────────────────┘   └──────────────┘   └──────────────┘     │
└───────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌───────────────────────────────────────────────────────────────┐
│                        SERVICE LAYER                          │
│                                                               │
│  ┌───────────────┐  ┌───────────────┐  ┌───────────────┐      │
│  │  authService  │  │ javaApiService│  │    logger     │      │
│  │  (Auth Logic) │  │  (HTTP Client)│  │   (Logging)   │      │
│  └───────────────┘  └───────────────┘  └───────────────┘      │
│                                                               │
│  ┌───────────────┐  ┌───────────────┐  ┌───────────────┐      │
│  │passwordService│  │     excel     │  │  userService  │      │
│  │   (Hashing)   │  │   (Reports)   │  │  (User Mgmt)  │      │
│  └───────────────┘  └───────────────┘  └───────────────┘      │
└───────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌───────────────────────────────────────────────────────────────┐
│                     INTEGRATION LAYER                         │
│                                                               │
│  ┌──────────────────────────────────────────────────────┐     │
│  │           Java Backend API Client (HTTPS)            │     │
│  │                                                      │     │
│  │  - fetchFromJavaAPI(path, method, data)              │     │
│  │  - Automatic X-API-Key authentication                │     │
│  │  - JSON request/response handling                    │     │
│  │  - Self-signed SSL certificate support               │     │
│  └──────────────────────────────────────────────────────┘     │
└───────────────────────────────────────────────────────────────┘
```

---

## Core Components

### 1. **Main Server (src/index.js)**

**Role:** Central application entry point and route orchestrator

**Responsibilities:**
- Initialize Express application
- Configure middleware (sessions, static files, body parsers)
- Define all HTTP routes
- Handle view rendering with EJS
- Manage request/response lifecycle
- Error handling and logging

**Key Features:**
- 1675 lines of comprehensive route definitions
- Dual authentication systems (tutor/admin)
- RESTful API endpoints
- Excel report generation endpoints
- Real-time data fetching from Java API

**Example Route Structure:**
```javascript
// Authentication routes
app.get('/login', ...)
app.post('/login', ...)
app.get('/logout', ...)

// Protected tutor routes
app.get('/home', isAuthenticated, ...)
app.get('/lessons', isAuthenticated, ...)
app.get('/calendar', isAuthenticated, ...)

// Admin routes
app.get('/admin', isAdmin, ...)
app.get('/staffPanel', isStaff, ...)

// API endpoints
app.get('/api/lessons', isAuthenticated, ...)
app.post('/api/lessons', isAuthenticated, ...)
app.put('/api/lessons/:id', isAuthenticated, ...)
app.delete('/api/lessons/:id', isAuthenticated, ...)
```

---

### 2. **Service Modules (server_utilities/)**

The application uses several service modules for authentication, API communication, logging, and report generation. These modules separate business logic from the main server file and provide reusable functionality.

**Available Service Modules:**
- **authService.js**: User authentication with bcrypt
- **authMiddleware.js**: Route protection middleware
- **javaApiService.js**: Java Backend API client
- **passwordService.js**: Password hashing and verification
- **logger.js**: Centralized color-coded logging
- **adminLogger.js**: Admin login attempt logging
- **excel.js**: Excel report generation
- **userService.js**: User management utilities
- **config.js**: Application configuration
- **i18n.js**: Language detection and translation lookup for the i18n system (see [Internationalization (i18n)](#internationalization-i18n))

📚 **Complete documentation for all service modules**: [05_Service_Modules.md](05_Service_Modules.md)

---

### 3. **Session Management**

**Configuration:**
```javascript
const sessionMiddleware = session({
    name: 'tutorly.sid',
    secret: TUTOR_SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
        httpOnly: true,
        secure: false // Set to true in production with HTTPS
    }
});
```

**Session Data Structure:**

**Tutor Session:**
```javascript
req.session = {
    userId: 5,
    username: 'mario.rossi',
    role: 'staff'
}
```

**Admin Session:**
```javascript
req.session = {
    adminId: 1,
    adminUsername: 'admin',
    isAdmin: true
}
```

**Lifecycle:**
1. **Login:** Create session with user data
2. **Request:** Session cookie sent automatically
3. **Verification:** Middleware checks session validity
4. **Logout:** Destroy session and clear cookie

---

## Request Flow

### Example: Tutor Login Flow

```
1. USER
   Browser → GET /login
   
2. EXPRESS SERVER
   ✓ Render login.ejs template
   ✓ Send HTML to browser

3. USER
   Browser → POST /login
   Body: {
       username: "mario.rossi",
       password: "password123"
   }

4. EXPRESS SERVER - Route Handler
   ✓ Extract username and password from req.body
   ✓ Get client IP from req.ip

5. authService.authenticateTutor()
   ✓ Hash attempted password with bcrypt
   ✓ Call Java API: GET /api/users

6. JAVA API
   ✓ Verify X-API-Key header
   ✓ Query PostgreSQL for users
   ✓ Return JSON array of users

7. authService (continued)
   ✓ Find tutor by username
   ✓ Check if account is BLOCKED
   ✓ Verify password with bcrypt.compare()
   ✓ Return authentication result

8. EXPRESS SERVER - Route Handler
   ✓ Check authentication result
   ✓ If successful:
      - Create session: req.session.userId = tutorId
      - Store username: req.session.username = username
      - Store role: req.session.role = role
   ✓ Log authentication attempt
   ✓ Redirect to /home

9. EXPRESS SERVER - /home Route
   ✓ Middleware: isAuthenticated checks req.session.userId
   ✓ If authenticated, proceed to route handler
   ✓ Fetch data from Java API:
      - Calendar notes for today
      - Today's lessons
      - Today's prenotations
      - Student list
   ✓ Render home.ejs with data

10. USER
    Browser displays home dashboard with:
    - Today's tasks (calendar notes)
    - Scheduled lessons
    - Pending prenotations
    - Student list
```

---

### Example: Creating a Lesson Flow

```
1. USER (Client-Side JavaScript)
   Browser → POST /api/lessons
   Headers: { Content-Type: 'application/json' }
   Body: {
       tutorId: 5,
       studentId: 10,
       startTime: "2026-02-16T14:00:00",
       endTime: "2026-02-16T15:30:00",
       description: "Mathematics"
   }

2. EXPRESS SERVER - Middleware Chain
   ✓ sessionMiddleware: Restore session from cookie
   ✓ isAuthenticated: Check req.session.userId exists
   ✓ requestLogger: Log incoming request

3. EXPRESS SERVER - Route Handler (index.js)
   ✓ Extract lesson data from req.body
   ✓ Validate required fields
   ✓ Log action

4. javaApiService.fetchFromJavaAPI()
   ✓ Build HTTPS request to Java API
   ✓ Add X-API-Key header
   ✓ Stringify JSON body
   ✓ Send: POST https://localhost:8443/api/lessons

5. JAVA BACKEND API
   ✓ ApiKeyInterceptor validates X-API-Key
   ✓ LessonController.createLesson()
   ✓ LessonService validates business rules
   ✓ LessonRepository.save() → PostgreSQL INSERT
   ✓ Return created Lesson entity with ID

6. javaApiService (continued)
   ✓ Parse JSON response
   ✓ Return lesson object to route handler

7. EXPRESS SERVER - Route Handler
   ✓ Log success
   ✓ Send JSON response to client

8. USER (Client-Side JavaScript)
   ✓ Receive response
   ✓ Update UI (add lesson to table)
   ✓ Show success notification
   ✓ Clear form
```

---

## Authentication System

### Dual Authentication Architecture

The system supports two separate authentication contexts:

#### 1. **Tutor Authentication**

**Login Endpoint:** `POST /login`

**Process:**
1. User enters username and password
2. Server calls `authenticateTutor(username, password)`
3. Fetches tutor data from Java API
4. Checks if account status is "BLOCKED"
5. Verifies password with bcrypt
6. Creates session with tutor data
7. Redirects to `/home` dashboard

**Session Data:**
```javascript
{
    userId: number,        // Tutor ID
    username: string,      // Username
    role: string          // 'staff', 'generic', or 'guest'
}
```

**Protected Routes:**
- `/home` - Home dashboard
- `/lessons` - Lesson management (blocked for `guest`, see [GUEST Role Access Control](#guest-role-access-control))
- `/calendar` - Calendar view
- `/reports` - Evaluations page (blocked for `guest`)
- `/staffPanel` - Staff panel (STAFF role only, also blocked for `guest`)
- `/student/:id` - Student profile (STAFF, or `guest` for their own assigned student(s) only - see [GUEST Role Access Control](#guest-role-access-control))

#### 2. **Admin Authentication**

**Login Endpoint:** `POST /adminLogin`

**Process:**
1. Admin enters username and password
2. Server calls `authenticateAdmin(username, password)`
3. Fetches admin data from Java API
4. Verifies password with bcrypt
5. Creates admin session
6. Logs attempt to `admin_login_attempts.txt`
7. Redirects to `/admin` panel

**Session Data:**
```javascript
{
    adminId: number,       // Admin ID
    adminUsername: string, // Admin username
    isAdmin: true         // Admin flag
}
```

**Protected Routes:**
- `/admin` - Admin panel
- Admin-specific API endpoints

### Password Security

**Hashing Algorithm:** bcrypt
**Salt Rounds:** 10
**Storage:** Passwords stored as bcrypt hashes in PostgreSQL

**Example Hash:**
```
$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl.z9xpfMpvpGJzMN1xZBR0ue
```

**Migration:**
Plain-text passwords can be migrated using:
```bash
node migrations/hashExistingPasswords.js
```

### GUEST Role Access Control

A `GUEST` account (e.g. a parent/guardian, created via the [Admin Panel - Guest Accounts](#admin-panel---guest-accounts)) authenticates through the same `POST /login` flow as any tutor, but is restricted at every layer once logged in - unlike the `role` field itself, which was added to the data model long before any of this enforcement existed (see [01_Java_Backend_API.md - Users](01_Java_Backend_API.md#users)).

**Two middleware functions in `server_utilities/authMiddleware.js` do the enforcement:**
- **`blockGuest`** - for page (`GET`) routes. Redirects to `/home` if `req.session.role === 'guest'`, otherwise calls `next()`. Applied to `/lessons`, `/reports`, `/staffPanel` - the only pages a GUEST can reach are `/home`, `/calendar`, and their own assigned student's `/student/:id` (see below).
- **`blockGuestApi`** - for write (`POST`/`PUT`/`DELETE`) API routes a GUEST might otherwise reach via a raw `fetch()` even with the UI hidden. Returns `403 { error: '...' }` JSON instead of redirecting. Applied to every creation/modification/deletion endpoint: `POST /api/lessons`, `PUT`/`DELETE /api/lessons/:id`, `POST /api/tests`, `DELETE /api/tests/:id`, `POST /api/students`, `POST /api/prenotations`, `PUT /api/prenotations/:id`, `POST /api/calendar-notes`, `GET`/`PUT`/`DELETE /api/calendar-notes/:id`, `POST /api/packs`, `PUT /api/packs/:id/close`. This is the actual enforcement boundary - hiding the corresponding buttons client-side (see below) is only a courtesy on top of it. A later audit found `DELETE /api/lessons/:id`, `POST`/`DELETE /api/tests`, `GET`/`DELETE /api/calendar-notes/:id`, and `POST /api/students` missing this middleware entirely (a GUEST session could call them directly); all five are now covered.
- **Ownership check on `GET /api/calendar-notes/:id`** - a GENERIC tutor may only read a note they created or are assigned to (STAFF can read any note, same as everywhere else). Without this, any authenticated tutor could read any note's full description/creator/assignees just by guessing or incrementing the id (an IDOR, found in the same audit as above) - a GENERIC not involved with the note gets `403`.

**Data scoping for GUEST on `/home` and `/calendar`:** a GUEST has no lessons/prenotations of their own (they don't teach), so both routes special-case `userRole === 'guest'` and filter by the student(s) assigned to that guest (via `fetchStudentsByGuest(guestId)`, backed by `GET /api/students/guest/{userId}`) instead of by `tutorId`. `/home` additionally renders a GUEST-only "My Students" card grid: one card per assigned student (name, class, average mark - same style and color-by-mark logic as the Staff Panel's student cards), linking to `/student/:id`. The route computes each student's average from `fetchTestsByStudent`, mirroring how `/staffPanel` computes `avgMark` for its own cards. See [01_Java_Backend_API.md - Students](01_Java_Backend_API.md#students).

**UI hardening for GUEST:** on `/home` and `/calendar`, the "Add Lesson"/"Add Prenotation"/"Add Note" buttons aren't rendered, and every lesson/prenotation/note row is rendered without its click handler or pointer cursor (no edit/convert-to-lesson modal reachable) - covering grid clicks, drag-to-select, and all-day note chips, not just the obvious buttons. Nav links to pages a GUEST can't reach (`My Lessons`, `Reports`, `Staff Panel`) are hidden rather than left as dead ends.

**GUEST accounts excluded from tutor-assignment lists:** a `GUEST` isn't a tutor - they don't teach and shouldn't be selectable when a STAFF tutor assigns a lesson/prenotation's tutor or a note's assignees. `/calendar` and `/student/:id` both filter `role !== 'GUEST'` out of the `tutors` list fetched from `GET /api/users` before rendering it (same filter `GET /api/admin/tutors` already applied for the Admin Panel), so a `GUEST` account never appears in the Calendar's tutor filter/assignment UI or the Student Profile page's prenotation tutor-reassignment list.

**Security note - password hash never reaches the browser:** `GET/POST/PATCH/DELETE /api/users*` all return the full `User` entity, including the bcrypt password hash - Node itself needs that field (`authService.js` reads it for login's `bcrypt.compare`), but nothing client-facing should ever see it, and the field can't be stripped in Java without breaking that login flow. Every route that forwards a `User`-derived response toward the browser now whitelists only the fields its own client code actually reads instead of passing the raw object through: the tutor/user *lists* (`/calendar`'s `window.serverData.tutors`, `/staffPanel`'s `window.allTutors`, `/student/:id`'s `window.allTutors`, `GET /api/admin/tutors`/`GET /api/admin/guests` - `id`/`username`, plus `role`/`mail`/`anonymizedAt` where displayed); every admin tutor/guest *mutation* (`POST`/`PATCH /api/admin/tutors*`, `POST`/`PATCH /api/admin/guests*`, and the GDPR erasure endpoints below - `id`/`username`/`role`/`status`/`anonymizedAt` for tutors, `id`/`username`/`role`/`mail`/`anonymizedAt` for guests).

**Security note - nested entity leaks:** two Java entities and one DTO-less route leaked more than intended through their *nested* objects, independently of the password-hash issue above:
- `Student`'s `@JsonIgnoreProperties(value = {"lessons", "prenotations", "tests", "packs"}, allowGetters = true)` looked like it excluded those collections from JSON, but `allowGetters = true` only skips them on *deserialization* - every `GET /api/students*` call was serializing each student's full nested lesson/prenotation/test/pack history, marks included, to any authenticated caller. `Pack` had the same bug on `lessons`, not currently reachable from Node but fixed for the same reason. Both are now plain `@JsonIgnoreProperties({...})` with no `allowGetters`; the dedicated per-student endpoints (`GET /api/lessons/student/{id}` and friends) remain the real, already-used source for this data.
- `POST`/`PUT`/`GET /api/calendar-notes*` returned the raw `CalendarNote` entity, whose `creator`/`tutors` fields are full nested `User` objects - Jackson excludes `password` there but not `username`/`mail`/`role`/`status`/`anonymizedAt`, so any GENERIC/STAFF tutor who created, edited, or read a note got the full account info (including email) of its creator and every assigned tutor. All three routes now return a flattened `{id, description, startTime, endTime, creatorId, creatorUsername, tutorIds}` shape (a `flattenCalendarNote()` helper in `index.js`, mirroring what `calendarDataService.js` already built for the Calendar page's own payload) instead of the raw entity.
- The Calendar page's own per-prenotation payload independently embedded the full raw `student`/`tutor` objects (the latter including the password hash) alongside the already-extracted `studentName`/`tutorUsername` fields that were the only ones ever read; and the Home dashboard's notes widget forwarded the raw `DashboardNote` entity, including the full authoring admin and every other recipient's account, for a note the widget only ever renders by `content`. Both found and fixed during an unrelated payload-size audit (see the Changelog's `perf` entry) - the fix is the same field-whitelisting pattern as everywhere else on this page.

---

## Privacy and Cookie Policy Pages

Two public, unauthenticated pages (`GET /privacy`, `GET /cookies`) linked from the login page footer, sharing the same header/footer chrome as `login.ejs` for visual consistency. Both are translated content pages - neither reads from the Java API or `req.session`.

- **`/privacy`** (`views/privacy.ejs`): states that privacy consent is collected by the tutoring center itself, in person at enrollment, before any account on this platform is created - Tutorly is the software the center uses, not the data controller. Points users to the center's own website or a direct request to the center to review the full policy. Below that, an optional **"Full Notice"** section renders the center's own privacy notice from `config/privacy-notice.md` - a gitignored, center-specific Markdown file (same rationale as `config/subjects.json`, but auto-created with a placeholder on first run rather than requiring a manual copy from an example - see `server_utilities/privacyNotice.js` in [05_Service_Modules.md](05_Service_Modules.md#privacynoticejs)). Rendered to HTML with `marked` and styled by a page-scoped `.markdown-notice` CSS block (plain tag selectors, since `marked()` output carries no classes); the route re-reads and re-renders the file on every request, so editing it takes effect immediately, no server restart needed.
- **`/cookies`** (`views/cookies.ejs`): documents the single cookie the app sets, `tutorly.sid` (the session cookie - see [Session Management](#session-management) below for its `httpOnly`/`sameSite` settings), and states plainly that there are no third-party, advertising, or tracking cookies. Also notes that the light/dark theme preference is stored in `localStorage`, not a cookie - see [Theming (Light/Dark Mode)](#theming-lightdark-mode).

The login footer's previous dead "Terms" and "Help" links (`href="#"`, no real destination) were removed rather than pointed anywhere, since there was no content to link them to; the "Privacy" link now points to `/privacy` instead of `href="#"`.

---

## Session Management

### Configuration

**Session Store:** In-memory (default express-session)
**Session Secret:** Configurable via `config.js`
**Cookie Name:** `tutorly.sid`
**Cookie Settings:**
- `maxAge`: 30 days (tutor), 1 day (admin)
- `httpOnly`: true (prevents XSS)
- `secure`: false (set to true for HTTPS in production)

### Session Lifecycle

**1. Session Creation (Login)**
```javascript
app.post('/login', async (req, res) => {
    const authResult = await authenticateTutor(username, password);
    if (authResult.tutorId) {
        req.session.userId = authResult.tutorId;
        req.session.username = username;
        req.session.role = authResult.tutorData.role.toLowerCase();
        res.redirect('/home');
    }
});
```

**2. Session Validation (Middleware)**
```javascript
const isAuthenticated = (req, res, next) => {
    if (req.session && req.session.userId) {
        return next();
    }
    res.redirect('/login');
};
```

**3. Session Destruction (Logout)**
```javascript
app.get('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            logError('Session destruction failed', req);
        }
        res.redirect('/login');
    });
});
```

### Best Practices

✅ **DO:**
- Always use `httpOnly` cookies
- Set appropriate `maxAge` for security
- Use HTTPS in production with `secure: true`
- Destroy sessions on logout
- Rotate session secrets periodically

❌ **DON'T:**
- Store sensitive data in sessions
- Use predictable session secrets
- Allow sessions to persist indefinitely
- Expose session IDs in URLs

---

## API Integration

### Communication Architecture

```
Node.js Express                           Java Spring Boot
    │                                           │
    │  1. User Action (Create Lesson)           │
    │─────────────────────────────────────────▶│
    │                                           │
    │  2. HTTPS POST /api/lessons               │
    │     Headers: { X-API-Key: "..." }         │
    │     Body: { tutorId, studentId, ... }     │
    │                                           │
    │                                    3. Validate API Key
    │                                           │
    │                                    4. Process Request
    │                                           │
    │                                    5. Save to PostgreSQL
    │                                           │
    │  6. JSON Response (Created Lesson)        │
    │◀─────────────────────────────────────────│
    │     Status: 201 Created                   │
    │     Body: { id: 42, tutorId: 5, ... }     │
    │                                           │
    │  7. Update UI                             │
    │                                           │
```

### API Client Configuration

**Base URL:** `https://localhost:8443`
**Authentication:** X-API-Key header
**SSL:** Self-signed certificate (rejectUnauthorized: false)

**Request Example:**
```javascript
const options = {
    hostname: 'localhost',
    port: 8443,
    path: '/api/lessons',
    method: 'POST',
    headers: {
        'X-API-Key': 'MLkOj0KWeVxppf7sJifwRS3gwukG0Mhu',
        'Content-Type': 'application/json'
    },
    rejectUnauthorized: false
};
```

### Error Handling

**Network Errors:**
```javascript
req.on('error', (error) => {
    console.error('Network error:', error);
    reject(error);
});
```

**HTTP Errors:**
```javascript
if (res.statusCode < 200 || res.statusCode >= 300) {
    reject(new Error(`HTTP ${res.statusCode}: ${responseData}`));
}
```

**Parse Errors:**
```javascript
try {
    const data = JSON.parse(responseData);
    resolve(data);
} catch (error) {
    reject(new Error('Invalid JSON response'));
}
```

---

## Setup and Configuration

> **📖 For complete system prerequisites**, see [00_Project_Overview.md - Prerequisites](00_Project_Overview.md#prerequisites)

### Component-Specific Requirements

- **Node.js 18+** (LTS recommended)
- **npm 9+** (comes with Node.js)
- **Java Backend API** running on port 8443
- **PostgreSQL Database** configured and running

### Installation

```bash
# Clone the repository
git clone <repository-url>
cd Tutorly/Nodejs

# Install dependencies
npm install
```

### Configuration

Edit `server_utilities/config.js`:

```javascript
module.exports = {
    // Java Backend API
    JAVA_API_URL: 'https://localhost:8443',
    JAVA_API_KEY: 'MLkOj0KWeVxppf7sJifwRS3gwukG0Mhu',
    
    // Server Configuration
    PORT: process.env.PORT || 3000,
    
    // Session Management
    TUTOR_SESSION_SECRET: 'your-secret-key-here',
    ADMIN_SESSION_SECRET: 'your-admin-secret-here',
    TUTOR_SESSION_DURATION: 30 * 24 * 60 * 60 * 1000, // 30 days
    ADMIN_SESSION_DURATION: 24 * 60 * 60 * 1000       // 1 day
};
```

### Running the Application

#### Production Mode:
```bash
npm start
```

#### Development Mode (with auto-reload):
```bash
npm run dev
```

#### HTTPS Mode (with self-signed certificates):
```bash
# Generate SSL certificates (first time only)
npm run generate-cert

# Start server in HTTPS mode
npm run https

# Development with HTTPS and auto-reload
npm run dev:https
```

**Default URLs:**
- **HTTP:** `http://localhost:3000`
- **HTTPS:** `https://localhost:3443` (with self-signed certificate)

📚 **For detailed HTTPS setup instructions, see:** [04_HTTPS_Setup_Guide.md](04_HTTPS_Setup_Guide.md)

### HTTPS Configuration

The server supports HTTPS with self-signed certificates for local development.

**Environment Variables:**

```bash
# Enable HTTPS mode
USE_HTTPS=true

# Configure ports
PORT=3000          # HTTP port (redirects to HTTPS when USE_HTTPS=true)
HTTPS_PORT=3443    # HTTPS port

# SSL certificate paths (relative to Nodejs directory)
SSL_KEY_PATH=./certs/localhost-key.pem
SSL_CERT_PATH=./certs/localhost.pem
```

**Quick Setup:**

```bash
# 1. Generate certificates
npm run generate-cert

# 2. Start HTTPS server
USE_HTTPS=true npm start
# or simply:
npm run https
```

**Browser Access:**
- Open `https://localhost:3443`
- Accept security warning (expected for self-signed certificates)
- Click "Advanced" → "Proceed to localhost"

⚠️ **Note:** Self-signed certificates are for development only. For production, use certificates from a trusted Certificate Authority (Let's Encrypt, DigiCert, etc.).

### First-Time Setup

1. **Ensure Java Backend is running:**
```bash
cd ../Java/backend-api
mvn spring-boot:run
```

2. **Verify API connectivity:**
```bash
curl -k -X GET https://localhost:8443/api/users \
     -H "X-API-Key: MLkOj0KWeVxppf7sJifwRS3gwukG0Mhu"
```

3. **Start Node.js server:**
```bash
npm start
```

4. **Access login page:**
```
http://localhost:3000/login
```

### Demo Accounts

#### Tutors:
These must be created via the Java Backend API or Admin Panel.

#### Admin:
Default admin account (created via Java API):
- **Username:** admin
- **Email:** admin@tutorly.com
- **Password:** (set via bcrypt hash)

---

## Routes and Endpoints

### Public Routes (No Authentication Required)

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/` | Homepage (redirects to login or home) |
| GET | `/login` | Tutor login page |
| POST | `/login` | Tutor authentication |
| GET | `/adminLogin` | Admin login page |
| POST | `/adminLogin` | Admin authentication |
| GET | `/privacy` | Privacy policy page (linked from the login footer) |
| GET | `/cookies` | Cookie policy page (linked from the login footer) |

---

### Protected Tutor Routes (Requires `isAuthenticated`)

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/logout` | Destroy tutor session and redirect to login |
| GET | `/home` | Home dashboard (today's tasks, lessons, prenotations; GUEST-only "My Students" section) |
| GET | `/lessons` | Lesson management interface (blocked for `guest` via `blockGuest`) |
| GET | `/calendar` | Calendar view with notes |
| GET | `/availability` | Tutor weekly availability + exceptions - see [Availability Page](#availability-page) (blocked for `guest` via `blockGuest`) |
| GET | `/reports` | Evaluations page (blocked for `guest` via `blockGuest`) |

---

### Protected Admin Routes (Requires `isAdmin`)

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/admin` | Admin panel (tutor/student management, GUEST account management - see [Admin Panel - Guest Accounts](#admin-panel---guest-accounts)) |
| GET | `/adminLogout` | Destroy admin session and redirect to admin login |

---

### Staff Panel and Student Profile (Manual Role Check, not a role middleware)

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/staffPanel` | Staff panel with advanced features |
| GET | `/student/:id` | Student profile - see [Student Profile Page](#student-profile-page) |

Neither route uses the `isStaff` middleware (which returns a JSON 401/403 - appropriate for an API route, not a page route where a redirect is expected). Both require `isAuthenticated` first, then do their own inline role check:
- **`/staffPanel`**: redirects to `/home` if `role !== 'STAFF'`. Also passes through `blockGuest`, though the inline check alone would already exclude GUEST.
- **`/student/:id`**: STAFF may view any student. A GUEST may view a student's profile **only if that student is assigned to them** (checked via `fetchStudentsByGuest`, see [GUEST Role Access Control](#guest-role-access-control)) - any other student ID, or any other role, redirects to `/home`.

---

### API Endpoints - Lessons

These three are the only lesson routes Node exposes - there's no `GET /api/lessons[/:id]` or `/tutor/:tutorId` route on this path (confirmed against `src/index.js`); the `/lessons` page gets its own list from `server_utilities/javaApiService.js`'s `fetchLessonsByTutor`/`fetchLessonsByStudent` calling the Java API directly at page-render time, not through a Node-side JSON route a client fetches.

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/api/lessons` | Tutor, blocked for `guest` (`blockGuestApi`) | Create new lesson |
| PUT | `/api/lessons/:id` | Tutor, blocked for `guest` (`blockGuestApi`) | Update lesson |
| DELETE | `/api/lessons/:id` | Tutor, blocked for `guest` (`blockGuestApi`) | Delete lesson |

**Example - Create Lesson:**
```javascript
POST /api/lessons
Body: {
    tutorId: 5,
    studentId: 10,
    startTime: "2026-02-16T14:00:00",
    endTime: "2026-02-16T15:30:00",
    description: "Mathematics - Algebra"
}
```

---

### API Endpoints - Students

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/api/students` | Tutor, blocked for `guest` (`blockGuestApi`) | Create new student (the "quick add student" modal on Dashboard/Calendar/Lessons) |

This is the only Node-side `/api/students` route that actually exists - there's no generic get-by-id/update/delete/search route on this path (confirmed against `src/index.js`; a get/update/delete/search table was previously (and incorrectly) documented here). Everything else students-related is either:
- server-rendered page data (`/staffPanel`, `/student/:id`), not a JSON API a client calls directly, or
- STAFF-only student management, under the separate `/api/admin/students/*` namespace - see [Admin Panel - Guest Accounts](#admin-panel---guest-accounts) below (list, filter by class, assign/unassign a `GUEST`), or
- GDPR right-to-erasure, under `/api/admin/{tutors,guests,students}/:id/erasure` - see [GDPR Right to Erasure (Admin Panel)](#gdpr-right-to-erasure-admin-panel) below.

---

### API Endpoints - Packs (Lesson Packages)

Backs the Student Profile page's "Packs" card - see [Lesson Packages (Packs)](#lesson-packages-packs) above. Thin proxies to the Java `Pack` API ([01_Java_Backend_API.md - Packs](01_Java_Backend_API.md#packs)).

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/api/packs` | Tutor, blocked for `guest` (`blockGuestApi`) | Create new pack; body `{ studentId, hours, startDate, startTime }` |
| PUT | `/api/packs/:id/close` | Tutor, blocked for `guest` (`blockGuestApi`) | Close a pack (sets its closure date). Java returns 409 if the pack isn't marked as checked yet |
| PUT | `/api/packs/:id/checked` | STAFF only (`isStaff`) | Mark a pack as checked (paid/settled) - one-way, no route reopens it |
| DELETE | `/api/packs/:id` | STAFF only (`isStaff`) | Delete a pack - its lessons are kept, just unlinked (`packId` set to `null` by the Java-side `ON DELETE SET NULL` FK, not Node) |

**Example - Create Pack:**
```javascript
POST /api/packs
Body: {
    studentId: 10,
    hours: 10,
    startDate: "2026-08-01",
    startTime: "09:00"
}
```

---

### API Endpoints - Prenotations (Bookings)

These three are the only prenotation routes Node exposes - there's no `GET /api/prenotations[/:id]` or `PATCH .../confirm` route on this path (confirmed against `src/index.js`); a prenotation's `confirmed` state (`flag` on the Java side) is read, never written through a dedicated endpoint - it's set once, at creation.

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/api/prenotations` | Tutor, blocked for `guest` (`blockGuestApi`) | Create new prenotation |
| PUT | `/api/prenotations/:id` | Tutor, blocked for `guest` (`blockGuestApi`) | Update prenotation |
| DELETE | `/api/prenotations/:id` | Tutor, blocked for `guest` (`blockGuestApi`) | Delete prenotation |

`PUT`/`DELETE /api/prenotations/:id` are also what the Student Profile page's edit-prenotation modal calls (see [Student Profile Page](#student-profile-page)) - same endpoints as the Calendar page, no dedicated routes were added.

---

### API Endpoints - Admin (Tutors, Students, Guest Accounts)

Every route below requires an admin session (`isAdmin`) and proxies to the Java `User`/`Student` API ([01_Java_Backend_API.md - Users](01_Java_Backend_API.md#users), [01_Java_Backend_API.md - Students](01_Java_Backend_API.md#students)). There is **no** generic `/api/users/*` route in the Node.js app (that path only exists on the Java backend, called internally) - every admin-facing user/student management route lives under `/api/admin/*`.

**Tutors and Students:**

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/admin/tutors` | List all tutors (`GENERIC`/`STAFF` - `GUEST` accounts are filtered out, see Guest Accounts below) |
| POST | `/api/admin/tutors` | Create new tutor; body `{ username, password, role }`, password hashed with bcrypt |
| PATCH | `/api/admin/tutors/:id/role` | Update a tutor's role (`GENERIC`/`STAFF`) |
| PATCH | `/api/admin/tutors/:id/status` | Update a tutor's status (e.g. block/unblock) |
| GET | `/api/admin/students` | List all students |
| PATCH | `/api/admin/students/:id/class` | Update a student's class (`M`/`S`/`U`) |
| PATCH | `/api/admin/students/:id/name` | Rename a student; body `{ name, surname }`, edited inline from the student list. Forwards straight to Java's own `PATCH /api/students/:id/name` ([01_Java_Backend_API.md - Students](01_Java_Backend_API.md#students)) rather than a fetch-then-PUT-the-whole-object round trip - see that section's warning on why `.../class` above's fetch-then-PUT approach is a latent bug (it silently clears the student's linked `GUEST` account) that `.../name` was deliberately not implemented the same way |
| POST | `/api/admin/students/:id/merge` | Merge a duplicate student into `:id`, then permanently delete the duplicate; body `{ mergeId }`. Forwards to Java's `POST /api/students/:id/merge` ([01_Java_Backend_API.md - Students](01_Java_Backend_API.md#students)) - see [Duplicate Students](#duplicate-students) below for the feature |
| DELETE | `/api/admin/tutors/:id/erasure` | GDPR right-to-erasure for a `GENERIC`/`STAFF` account - see [GDPR Right to Erasure (Admin Panel)](#gdpr-right-to-erasure-admin-panel) |
| DELETE | `/api/admin/students/:id/erasure` | GDPR right-to-erasure for a student - see [GDPR Right to Erasure (Admin Panel)](#gdpr-right-to-erasure-admin-panel) |

**Guest Accounts** (see [Admin Panel - Guest Accounts](#admin-panel---guest-accounts) below):

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/admin/guests` | List all `GUEST`-role users |
| POST | `/api/admin/guests` | Create new guest account; body `{ username, mail, password }`, password hashed with bcrypt, role always `GUEST` |
| PATCH | `/api/admin/guests/:id` | Update a guest's profile; body `{ username, mail, password? }` - password only changed if provided, never nulled out by omission |
| GET | `/api/admin/guests/:id/students` | List the students currently assigned to a guest account |
| GET | `/api/admin/students/unassigned` | List students with no guest assigned (`id_user IS NULL`) - the pool a guest can be assigned from |
| PATCH | `/api/admin/students/:id/guest` | Assign or unassign a student's guest account; body `{ userId }` (`null` to unassign) |
| DELETE | `/api/admin/guests/:id/erasure` | GDPR right-to-erasure for a `GUEST` account - see [GDPR Right to Erasure (Admin Panel)](#gdpr-right-to-erasure-admin-panel) |

**Example - Create Guest Account:**
```javascript
POST /api/admin/guests
Body: {
    username: "jane.doe",
    mail: "jane.doe@email.com",
    password: "securePassword123"
}
```

---

### API Endpoint - On-Demand Calendar Data

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/api/calendar/data?start=<ISO>&end=<ISO>` | Tutor | Prenotations + calendar notes for a date range, fetched by the Calendar page as the tutor navigates to a week not yet loaded - see [Calendar Performance: On-Demand Per-Week Loading](#calendar-performance-on-demand-per-week-loading) |

---

### API Endpoints - Calendar Notes

These four are the only calendar-note routes Node exposes - there is no plural `GET /api/calendar-notes` or `/range` route on the Node side (the Calendar page's own note list comes from `GET /api/calendar/data`/`getCalendarDataForRange` above, not from here). All four are `tutorSession`/`isAuthenticated` + `blockGuestApi` (a GUEST gets `403` on every one of them, including the `GET`).

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/api/calendar-notes` | Tutor, blocked for `guest` (`blockGuestApi`) | Create new note; `tutorIds` any STAFF/GENERIC tutor, `creatorId` forced from the session |
| GET | `/api/calendar-notes/:id` | Tutor, blocked for `guest` (`blockGuestApi`) | Get note by ID, flattened to `{id, description, startTime, endTime, creatorId, creatorUsername, tutorIds}` (never the raw nested `creator`/`tutors` User objects - see [Security note - nested entity leaks](#guest-role-access-control)). A GENERIC tutor gets `403` unless they're the creator or an assignee; STAFF can read any note |
| PUT | `/api/calendar-notes/:id` | Tutor, blocked for `guest` (`blockGuestApi`) | Update note - creator only, `403` otherwise |
| DELETE | `/api/calendar-notes/:id` | Tutor, blocked for `guest` (`blockGuestApi`) | Delete note - creator only, `403` otherwise |

**Note creation form (since 3.1.0):** the tutor-assignment checklist in the note modal (`views/calendar.ejs`, populated by `updateAssigneesContainer()` in `calendarScript.js`) already only lists every tutor for STAFF (a GENERIC tutor only ever sees themselves there - see `updateAssigneesContainer()`). For STAFF, a new "Assign to all tutors" checkbox above that list (`toggleAssignAllTutors()`) ticks or unticks every tutor checkbox at once, instead of one by one. Purely a client-side convenience - `POST /api/calendar-notes` above still just reads whichever `tutorIds` end up selected, unchanged.

---

### API Endpoints - Availability

Backs the `/availability` page - see [Availability Page](#availability-page) for the full feature. STAFF manage every tutor's schedule; a GENERIC tutor can only view their own, enforced server-side (not just hidden in the UI).

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/api/availability` | Staff | Create a new recurring slot for any tutor |
| PUT | `/api/availability/:id` | Staff | Update a slot's day/time range (its tutor is never reassigned) |
| DELETE | `/api/availability/:id` | Staff | Delete a single slot |
| DELETE | `/api/availability` | Staff | Delete every slot, for every tutor - the "Danger Zone" action. Requires a `confirmText` field exactly equal to `"DELETE ALL"`, re-validated here (not just by the disabled submit button client-side) since there's no undoing it |

---

### API Endpoints - Exception Days

A tutor's one-off deviation from their regular `Availability` for a specific date (present or absent), subject to STAFF approval.

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/api/exception-days` | Tutor, blocked for `guest` (`blockGuestApi`) | Submit a new exception request for yourself (always saved pending; `tutorId` forced server-side from the session, never client-supplied). Notifies every active STAFF member except the submitter |
| PUT | `/api/exception-days/:id/approve` | Staff | Approve a pending request (`staffId` forced from the session). Notifies the requester that it was approved |
| PUT | `/api/exception-days/:id/refuse` | Staff | Refuse a pending request. Notifies the requester that it was refused |
| DELETE | `/api/exception-days/:id` | Staff | Delete an exception outright, regardless of status or type |

An approved exception overrides the tutor's regular schedule on that date (absence clears it; presence swaps in the exception's own hours), and is also surfaced as a STAFF-only all-day chip on the main Calendar page - see [Exception-Day All-Day Chips (STAFF only)](#exception-day-all-day-chips-staff-only).

---

### API Endpoints - Ticketing

Backs the `/ticketing` page - see [Ticketing Page](#ticketing-page) for the full feature. `GET /ticketing` itself has no single fixed "auth" column: it re-verifies the viewer's role fresh from the Java API on every request (never trusts `req.session.role`), redirecting to `/login` with no session at all, or to `/home` for a tutor session whose role is neither `STAFF` nor `GENERIC`.

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/api/tickets` | Tutor, blocked for `guest` (`blockGuestApi`) | Submit a new ticket for yourself (always saved `open`, no admin assigned; `userId` forced server-side from the session, never client-supplied). `400` if `content` is blank |
| PUT | `/api/tickets/:id/manage` | Admin | Pick up an `open` ticket, moving it to `managing` (`adminId` forced from the session). `400` if the ticket isn't currently `open` |
| PUT | `/api/tickets/:id/close` | Admin | Close a `managing` ticket, with an optional resolution `comment` (`adminId` forced from the session). `400` if the ticket isn't currently `managing` |

Both `PUT` routes re-enrich the Java response with `requesterUsername`/`resolverUsername` before sending it back, so the client's no-reload, in-place update of the ticket card never loses those fields.

---

### API Endpoints - Dashboard Notes

Backs both UIs built on the Java `DashboardNote` entity (see [01_Java_Backend_API.md - DashboardNote](01_Java_Backend_API.md#dashboardnote)) - see [Dashboard Notes](#dashboard-notes) for the full feature.

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/dashboardNotes` | Admin | Render the note-publishing page with every notice, active and expired alike |
| POST | `/api/dashboard-notes` | Admin | Publish a new notice. `adminId` forced server-side from the session; the client's date-only `expiresAt` is converted to end-of-day (`T23:59:59`) before forwarding. `400` if `content` or `expiresAt` is missing |
| GET | `/home` | Tutor | Embeds this user's own active notices (`GET /api/dashboard-notes/user/:userId`), soonest-expiring first - skipped entirely for a `guest` session, which always gets an empty list |
| POST | `/api/dashboard-notes/:noteId/viewed` | Tutor, blocked for `guest` (`blockGuestApi`) | "Sign as viewed" - clears this user's own `see_dashboard_note` row (`DELETE /api/dashboard-notes/:noteId/user/:userId` on the Java side). `userId` always forced from the session, never client-supplied |

---

### API Endpoints - Tests (Evaluations)

Backs the `/reports` (Evaluations) page. `tutorId` is always taken from the session on create - there's no tutor-assignment field on this form.

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/api/tests` | Tutor, blocked for `guest` (`blockGuestApi`) | Create new test/evaluation |
| DELETE | `/api/tests/:id` | Tutor, blocked for `guest` (`blockGuestApi`) | Delete test/evaluation |

---

### Excel Report Endpoints

STAFF only (`isStaff`), not just `blockGuestApi` - a GENERIC tutor also gets `403` on every one of these, not only GUEST. All return an `.xlsx` file download, not JSON.

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/api/reports/lessons-by-month?month=YYYY-MM` | STAFF | Lessons for the month, grouped by tutor |
| GET | `/api/reports/lessons-by-student?month=YYYY-MM` | STAFF | Lessons for the month, grouped by student |
| GET | `/api/reports/tutors-monthly-stats?year=YYYY` | STAFF | Per-tutor monthly statistics across all 12 months of the year |
| GET | `/api/reports/tutor-monthly-hours?month=YYYY-MM` | STAFF | JSON (not Excel) - tutors' hours for the month, used by the on-page Staff Panel table rather than downloaded |

**Example:**
```
GET /export/lessons/9/2024
Response: lessons_september_2024.xlsx (file download)
```

**Overlap highlighting (since 3.1.0):** both `lessons-by-student` (`generateStudentsLessonsExcel`) and `tutors-monthly-stats` (`generateTutorMonthlyReport`) now color-code rows where a lesson overlaps with another, computed in `server_utilities/excel.js`:
- **Students report:** a row is highlighted **yellow** if that lesson overlaps with another sharing either the same student (double-booked across two tutors) or the same tutor (the tutor teaching two different students at once) - checked across the whole month's lessons via `flagRelatedOverlaps`, not just that one student's own sheet, so a cross-student overlap through a shared tutor is caught too. Two lessons that just happen to fall at the same clock time with no shared tutor or student aren't flagged.
- **Tutor report:** each tutor's per-month detail table uses `classifyOverlaps` to tell apart three cases, since a tutor literally can't be in two places at once: **orange** when two lessons have the exact same start and end time ("in contemporanea"), **yellow** when a lesson is entirely contained inside a longer, different lesson of the same tutor, **green** for that longer lesson itself (only part of its own duration is covered). A merely-partial overlap on its own is the only thing left unhighlighted. Orange rows belonging to the same simultaneous group are also boxed with a shared outer border. A "Legend" sheet is added as the first sheet in the workbook, explaining all three colors.

---

## Client-Side JavaScript

### Structure

Client-side JavaScript is organized by page/feature:

| File | Purpose |
|------|---------|
| `adminLogin.js` | Admin login form handling |
| `admin.js` | Admin panel interactions (add/edit/delete tutors and students, GUEST account management) - see [Admin Panel - Guest Accounts](#admin-panel---guest-accounts) |
| `homeScript.js` | Home dashboard (task completion, quick actions) |
| `lessonsScript.js` | Lesson management (CRUD operations, filters) |
| `calendarScript.js` | Calendar view (event handling, date navigation) |
| `staffPanel.js` | Staff panel functionality |
| `reports.js` | Evaluations page (add/delete tests, per-student SVG chart, search/date filters) |
| `student.js` | Student profile page (per-subject/tutor SVG chart with toggleable lines, hours breakdown, prenotation edit/delete) - see [Student Profile Page](#student-profile-page) |
| `modalShared.js` | Shared modal utilities (open, close, populate) |
| `theme.js` | Light/dark theme toggle and OS-preference syncing |
| `i18n.js` | Client-side `t()` translation helper, reading from `window.translations` |
| `settingsMenu.js` | Open/close wiring for the gear-icon Settings Menu - see [Settings Menu](#settings-menu-theme-notifications-logout) |
| `push.js` | Web Push subscribe/unsubscribe flow for the bell toggle - see [Web Push Notifications](#web-push-notifications) |
| `404.js` | Error page interactions |

### Common Patterns

#### 1. **Fetch API for AJAX Requests**

```javascript
// GET request
async function fetchLessons() {
    const response = await fetch('/api/lessons');
    const lessons = await response.json();
    displayLessons(lessons);
}

// POST request
async function createLesson(lessonData) {
    const response = await fetch('/api/lessons', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(lessonData)
    });
    const result = await response.json();
    return result;
}
```

#### 2. **Modal Management**

```javascript
// Open modal
function openModal(modalId) {
    document.getElementById(modalId).style.display = 'block';
}

// Close modal
function closeModal(modalId) {
    document.getElementById(modalId).style.display = 'none';
}

// Populate edit modal with data
function populateEditModal(lessonData) {
    document.getElementById('edit-lesson-id').value = lessonData.id;
    document.getElementById('edit-description').value = lessonData.description;
    // ... populate other fields
}
```

#### 3. **Dynamic Table Updates**

```javascript
function addLessonToTable(lesson) {
    const tableBody = document.getElementById('lessons-table-body');
    const row = tableBody.insertRow();
    row.innerHTML = `
        <td>${lesson.id}</td>
        <td>${lesson.tutorName}</td>
        <td>${lesson.studentName}</td>
        <td>${formatDate(lesson.startTime)}</td>
        <td>
            <button onclick="editLesson(${lesson.id})">Edit</button>
            <button onclick="deleteLesson(${lesson.id})">Delete</button>
        </td>
    `;
}
```

---

## Theming (Light/Dark Mode)

Every page supports a light and dark theme, toggled by a sun/moon icon button included in each view's header (and, on mobile, in the slide-out menu).

**Files:**
- `public/css/theme.css` - Defines the `--color-*` CSS variables for both themes as `:root` (light) and `:root[data-theme="dark"]` overrides, plus the sun/moon icon-swap rules for `.theme-toggle` buttons.
- `views/partials/theme-init.ejs` - Inlined at the top of `<head>` on every page, before any stylesheet paints. Defines `window.__theme` (get/set/preferred/apply) and immediately applies the stored or OS-preferred theme, avoiding a flash of the wrong theme.
- `tailwind.config.js` (project root) - Maps the `theme.css` variables into Tailwind's `theme.extend.colors` (e.g. `background`, `primary`, `border`) using `rgb(var(--color-x) / <alpha-value>)`, so Tailwind's opacity modifiers (`bg-primary/90`) keep working under both themes. See [Tailwind CSS (Local Build)](#tailwind-css-local-build) below - this replaced the old `views/partials/theme-config.ejs`, which set the equivalent `tailwind.config` object at runtime via the Play CDN script and no longer exists.
- `public/js/theme.js` - Defines `window.toggleTheme()` (bound to every toggle button's `onclick`) and listens for `prefers-color-scheme` changes to keep following the OS theme live, unless the user has explicitly picked one.
- `views/partials/theme-toggle.ejs` / `theme-toggle-mobile.ejs` - The toggle button markup for desktop headers and mobile menus respectively.

**How it works:**
1. The chosen theme is persisted in `localStorage` under the `tutorly-theme` key.
2. If nothing is stored, the theme falls back to the browser's `prefers-color-scheme` and updates live if that OS setting changes.
3. The active theme is reflected as `data-theme="light"|"dark"` on `<html>`, which both the CSS variables and Tailwind's generated classes key off of.

To add theming to a new page, include `partials/theme-init.ejs` (early in `<head>`), link `css/tailwind.css` then `css/theme.css`, load `js/theme.js`, and drop in `partials/theme-toggle.ejs` (and `theme-toggle-mobile.ejs` if the page has a mobile menu). The page's utility classes just need to already be covered by `tailwind.config.js`'s `content` globs (`views/**/*.ejs`, `public/js/**/*.js`) - nothing else to wire up per page.

---

## Tailwind CSS (Local Build)

Styling uses Tailwind CSS, built locally at `public/css/tailwind.css` rather than loaded from the Tailwind Play CDN (`cdn.tailwindcss.com`) every page used before. The CDN approach meant the entire site lost its styling if that external script was ever unreachable; a local build removes that dependency.

**Files:**
- `tailwind.config.js` (project root) - the color palette (ported 1:1 from the old runtime `tailwind.config` override, see [Theming](#theming-lightdark-mode) above), the `content` globs Tailwind scans for class names (`views/**/*.ejs`, `public/js/**/*.js`), and a `fontFamily.inter` key used only by `login.ejs`/`cookies.ejs`/`privacy.ejs` via an explicit `font-inter` class - every other page keeps Tailwind's default `sans` stack untouched.
- `css-src/tailwind.css` - the Tailwind source (`@tailwind base; @tailwind components; @tailwind utilities;`), compiled into `public/css/tailwind.css`. Not served directly.
- `public/css/tailwind.css` - the generated, minified stylesheet every view links with `<link rel="stylesheet" href="/css/tailwind.css">`. Regenerated whenever a build script below runs - never hand-edited.

**Build scripts** (`package.json`):
| Script | What it does |
|--------|---------------|
| `npm run build:css` | One-shot minified build. Also runs automatically via `postinstall` on every `npm install`, and before the server starts (`npm start`/`npm run https`). |
| `npm run watch:css` | Rebuilds on file change; used by `npm run dev`/`npm run dev:https` (via `concurrently`, alongside `nodemon`) for local development. |

Since the Tailwind CLI must be present wherever `build:css` runs - including on a production install - `tailwindcss` is a regular `dependencies` entry, not a `devDependency`; only `concurrently` (dev-only, used by the watch scripts) stays a `devDependency`. See [09_Deployment_Guide.md](09_Deployment_Guide.md) for how this interacts with a production install.

Tailwind's content scanner is a plain text scan, not a parser - a class name only needs to appear verbatim somewhere under `content`. It cannot detect a class name assembled via string interpolation (e.g. `` `bg-${color}` ``); none of this codebase's views or `public/js` files do that, but keep it in mind before writing new dynamic class logic.

`theme-toggle.ejs` used standalone like this is now only found on the pre-auth pages (`login.ejs`, `privacy.ejs`, `cookies.ejs`) and the separate admin panel (`admin.ejs`, `adminLogin.ejs`). The six main app pages instead nest `theme-toggle-mobile.ejs` inside the gear-icon [Settings Menu](#settings-menu-theme-notifications-logout).

---

## Settings Menu (Theme, Notifications, Logout)

The six main app pages (`home.ejs`, `calendar.ejs`, `lessons.ejs`, `reports.ejs`, `staffPanel.ejs`, `student.ejs`) consolidate the theme toggle, the push-notification toggle (see [Web Push Notifications](#web-push-notifications)), and logout into a single gear-icon menu, replacing what used to be three separate items in the header and mobile menu.

**Files:**
- `views/partials/settings-menu.ejs` - Desktop header: a gear button that opens an absolutely-positioned dropdown (`#settingsMenuBtn` / `#settingsMenu`), closed on an outside click - the same button+panel+outside-click-close pattern as the Calendar's tutor filter dropdown (`calendarScript.js`). Reuses `theme-toggle-mobile.ejs` and `push-toggle-mobile.ejs`'s existing full-width "row" markup as the dropdown's menu items instead of duplicating their icons/markup, followed by a divider and a logout row.
- `views/partials/settings-menu-mobile.ejs` - Mobile sidebar: a full-width gear row (`#settingsMenuBtnMobile`) that expands an inline accordion (`#settingsMenuMobile`) with the same three rows - an accordion rather than a popup, since the sidebar already scrolls in its own flow.
- `public/js/settingsMenu.js` - Shared open/close wiring for both variants, loaded on all six pages right after `i18n.js`. The mobile accordion is also auto-collapsed whenever the mobile sidebar itself closes (`#closeMenu` / `#menuOverlay`), so it starts closed again the next time it's opened.

**Not used here:** `admin.ejs` / `adminLogin.ejs` is a structurally separate admin area (its own `/adminLogout` route and session, no linked `app_user` row and therefore no push subscriptions), and the pre-auth pages `login.ejs` / `privacy.ejs` / `cookies.ejs` have no logout to consolidate - all of these keep the plain, standalone `theme-toggle.ejs` icon button instead.

---

## Web Push Notifications

Standard Web Push (a VAPID keypair), not Firebase Cloud Messaging. Notifies a `GUEST` account when a lesson is booked for their linked student, and notifies a tutor (`STAFF` or `GENERIC`) when a prenotation or calendar note is assigned to them. Available from every page that has the [Settings Menu](#settings-menu-theme-notifications-logout) - the bell toggle works the same wherever the user happens to be in the app.

**Storage:** subscriptions (`endpoint`, `p256dh`, `auth`, `userAgent`) are stored in Postgres via the Java backend's `push_subscription` table, one row per browser/device a user has subscribed on - not a Node-side file store. See [01_Java_Backend_API.md - Push Subscriptions](01_Java_Backend_API.md#push-subscriptions) and [06_Database_Migrations.md](06_Database_Migrations.md).

**Files:**
- `server_utilities/config.js` - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (env-configured; the one-time keypair is generated with `node -e "console.log(require('web-push').generateVAPIDKeys())"`). Push silently becomes a no-op if the keys are unset.
- `server_utilities/javaApiService.js` - `fetchPushSubscriptionsByUser`, `upsertPushSubscription`, `deletePushSubscriptionByEndpoint` wrap the Java `/api/push-subscriptions` endpoints; `fetchPrenotationsByDateRange`/`fetchCalendarNotesByDateRange` back both reminder jobs below.
- `server_utilities/pushService.js` - `sendPushToUser(userId, payload)`: fetches a user's subscriptions, sends to each via the `web-push` package, and prunes any subscription the push service reports as gone (HTTP 404/410). Never throws, so callers can fire-and-forget it. `payload.body` is truncated to `MAX_BODY_LENGTH` (500 chars) before sending - a free-text field with no length cap elsewhere (a calendar note's description) could otherwise exceed Web Push's hard encrypted-payload limit (~4KB, RFC 8291) and silently fail to deliver. Any other send failure (bad VAPID keys, rate-limiting, network errors, that same oversized-payload rejection) is logged via `logError()` with the userId/endpoint/statusCode - added in 2.4.1 after some users with push enabled were found to never receive notifications, with no way to tell why from a bare, context-free log line.
- `src/index.js` - `GET /api/push/vapid-public-key`, `POST /api/push/subscribe`, `POST /api/push/unsubscribe` (all `isAuthenticated` only, deliberately **not** behind `blockGuestApi` - a `GUEST` must be able to register their own device). Two creation-time triggers: inside `POST /api/prenotations`'s success branch and inside `POST /api/calendar-notes`'s success branch, both firing *after* `res.json(...)` so a slow or failed send can never delay or break the HTTP response - see message formats below.
- `public/service-worker.js` - the `push` event shows a notification from the server's JSON payload (`{ title, body, url, tag }`); `notificationclick` focuses an existing tab or opens a new one at `url` (always `/calendar`, where both prenotations and notes are rendered).
- `public/js/push.js` - client-side subscribe/unsubscribe flow for the bell toggle: `Notification.requestPermission()` → `pushManager.subscribe()` → `POST /api/push/subscribe`, or the reverse to unsubscribe. Subscription state is per-browser, reflected as `[data-push-subscribed]` on `<html>` (same pattern as `[data-theme]` for the theme toggle), so every toggle instance on the page stays in sync. Feature-detects `serviceWorker`/`PushManager`/`Notification` support and leaves the toggle hidden entirely if any is missing.
- `views/partials/push-toggle-mobile.ejs` - the toggle's row markup, included in both the desktop and mobile [Settings Menu](#settings-menu-theme-notifications-logout). Subscribed: plain teal bell + an "On" pill; not subscribed: muted slashed bell + an "Off" pill - both the icon and the pill flip together off `[data-push-subscribed]` (CSS rules in `public/css/theme.css`). Before 3.0.2 this ran backwards (the slashed bell showed while notifications were actually on), making the real state ambiguous at a glance; the text pill was also added then so the state doesn't rely on reading the icon alone.

**Message formats (creation-time triggers):**
- Prenotation created: title `New Prenotation Assigned by <username>`, body `For: <student>` / `At: <DD/MM/YYYY HH:MM>` (formatted by `formatNotificationDateTime()` in `src/index.js`). Sent to the assigned tutor and, identically, to the student's linked GUEST if any - both built from a single student lookup, not two.
- Calendar note created: title `New Note Assigned by <username>`, body is the note's own description. Sent to every assigned tutor except the creator.
- Dashboard note published (since 3.1.0): title `New Dashboard Note by <admin username>`, body is the note's content run through `stripMarkdown()` (see below). Sent to every recipient in `see_dashboard_note` - every active STAFF/GENERIC user at publication time, per `DashboardNoteService.createNote`.

**Markdown-to-plain-text (`stripMarkdown()` in `pushService.js`, since 3.1.0):** a dashboard note's `content` is Markdown, and can contain raw HTML (`marked` passes it through) - but a push notification only ever renders plain text, so sending the raw source as-is showed the literal syntax (`#`, `**bold**`, `<br>`, ...) instead of formatted text. `stripMarkdown()` renders it to HTML with the same `marked` parser the client uses, strips every tag, and decodes the resulting entities, before `truncateBody()` (above) applies its own length cap.

**Daily reminders:** the app's first scheduled/recurring job. `server_utilities/reminderScheduler.js` uses `node-cron` to fire once a day at a configurable local time, sending a push for every prenotation/calendar note whose `startTime` falls on that same day.
- Self-initializes at require-time (one `require('../server_utilities/reminderScheduler')` in `src/index.js`, same convention `pushService.js` already uses for VAPID setup) - no explicit "start" call needed.
- `REMINDER_TIME` (`"HH:MM"`, default `07:00`) and `TIMEZONE` (an IANA name, default `Europe/Rome`) are both `.env`-configurable in `config.js`, not hardcoded - `node-cron`'s `timezone` option keeps the schedule correct across the CET/CEST switch regardless of the server's own OS timezone.
- "Today"'s start/end are built as `TIMEZONE` wall-clock strings (an `Intl.DateTimeFormat` bound to `TIMEZONE`, `hourCycle: 'h23'` so midnight renders as `00` not `24`), not via `toISOString()` - prenotation/note timestamps are naive local time with no offset attached, and `toISOString()` is always UTC, which shifted the window by the TIMEZONE's offset (1-2h for Europe/Rome) regardless of the server's own OS timezone. Fixed in 2.4.1, see the upcoming-lesson job below for the same fix in the per-minute case, where it was far more noticeable.
- Titles: `Reminder: Prenotation Today` (body `For: <student>` / `At: <HH:MM>`) and `Reminder: Note Today` (body is the note's description). Prenotation reminders go to the assigned tutor and the student's linked GUEST; note reminders go to every assigned tutor - with no exclusions (unlike the creation-time trigger, there's no "creator" to skip since this is a same-day reminder for everyone concerned).
- Student lookups are deduped to one fetch per unique student across the whole day's prenotations, not one per prenotation (same optimization as the Staff Panel monthly-hours route - see [Client-Side JavaScript](#client-side-javascript)).
- Exports `sendDailyReminders()` for manual/on-demand triggering (e.g. from a Node REPL) without waiting for the schedule.

**Upcoming-lesson reminders:** a second, independent job in the same file (added in 2.4.0), checked every minute rather than once a day - sends a push to a prenotation's assigned tutor and the student's linked GUEST exactly `UPCOMING_LESSON_REMINDER_MINUTES` before it starts (default 30, `.env`-configurable in `config.js` like `REMINDER_TIME`/`TIMEZONE`).
- Each run queries a one-minute-wide window exactly that many minutes ahead of "now" via `fetchPrenotationsByDateRange` - consecutive runs partition time into adjacent, non-overlapping slices, so a lesson's reminder window is covered exactly once as long as the schedule keeps ticking. The window is built as a `TIMEZONE` wall-clock string the same way `sendDailyReminders` does above - originally used `toISOString()` (UTC) instead, which fired the reminder 1-2 hours late (production report: a 2-hour lesson's reminder arrived 30 minutes before it *ended* rather than 30 minutes before it started) - fixed in 2.4.1.
- Unlike the daily job (naturally idempotent - it only runs once/day), this needs to not re-notify the same prenotation on a later tick: sent ids are tracked in an in-memory `Map` (id → timestamp), pruned once older than 2 hours. Deliberately not a database column - there's no existing "reminder sent" flag on `Prenotation` (its one boolean, `flag`, already means confirmation/completion status and isn't available to repurpose), and this only needs to survive a few minutes per prenotation, so a Node restart losing one reminder isn't worth a schema change for.
- Title: `Upcoming Prenotation` (body `For: <student>` / `At: <HH:MM>`), tag `upcoming-prenotation-<id>` - distinct from the daily job's `reminder-prenotation-<id>` tag, so both can be visible as separate notifications if they ever land close together.
- Exports `sendUpcomingLessonReminders()`, same manual-triggering convention as `sendDailyReminders()`.

**Caveats:**
- `pushManager.subscribe()` requires a secure context - `localhost` is exempt regardless of port/scheme, but a real hostname needs a trusted HTTPS certificate.
- iOS Safari only supports Web Push once the app is added to the home screen as a PWA - it does not work from Safari-in-tab, even on iOS 16.4+.
- A subscription can go silently dead on the device/OS side (Android battery optimization killing the background delivery channel, a browser update, long inactivity) without the push service ever returning a 404/410 - so `pushService.js` never learns to prune it. The bell toggle only reflects what the browser's own `getSubscription()` reports locally (`public/js/push.js`), which can itself be stale, and nothing re-validates or re-subscribes periodically - the toggle can show "on" while nothing actually arrives. This is a Web API limitation, not something fixable server-side.

---

## Internationalization (i18n)

The application auto-detects each visitor's language from the browser's `Accept-Language` header and serves fully translated pages — there is no manual language switcher, no cookie, and no new npm dependency. English and Italian are currently supported, with English as the fallback for unsupported languages.

**Translated pages:** every page now has full Italian coverage - Dashboard (`home.ejs`), Calendar (`calendar.ejs`), Lessons (`lessons.ejs`), Staff Panel (`staffPanel.ejs`), Login (`login.ejs`), Evaluations/Reports (`reports.ejs`), Student Profile (`student.ejs`), Availability (`availability.ejs`), Admin Panel (`admin.ejs`), Admin Login (`adminLogin.ejs`), Dashboard Notes' publishing page (`dashboardNotes.ejs`), Ticketing (`ticketing.ejs`, both the admin and tutor viewer branches), and the 404 page (`404.ejs`). The `student` locale namespace (page title, headings, labels, modals, status badges, validation/error messages) reuses keys from `common`/`lessons`/`reports`/`calendar`/`staffPanel` wherever the text already matched, rather than duplicating them; `availability` does the same for weekday names, date labels, and common action words (`common.daysFull`, `common.days`, `common.monthsShort`, `common.cancel`, `common.delete`, `common.startTime`/`endTime`); `common.admin.*` (badge/navPanel/navTickets/navDashboardNotes) and `common.tickets`/`common.logout` are shared the same way across every admin-area page (`admin.ejs`, `dashboardNotes.ejs`, `ticketing.ejs`'s admin branch) and every tutor-facing page's "Tickets" nav link respectively. The one gap: push notification bodies (new-request/approved/refused) are always sent in English, since there's no stored per-user language preference to translate them against - this app's i18n is resolved per-request from `Accept-Language`, not a saved setting. Role codes (`GENERIC`/`STAFF`/`GUEST`) and class codes (`M`/`S`/`U`) are never translated anywhere - they're domain identifiers, not UI copy.

**Files:**
- `locales/en.json` / `locales/it.json` - Dictionaries of dot-notation keys (e.g. `common.cancel`, `home.welcomeBack`) grouped by page/feature (`common`, `home`, `calendar`, `lessons`, `staffPanel`, `login`, `admin`, `adminLogin`, `dashboardNotes`, `ticketing`, `notFound`, and more). Values can include `{placeholder}` tokens (e.g. `"lessonCount": "{count} lesson"`) and arrays (e.g. `common.months`, `common.daysFull`) for calendar labels. Both files are kept in exact key-for-key parity (no key exists in one without the other).
- `server_utilities/i18n.js` - `detectLanguage(req)` ranks the `Accept-Language` header by q-value and returns the first supported language; `translate(lang, key, params)` resolves a dot-notation key against the dictionaries (falling back to English, then to the key itself, if missing) and substitutes any `{placeholder}` params; `i18nMiddleware` runs on every request and sets `req.lang` plus `res.locals.lang`, `res.locals.t`, and `res.locals.translations` so every `res.render()` call gets them for free.
- `public/js/i18n.js` - Client-side `window.t(key, params)`, mirroring the server-side lookup but reading from `window.translations`, which each translated view injects into a small inline `<script>` block (alongside its other server-rendered data) as `window.translations = <%- JSON.stringify(translations) %>;`. This lets page scripts like `calendarScript.js` and `homeScript.js` translate dynamically-rendered content, `alert()`/`confirm()` messages, and locale-aware date formatting (via `window.lang`).

**How it works:**
1. `i18nMiddleware` reads `Accept-Language` on every request and resolves it to `en` or `it`.
2. EJS templates call `<%= t('common.cancel') %>` (or `<% t('common.daysShort').forEach(...) %>` for arrays); no per-route changes are needed since `t`/`lang`/`translations` come from `res.locals`.
3. Server-rendered error messages (e.g. the `/login` POST route's invalid-credentials message) call `res.locals.t(...)` directly.
4. Client-side scripts call the global `t(key, params)` from `public/js/i18n.js` for anything rendered or alerted after page load.

**To add a new translated page:** add its keys to both `locales/en.json` and `locales/it.json`, replace hardcoded strings in the `.ejs` view with `<%= t('namespace.key') %>`, inject `window.translations`/`window.lang` in its data-injection `<script>` block, load `<script src="/js/i18n.js"></script>` before the page's own script, and replace hardcoded strings in that script with `t('namespace.key')`.

---

## Calendar Features

### Weekly Repeat (Prenotations)
The "Add Prenotation" form has a "Repeat weekly" checkbox with a Repeat From / Repeat Until date range. When checked, the client computes every matching day-of-week between the two dates and submits one `POST /api/prenotations` call per occurrence (capped at a maximum number of occurrences to avoid runaway batches), reporting how many succeeded if any individual date failed.

### Continuous Multi-Day Notes and All-Day Notes
Calendar notes are a single record spanning a Start Date/Time to an End Date/Time, rather than one record per day - e.g. a note from Monday 14:00 to Wednesday 10:00 is one note that renders across all three days. Checking "All day" sets the time range to `00:00`-`23:59` for the selected day(s) instead of requiring manual times. All-day notes are rendered in a dedicated all-day row above the hourly time grid (desktop week view and mobile day view) instead of being stretched across the 24-hour grid like timed events, and that row is hidden entirely when the visible week/day has no all-day notes.

### Per-Tutor Prenotation Colors (STAFF)

In STAFF's Calendar view, every tutor's prenotations get their own color instead of all rendering in the same blue - useful once several tutors' slots are visible at once. Implemented entirely client-side in `calendarScript.js`:

- **Palette:** 48 colors defined as CSS custom properties in `theme.css` (`--color-tutor-1` through `--color-tutor-48`, both light and dark theme variants) - 12 hues spaced ~24° apart around the color wheel (excluding only the ranges already used by `--color-note` and `--color-destructive`; blue is included, since the logged-in tutor's own events never draw from this palette) x 4 lightness/saturation tiers, laid out so any run of 12 consecutive palette slots sweeps the full set of distinct hues. Regenerate with `Nodejs/scripts/gen-tutor-palette.js` if the tutor count outgrows 48.
- **Assignment:** `getTutorColorVar(tutorId)` picks a palette slot deterministically (`tutorId % 48`), so a given tutor always gets the same color across reloads. `applyTutorColor()` applies it (background + left border only) to a prenotation's event box, but only when the viewer is STAFF **and** the event's tutor isn't the logged-in user - the logged-in tutor's own prenotations always keep the default `--color-lesson` blue.
- **Text color** is intentionally decoupled from the assigned color for readability: `.event-lesson` always uses `--color-foreground` (black in light theme), with a softer off-white override (`rgb(220 220 224)`, less stark than `--color-foreground`'s `250 250 250`) specifically in dark theme.
- **Tutor filter dropdown:** the STAFF-only tutor filter is a custom dropdown (button + popover list, `#tutorFilterBtn`/`#tutorFilterMenu` in `calendar.ejs`, built by `setupTutorFilter()`) rather than a native `<select>` - a plain `<option>` can't mix a colored icon with separately-colored text. Each row shows a small square in that tutor's color (same rule as above: blue for the logged-in tutor, palette color otherwise) next to their name, in the theme's normal text color (`text-foreground` - originally hardcoded white, unreadable in light theme, fixed in 2.3.2). The popover is positioned `absolute` with `z-30`, above the calendar grid's sticky day-header row (`z-20`) so it doesn't render underneath it. `filterEventsByTutor()` applies the selection to both event types - a prenotation matched against its assigned tutor, a note against its creator **or** any of its assigned tutors (originally creator-only (2.3.5); a note one tutor created for another didn't show up in the assigned tutor's filter at all, only the creator's) - so picking a tutor scopes their notes along with their prenotations.

### Assigned-Tutor / Assigned-By Username on a Prenotation

Every prenotation event carries `tutorId`/`tutorUsername` (the assigned tutor) and `creatorId`/`creatorUsername` (whoever created it) - see [05_Service_Modules.md - calendarDataService.js](05_Service_Modules.md#calendardataservicejs). `calendarScript.js` (both desktop and mobile render paths) decides which of the two usernames, if any, to show as a small `👤 <username>` line under a prenotation, per role:

- **STAFF:** the assigned tutor's username (`showTutor`), but only when it isn't the viewing STAFF's own prenotation - same condition [Per-Tutor Prenotation Colors](#per-tutor-prenotation-colors-staff) above uses for the tutor-color coding.
- **GENERIC:** the creator's username (`showAssignedBy`) only when `canModify` is `false` - i.e. only for a prenotation STAFF created on their behalf (added in 2.4.1, alongside blocking GENERIC from editing/deleting it); also gets the darker-blue `event-lesson-staff-assigned` styling in that case. A GENERIC tutor's own prenotations show neither username.
- **GUEST:** always the assigned tutor's username (`showTutor`) - a GUEST has no "own" prenotation to compare against, since they don't teach.

**Why GUEST needs its own branch, not just `!canModify`:** `canModify` is computed purely from `isStaff || creatorId === viewerId` (see the service module link above), which is `false` for GUEST on *every* prenotation - not because it was created by someone else specifically, but because a GUEST can never modify anything regardless of who created it. An earlier version conflated the two: `showAssignedBy` checked only `!canModify`, so a GUEST saw the *creator's* username and the staff-assigned styling on every single prenotation, never the tutor actually assigned to it. Fixed by requiring `!isGuest` in `showAssignedBy`'s condition and adding `isGuest` as its own case in `showTutor`, rather than trying to make `canModify` alone carry two different meanings.

### Note Coloring by Creator

Calendar notes render in one of two colors depending on who created them, computed client-side from each note's `creatorId` (added to the event objects `buildNoteSegments()` produces, sourced from the note's `creator.id` field) versus `window.serverData.currentUserId`. `buildNoteSegments()` also carries `tutorIds` (from the note's `tutors` array) alongside `creatorId`, used by the tutor filter above, not by this coloring logic.

- **Orange** (`--color-note`, unchanged from before) if the viewing tutor is the note's creator.
- **Red** (`--color-destructive`, via an `.event-note-other` class added alongside `.event-note`) if it was created by someone else and merely assigned to the viewer - most relevant for STAFF, since only STAFF can assign a note to a tutor other than themselves.

The `isOwnNote()` helper defaults to "own" (orange) if a note's creator is somehow unknown, rather than flagging it red. Both note text color and background opacity (`0.45`, up from the original `0.2`) were tuned per-theme and per-category (own vs. other) directly in `calendar.css` for contrast against the more opaque background - not derived from `--color-note`/`--color-destructive` directly.

**Fetching notes by creator, not just by assignment (GENERIC/GUEST):** a tutor who created a note for someone else, without also assigning it to themselves, still needs to see that note on their own calendar. `calendarDataService.js`'s shared range fetch (see [Calendar Performance: On-Demand Per-Week Loading](#calendar-performance-on-demand-per-week-loading) below) filters the date-bounded note fetch to `note.tutors.some(t => t.id === tutorId) || note.creator?.id === tutorId` - assignment OR authorship. STAFF skips this filter entirely (see [STAFF: Every Tutor's Notes, Visibility Toggles](#staff-every-tutors-notes-visibility-toggles) below) and gets every note in range regardless of assignment or authorship.

**Legend:** the Calendar toolbar's color legend now has three swatches instead of two - blue "Your Prenotation" (`calendar.prenotation`, renamed from "Prenotation"), orange "Your Note" (`calendar.note`, renamed from "Note"), and a new red "Assigned by someone else" (`calendar.assignedNote`) covering the case above.

### STAFF: Every Tutor's Notes, Visibility Toggles

Added in 2.3.5, alongside the STAFF/GENERIC prenotation-visibility split that already existed (see [Calendar Performance](#calendar-performance-on-demand-per-week-loading) above):

- **Every note, not just assigned-or-created:** `calendarDataService.js`'s `getCalendarDataForRange` skips the assignment/authorship filter entirely when `isStaff` - STAFF gets every calendar note in the requested range, the same "see everything" rule prenotations already had.
- **Creator's username on notes that aren't the viewer's own:** `buildNoteSegments()` (`calendarScript.js`) now carries `creatorUsername` (from `note.creator.username`) into each note event. All four note-rendering call sites (desktop/mobile × timed/all-day) show `👤 <username>` when `isStaff && event.creatorId !== currentUserId && event.creatorUsername` - the same condition shape already used for a lesson's assigned-tutor username (see [Per-Tutor Prenotation Colors](#per-tutor-prenotation-colors-staff) above), just for notes. This longer label exposed a pre-existing layout bug (fixed in 2.3.6): the desktop all-day notes row's per-day cells are direct children of `.calendar-grid` with no width constraint, so a grid item's default `min-width: auto` let a long label force its column wider than the others, misaligning the whole row - `min-w-0 overflow-hidden` on each day's cell (`renderAllDayNotesRow()`) fixes it, letting the existing `truncate` on individual notes actually apply.
- **Hide-prenotations / hide-notes checkboxes:** two STAFF-only checkboxes (`#hideLessonsCheckbox`/`#hideNotesCheckbox` in `calendar.ejs`, next to the tutor filter) let a STAFF tutor toggle each event type off independently of the tutor filter - e.g. hide prenotations to see only notes across every tutor. Backed by `hideLessons`/`hideNotes` module-level flags in `calendarScript.js`, checked inside `filterEventsByTutor()` alongside the tutor-id match, and persisted in `sessionStorage` (`calendarHideLessons`/`calendarHideNotes`) the same way the tutor filter selection already is. Both checkboxes are simply absent from the DOM for non-STAFF roles, so no additional role check is needed in the filtering logic itself.

### Calendar Performance: On-Demand Per-Week Loading

`GET /calendar` used to fetch every prenotation and calendar note ever created (`GET /api/prenotations` / two unfiltered by-tutor/by-creator note calls, no date bound at all) and enrich each prenotation with two separate, uncached `fetchStudentData`/`fetchTutorData` calls - the page got slower the more prenotations accumulated over time, since N prenotations cost up to 2N Java API round-trips regardless of how few distinct students/tutors they actually referenced.

**Shared range fetch/enrich helper:** `server_utilities/calendarDataService.js` exports `getCalendarDataForRange({ tutorId, isStaff, isGuest, startTime, endTime })`, used by both the page load and the on-demand endpoint below:
- Fetches prenotations and notes via the Java backend's existing date-range endpoints (`fetchPrenotationsByDateRange`/`fetchCalendarNotesByDateRange` in `javaApiService.js` - previously only used by the daily reminder job, see [05_Service_Modules.md](05_Service_Modules.md)) instead of the unbounded ones, pushing the date filtering down to the database.
- Applies the same role-based visibility as before (STAFF/GUEST see every tutor's prenotations in range; GENERIC only their own; GUEST further filtered to their assigned student(s)) - now as an in-Node filter over the date-bounded result, since no Java endpoint combines tutor + date-range filtering.
- Enriches prenotations with student/tutor lookups through a promise-memoizing cache (dedupes repeat lookups for the same id, same pattern as the `tutorCache` on the Student Profile page) instead of fetching every reference from scratch.

**Two data-loading points now share this helper:**
- `GET /calendar` loads only a fixed ±7-day window around the requested/today's date on initial page render (not an exact replica of the client's Monday-aligned week - the client's own fetch-on-navigate corrects any boundary mismatch, at most one extra request).
- `GET /api/calendar/data?start=<ISO>&end=<ISO>` (new) is fetched by `calendarScript.js`'s `ensureRangeLoaded()` whenever the tutor navigates (prev/next week, Today, mobile day-stepping) to a week that hasn't been loaded yet this session, tracked in a client-side `fetchedRanges` cache (always keyed by full Monday-Sunday week, even when triggered by mobile day-stepping) so an already-visited week isn't refetched. `mergeServerDataIntoEvents()` merges the response into both the flattened `events` array used for rendering *and* the raw `window.serverData.prenotations`/`calendarNotes` arrays that `openEditPrenotationModal`/`openEditNoteModal` look records up in by id - both need to stay in sync, or editing/deleting a record loaded via the on-demand fetch silently fails (a real bug hit and fixed while building this).
- No explicit cache-invalidation logic is needed: every create/edit/delete flow already ends in a full `window.location.href = /calendar?date=...` reload, which naturally resets the client-side cache.

**Also added:** a shared `https.Agent({ keepAlive: true })` in `javaApiService.js`, reused across every Java API call instead of a fresh TCP+TLS handshake per request - benefits every route, not just the calendar.

### Exception-Day All-Day Chips (STAFF only)

Approved and still-pending exception-day requests (see [Availability Page](#availability-page) below) are surfaced on the main Calendar page too, as all-day chips above the hourly grid - reusing the same row `renderAllDayNotesRow()`/`renderMobileAllDayNotes()` already render calendar notes into (see [Continuous Multi-Day Notes and All-Day Notes](#continuous-multi-day-notes-and-all-day-notes) above), rather than a separate UI surface.

- **STAFF only, enforced server-side, not just hidden client-side:** `calendarDataService.js`'s `getCalendarDataForRange` only fetches exception days from the Java API at all when `isStaff` - a GENERIC or GUEST viewer's `exceptionDays` comes back `[]` without the Java call ever being made, the same "fail closed" pattern used elsewhere in this app (role is always re-verified from the Java API per request, never trusted from the session).
- **Approved and pending, not refused:** a refused request carries no useful information once dismissed. Both of the others are shown so STAFF can see who's in/out - or who's asked to be - without opening the Availability page first.
- **Styling:** green for a presence, red for an absence (`calendarScript.js`'s `exceptionChipInfo()`); a pending request renders lighter with a dashed border until approved, solid once it is. Read-only - clicking one does nothing (no edit modal exists for an exception from this page; manage it from [Availability Page](#availability-page)).
- **Time detail (since 3.2.0):** the chip's label now includes the exception's own time, same wording as the Availability page - a `present` exception shows its time range (e.g. "Presence 09:00–11:00"); an `absent` one with a partial early-departure/late-arrival window shows `exceptionAbsenceNote()`'s note ("Absent from 15:00" / "Present from 11:00" / "Absent 13:00–14:00") instead of the generic "Absence" text, reusing the Availability page's own locale keys. A late-arrival-only partial absence - reading as "Present from HH:MM" - is colored green like a presence, since the tutor is literally present again from that point on; every other absence case (plain full-day, early departure, or a mid-day gap) stays red. `calendarDataService.js` forwards `startTime`/`endTime` (trimmed to `HH:MM`) for this - previously stripped out entirely.
- Respects the existing STAFF-only tutor filter (`filterEventsByTutor()`), same as prenotations/notes.

---

## Availability Page

The `/availability` page (`views/availability.ejs` + `public/js/availability.js` + `public/css/availability.css`) manages tutors' recurring weekly availability and one-off exceptions to it. Reachable by every non-GUEST role; what each role can see and do on it differs sharply:

- **STAFF**: sees and manages every tutor's schedule - add/edit/delete any tutor's recurring slots, submit/approve/refuse/delete exception requests for anyone, and the "Danger Zone" bulk-delete action.
- **GENERIC**: sees only their own schedule (never other tutors'), can submit an exception request for themselves, and can see (read-only) their own pending requests. Cannot add/edit/delete a recurring availability slot at all - that's STAFF's job.

**Data shaping:** `server_utilities/availabilityDataService.js` is a pure, synchronous module (no fetching, easily unit-tested) with two exports - see [05_Service_Modules.md - availabilityDataService.js](05_Service_Modules.md#availabilitydataservicejs) for the full breakdown:
- `buildTutorAvailability({ users, availability, exceptionDays, restrictToTutorId })` → per-tutor `{ id, name, initials, days, exceptions }`. `days` is keyed by JS `Date.getDay()` (converted from the Java entity's ISO-8601 `weekDay`), each slot keeping its own availability-row `id` so the client can target it for edit/delete. `exceptions` is keyed by `"YYYY-MM-DD"`, approved-only, each keeping the exception_day row's own `id` for the same reason. `restrictToTutorId` is how a GENERIC viewer is scoped to themselves - `GET /availability` computes it from the freshly-fetched session role, never trusting `req.session.role` directly.
- `getPendingExceptions({ users, exceptionDays, restrictToTutorId })` → the "Pending Requests" list, enriched with the requesting tutor's username. Same `restrictToTutorId` scoping for GENERIC.

### Weekly Schedule View

A week-navigable grid (desktop columns / mobile stacked cards, same pattern as the Calendar page) shows the selected tutor's availability for that week, with a flat "All Tutors" list (STAFF only) and a "by day" card grid above it for quickly finding who's free when. `effectiveSlotsForDate()` resolves what a tutor's schedule actually looks like on one specific date: an approved exception for that exact date, if any, applies *on top of* the regular weekly recurrence, not in place of it - each returned slot carries its own `isException`/`absenceNote` rather than one flag for the whole day, since a day can mix regular and exception slots:
- **`present`** (since 3.2.0): added alongside the day's regular slots, merged and sorted chronologically - e.g. a regular afternoon slot and an exceptional morning presence both show up the same day. This is safe because a `present` exception is only ever valid *outside* the tutor's regular hours that day (enforced server-side, see below), so the two never overlap.
- **`absent`**: clears the day entirely, unless it has a partial window (since 3.2.0) - see below - in which case only that window is subtracted from the regular slots (`subtractAbsenceWindow()`), leaving whatever's left instead of wiping the whole day.

**Partial absence - early departure / late arrival (since 3.2.0):** the "Add Absence" modal has an "Early departure or late arrival" checkbox, revealing two optional time fields - early-departure time (absence starts then, lasts until end of day) and late-arrival time (absence lasts until then). Either, both, or neither can be set; given, each is validated server-side to fall strictly inside one of the tutor's regular slots that day (see [01_Java_Backend_API.md - ExceptionDay](01_Java_Backend_API.md#exceptionday)). The remaining available slot is shown in green (it's genuinely free time, same color convention as a `present` exception on the Calendar page), with a red note - "Absent from HH:MM" / "Present from HH:MM" (a late-arrival time reads as when presence *resumes*) / "Absent HH:MM–HH:MM" for both - built by `absenceTimeLabel()`. A window that wipes the day entirely (e.g. an early-departure time before the slot even starts) still renders as the plain red "Unavailable" block, with the same note attached.

**Editing/deleting a regular slot (STAFF only):** clicking a slot in the week view opens an "Edit Availability" modal (day-of-week/start/end time fields plus a Delete button) - `PUT`/`DELETE /api/availability/:id`, see [API Endpoints - Availability](#api-endpoints---availability). An exception-overridden block is never clickable this way (there's no availability row behind it to edit) - delete one of those from its own small trash-icon button instead, see below.

### Exception Requests (Presence/Absence)

"Add Presence"/"Add Absence" buttons (visible to GENERIC and STAFF) submit a `POST /api/exception-days` request for the logged-in tutor, always created `pending`. Validated against the tutor's own regular availability before it's even accepted: an absence request (full-day or partial, see above) only makes sense on a day the tutor is normally scheduled; a presence request must fall entirely outside their regular hours that day (otherwise it would just be their normal schedule, not an exception to it).

**Pending Requests panel:** a collapsible list above the week view. STAFF sees every tutor's pending requests, with green-check/red-X approve/refuse buttons (`PUT /api/exception-days/:id/{approve,refuse}`, `staffId` always the reviewing session user). GENERIC sees only their own, read-only. Each entry shows the exception's time detail too - a `present` request's own window, or a partial absence's note (`absenceTimeLabel()`), same as the week view. Reviewing a request patches the client's local state in place (removed from the pending list; if approved, written into the matching tutor's `exceptions` map) rather than reloading the page.

**Deleting an exception (STAFF only):** a small trash-icon button on an exception block in the week view (both the "Unavailable" absence block and a presence block) calls `DELETE /api/exception-days/:id` - removes the row outright regardless of status, mainly for undoing an already-approved exception that's stuck overriding a tutor's schedule, since approve/refuse can't be undone once applied. Not rendered at all for a non-STAFF viewer.

**Notifications:** submitting a new request pushes every active STAFF member except the submitter (title "New Availability Request"); approving or refusing one pushes the original requester with the outcome (title "Request Approved"/"Request Refused"). Both fire-and-forget after the HTTP response is already sent, via the shared `sendPushToUser()` - see [Web Push Notifications](#web-push-notifications) above.

### Danger Zone: Delete All Availability (STAFF only)

A red-bordered section at the bottom of the page with a "Delete All Availability" button - wipes every tutor's recurring weekly availability from the database in one shot (`DELETE /api/availability`, no `{id}`). Deliberately gated behind more friction than a plain `confirm()` dialog, since it's global and unrecoverable:

- Opens a dedicated modal explaining the consequence; the submit button stays `disabled` until the admin types the phrase `DELETE ALL` exactly into a text field.
- The phrase is re-checked server-side on the Node route too (`confirmText !== 'DELETE ALL'` → `400`) - a direct API call without it is rejected just the same as the disabled button prevents it client-side.
- Logged via `logWarning` (not the usual `logInfo`), both on the attempt and on success, given the blast radius.

---

## Ticketing Page

The `/ticketing` page (`views/ticketing.ejs` + `public/js/ticketing.js` + `public/css/ticketing.css`) is a support-ticket board, backed by the Java `Ticket` entity (see [01_Java_Backend_API.md - Ticket](01_Java_Backend_API.md#ticket)). Unlike every other page in the app, it's rendered for two genuinely different audiences from the same view file, switched on `isAdminViewer` (`!!req.session.adminId`):

- **Admin**: a management board. Sees every `open` ticket (a shared pool every admin sees) plus whichever `managing`/`closed` ones they're personally handling - another admin's never reaches this page at all, filtered server-side before rendering, not just hidden client-side. Can pick a ticket up or close it; cannot submit a new one (an admin has no tutor session to attribute it to).
- **STAFF/GENERIC tutor**: a read-only board scoped to only their own tickets, every status. Reachable only after the viewer's role is re-verified fresh from the Java API (never trusted from `req.session.role`) - a GUEST, or any session that's neither admin nor a STAFF/GENERIC tutor, is redirected away. Can submit a new ticket via a "New Ticket" button; cannot manage or close one (`window.canManageTickets` gates the button away client-side, and the Node routes are admin-only regardless).

Both viewers reuse the same three-column status board (Open / Managing / Closed) and the same `card()` renderer in `ticketing.js`; what differs is only which actions a card offers (`window.canManageTickets`, set from `isAdminViewer`).

### Status Board

Each card shows the ticket's content, the requester's username and submission date, and a color-coded status pill: green for `open`, orange for `managing`, red for `closed`. A closed card additionally shows when it was closed and who resolved it, plus a "Show admin comment" toggle for the resolution comment (if one was left). The summary strip above the board shows a "total" count that deliberately **excludes** closed tickets (it reflects current workload, not full history) and a separate "need review" count of just the open ones.

### Managing and Closing a Ticket (Admin only)

- **Start managing** (visible on an `open` card): `PUT /api/tickets/:id/manage`, moves it to `managing` with no further input. Re-renders the board in place - no page reload.
- **Mark as closed** (visible on a `managing` card): opens a modal (`#closeTicketModal`) with a free-text resolution comment field - replaces what was originally a native `window.prompt()`, kept consistent with the rest of the app's modal-based forms. Submits `PUT /api/tickets/:id/close` with `{ comment }`; the comment is optional.
- The lifecycle is strictly sequential (`open` → `managing` → `closed`) and re-enforced server-side (`TicketService`) regardless of what the UI allows - the buttons above are only an affordance, not the actual boundary.

### Submitting a New Ticket (STAFF/GENERIC only)

A "New Ticket" button (not rendered at all for an admin viewer) opens a modal (`#newTicketModal`) with a single free-text content field. Submits `POST /api/tickets` with `{ content }` - `userId` is always the caller's own session, never client-supplied. Unlike the manage/close actions above, a successful submission reloads the page (`window.location.reload()`) rather than patching local state in place, the same simple pattern used by every other "Add X" form in the app.

**Notifications:** closing a ticket pushes the original requester (title "Ticket Closed", body "A ticket you opened has been closed", `url: '/ticketing'`) - fire-and-forget after the HTTP response is already sent, via the shared `sendPushToUser()`, same pattern as the Availability page's exception-review notifications - see [Web Push Notifications](#web-push-notifications) above. Picking a ticket up (open→managing) and submitting a new one are not notified.

### Navigation

A "Tickets" link (last item, after Staff Panel where applicable) was added to every tutor-facing page's navbar (Dashboard, Calendar, Availability, My Lessons, Reports, Staff Panel, Student Profile) for STAFF/GENERIC, and to the admin panel's navbar - both pointing at this same page, rendered according to viewer type.

---

## Dashboard Notes

A time-bound, Markdown notice an admin publishes to the shared board, backed by the Java `DashboardNote` entity (see [01_Java_Backend_API.md - DashboardNote](01_Java_Backend_API.md#dashboardnote)). Two separate pages built on it: an admin-only publishing page, and a read-only widget every `STAFF`/`GENERIC` tutor sees on their own Dashboard - plus a scheduled job that cleans up expired notices regardless of whether anyone ever looked at them.

### Publishing a Notice (Admin)

The `/dashboardNotes` page (`views/dashboardNotes.ejs` + `public/js/dashboardNotes.js` + `public/css/dashboardNotes.css`), admin-only, lists every notice split into two columns - Active and Expired - sorted soonest-expiring-first and most-recently-expired-first respectively. Content is written and previewed as Markdown (rendered client-side with `marked` + `DOMPurify`, same pairing as the [privacy notice](#privacy-and-cookie-policy-pages)). Publishing a note (`POST /api/dashboard-notes`, content + an end date) reloads the page; on the Java side, it's immediately fanned out to every current `STAFF`/`GENERIC` user via `see_dashboard_note` (`GUEST` accounts are never recipients, and a user created afterward isn't retroactively added to an already-published note). A "Dashboard notes" link was added to the admin panel's and the Ticketing page's admin-view navbars.

### Viewing Your Notices (Tutor/Staff)

The home/dashboard page (`views/home.ejs` + `public/js/dashboardNotesWidget.js`) shows a strip of cards above the mini calendar, one per notice this user was actually distributed (`GET /api/dashboard-notes/user/:userId`, not every notice ever published), filtered to just the still-active ones and sorted soonest-expiring-first; the whole section is hidden when there's nothing to show. Each card renders its content as Markdown (same `marked` + `DOMPurify` pairing as the admin page) and has a "Sign as viewed" button: clicking it calls `POST /api/dashboard-notes/:noteId/viewed`, which removes this user's own `see_dashboard_note` row, and removes the card from the page on success. A `GUEST` session never sees this section - they're excluded from the fan-out in the first place, same as above.

### Dashboard Note Expiration Cleanup

A note nobody gets around to "sign as viewed" would otherwise keep its `see_dashboard_note` rows forever. `server_utilities/dashboardNoteScheduler.js` runs a `node-cron` job every day at midnight (`TIMEZONE` - same scheduling pattern as [Web Push Notifications](#web-push-notifications)' daily reminder job): it fetches every dashboard note and, for any whose `expiration` is before today's midnight cutoff, calls `DELETE /api/dashboard-notes/:noteId/recipients` to clear its recipients outright - independent of, and in addition to, a user clearing their own row by viewing it. Self-initializes on `require()`, same as `reminderScheduler.js`, with a matching manual Jest mock (`server_utilities/__mocks__/dashboardNoteScheduler.js`) to keep route tests from registering a real timer.

---

## Evaluations (Reports) Page

The `/reports` page (`views/reports.ejs` + `public/js/reports.js`) tracks student test marks, backed by the Java backend's `Test` entity (see [01_Java_Backend_API.md - Tests](01_Java_Backend_API.md#tests)).

- **Add Evaluation**: a modal with a real student dropdown (populated from `window.allStudents`, injected server-side), a subject dropdown (populated from `window.allSubjects`, see [Subjects Reference List](#subjects-reference-list) below), a 0-10 mark (half-point steps), a date, and an optional description. Submits via `POST /api/tests`; the tutor is always the logged-in session user - there's no tutor-assignment field. On success the page reloads so the newly-created record (with its server-enriched student name) comes from the server, same as every other creation flow in the app.
- **Recent Evaluations**: a scrollable sidebar list of all the tutor's evaluations, sorted most-recent-first, filtered live by the search bar, showing the subject (if set) alongside the test ID and date.
- **Student Statistics**: per-student cards, each with a running average and an inline SVG line chart (marks over time plus a dashed running-average line), built by hand in `renderChart()` - no charting library. Filtered by the From/To date range and the search bar (student name). Each chart point's tooltip includes the subject when set.
- **Test Details / Delete**: clicking a mark (in the sidebar list or on a chart point) opens a details popup showing the subject alongside date/student/description, with a Delete button (`DELETE /api/tests/:id`, confirms first, then reloads).
- **Default date range**: From defaults to the most recent September 1st that's already occurred (start of the current school year), To defaults to today - see `getLastSeptemberFirst()` in `reports.js`.
- There's no backend `testId`/test-code field - the `TST-{id}` shown in the UI is synthesized client-side from the real database `id` purely for display.

### Subjects Reference List

`Nodejs/config/subjects.json` is a flat JSON array of subject names (e.g. `"Matematica"`, `"Inglese"`) used only to populate the "Add Evaluation" subject dropdown - it is **not** translated (single fixed list regardless of UI language) and has no server-side validation: `Test.subject` in the Java entity is a plain unconstrained `String`, so the list is a UI convenience, not an enum. Edit the JSON file directly to add/remove subjects; `require()` caches it in memory, so the Node.js server needs a restart to pick up changes (no Java/DB change needed).

---

## Admin Panel - Guest Accounts

The `/admin` page (`views/admin.ejs` + `public/js/admin.js`) manages tutors, students, and - alongside the pre-existing tutor management - `GUEST` accounts (parents/guardians), kept in a genuinely separate list/form pair from tutors rather than folded into the existing "Tutors" column, per how the feature was scoped: `GET /api/admin/tutors` filters out `GUEST`-role users server-side, so a newly-created guest never shows up in the Tutors list even though both are rows in the same `app_user` table.

**Guest Accounts list + Create form:** a second row below the existing Tutors/Students/Create-Tutor grid, with its own search box and a "Create New Guest" form (Username, Email, Password, Confirm Password - same show/hide-password and confirm-match UX as the tutor form). Submits to `POST /api/admin/guests`.

**Guest detail/edit modal:** clicking a guest account card opens a modal with:
- **Profile edit form** (Username, Email, optional New Password/Confirm - blank leaves the password unchanged). Submits to `PATCH /api/admin/guests/:id`; the Node.js route only includes `password` in the payload it forwards to Java if the admin actually typed one, so a blank field can never accidentally null out the stored password.
- **Assigned Students list**, each with an "Unassign" button (`PATCH /api/admin/students/:id/guest` with `{ userId: null }`).
- **"Assign a Student" dropdown**, populated from `GET /api/admin/students/unassigned` - **mandatorily filtered server-side** to students with no guest linked yet, so an already-assigned student can never appear as a choice regardless of what the client does. A client-side search box filters this already-fetched pool locally by name (no extra requests per keystroke). Selecting a student and clicking "Assign" calls `PATCH /api/admin/students/:id/guest` with `{ userId: <this guest's id> }`.

See [01_Java_Backend_API.md - Students](01_Java_Backend_API.md#students) for the underlying `Student.id_user` relationship and Java endpoints, and [GUEST Role Access Control](#guest-role-access-control) above for what a guest account can actually do once it logs in.

---

## Duplicate Students

A full-width card on the `/admin` page, below the main Tutors/Students/Guests grid, listing groups of non-erased students that share the same name, surname, class, **and** description - almost always the same student entered more than once by mistake, since a coincidental match on all four fields is vanishingly unlikely. Entirely computed client-side in `renderDuplicateStudents()` (`public/js/admin.js`) from the student list already loaded for the main Students card - no separate fetch, and it re-runs every time that list does (initial load, rename, class change, erasure), so it never falls out of sync.

**Each group's card** shows the shared name/class/description once, a chip per student (`#id`, the lowest-id one marked "(kept)"), and a single "Merge into #&lt;id&gt;" button - the lowest id is always the one kept, the same tie-break the duplicate-cleanup SQL this feature replaced already used.

**Merging** (`mergeDuplicateGroup(keepId, mergeIds)`) is irreversible, so it confirms first. It then calls `POST /api/admin/students/:keepId/merge` with `{ mergeId }` once per duplicate in the group (sequentially, not in parallel) - for a group of 3+, that's one call per extra duplicate. Each call is its own request to `POST /api/students/:id/merge` on the Java side ([01_Java_Backend_API.md - Students](01_Java_Backend_API.md#students)), which reassigns that duplicate's lessons, prenotations, tests, and lesson packages to the kept student, carries over its `GUEST` link if the kept student doesn't already have one of its own, and then **hard-deletes** the duplicate row - not the anonymizing erasure [GDPR Right to Erasure](#gdpr-right-to-erasure-admin-panel) below uses, since this is cleaning up a genuine duplicate entry, not a privacy request. If any call in the sequence fails, the loop stops there (rather than attempting the rest of the group) and reloads the student list - a partial merge is still a safe, valid state, just not a complete one.

---

## GDPR Right to Erasure (Admin Panel)

The admin panel wires the Java-side anonymize-on-erase feature (see [01_Java_Backend_API.md - Erasure](01_Java_Backend_API.md#erasure-gdpr-style-delete-instead-of-hard-delete)) into three admin-facing routes - `DELETE /api/admin/{tutors,guests,students}/:id/erasure` - and into the tutor/guest/student cards in `views/admin.ejs` + `public/js/admin.js`.

**UI:** every tutor, guest, and student card gets an "Erase" button. Clicking it opens a type-to-confirm modal (`showConfirmModal(..., typeToConfirmWord)` in `admin.js`) requiring the admin to type the account's exact username (tutor/guest) or full name (student) before the confirm button enables - the same friction pattern used for other irreversible actions in the panel, deliberately harder to trigger by accident than a plain "Are you sure?" dialog. Once erased, the row shows an **ERASED** badge and every control on it (role/status/class dropdowns, edit, guest-assignment) is disabled client-side.

**Role-mismatch guards:** `Student` erasure has no role check, but `Users` (tutors and guests share the same `app_user` table and the same Java `DELETE /api/users/{id}`) do - the tutor-erasure route rejects a `GUEST` id with `400` ("use the guest erasure endpoint") and the guest-erasure route rejects a non-`GUEST` id with `400` ("use the tutor erasure endpoint"), so the wrong admin-panel button can't erase the wrong kind of account.

**Idempotency:** re-erasing an already-erased account returns `409` (mapped from the Java backend's own `409`, see [01_Java_Backend_API.md - Erasure](01_Java_Backend_API.md#erasure-gdpr-style-delete-instead-of-hard-delete)) rather than re-scrambling it or silently succeeding.

**Post-erasure immutability:** every route that can mutate a tutor, guest, or student checks `anonymizedAt` before writing and returns `409` if it's set, since an anonymized account's whole point is that it stays anonymized - the GDPR erasure guard on the tutor role/status routes was originally the only one that existed, and three more PATCH routes were found (via a code review pass on the PR that added this feature) to be missing the same guard and had it added afterward:

| Route | What it guards against |
|-------|-------------------------|
| `PATCH /api/admin/tutors/:id/role` | Reactivating (role change) an erased tutor |
| `PATCH /api/admin/tutors/:id/status` | Reactivating (block/unblock) an erased tutor |
| `PATCH /api/admin/guests/:id` | Repopulating an erased guest's username/mail/password |
| `PATCH /api/admin/students/:id/class` | Changing an erased student's class |
| `PATCH /api/admin/students/:id/name` | Renaming an erased student |
| `PATCH /api/admin/students/:id/guest` | Linking/unlinking either side of an erased student or an erased guest |

**Login rejection:** `authenticateTutor()` (`server_utilities/authService.js`) denies login for an erased account by checking `anonymizedAt` directly rather than the `DISCONTINUED` status string it happens to also set - `status` is a business-state flag that erasure incidentally touches, not the actual erasure signal, so checking it directly avoids coupling this security check to that side effect. See [GDPR Right to Erasure](01_Java_Backend_API.md#erasure-gdpr-style-delete-instead-of-hard-delete) for why `Users`/`Students`/`Admins` are anonymized in place instead of hard-deleted in the first place, and [08_Testing_Guide.md - Node.js Frontend Testing](08_Testing_Guide.md#nodejs-frontend-testing) for the automated regression coverage on all of the above.

**Hidden from tutor-facing selection lists:** an erased account isn't only guarded against mutation - it's also filtered out of every list a tutor picks *from*, so an erased tutor/student can't be newly assigned anything even where no admin-panel guard applies. `anonymizedAt`-set records are excluded from the `students` array passed to `/home`, `/lessons`, `/calendar` (Add Lesson/Prenotation/Note modals), and `/reports` (Add Evaluation modal), and from the `tutors` array passed to `/calendar` (tutor filter + assign-to dropdowns) and `/staffPanel` (tutor list, alongside its own already-filtered student list). This only hides an erased account from being *picked*; existing historical records that already reference one (a past lesson, prenotation, or evaluation) still resolve and display it - typically as "Erased"/"Student `<id>`" - rather than disappearing.

This exclusion is applied per data source, not globally - `GET /api/reports/tutor-monthly-hours` (the Staff Panel's on-page monthly hours table, fetched by `staffPanel.js` separately from the page load) initially kept showing erased tutors even after `/staffPanel`'s own page-load `tutors` list was fixed above - each data source needed the same `anonymizedAt` filter added on its own.

---

## Student Profile Page

The `/student/:id` page (`views/student.ejs` + `public/js/student.js` + `public/css/student.css`) is a deep-dive into a single student: their evaluation history, hours, prenotations, and lesson packages, pulled together across every tutor who has ever worked with them (not just the viewing tutor). Reachable by **STAFF** (any student) and by **GUEST** accounts (only their own assigned student(s)) - see [GUEST Role Access Control](#guest-role-access-control) above.

**Access control:** requires `isAuthenticated`, then the route handler fetches the viewing user's own data. STAFF is authorized for any `:id`. A GUEST is authorized only if `:id` is one of the students returned by `fetchStudentsByGuest(guestId)`; any other student, or any other role, redirects to `/home`. If `:id` doesn't resolve to a real student at all, the route renders the shared `404.ejs` instead of crashing - this required fixing `fetchStudentData()` in `javaApiService.js`, which previously let a Java 404 reject the promise instead of resolving `null` like every other single-item fetch helper does.

**Data sources:** unlike most of the app (which scopes lessons/tests/prenotations to the logged-in tutor), this page fetches **all** of a student's tests, prenotations, and lessons/hours regardless of which tutor administered them (`fetchTestsByStudent`, `fetchPrenotationsByStudent`, and `GET /api/lessons/student/:id` directly - not the tutor-scoped `fetchLessonsByTutorAndStudent`, which was removed since nothing calls it anymore) - a full history is the meaningful number here, not just the viewing user's own interactions, and it's the only sensible option for a GUEST anyway (a GUEST isn't a tutor, so "lessons I taught" would always be empty). Packs (`fetchPacksByStudent`) are also fetched student-wide, same as tests/prenotations.

**Tutor identity is STAFF-only:** each test/prenotation/lesson is enriched server-side with the administering tutor's id/username (`tutorId`/`tutorName`, deduplicating repeated tutor lookups with a small in-memory cache built per-request) - but only when the viewer is STAFF. For a GUEST, those two fields are omitted from the payload entirely (not just hidden client-side), so who taught/tested/booked their student is never recoverable from the page source. On the client, evaluations/lessons fall back to a translated "Unknown tutor" placeholder when the field is absent (evaluations also still group correctly by subject, since every GUEST entry shares the same `undefined` tutor id); prenotations instead render nothing in that spot, leaving only the date/time and status badge.

**GUEST read-only hardening:** the page's interactive elements (edit-prenotation click, pack action buttons, header "+ New Package" button) were originally gated by `window.userRole === 'STAFF'` purely as defense-in-depth, back when only STAFF could reach this page at all. Now that a GUEST can reach it too, those same checks are the actual enforcement - a GUEST sees the same data read-only, with no buttons or click handlers to modify anything. The GUEST-only "My Students" card grid on `/home` (see [GUEST Role Access Control](#guest-role-access-control) above) is what links a GUEST into this page in the first place.

### Marks Chart (subject + tutor lines)

- Evaluations are grouped by **subject + tutor pair** - if a student took Philosophy tests from two different tutors, that's two separate lines, not one blended average. Each group gets a stable color from a fixed 10-color palette (cycling if there are more groups than colors) and its own average, shown in a card-grid legend below the chart.
- **Click a legend card to toggle its line** on/off in the chart (the card stays visible, dimmed, so it can be clicked again) - state persists across re-renders (e.g. re-applying the date filter) via a `Set` of hidden group keys.
- Date labels on the x-axis are thinned dynamically (evenly spaced, always including the last point) so they don't overlap regardless of how many evaluations are plotted - the point/line data itself is never thinned, only the text labels.
- Clicking a point opens the same kind of details popup as the Evaluations page, additionally showing which subject and tutor that mark belongs to.

### From/To Date Filter

Same UX and default range as the Evaluations page (last September 1st through today - see `getLastSeptemberFirst()`), but wider in scope here: it drives the marks chart, the "All Tests" list, the "Hours per Month" breakdown, and both the "Avg mark" and "Tests" profile header stats, all via a shared `getFilteredEvaluations()`/`getFilteredLessons()` pair (`updateAvgMarkStat()`/`updateTotalTestsStat()`, re-run on both initial load and "Apply"). The third stat, **"Month's Hours"**, is deliberately *not* filtered by the date range - it always reflects the real current calendar month (looked up directly from `hoursByMonth[currentMonthKey]`), regardless of what From/To is set to.

### Hours per Month

Shown as exact hours and minutes (e.g. `2h 15m`, computed from the real `endTime - startTime` of each lesson) rather than a decimal, capped to the 6 most recent months with lessons in the filtered range (fewer if less history exists).

### Prenotations

Below the mini lesson-calendar, a scrollable list (`max-h-[32rem]`, same `scrollbar-thin` pattern as the Evaluations page's sidebar) of the student's prenotations across every tutor, soonest-first. A prenotation dated before today is shown with a red border/background and labeled "Expired" instead of "Pending" (a confirmed-but-past prenotation still shows "Confirmed" - only the pending state changes wording).

**STAFF can click a card to edit or delete it** - opens the same kind of modal as the Calendar page's edit-prenotation flow (date, start/end time, tutor reassignment via radio buttons populated from `window.allTutors`), calling the existing `PUT`/`DELETE /api/prenotations/:id` endpoints (no new backend routes). The click handler and edit modal are gated by `window.userRole === 'STAFF'` in `student.js` - for a GUEST viewing their own student's page, this means the cards are shown but aren't clickable at all.

### Lessons

Below the Prenotations card, an identically-styled card lists the student's completed lesson history across every tutor, most recent first - same scrollable `max-h-[32rem]` list pattern. Unlike Prenotations (upcoming/pending bookings), a lesson has already happened, so each row is read-only for everyone (no click handler, no edit/delete modal) and shows only the date and start/end time - plus, **for STAFF only**, the name of the tutor who taught it (see [Tutor identity is STAFF-only](#student-profile-page) above). A GUEST sees the same list with the date/time rows only.

### Lesson Packages (Packs)

Below the "Hours per Month" card, a "Packs" card lists the student's still-active packages (a pack is active if it has no closure date - closed packs simply aren't shown here) plus a "+ New Package" button. Backed by the Java `Pack` REST API - see [01_Java_Backend_API.md - Packs](01_Java_Backend_API.md#packs) for the full field list and server-side matching/splitting logic.

**Each pack card shows:**
- `usedHours` / `hours` (e.g. "4.5h / 10h") and a progress bar, both driven by `usedHours` computed server-side by `PackController.getPacksByStudent` (sum of the durations of every lesson currently drawn from that pack) - the Node.js route and `student.js` just pass it through.
- **For STAFF, always visible regardless of fill state**: a "Paid/settled" checkbox reflecting `checked` (`'open'`/`'closed'`). Ticking it prompts for confirmation, then calls `PUT /api/packs/:id/checked`, which sets `checked` to `'closed'` and reloads the page on success. One-way: once checked, the box renders pre-checked and `disabled` - there's no UI (or API) action to uncheck it.
- **Once full** (`usedHours >= hours`), the card turns red (border + tinted background + red progress bar) and gains a **"Close Package"** button, which calls `PUT /api/packs/:id/close` (a thin proxy to the Java endpoint of the same shape) and reloads the page on success. **Disabled until the pack is checked** (`checked !== 'closed'`) - greyed out with a title tooltip explaining why; the Java side enforces this too (409 if attempted anyway), so this isn't just a client-side convenience.
- **If the pack is full, still open, and the student has hours outside any pack** (`unassignedHours > 0` - lessons booked once the pack ran out, with no other pack available to absorb them), the card also shows that hour count and a **"+ New Package"** button. Clicking it opens the New Package modal pre-filled with the *first* such unassigned lesson's date/time (`firstUnassignedLessonStart`, both computed server-side by `PackService`) instead of "now" - so the new pack, once created, retroactively absorbs those lessons (see [01_Java_Backend_API.md - Packs](01_Java_Backend_API.md#packs) for `assignUnassignedLessonsSince`).
- **Always, regardless of fill state**, a **"Delete Package"** button calls `DELETE /api/packs/:id` and reloads the page on success. Unlike the other pack actions, this one is authorized server-side by `isStaff`, not just `blockGuestApi` - a GENERIC tutor can't delete a pack even by calling the API directly, since deleting one unlinks (not deletes) every lesson drawn from it.

**New Package modal:** Hours, Start Date, and Start Time fields. Hours defaults to `10`; Start Date/Time default to today and the current time rounded down to the previous quarter-hour (e.g. `10:56` → `10:45`, via `roundDownToQuarterHour()` - matches the `step="900"` 15-minute increment every time input in the app uses), or, per above, to the first unassigned lesson's date/time when opened from a full pack's "+ New Package" button. Submits via `POST /api/packs` with `{ studentId, hours, startDate, startTime }`; the Node.js route combines `startDate`+`startTime` into a single ISO datetime string before forwarding to the Java API, same convention as prenotations elsewhere in the app. The header's own "+ New Package" button (next to the card title) opens the same modal with the same rounded-down-to-now defaults.

All of the controls above (`close-pack-btn`, `delete-pack-btn`, `new-pack-from-unassigned-btn`, the `pack-checked-checkbox`, the header button, and the form submit) are gated by `window.userRole === 'STAFF'`, same as the Prenotations card. Now that GUEST accounts can reach this page, this check is the *actual* enforcement for creation/closure, not just defense-in-depth: `renderPacks()` doesn't even render the action buttons for a non-STAFF viewer (only the read-only progress bar/hours), and the header "+ New Package" button isn't rendered by the EJS template at all unless `user.role === 'STAFF'`. Server-side, `blockGuestApi` on `POST /api/packs`/`PUT /api/packs/:id/close` and `isStaff` on `PUT /api/packs/:id/checked`/`DELETE /api/packs/:id` back this up regardless of what the client does.

---

## Error Handling

### Server-Side Error Handling

**Try-Catch Blocks:**
```javascript
app.get('/home', isAuthenticated, async (req, res) => {
    try {
        const lessons = await fetchAllLessons();
        res.render('home', { lessons });
    } catch (error) {
        logError('Failed to fetch lessons', req, { error: error.stack });
        res.status(500).render('error', { 
            message: 'Failed to load dashboard' 
        });
    }
});
```

**API Error Responses:**
```javascript
if (!lesson) {
    return res.status(404).json({ 
        error: 'Lesson not found' 
    });
}

if (!req.body.tutorId) {
    return res.status(400).json({ 
        error: 'Tutor ID is required' 
    });
}
```

### Client-Side Error Handling

```javascript
async function createLesson(data) {
    try {
        const response = await fetch('/api/lessons', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.message || 'Failed to create lesson');
        }
        
        const lesson = await response.json();
        showSuccessMessage('Lesson created successfully');
        return lesson;
    } catch (error) {
        showErrorMessage(error.message);
        console.error('Create lesson error:', error);
    }
}
```

---

## Performance Optimization

### Caching Strategies

**1. Static File Caching**
```javascript
// Express static middleware with cache control
app.use(express.static('public', {
    maxAge: '1d' // Cache static files for 1 day
}));
```

**2. Session Store Optimization**

For production, use a persistent session store:
```javascript
const session = require('express-session');
const RedisStore = require('connect-redis').default;
const redis = require('redis');

const redisClient = redis.createClient();

app.use(session({
    store: new RedisStore({ client: redisClient }),
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false
}));
```

### API Call Optimization

**1. Parallel Requests with Promise.all()**
```javascript
const [lessons, students, prenotations] = await Promise.all([
    fetchAllLessons(),
    fetchAllStudents(),
    fetchAllPrenotations()
]);
```

**2. Request Batching**
```javascript
// Instead of multiple requests
const lesson1 = await fetchLesson(1);
const lesson2 = await fetchLesson(2);
const lesson3 = await fetchLesson(3);

// Use a single request with filters
const lessons = await fetchLessons({ ids: [1, 2, 3] });
```

---

## Security Best Practices

### 1. **Password Security**
✅ Using bcrypt with salt rounds 10
✅ Never store plain-text passwords
✅ Verify passwords with constant-time comparison

### 2. **Session Security**
✅ httpOnly cookies to prevent XSS
✅ Appropriate session expiration times
✅ Session destruction on logout
✅ Secure flag in production (HTTPS)

### 3. **API Security**
✅ API key authentication for backend calls
✅ HTTPS communication with backend
✅ Request validation and sanitization
✅ Error messages don't leak sensitive info

### 4. **Authentication**
✅ Role-based access control
✅ Middleware-protected routes
✅ Blocked account detection
✅ Login attempt logging

### 5. **Input Validation**
✅ Validate all user inputs
✅ Sanitize data before database operations
✅ Use parameterized queries (handled by Java backend)

---

## Logging and Monitoring

### Log Types

**1. Authentication Logs**
```
[2026-02-16T10:30:45] Tutor Login Attempt
Username: mario.rossi
IP: 192.168.1.100
Success: true
```

**2. Request Logs**
```
--> GET /home | 192.168.1.100 | mario.rossi
<-- GET /home | 200 OK | 45ms
```

**3. Error Logs**
```
[2026-02-16T10:31:12] ERROR | 192.168.1.100 | mario.rossi
Failed to fetch lessons: ECONNREFUSED
Stack: Error: connect ECONNREFUSED 127.0.0.1:8443
```

**4. Admin Login Logs**
File: `admin_login_attempts.txt`
```
[2026-02-16T10:32:00] Admin Login Attempt
Username: admin
IP: 192.168.1.100
Success: true
```

### Monitoring Best Practices

1. **Enable Request Logging**
```javascript
app.use(requestLogger);
```

2. **Log All Authentication Attempts**
```javascript
logAuthAttempt('tutor', username, ip, success, hash, dbHash);
```

3. **Monitor API Failures**
```javascript
try {
    await fetchFromJavaAPI('/api/lessons', 'GET');
} catch (error) {
    logError('API call failed', req, { error });
}
```

---

## Troubleshooting

> **📖 For common issues**, see [00_Project_Overview.md - Troubleshooting](00_Project_Overview.md#troubleshooting)

### Frontend-Specific Issues

#### Problem: Login fails with "Username or password incorrect"

**Symptoms:**
User cannot login even with correct credentials

**Solution:**
1. Check password hashes in database match bcrypt format
2. Run password migration: `node migrations/hashExistingPasswords.js`
3. Verify API key in `config.js` matches Java backend
4. Check authentication logs for detailed error info

---

#### Problem: Excel export fails

**Symptoms:**
```
Error: Cannot read property 'length' of undefined
```

**Solution:**
- Ensure lessons data is being fetched correctly
- Verify student/tutor data exists for all lessons
- Check ExcelJS version compatibility
- Verify Java backend API is accessible

---

## Development Workflow

### Adding a New Route

**1. Define route in `src/index.js`:**
```javascript
app.get('/my-feature', isAuthenticated, async (req, res) => {
    try {
        const data = await fetchFromJavaAPI('/api/my-data', 'GET');
        res.render('my-feature', { data });
    } catch (error) {
        logError('Failed to load feature', req, { error });
        res.status(500).render('error');
    }
});
```

**2. Create EJS view in `views/my-feature.ejs`:**
```html
<!DOCTYPE html>
<html>
<head>
    <title>My Feature</title>
    <link rel="stylesheet" href="/css/my-feature.css">
</head>
<body>
    <h1>My Feature</h1>
    <!-- Your content -->
    <script src="/js/my-feature.js"></script>
</body>
</html>
```

**3. Add CSS in `public/css/my-feature.css`**

**4. Add client-side JS in `public/js/my-feature.js`**

**5. Test:**
```bash
npm run dev
# Visit http://localhost:3000/my-feature
```

---

## Deployment

### Production Checklist

- [ ] Set `NODE_ENV=production`
- [ ] Change session secrets in `config.js`
- [ ] Enable HTTPS with SSL certificates
- [ ] Set `cookie.secure = true` for sessions
- [ ] Use persistent session store (Redis/MongoDB)
- [ ] Enable production logging (Winston, Morgan)
- [ ] Set up process manager (PM2)
- [ ] Configure reverse proxy (Nginx)
- [ ] Enable CORS with specific domains
- [ ] Set up monitoring (New Relic, DataDog)
- [ ] Configure backups for session data

### PM2 Process Manager

```bash
# Install PM2
npm install -g pm2

# Start application
pm2 start src/index.js --name tutorly-frontend

# View logs
pm2 logs tutorly-frontend

# Monitor
pm2 monit

# Auto-restart on system reboot
pm2 startup
pm2 save
```

---

### Code Style

- Use async/await for asynchronous operations
- Add JSDoc comments for functions
- Follow existing naming conventions
- Log errors with `logError()`
- Use middleware for repeated logic

---

## Changelog

### v1.0.0 (2026-02-16)
- ✅ Initial release with dual authentication
- ✅ Complete lesson management system
- ✅ Excel report generation
- ✅ Calendar and prenotation features
- ✅ Admin and staff panels
- ✅ Comprehensive logging system
- ✅ Java Backend API integration

---

**Navigation**  
⬅️ **Previous**: [02_Java_GUI_Launcher.md](02_Java_GUI_Launcher.md) | **Next**: [04_HTTPS_Setup_Guide.md](04_HTTPS_Setup_Guide.md) ➡️  
🏠 **Home**: [Documentation Index](README.md)

---

**Last updated:** August 6, 2026
