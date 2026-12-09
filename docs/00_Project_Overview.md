# Tutorly - Tutoring Management System

**Tutorly** is a complete platform for managing tutoring and academic support activities. The system allows you to organize lessons, manage students, track bookings, and generate detailed reports on educational activities.

---

**Document**: 00_Project_Overview.md  
**Last Updated**: November 20, 2026  
**Version**: 1.0.0  
**Author**: Tutorly Development Team  

---

## 📋 Table of Contents

- [Project Overview](#project-overview)
- [System Architecture](#system-architecture)
- [Main Components](#main-components)
- [Main Features](#main-features)
- [Technology Stack](#technology-stack)
- [Getting Started](#getting-started)
- [Project Structure](#project-structure)
- [Complete Documentation](#complete-documentation)
- [Security](#security)
- [Testing](#testing)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [Roadmap](#roadmap)
- [License](#license)
- [Team](#team)
- [Contacts](#contacts)

---

## Project Overview

Tutorly is a full-stack web application designed to simplify tutoring activity management. The system offers an intuitive interface for tutors and administrators, allowing you to:

- **Manage lessons**: Create, edit, and delete lessons with specific students
- **Organize students**: Complete registry with information on classes and subjects
- **Track bookings**: Lesson booking system with confirmation
- **Plan activities**: Integrated calendar with notes and reminders
- **Track evaluations**: Record student test marks and view per-student progress charts
- **Generate reports**: Excel export of lessons, monthly statistics, and student reports
- **Control access**: Dual authentication system (tutors and administrators) with differentiated roles

The system is designed for tutoring centers, private teachers, or educational organizations that need a complete tool to manage their activities.

---

## System Architecture

Tutorly follows a **three-tier** architecture with separation between user interface, application logic, and data persistence:

```
┌─────────────────────────────────────────────────────────────────┐
│                         CLIENT LAYER                            │
│                    (Browser - User Interface)                   │
│                                                                 │
│  Technologies: HTML5, CSS3, JavaScript (Vanilla), EJS Templates │
└────────────────────────┬────────────────────────────────────────┘
                         │ HTTP/HTTPS
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│                    PRESENTATION LAYER                           │
│                   Node.js Express Frontend                      │
│                 (Port 3000 HTTP / 3443 HTTPS)                   │
│                                                                 │
│  • Session-based authentication                                 │
│  • EJS page rendering                                           │
│  • Middleware management (auth, logging)                        │
│  • Static files (CSS, JavaScript, images)                       │
│  • Excel report generation                                      │
│  • SSL/TLS support (self-signed certificates for dev)           │
└────────────────────────┬────────────────────────────────────────┘
                         │ HTTPS + API Key
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│                     BUSINESS LOGIC LAYER                        │
│                   Java Spring Boot Backend                      │
│                         (Port 8443)                             │
│                                                                 │
│  • REST API (50+ endpoints)                                     │
│  • Business logic validation                                    │
│  • JPA/Hibernate ORM                                            │
│  • API Key authentication                                       │
│  • SSL/TLS encryption                                           │
└────────────────────────┬────────────────────────────────────────┘
                         │ JDBC
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│                       DATA LAYER                                │
│                    PostgreSQL Database                          │
│                                                                 │
│  • Relational tables (tutors, students, lessons, etc.)          │
│  • Foreign keys and constraints                                 │
│  • Performance indexes                                          │
│  • Automatic backup                                             │
└─────────────────────────────────────────────────────────────────┘
```

### Communication Flow

1. User interacts with web interface (browser)
2. Node.js frontend handles sessions and page rendering
3. Data requests are forwarded to Java backend via HTTPS
4. Backend processes business logic and queries the database
5. Data returns through the same layers back to the user

---

## Main Components

### 1. **Backend API (Java Spring Boot)**

The heart of the system is a robust RESTful API built with Spring Boot 3.4.1 and Java 21.

**Main features**:
- ✅ **50+ REST endpoints** for all CRUD operations
- ✅ **3-layer architecture**: Controller → Service → Repository
- ✅ **JPA/Hibernate** for ORM (Object-Relational Mapping)
- ✅ **API Key Security** for API authentication
- ✅ **SSL/TLS** for secure communications (HTTPS)
- ✅ **Data validation** with Bean Validation
- ✅ **Centralized error handling** with @ControllerAdvice

**Managed entities**:
- `User` (table `app_user`, renamed from `Tutor`): Tutor/STAFF/GUEST accounts with roles (GENERIC, STAFF, GUEST)
- `Student`: Students with class and information; can optionally be linked to a `GUEST` account
- `Lesson`: Lessons with tutor, student, schedules; can optionally belong to a `Pack`
- `Prenotation`: Lesson bookings (confirmed/unconfirmed)
- `Test`: Student assessments and exam results
- `CalendarNote`: Notes and reminders for the calendar
- `Pack`: Prepaid lesson packages (hours purchased for a student); new lessons are auto-drawn from (and split across, if only partially fitting) a student's active pack - see [01_Java_Backend_API.md - Packs](01_Java_Backend_API.md#packs)
- `Availability`: A tutor's recurring weekly availability slots, managed by STAFF - see [01_Java_Backend_API.md - Availability](01_Java_Backend_API.md#availability)
- `ExceptionDay`: A one-off presence/absence exception to a tutor's regular `Availability`, subject to STAFF approval - see [01_Java_Backend_API.md - ExceptionDay](01_Java_Backend_API.md#exceptionday)
- `Admin`: System administrators

**Technologies**:
- Java 21
- Spring Boot 3.4.1
- Spring Data JPA
- Hibernate
- PostgreSQL Driver
- Maven

📚 **Detailed documentation**: [01_Java_Backend_API.md](01_Java_Backend_API.md)

---

### 2. **Frontend Server (Node.js Express)**

User-friendly web interface that handles authentication, sessions and presents data to users.

**Main features**:
- ✅ **Dual authentication**: Separate system for tutors and administrators
- ✅ **Session management** with express-session
- ✅ **Password hashing** with bcrypt (10 salt rounds)
- ✅ **Role-based access control** (RBAC)
- ✅ **Server-side rendering** with EJS templates
- ✅ **Progressive Web App (PWA)**: Offline fallback support and caching via service workers (`manifest.json`, `service-worker.js`).
- ✅ **Light/Dark Theme**: User-toggleable theme (sun/moon icon in every view) with the preference persisted in `localStorage` and synced to the OS `prefers-color-scheme` when no preference is set.
- ✅ **Web Push Notifications**: standard Web Push (VAPID, not Firebase) - notifies a GUEST when a lesson is booked for their linked student, and notifies a tutor when a prenotation or calendar note is assigned to them. A daily reminder job (configurable time/timezone) also pushes a notice for every prenotation/note starting that same day.
- ✅ **Excel export** for reports and statistics
- ✅ **Advanced logging** with colors and timestamps
- ✅ **Middleware chain** for authentication and authorization
- ✅ **HTTPS support** with self-signed certificates for local development

**Main pages**:
- **Login/Admin Login**: Dual authentication for tutors and admins
- **Home**: Dashboard with daily lessons and tasks (GUEST accounts see a "My Students" card grid instead of lesson-creation tools)
- **Lessons**: Complete lesson management (CRUD)
- **Calendar**: Interactive calendar with notes
- **Reports (Evaluations)**: Student test marks and per-student progress charts
- **Student Profile**: Per-student deep dive (marks, hours, prenotations, packs) - STAFF, or GUEST for their own assigned student(s)
- **Admin Panel**: Tutor, student, and GUEST account management (admin only)
- **Staff Panel**: Advanced features for STAFF role

**Technologies**:
- Node.js 18+
- Express.js 4.18.2
- EJS 3.1.10
- bcrypt 6.0.0
- express-session 1.18.2
- ExcelJS 4.4.0
- Native HTTPS module for SSL/TLS

📚 **Detailed documentation**: [03_Nodejs_Frontend.md](03_Nodejs_Frontend.md)
📚 **HTTPS Setup Guide**: [04_HTTPS_Setup_Guide.md](04_HTTPS_Setup_Guide.md)

---

### 3. **Database (PostgreSQL)**

PostgreSQL relational database for data persistence.

**Entity Relationship Model**:

![Database's ER Model](TUTORLY_Normal.png)

**Features**:
- Foreign key relationships between tables
- Indexes for query optimization
- Constraints for data integrity
- Timezone support for dates/times
- Auto-increment for IDs

📚 **Complete database documentation**: [07_Database_Configuration.md](07_Database_Configuration.md)

---

## Main Features

### For Tutors

#### 🏠 Home Dashboard
- View today's lessons
- Tasks and notes from calendar
- Pending bookings
- Quick actions for common operations
- Mini calendar with month navigation and event-indicator dots on days with scheduled lessons, prenotations, or tasks; click a day to open it on the Calendar page

#### 📚 Lesson Management
- **Create lesson**: Select student, set times, add description
- **Edit lesson**: Click a lesson from the Home dashboard or My Lessons to open a pre-filled popup; update its student, description, date, or time, or cancel without saving
- **Delete lesson**: Remove a lesson permanently from the same edit popup
- **Filter lessons**: By date, student, tutor
- **List view**: Complete table with all information, including each lesson's ID
- **Monthly statistics**: Total and per-class (M/S/U) hours, with overlapping (concomitant) lessons counted once and cross-class overlaps credited to the higher-priority class

#### 👨‍🎓 Student Management
- Student registry with name, email, phone
- Class information (U, M, S)
- Lesson history per student
- Quick student search

#### 📅 Calendar
- Weekly calendar view (desktop) and day view (mobile), with color-coding by event type (Prenotation/Note)
- Click or drag on an empty time slot to choose Prenotation or Note, opening the matching form pre-filled with that time range; dragging snaps to 15-minute increments and works with touch as well as mouse
- Multi-day notes: set a Start and End Date to create one continuous note spanning several days (e.g. a trip or conference), shown on every day it covers
- After adding a prenotation or note, the calendar reopens on the day it was added to instead of resetting to the current week
- Mobile: Add Prenotation/Add Note buttons visible directly on the page (no need to open the menu), redundant week-navigation controls hidden
- Home dashboard mini calendar: click a day to jump straight to it on the Calendar page

#### 📆 Availability
- Browse any tutor's recurring weekly schedule, week by week, with a flat tutor list and a "by day" view for quickly finding who's free
- STAFF can add, edit, and delete a tutor's recurring availability slots; STAFF also has a confirmation-gated "Delete All" action wiping every tutor's schedule at once
- Any tutor can submit a one-off "presence" or "absence" exception request for a specific date (validated against their own regular schedule); STAFF review (approve/refuse) or delete one outright, for any tutor, with a push notification both on submission and on the outcome
- A GENERIC tutor only ever sees their own schedule and their own pending requests (read-only) - never other tutors'
- Approved/pending exceptions also appear as a STAFF-only all-day chip on the main Calendar page

#### 🎫 Support Tickets
- Any STAFF/GENERIC tutor can submit a support ticket describing an issue; reachable via a "Tickets" link in every page's navbar
- Read-only board of your own tickets (open/managing/closed), with the resolving admin's username and comment once closed
- Push notification when an admin closes your ticket

#### 📌 Dashboard Notes
- A strip of Markdown-rendered notice cards above the mini calendar on the Home dashboard, showing only the notices actually distributed to you (STAFF/GENERIC - never GUEST), soonest-expiring first; hidden entirely when you have none
- "Sign as viewed" dismisses a notice for good, for you specifically - other recipients still see it until they dismiss it too, or it expires
- A notice nobody dismisses is still cleaned up automatically once it expires, via a daily midnight housekeeping job

#### 📊 Excel Reports
- **Monthly lesson report**: All lessons of the month
- **Student report**: Lessons specific to each student
- **Tutor report**: Annual statistics per tutor (own account only)

#### 📝 Bookings
- View received bookings
- Confirm or reject bookings
- Create new bookings for students
- **Prenotation → Lesson automation**: Click a booked prenotation (from the Home dashboard or My Lessons) to open the Add Lesson form pre-filled with its student, date, and time; confirming creates the lesson and automatically deletes the source prenotation

#### 📊 Complete Reports (Only for STAFF tutor)
- Access to all reports from all tutors
- Global center statistics
- Custom exports

---

### For Administrators

#### 👥 Tutor Management
- **View all tutors**: Complete list with status
- **Create new tutor**: Add tutors with credentials
- **Block/Unblock account**: Account status management (ACTIVE/BLOCKED)
- **Delete tutor**: Permanent removal (with confirmation)
- **Assign roles**: STAFF (advanced) or GENERIC (basic)

#### 👨‍🎓 Student Management (Admin)
- Full access to all students
- Edit and delete without restrictions
- Rename a student inline, directly from the list
- A "Possible Duplicate Students" list flags students with matching name/surname/class/description; merging one moves its lessons, prenotations, tests, and lesson packages onto the student that's kept and permanently deletes the duplicate

#### 🎫 Support Ticket Board
- Manage the shared pool of open tickets submitted by tutors; pick one up to start managing it
- Close a ticket with an optional resolution comment via a popup form
- Own queue only once picked up - another admin's managing/closed tickets never appear on your board

#### 📌 Dashboard Notes (Admin)
- Publish a Markdown notice with a live preview and an expiration date, from a dedicated admin-only page, split into Active/Expired columns
- Publishing immediately distributes the notice to every current STAFF/GENERIC tutor - never GUEST, and never retroactively to an account created afterward

#### 🔐 Security
- Separate login with admin credentials
- Log of all admin login attempts
- Passwords hashed with bcrypt
- Configurable session timeout

---

### For STAFF Role

Tutors with **STAFF** role have additional features:

- **Staff Panel**: Dedicated panel with advanced functions
- **Calendar note management**: Create notes visible to all
- **Calendar tutor filter**: Filter the calendar view to show only a selected tutor's prenotations (notes remain always visible)
- **Extended reports**: Access to reports from other tutors (if authorized)
- **Student Profile page**: per-student view combining evaluations (grouped by subject and tutor, one toggleable chart line per pair), hours taught, and prenotations across every tutor who's worked with that student - not just their own; can edit/delete a student's prenotations directly from this page
- **Availability management**: add, edit, and delete any tutor's recurring weekly availability slots; approve, refuse, or delete any tutor's presence/absence exception requests; a "Delete All" action for wiping every tutor's schedule at once, gated behind a typed confirmation phrase
- **Advanced configurations**: System settings

---

## Technology Stack

### Backend
| Technology        | Version  | Usage                           |
|-------------------|----------|---------------------------------|
| Java              | 21       | Main language                   |
| Spring Boot       | 3.4.1    | Application framework           |
| Spring Data JPA   | 3.4.1    | ORM and repositories            |
| Hibernate         | 6.4+     | Object-Relational Mapping       |
| PostgreSQL Driver | Latest   | Database connection             |
| Maven             | 3.8+     | Build and dependency management |

### Frontend
| Technology      | Version  | Usage              |
|-----------------|----------|--------------------|
| Node.js         | 18+      | JavaScript runtime |
| Express.js      | 4.18.2   | Web framework      |
| EJS             | 3.1.10   | Template engine    |
| bcrypt          | 6.0.0    | Password hashing   |
| express-session | 1.18.2   | Session management |
| ExcelJS         | 4.4.0    | Excel generation   |
| HTTPS Module    | Native   | SSL/TLS support    |

### Database
| Technology | Version  | Usage               |
|------------|----------|---------------------|
| PostgreSQL | 12+      | Relational database |

### Security
- **HTTPS/SSL**: Encrypted communication on both layers
  - Backend: Java Spring Boot with SSL (port 8443)
  - Frontend: Node.js with optional HTTPS (port 3443)
- **Self-Signed Certificates**: For local development (script included)
- **API Key**: API request authentication between frontend and backend
- **bcrypt**: Password hashing (10 rounds)
- **Session-based auth**: httpOnly and secure cookies
- **Role-based access (RBAC)**: Authorization control with roles

---

## Getting Started

### Prerequisites

1. **Java 21** or higher ([Download](https://www.oracle.com/java/technologies/downloads/))
2. **Node.js 18+** and npm ([Download](https://nodejs.org/))
3. **PostgreSQL 12+** installed and running ([Download](https://www.postgresql.org/download/))
4. **Maven 3.8+** (included via Maven Wrapper)
5. **Git** to clone the repository

---

### Quick Installation

#### 1. Clone the Repository

```bash
git clone <repository-url>
cd Tutorly
```

#### 2. Configure the Database

```bash
# Access PostgreSQL
psql -U postgres

# Create the database
CREATE DATABASE tutorly_db;

# Exit
\q
```

#### 3. Configure Java Backend

```bash
cd Java/backend-api
```

📚 **For detailed backend configuration** (application.properties, database credentials, SSL setup):  
See [01_Java_Backend_API.md - Application Properties Configuration](01_Java_Backend_API.md#3-application-properties-configuration)

#### 4. Start Java Backend
**OPTION A: VIA BASH WITH MAVEN WRAPPER**

LINUX/MAC:
```bash
cd path/to/Tutorly/Java/backend-api
./mvnw spring-boot:run
 ```       
WINDOWS:
```bash
cd C:\path\to\Tutorly\Java\backend-api
mvnw.cmd spring-boot:run
```
**OPTION B: VIA BASH WITH MAVEN WRAPPER AND EXPLICIT JAVA_HOME**

LINUX/MAC:
```bash
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk
./mvnw spring-boot:run
```     
WINDOWS:
```bash
set JAVA_HOME=C:\Program Files\Java\jdk-21
mvnw.cmd spring-boot:run
```
**OPTION C: VIA BASH WITH MAVEN INSTALLED GLOBALLY**

ON EVERY SYSTEM:
```bash
cd /home/skenny/Documents/GitHub/Tutorly/Java/backend-api
mvn spring-boot:run
```  
**OPTION D: BUILD JAR and EXECUTE**

ON EVERY SYSTEM:
```bash
./mvnw clean package
java -jar target/backend-api-0.0.1-SNAPSHOT.jar
```

**OPTION E: EXECUTE SERVER WITH GUI:**

LINUX/MAC:
```bash
cd /path/to/Tutorly/Java/backend-api
./run-gui.sh
```
WINDOWS:
```bash
cd C:\path\to\Tutorly\Java\backend-api
run-gui.bat
```


Backend will be available at: `https://localhost:8443`

📚 **GUI Documentation**: [02_Java_GUI_Launcher.md](02_Java_GUI_Launcher.md)

#### 5. Configure Node.js Frontend

```bash
cd ../../Nodejs

# Install dependencies
npm install

# Copy the example environment file and fill in your values
cp .env.example .env
```

Runtime configuration (Java backend host/port, API key, session secrets, `PORT`) is loaded from `Nodejs/.env` via `dotenv` - see `server_utilities/config.js` for the full list of variables and their defaults. `.env` is git-ignored; use `.env.example` as the template for onboarding.

#### 6. Start Node.js Frontend

**Option A: HTTP Mode (development default)**
```bash
# Standard Development (with auto-reload)
npm run dev

# Production
npm start
```

Frontend will be available at: `http://localhost:3000`

**Option B: HTTPS Mode (with self-signed certificates)**
```bash
# Generate SSL certificates (first time only)
npm run generate-cert

# Development with HTTPS and auto-reload
npm run dev:https

# Production with HTTPS
npm run https
```

Frontend will be available at:
- **HTTPS**: `https://localhost:3443` (self-signed certificate)
- **HTTP**: `http://localhost:3000` (redirects to HTTPS)

⚠️ **Note**: Browser will show security warning for self-signed certificates. Click "Advanced" → "Proceed to localhost" to continue.

📚 **For detailed HTTPS setup**: See [04_HTTPS_Setup_Guide.md](04_HTTPS_Setup_Guide.md)

#### 7. Access the System

Open browser and go to: `http://localhost:3000`

**Tutor Login**: `http://localhost:3000/login`
- Username/password: (create users via admin panel)

**Admin Login**: `http://localhost:3000/adminLogin`
- Username/password: (configure in database or via API)

---

## Project Structure

```
Tutorly/
│
├── Java/                           # Backend API
│   └── backend-api/
│       ├── src/
│       │   └── main/
│       │       ├── java/com/tutorly/app/backend_api/
│       │       │   ├── controller/     # REST Controllers
│       │       │   ├── service/        # Business Logic
│       │       │   ├── repository/     # Data Access Layer
│       │       │   ├── entity/         # JPA Entities
│       │       │   ├── dto/            # Data Transfer Objects
│       │       │   ├── config/         # Configuration
│       │       │   └── gui/            # GUI Launcher
│       │       └── resources/
│       │           └── application.properties
│       ├── pom.xml                 # Maven dependencies
│       └── run-gui.sh/bat          # GUI launcher scripts
│
├── Nodejs/                         # Frontend Server
│   ├── src/
│   │   └── index.js                # Main Express server
│   ├── server_utilities/           # Service modules
│   │   ├── authService.js          # Authentication
│   │   ├── authMiddleware.js       # Middleware
│   │   ├── javaApiService.js       # API client
│   │   ├── passwordService.js      # Password hashing
│   │   ├── userService.js          # User operations
│   │   ├── logger.js               # Logging
│   │   ├── adminLogger.js          # Admin logging
│   │   ├── excel.js                # Excel reports
│   │   ├── i18n.js                 # Language detection/translation
│   │   └── config.js               # Configuration
│   ├── locales/                    # i18n dictionaries (en.json, it.json)
│   ├── config/                     # Static reference data + center-specific content (e.g. subjects.json, privacy-notice.md)
│   ├── views/                      # EJS templates
│   │   ├── login.ejs
│   │   ├── adminLogin.ejs
│   │   ├── home.ejs
│   │   ├── lessons.ejs
│   │   ├── calendar.ejs
│   │   ├── reports.ejs
│   │   ├── admin.ejs
│   │   └── staffPanel.ejs
│   ├── public/                     # Static files
│   │   ├── css/                    # Stylesheets
│   │   └── js/                     # Client JavaScript
│   ├── migrations/                 # DB migrations
│   └── package.json                # npm dependencies
│
├── Database/                       # Database scripts
│   └── init.sql                    # Schema + seed data
│
└── docs/                           # Centralized documentation
    ├── 00_Project_Overview.md      # This file
    └── ...                         # Other doc files
```

---

## Complete Documentation

Each component has its own detailed documentation:

| Component | Documentation | Description |
|------------|---------------|-------------|
| **Java Backend API** | [01_Java_Backend_API.md](01_Java_Backend_API.md) | Architecture, API endpoints, configuration |
| **Java GUI** | [02_Java_GUI_Launcher.md](02_Java_GUI_Launcher.md) | Graphical interface for server management |
| **Node.js Frontend** | [03_Nodejs_Frontend.md](03_Nodejs_Frontend.md) | Architecture, routes, authentication, middleware |
| **HTTPS Setup** | [04_HTTPS_Setup_Guide.md](04_HTTPS_Setup_Guide.md) | SSL/TLS configuration for local development |
| **Service Modules** | [05_Service_Modules.md](05_Service_Modules.md) | Node.js utility modules documentation |
| **Database Migrations** | [06_Database_Migrations.md](06_Database_Migrations.md) | Password hashing and data migration scripts |
| **Database Configuration** | [07_Database_Configuration.md](07_Database_Configuration.md) | PostgreSQL setup, schema, and ER model |
| **PWA Guide** | [12_PWA_Guide.md](12_PWA_Guide.md) | Documentation on Progressive Web App implementation |

---

## Security

### Authentication
- **Password hashing**: Bcrypt with 10 salt rounds
- **Session-based**: httpOnly cookies to prevent XSS
- **Dual authentication**: Separate systems for tutors and admins
- **API Key**: Backend request authentication

### Authorization
- **Role-Based Access Control (RBAC)**: ADMIN, STAFF, GENERIC, and GUEST roles - GUEST is restricted to the Dashboard, Calendar, and their own assigned student's profile page, read-only (see [03_Nodejs_Frontend.md - GUEST Role Access Control](03_Nodejs_Frontend.md#guest-role-access-control))
- **Middleware protection**: Routes protected with middleware
- **Account blocking**: Ability to block compromised accounts

### Communication
- **HTTPS/SSL**: Encrypted communication between frontend and backend
  - **Backend (Java)**: Always HTTPS on port 8443
  - **Frontend (Node.js)**: Optional HTTPS on port 3443 (HTTP on port 3000)
- **API Key header**: X-API-Key for every API request
- **Self-Signed Certificates**: Supported for local development
  - Automatic generation script included (`npm run generate-cert`)
  - Valid for 365 days
  - Browser security warnings expected (click "Advanced" → "Proceed")
  - **Not for production use** - use trusted CA certificates in production

### Data Privacy
- **GDPR-style account erasure**: deleting a `User`, `Student`, or `Admin` (`DELETE /api/{users,students,admins}/{id}`) anonymizes the row rather than hard-deleting it - identifying fields are scrubbed and the row is stamped `anonymized_at`, but the record itself (and everything referencing it - lessons, prenotations, tests, packs, a GUEST's linked student) survives, so no `ON DELETE CASCADE` chain deletes still-needed data as a side effect. See [01_Java_Backend_API.md - Erasure](01_Java_Backend_API.md#erasure-gdpr-style-delete-instead-of-hard-delete).
- **Admin panel erasure UI**: an "Erase" button on every tutor/guest/student card, gated by a type-the-username/name-to-confirm modal, an `anonymizedAt` guard on every route that could otherwise mutate an already-erased account (role/status/class/profile/guest-assignment), and login rejection for erased tutor accounts. See [03_Nodejs_Frontend.md - GDPR Right to Erasure](03_Nodejs_Frontend.md#gdpr-right-to-erasure-admin-panel).

### Best Practices
- ✅ Never store passwords in plain text
- ✅ Configurable session timeout
- ✅ Logging of all login attempts
- ✅ Input validation on client and server
- ✅ Data sanitization before database operations

---

## Testing

### Backend Testing

```bash
cd Java/backend-api

# Run all tests
./mvnw test

# Run specific test class
./mvnw test -Dtest=LessonServiceTest

# Run with coverage
./mvnw test jacoco:report
```

### Frontend Testing

```bash
cd Nodejs

# Run the full Jest/Supertest suite (334 tests across 22 files, covering
# every route in src/index.js - see 08_Testing_Guide.md for details)
npm test

# Watch mode
npm run test:watch
```

---

## Troubleshooting

### Port Already in Use

**Symptom**: `Error: Port XXXX already in use` (8443, 3000, 3443, etc.)

**Solution**:
```bash
# Linux/Mac
lsof -ti:PORT | xargs kill -9
# Example: lsof -ti:8443 | xargs kill -9

# Windows
netstat -ano | findstr :PORT
taskkill /PID <PID> /F
```

---

### Java Backend Fails to Start (Missing application.properties)

**Symptom**: `APPLICATION FAILED TO START` - `Failed to configure a DataSource: 'url' attribute is not specified and no embedded datasource could be configured` - `Failed to determine a suitable driver class`

**Cause**: `Java/backend-api/src/main/resources/application.properties` is git-ignored (it holds local DB credentials and the API key) and is **not created automatically** - it must exist locally before the backend can start. If it's missing (e.g. after a fresh clone, or if it was accidentally deleted), Spring Boot has no datasource URL to connect with.

**Solution**: Create `application.properties` with your local values - see [01_Java_Backend_API.md - Application Properties Configuration](01_Java_Backend_API.md#3-application-properties-configuration) for the full template (database credentials, SSL keystore, API key).

---

### Frontend Can't Connect to Backend

**Symptom**: `Error: connect ECONNREFUSED`

**Solution**:
1. Verify backend is running on port 8443
2. Check `server_utilities/config.js`:
   - `JAVA_API_URL` must be `https://localhost:8443`
   - `JAVA_API_KEY` must match the backend

---

### Database Connection Error

**Symptom**: `Connection refused` or `Authentication failed`

**Solution**:
1. Verify PostgreSQL is running:
   ```bash
   sudo systemctl status postgresql  # Linux
   pg_ctl status                      # Mac/Windows
   ```

2. Check credentials in `application.properties`:
   ```properties
   spring.datasource.url=jdbc:postgresql://localhost:5432/tutorly_db
   spring.datasource.username=postgres
   spring.datasource.password=<your_password>
   ```

3. Manual connection test:
   ```bash
   psql -h localhost -U postgres -d tutorly_db
   ```

---

### Sessions Don't Persist

**Symptom**: User gets logged out on every page refresh, browser restart, or server restart

**Solution**:
- Tutor sessions are already backed by a persistent file store (`server_utilities/fileSessionStore.js`, data in `Nodejs/data/session-store.json`) with a 30-day duration when "Remember me" is checked, so they survive server restarts - verify that file is writable and not being wiped between deploys
- Verify `.env`: `TUTOR_SESSION_SECRET` must be set
- Check cookie settings match HTTP/HTTPS mode (secure flag)
- For multi-instance/horizontal scaling in production, move to a shared session store (e.g. Redis) instead of the file-based store, since the latter is local to a single instance
- Check that cookies are enabled in the browser

---

### SSL Certificate Errors

**Symptom**: `SSL handshake failed` or `unable to find valid certification path`

**Solution**:
- **Development**: Use `-k` flag with curl for testing: `curl -k https://...`
- **Self-signed certs**: Browser will show warnings - click "Advanced" → "Proceed"
- **Java backend**: Verify `keystore.p12` is in `src/main/resources/`
- **Node.js frontend**: Regenerate certificates: `npm run generate-cert`
- **Production**: Use CA-signed certificates (Let's Encrypt, etc.)

---

### API Authentication Failures

**Symptom**: `401 Unauthorized` or API key errors

**Solution**:
1. Verify API keys match between frontend and backend
2. Check `X-API-Key` header is being sent with requests
3. Frontend: `JAVA_API_KEY` in `config.js`
4. Backend: `api.security.keys` in `application.properties`

---

> **📚 For component-specific troubleshooting**, see:
> - [Backend Issues](01_Java_Backend_API.md#troubleshooting)
> - [Frontend Issues](03_Nodejs_Frontend.md#troubleshooting)
> - [HTTPS Issues](04_HTTPS_Setup_Guide.md#troubleshooting)

---

## Contributing

Contributions, issues and feature requests are welcome!

### How to contribute:

1. **Open an Issue**
2. **Fork the project**
3. **Create a feature branch** (`git checkout -b feature/AmazingFeature`)
4. **Commit your changes** (`git commit -m 'Add some AmazingFeature'`)
5. **Push to the branch** (`git push origin feature/AmazingFeature`)
6. **Open a Pull Request**

### Code Style

- **Java**: Follow standard Java conventions (Google Java Style)
- **JavaScript**: Use ESLint (config included)
- **Commits**: Use conventional commits (`feat:`, `fix:`, `docs:`, etc.)

### Contributors

We thank the following users for their fundamental contribution
- Gorlix (Alessandro Gorla) -> for PWA support and GRPR ereasure implementation
- GabrieleGroppo (Gabriele Groppo) -> for dynamic light/dark theme implementation with toggle across all views

---

## Roadmap

### Version History

| Version | Date | Highlights |
|---|---|---|
| **3.2.0** | 2026-12-09 | Absence exceptions can now be partial (an early-departure and/or late-arrival time, validated against the tutor's regular hours that day) instead of only a full-day absence, shown in green with a red note instead of marking the whole day unavailable. An exceptional presence now shows up alongside the day's regular availability instead of replacing it. The Calendar page's exception chips show the specific time detail too. Requires a manual database migration on existing installs - see the Changelog. |
| **3.1.0** | 2026-12-02 | Excel reports now highlight overlapping lessons: the students report flags any lesson simultaneous with another sharing the same student or tutor (yellow); the tutor monthly report distinguishes an exact-time match (orange, boxed together), a lesson fully contained inside a longer one (yellow), and that longer lesson itself (green), with a new "Legend" sheet explaining the colors. Publishing a dashboard note now also pushes every recipient it was fanned out to, with its Markdown/HTML content stripped to plain text first. STAFF can now also tick a single "Assign to all tutors" checkbox in the Calendar's note form instead of selecting every tutor one by one. |
| **3.0.3** | 2026-12-02 | Fixed a database migration gap: `dashboard_note.content` and `ticket.content`/`ticket.comment` defaulted to `VARCHAR(255)` when either table was created by Hibernate's auto schema-update instead of `init.sql`, so any note/ticket message over 255 characters failed to save with a generic `500` error. Widened to `TEXT` at the entity level, with a documented manual fix for an already-affected database. |
| **3.0.2** | 2026-12-01 | `POST /api/lessons` and `PUT /api/lessons/{id}` now reject an exact duplicate (same tutor, student, start and end time - description excluded) with `409 Conflict`, instead of silently creating/saving a second identical lesson. Purely additive at the Java layer; no change to either endpoint's request/response shape, so Node.js and the frontend needed no changes. Also fixed the notifications bell toggle in the Settings menu showing the slashed "off" icon while push notifications were actually active (and vice versa) - swapped the icon logic and added a text "On"/"Off" pill so the state is unambiguous, in one shared partial/stylesheet so it applies to every page that has the toggle. |
| **3.0.1** | 2026-11-25 | Fixed a database migration gap: `pack.checked` (added in 3.0.0) wasn't picked up by Hibernate's automatic schema update on a database that already had rows in `pack` - Postgres refuses a `NOT NULL` column with no default on a populated table, so the `ALTER TABLE` silently failed, breaking tutor login and the admin panel's tutor/guest lists on any existing deployment upgrading to 3.0.0. Documented the manual fix. Also fixed the PWA service worker logging a spurious second error for every third-party request it had no business intercepting (e.g. an analytics beacon). |
| **3.0.0** | 2026-11-18 | New Availability page: tutors' recurring weekly schedules, managed by STAFF (add/edit/delete slots, plus a type-to-confirm "Delete All" danger zone), with a GENERIC tutor scoped to viewing only their own. Any GENERIC/STAFF tutor can submit a one-off presence/absence exception request, validated against their regular schedule; STAFF approve, refuse, or delete one outright, for any tutor - with push notifications both on submission and on the outcome. An approved or pending exception also shows up as a STAFF-only all-day chip on the Calendar page. Full English/Italian translation added for the new page. New Ticketing page: admins get a support-ticket board (pick up an open ticket, close it with an optional comment); a STAFF/GENERIC tutor gets a read-only board of their own tickets plus a form to submit a new one. New Dashboard Notes feature: admins publish a Markdown, time-bound notice from a dedicated page, fanned out at publication time to every STAFF/GENERIC tutor (never GUEST) via `see_dashboard_note`; each tutor sees only their own notices as a strip above the Home dashboard's mini calendar, dismissible one at a time via "Sign as viewed" - a notice nobody dismisses is still cleared automatically once expired, by a daily midnight housekeeping job. Also: STAFF can mark a lesson package as paid/settled (now a prerequisite for closing it); the Privacy page can show the center's own Markdown-authored notice; full English/Italian translation extended to every remaining page (Admin Panel, Admin Login, Dashboard Notes, Ticketing, 404). |
| **2.4.1** | 2026-10-24 | STAFF can now delete a lesson package from the Student Profile (its lessons are kept, just unlinked). Editing a lesson now re-splits it against its pack if the new duration overflows the pack's remaining hours, same as on creation. The Java test suite no longer needs a real Postgres connection to run (`mvn test` now boots against in-memory H2). Fixed the 30-minutes-before-a-lesson reminder firing 1-2 hours late (it compared a UTC-built window against locally-stored timestamps), and some users silently never receiving push notifications (an unbounded calendar-note description could exceed Web Push's payload limit, and non-404/410 send failures had no user/endpoint context to diagnose them by). Fixed the Calendar showing a GUEST the prenotation creator's username instead of the assigned tutor's, and the STAFF tutor filter missing notes assigned to a tutor other than their creator. |
| **2.4.0** | 2026-10-07 | A push notification now goes out 30 minutes before a prenotation starts, to both the assigned tutor and the student - a new, independent per-minute job alongside the existing once-daily reminder. A GENERIC tutor can no longer edit or delete a prenotation STAFF created on their behalf - enforced server-side (`403`) and shown on the Calendar in a distinct darker blue with the creator's username; fixed a related bug where editing a prenotation reassigned its creator to the editor, and a gap where GUEST could call the delete endpoint directly. |
| **2.3.8** | 2026-10-02 | Fixed a second Excel sheet-naming crash found right after 2.3.7 shipped - a student surname ending in an apostrophe hit a different ExcelJS rule (no leading/trailing quote in a sheet name). Sheet-name sanitization is now a single shared helper covering both rules. |
| **2.3.7** | 2026-10-02 | Fixed a production crash (`500`) in the Staff Panel's "Download Students Report" - two students sharing a full name produced a duplicate Excel sheet name, which ExcelJS rejects. Sheet names are now deduplicated and sanitized. |
| **2.3.6** | 2026-09-24 | Fixed a long all-day note (e.g. one showing the creator's username) forcing its calendar column wider than the rest, misaligning the whole all-day notes row. |
| **2.3.5** | 2026-09-23 | Calendar: STAFF now sees every tutor's notes (with the creator's username shown), not just their own; the tutor filter dropdown now scopes notes to the selected tutor too; two new checkboxes let STAFF hide prenotations and/or notes independently of the tutor filter. |
| **2.3.4** | 2026-09-23 | Added a show/hide password toggle to the tutor login page. Fixed the Staff Panel's monthly hours table still showing erased tutors (a separate data source from the page-load list already fixed in 2.3.1), and a typo'd Calendar link in the mobile sidebar. |
| **2.3.3** | 2026-09-21 | Calendar performance: switched from loading every prenotation/note ever created to on-demand per-week loading (new `GET /api/calendar/data`, date-range Java endpoints, deduped student/tutor lookups, HTTP keep-alive) - fixes the page slowing down as prenotations accumulate. Fixed a bug found while verifying it: editing/deleting a prenotation or note loaded via the new on-demand fetch silently failed. |
| **2.3.2** | 2026-09-16 | Fixed the Calendar's tutor filter (button + dropdown) using hardcoded white text, unreadable in light theme; switched to the theme-aware text color used everywhere else. Also replaced the app icon SVG. |
| **2.3.1** | 2026-09-14 | Erased tutors/students no longer show up in the "pick one" lists on Dashboard, My Lessons, Calendar, Evaluations, and Staff Panel - only the admin-panel mutation guards existed before, not this. |
| **2.3.0** | 2026-09-14 | GDPR right-to-erasure (anonymize-in-place on `DELETE /api/{users,students,admins}/{id}`) is now reachable from the Admin Panel - an "Erase" button gated by a type-to-confirm modal, with post-erasure immutability guards on every tutor/guest/student route; three erasure-bypass gaps in those guards were found and fixed. The Node.js frontend gained its first automated test suite (Jest/Supertest/nock, 162 tests across every route). Fixed a mobile Calendar bug where the color-legend row could overflow the viewport and make the whole page horizontally scrollable. |
| **2.2.0** | 2026-09-04 | Web Push Notifications gained a daily reminder job (configurable time/timezone) for prenotations and calendar notes starting that day; creation-time push titles now name who made the change; `package-lock.json` is now tracked in git so `npm ci` deploys stay reliable. |
| **2.1.0** | 2026-09-03 | Web Push Notifications (VAPID, not Firebase) for GUEST lesson bookings and tutor prenotation/note assignments; theme toggle, notifications, and logout consolidated into a single gear-icon Settings Menu across all main pages; Staff Panel gained a live monthly tutor-hours table (STAFF/GENERIC, overlap-aware M/S/U breakdown); Calendar per-tutor prenotation colors and note-coloring-by-creator with a custom tutor-filter dropdown; new public Privacy/Cookies pages. |
| **2.0.5** | 2026-09-01 | Staff Panel's logo now links to `/home` instead of a static `home.html` leftover; removed the dead "Become a Tutor" link from the login page. |
| **2.0.4** | 2026-08-20 | The "Add Lesson"/"Add Note" modals on Dashboard, My Lessons, and Calendar (header buttons) now default their date/time to today and the previous quarter-hour, instead of a blank or stale value. |
| **2.0.3** | 2026-08-13 | Calendar tutor filter now persists across refreshes; Dashboard/Evaluations nav links and the Staff Panel label now highlight/read correctly; admin-created tutor/GUEST accounts are now recorded in `admin_creates_user`; "Forgot password?" shows a contact-an-administrator tooltip. |
| **2.0.2** | 2026-08-07 | Fixed a `500` error on every student creation, caused by an unpaired Jackson reference on the `User` entity exposed by the 2.0.0 GUEST-role changes. |
| **2.0.1** | 2026-08-07 | The "New Package" modal's default start time now rounds down to the previous quarter-hour instead of using the exact current time. |
| **2.0.0** | 2026-08-07 | Evaluations page (`/reports`); Student Profile page (`/student/:id`) with marks chart, hours, and lesson packages (Pack); `GUEST` role fully implemented (backend `Tutor`→`User`/`app_user` rename, Admin Panel guest account management, data scoping); i18n and light/dark theme extended to Student Profile and Evaluations; configurable "Powered by" branding tagline. **⚠️ Breaking DB migration** - see [06_Database_Migrations.md](06_Database_Migrations.md#manual-sql--code-migration-tutor--app_user-pack-table-guest-role). |
| **1.3.0** | 2026-07-27 | Automatic English/Italian translation (i18n) for Dashboard, Calendar, Lessons, Staff Panel, and Login; weekly-repeat prenotations; "All day" flag and continuous multi-day calendar notes. |
| **1.2.2** | 2026-07-21 | Light/dark theme toggle across all views; Calendar keeps the viewed day after editing or deleting an event. |
| **1.2.1** | 2026-07-13 | Fixed a mobile drag-select/scroll conflict and a stale service-worker cache. |
| **1.2.0** | 2026-07-13 | Calendar: drag-to-select multi-hour time slots, click-to-add slots, mobile quick actions; mini-calendar days link to the Calendar page. |
| **1.1.0** | 2026-07-09 | Lesson editing from the Dashboard and My Lessons; STAFF-only tutor filter in Calendar; automatic lesson creation from a prenotation. |
| **1.0.4** | 2026-07-08 | Deduplicated overlapping hours in monthly stats; mini-calendar event dots; lesson IDs shown on history cards. |
| **1.0.3** | 2026-07-07 | 30-day persisted tutor sessions; scrollable dashboard modal on small screens; newest-first lesson history; Calendar defaults to an 8:00 start. |
| **1.0.2** | 2026-07-06 | "Remember me for 30 days" login option; calendar wording fix ("Add Prenotation"). |
| **1.0.1** | 2026-07-02 | Centralized Java backend config; lesson stats now include booked/in-progress lessons. |
| **1.0.0** | 2026-04-29 | Initial stable release: full three-tier architecture (Spring Boot + PostgreSQL + Node.js/Express/EJS), authentication, Dashboard, Calendar, Lessons, and Staff Panel. |


---

## License

This project is licensed under the MIT License - see the LICENSE file for details.


---

## Team

Developed by Matteo Schintu (Skenny)

---

## Contacts

For questions, support or feedback:

- **Email**: skenny.dev@gmail.com
- **Team**: Tutorly Development Team (Skenny)

---

## 🎓 Notes for Students/Developers

This project is an excellent example of:
- ✅ Complete **three-tier architecture**
- ✅ **REST API design** with Spring Boot
- ✅ **Frontend/Backend separation**
- ✅ **Relational database** with JPA
- ✅ **Authentication and authorization**
- ✅ **Session management**
- ✅ **Password security** (bcrypt)
- ✅ **Logging and monitoring**
- ✅ **Excel generation**
- ✅ **HTTPS/SSL configuration**



---

---

**Navigation**  
**Next**: [01_Java_Backend_API.md](01_Java_Backend_API.md) ➡️  
🏠 **Home**: [Documentation Index](README.md)
