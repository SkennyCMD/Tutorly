# Changelog

All notable changes to the Tutorly project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Planned
- E2E testing with Playwright
- Redis session storage for horizontal scaling
- Real-time notifications with WebSockets
- Mobile-responsive design improvements
- Email notifications for lesson confirmations
- Advanced reporting dashboard

---

## [3.2.0] - 2026-12-09

### Added
- **Partial absences (early departure / late arrival)**: an `'absent'` exception day can now have an optional early-departure time, late-arrival time, both, or neither (a plain full-day absence), instead of always being a plain full-day absence. A time, when given, must fall strictly inside one of the tutor's regular availability slots that day - validated server-side in `ExceptionDayService.createExceptionDay`. The Availability page's "Add Absence" modal gained an "Early departure or late arrival" checkbox revealing the two optional time fields; the week view and day cards now show the resulting remaining available time in green (it's genuinely free time) with a red note ("Absent from HH:MM" / "Present from HH:MM" / "Absent HH:MM–HH:MM") instead of simply marking the whole day unavailable. **Requires relaxing the `exception_day.times_match_type` CHECK constraint on any database bootstrapped before this version** - see [06_Database_Migrations.md - Manual SQL: relax `exception_day.times_match_type` for partial absences](06_Database_Migrations.md#manual-sql-relax-exception_daytimes_match_type-for-partial-absences).
- **Exceptional presence no longer hides the day's regular slots**: an approved `'present'` exception now shows up *alongside* the tutor's regular availability that day instead of replacing it outright (e.g. a regular afternoon slot plus an exceptional morning presence both appear, merged and sorted) - a `'present'` exception is only ever valid outside the tutor's regular hours, so the two never actually overlap.
- **Calendar page exception chips now show time detail**: the all-day chip for an exception day showed only a generic "Presence"/"Absence" label before; it now includes the specific time - a `'present'` exception's own range, or a partial absence's note, same wording as the Availability page. A late-arrival-only partial absence (reading as "Present from HH:MM") is colored green like a presence, rather than red like every other absence case.

---

## [3.1.0] - 2026-12-02

### Added
- **Excel reports**: both the students report (`lessons-by-student`) and the tutor monthly report (`tutors-monthly-stats`) now color-code rows where a lesson overlaps with another, computed in `server_utilities/excel.js`. In the students report, a row is highlighted yellow if that lesson overlaps with another sharing either the same student (double-booked across two tutors) or the same tutor (the tutor teaching two different students at once) - checked across the whole month's lessons, so a cross-student overlap through a shared tutor is caught, not just a student overlapping with themselves. In the tutor report, each tutor's per-month detail table distinguishes three cases: orange when two lessons have the exact same start/end time ("in contemporanea", also boxed with a shared outer border), yellow when a lesson is entirely contained inside a longer, different lesson of the same tutor, and green for that longer lesson itself (only part of its own duration is covered) - a merely-partial overlap on its own is the only thing left unhighlighted. A new "Legend" sheet explaining all three colors is added as the first sheet in that workbook. See [03_Nodejs_Frontend.md - Excel Report Endpoints](03_Nodejs_Frontend.md#excel-report-endpoints).
- **Dashboard notes**: publishing a dashboard note now pushes every recipient it was fanned out to (`see_dashboard_note` - every active STAFF/GENERIC user at publication time), fire-and-forget after the HTTP response is already sent, same pattern as prenotations/calendar notes. Since the note's content is Markdown (and can contain raw HTML), a new `stripMarkdown()` helper in `server_utilities/pushService.js` renders it the same way the client does and strips every tag before it's used as the notification body - otherwise the raw Markdown/HTML syntax would show up literally in a plain-text push notification. See [03_Nodejs_Frontend.md - Web Push Notifications](03_Nodejs_Frontend.md#web-push-notifications).
- **Calendar**: the note creation form's tutor-assignment checklist (STAFF-only - a GENERIC tutor only ever sees themselves there) now has an "Assign to all tutors" checkbox that ticks or unticks every tutor at once, instead of one by one. Purely client-side (`toggleAssignAllTutors()` in `calendarScript.js`) - note submission already just reads whichever tutors end up checked. See [03_Nodejs_Frontend.md - API Endpoints - Calendar Notes](03_Nodejs_Frontend.md#api-endpoints---calendar-notes).

---

## [3.0.3] - 2026-12-02

### Fixed
- **Database**: `dashboard_note.content` and `ticket.content`/`ticket.comment` had no `columnDefinition`, so Hibernate defaulted them to `VARCHAR(255)` whenever `ddl-auto=update` created either table from scratch (both are new in 3.0.0) instead of via `Database/init.sql`, which has always declared them `TEXT`. Any note or ticket message/comment over 255 characters then failed to insert with a Postgres `value too long for type character varying(255)` error, swallowed by `GlobalExceptionHandler`'s catch-all into a generic `500 Internal Server Error` with no hint of the real cause - found via a production report: publishing a ~290-character dashboard note failed outright. Added `columnDefinition = "TEXT"` to all three fields, and documented the manual `ALTER TABLE ... ALTER COLUMN ... TYPE TEXT` needed to fix a database where either table was already created the wrong way. See [06_Database_Migrations.md - Manual SQL: widen `dashboard_note.content`, `ticket.content`/`ticket.comment` to `TEXT`](06_Database_Migrations.md#manual-sql-widen-dashboard_notecontent-ticketcontentticketcomment-to-text).

---

## [3.0.2] - 2026-12-01

### Added
- **Lessons**: `POST /api/lessons` and `PUT /api/lessons/{id}` now reject an exact duplicate - same tutor, student, start time and end time (description is intentionally not part of the comparison) - with `409 Conflict` instead of silently creating/saving a second identical lesson. The check is purely additive at the Java layer (`LessonRepository`/`LessonService`/`LessonController`); the request/response shape of both endpoints is unchanged, so no Node.js or frontend changes were needed - the Node proxy already passes through any non-200/201 status code, and the lesson modal already surfaces `error` messages from a failed request via `alert`.

### Fixed
- **Notifications toggle**: the bell icon in the Settings menu (desktop and mobile, every page that has one) had its on/off state backwards - the slashed "off" bell showed while push notifications were actually subscribed/active, and the plain bell showed while they were off, making the real state ambiguous at a glance. Swapped the `[data-push-subscribed]` CSS rules so the plain, primary-colored bell now shows when active and the muted, slashed bell shows when inactive, and added a text "On"/"Off" pill next to the label so the state doesn't rely on reading the icon alone. Fixed once in `public/css/theme.css`/`views/partials/push-toggle-mobile.ejs` - both are shared by every page via `settings-menu.ejs`/`settings-menu-mobile.ejs`, so the fix applies everywhere without per-page changes.

---

## [3.0.1] - 2026-11-25

### Fixed
- **Database**: `pack.checked` (added in 3.0.0) wasn't picked up by `spring.jpa.hibernate.ddl-auto=update` on a database that already had rows in `pack` - it's `@Column(nullable = false)` with no SQL-level `DEFAULT`, and Postgres refuses to add a `NOT NULL` column with no default to a populated table, so Hibernate's automatic `ALTER TABLE` silently failed at startup (logged as a non-fatal `WARN`, so the backend still looked healthy). Every query touching `Pack` through a lazy-loaded association then failed at request time with `column p1_0.checked does not exist` - including `GET /api/users`/`GET /api/users/role/{role}`, which also broke the Node frontend's login flow and the admin panel's tutor/guest lists. Documented the manual `ALTER TABLE ... ADD COLUMN IF NOT EXISTS checked TEXT NOT NULL DEFAULT 'open' CHECK (checked IN ('open','closed'))` needed to fix an existing database, since `Database/init.sql` already had it right for fresh installs. See [06_Database_Migrations.md - Manual SQL: `checked` column added to `pack`](06_Database_Migrations.md#manual-sql-checked-column-added-to-pack).
- **PWA**: the service worker's fetch handler intercepted every request on the page with no origin check, including third-party ones (e.g. a Cloudflare Analytics beacon). When a cross-origin fetch like that failed (CORS/network), its fallback branch for a non-navigation request with nothing cached returned `null` - `respondWith()` requires an actual Response, so the browser logged a second, unrelated `TypeError` on top of the original fetch failure, on every single page load. The service worker now lets the browser handle any cross-origin request natively instead of intercepting it at all (it only ever needs to cache this app's own same-origin assets/API/pages), and the same-origin fallback returns a proper `Response(null, { status: 503 })` instead of `null`.

---

## [3.0.0] - 2026-11-18

### Added
- **Database**: added five new tables ahead of their corresponding features - `availability` and `exception_day` (tutor weekly availability and one-off exceptions to it, with a STAFF-approval workflow for the latter - see below), `dashboard_note` and `see_dashboard_note` (time-bound admin notices and per-user distribution tracking - see below for the full application layer, added later in this same version), and `ticket` (support tickets between users and admins - see below for its full application layer, added later in this same version). See [07_Database_Configuration.md](07_Database_Configuration.md#database-schema).
- **Database**: added a `checked` column to `pack` (`'open'`/`'closed'`, default `'open'`), marking whether a package has been paid/settled.
- **Student Profile**: STAFF can now mark a lesson package as paid/settled via a checkbox on its card - `PUT /api/packs/:id/checked`, restricted server-side to STAFF (`isStaff`). One-way (no action unchecks it). A package can no longer be closed (`PUT /api/packs/:id/close`) until it's been marked paid/settled - enforced both by disabling the "Close Package" button client-side and with a 409 on the Java endpoint if attempted anyway.
- **Privacy Page**: the `/privacy` page can now show the tutoring center's own full privacy notice, written in Markdown in `Nodejs/config/privacy-notice.md` and rendered to HTML. The file is gitignored (its content is center-specific) but auto-created with a placeholder on first server start, so the feature works out of the box. See [05_Service_Modules.md](05_Service_Modules.md#privacynoticejs).
- **Availability**: new `/availability` page - a tutor's recurring weekly schedule, managed by STAFF (add/edit/delete any tutor's slots: `POST`/`PUT`/`DELETE /api/availability[/:id]`) with a GENERIC tutor restricted server-side to viewing only their own, never other tutors'. See [03_Nodejs_Frontend.md - Availability Page](03_Nodejs_Frontend.md#availability-page) and [01_Java_Backend_API.md - Availability](01_Java_Backend_API.md#availability).
- **Availability**: any GENERIC/STAFF tutor can submit a one-off presence/absence exception request for themselves, validated against their own regular schedule before it's accepted (an absence needs an existing slot that weekday; a presence must fall entirely outside every existing slot that weekday). STAFF approve, refuse, or delete one outright, for any tutor (`PUT /api/exception-days/:id/{approve,refuse}`, `DELETE /api/exception-days/:id`). See [01_Java_Backend_API.md - ExceptionDay](01_Java_Backend_API.md#exceptionday).
- **Availability**: push notifications added for the exception-request lifecycle - every active STAFF member (except the submitter) is notified when a new request comes in; the original requester is notified with the outcome when STAFF approves or refuses it.
- **Availability**: a STAFF-only "Danger Zone" action (`DELETE /api/availability`, no `{id}`) wipes every tutor's recurring availability at once - gated behind typing the exact phrase `DELETE ALL` into a confirmation modal, re-validated server-side (not just a disabled button client-side), since it's irreversible.
- **Calendar**: an approved or still-pending exception-day request now also shows as a STAFF-only all-day chip on the main Calendar page (green for a presence, red for an absence; a pending one renders lighter/dashed) - see [03_Nodejs_Frontend.md - Exception-Day All-Day Chips](03_Nodejs_Frontend.md#exception-day-all-day-chips-staff-only). Visibility is enforced server-side (the Java call isn't even made for a non-STAFF viewer), not just hidden client-side.
- **Internationalization**: full English/Italian translation added for the new Availability page (previously entirely hardcoded English) - headings, buttons, modals, and alert/confirm messages. Weekday/month names now reuse the existing `common.daysFull`/`common.days`/`common.monthsShort` dictionaries instead of a separate hardcoded array, and displayed times switched from 12-hour am/pm to 24-hour, matching every other page in the app.
- **Ticketing**: the `ticket` table above now has a full application layer - a new `/ticketing` page. An admin gets a management board: every `open` ticket (a shared pool every admin sees) plus whichever `managing`/`closed` ones they're personally handling, never another admin's - filtered server-side, not just hidden client-side. Picking one up (`PUT /api/tickets/:id/manage`, open→managing) or closing it with an optional resolution comment via a modal (`PUT /api/tickets/:id/close`, managing→closed) is strictly sequential, enforced in `TicketService`. A STAFF/GENERIC tutor instead gets a read-only board scoped to only their own tickets (every status), plus a "New Ticket" button to submit one (`POST /api/tickets`, always saved `open` with no admin assigned, `userId` forced from the session). Status pills are color-coded (open=green, managing=orange, closed=red); the "total" count in the summary deliberately excludes closed tickets. Closing a ticket pushes the original requester a notification ("A ticket you opened has been closed"). See [03_Nodejs_Frontend.md - Ticketing Page](03_Nodejs_Frontend.md#ticketing-page) and [01_Java_Backend_API.md - Ticket](01_Java_Backend_API.md#ticket).
- **Navigation**: a "Tickets" link (placed last) was added to every tutor-facing page's navbar for STAFF/GENERIC, and to the admin panel's navbar, both pointing at the new Ticketing page.
- **Dashboard Notes**: the `dashboard_note`/`see_dashboard_note` tables above now have a full application layer - a new admin-only `/dashboardNotes` page for publishing a time-bound, Markdown notice (rendered client-side with `marked`+`DOMPurify`), split into Active/Expired columns. Publishing (`POST /api/dashboard-notes`) immediately fans the notice out to every current `STAFF`/`GENERIC` user (never `GUEST`) by populating `see_dashboard_note`. Each of those users sees only their own notices, not every notice ever published, as a dismissible card strip above the mini calendar on their Home dashboard (`GET /api/dashboard-notes/user/:userId`), soonest-expiring first and hidden entirely when empty; a "Sign as viewed" button (`POST /api/dashboard-notes/:noteId/viewed`) clears their own row, for them only. A new daily midnight job (`server_utilities/dashboardNoteScheduler.js`, same `node-cron`/`TIMEZONE` pattern as the existing reminder jobs) clears every remaining row for a notice once it's expired, regardless of whether anyone ever viewed it. A "Dashboard notes" link was added to the admin panel's and Ticketing page's admin-view navbars. See [03_Nodejs_Frontend.md - Dashboard Notes](03_Nodejs_Frontend.md#dashboard-notes) and [01_Java_Backend_API.md - DashboardNote](01_Java_Backend_API.md#dashboardnote).
- **Admin Panel**: a student's name and surname can now be edited inline, directly from the student list (`PATCH /api/admin/students/:id/name`, admin only) - two small text inputs that commit on blur, next to the existing class dropdown.
- **Admin Panel**: a new "Possible Duplicate Students" card lists groups of students sharing the same name, surname, class, and description - almost always the same student entered twice by mistake. Each group gets a "Merge into #&lt;id&gt;" button (`POST /api/admin/students/:id/merge`, admin only) that reassigns the duplicate's lessons, prenotations, tests, and lesson packages to the kept student (the lowest id), carries over its `GUEST` link if the kept one doesn't already have one, and then hard-deletes the duplicate outright - a real delete, not the anonymizing erasure used elsewhere. See [03_Nodejs_Frontend.md - Duplicate Students](03_Nodejs_Frontend.md#duplicate-students) and [01_Java_Backend_API.md - Students](01_Java_Backend_API.md#students).
- **Internationalization**: every remaining untranslated page now has full Italian coverage - Admin Panel, Admin Login, the Dashboard Notes publishing page, Ticketing (both the admin and tutor viewer branches), and the 404 page. Also fixed a "Tickets" nav link left hardcoded in English on 7 already-translated pages (Dashboard, Calendar, Availability, Lessons, Reports, Staff Panel, Student Profile) - added after those pages' original translation pass and missed since. Around 160 new keys added to `locales/en.json`/`it.json` (`admin`, `dashboardNotes`, `adminLogin`, `notFound`, `ticketing`, plus shared `common.admin.*`/`common.tickets`), kept in exact key-for-key parity between both files. See [03_Nodejs_Frontend.md - Internationalization (i18n)](03_Nodejs_Frontend.md#internationalization-i18n).
- **Student Profile**: a new "Lessons" card below Prenotations lists the student's completed lesson history across every tutor, most recent first - same card styling as Prenotations. Each row shows only the date and start/end time, plus the tutor's name for a STAFF viewer only (never for GUEST - see the security fix below). See [03_Nodejs_Frontend.md - Lessons](03_Nodejs_Frontend.md#lessons).

### Changed
- **Docs**: updated the ER diagram ([docs/TUTORLY_Normal.png](TUTORLY_Normal.png)) to include the five new tables above.
- **Performance**: audited every page's embedded `window.*` JSON payload across the app, cross-referencing each field against the client JS that actually reads it, to cut payload bloat - Home, Calendar, Lessons, Reports, Availability, Student Profile, Ticketing, the admin-only Dashboard Notes page, and the Admin Panel's student/guest lists all now send only the fields their own page's client code reads, instead of the full object. See [03_Nodejs_Frontend.md - Security note - nested entity leaks](03_Nodejs_Frontend.md#guest-role-access-control) for the two active data leaks this same audit turned up (listed under Fixed below).

### Fixed
- **Docs**: the local HTTPS setup guide, `.env.example`, and `generate-ssl-cert.sh` all documented the certificate directory as `ssl/`, but the app's actual config default (`server_utilities/config.js`) - and any real `.env` - point to `certs/`. Regenerating the certificate by following the docs silently wrote to the wrong, unused directory, so the app kept serving the old (expired) one. Script and docs now match the real default.
- **Students**: the new rename feature above was initially implemented the same way `PATCH /api/admin/students/:id/class` already works - fetch the student, change one field, `PUT` the whole object back to Java. That generic `PUT /api/students/{id}` silently clears the student's linked `GUEST` account on every call, since `Student.user` is `@JsonBackReference` and never deserialized from the request body - a save that looked like a simple field edit was quietly erasing an unrelated relationship. Renaming now goes through a new, dedicated `PATCH /api/students/{id}/name` that loads the managed entity and sets only `name`/`surname` on it, the same pattern `PATCH /api/students/{id}/guest` already used. `.../class` still has this same latent bug and hasn't been changed.
- **Security**: the Student Profile, Calendar, and Staff Panel pages, plus the admin-only tutor/guest account lists, all forwarded the **raw** `GET /api/users` response toward the browser to populate their tutor dropdowns/lists - including every account's bcrypt password hash, since the `User` entity has no field exclusion and Node's own login flow needs that field server-side (so it can't be stripped in Java without breaking login). Every one of those five call sites now whitelists only the fields its client code actually uses (`id`/`username`, plus `role`/`mail`/`anonymizedAt` where actually displayed) before sending anything to the browser. Separately, and for the same reason, the Student Profile page's evaluations/prenotations/lessons now only include *who* tested/booked/taught a session (`tutorId`/`tutorName`) when the viewer is STAFF - a GUEST viewing their own assigned student never receives that data at all, not just hidden client-side (prenotations show nothing in that spot rather than an "Unknown tutor" placeholder). See [03_Nodejs_Frontend.md - Security note - tutor list field-filtering](03_Nodejs_Frontend.md#guest-role-access-control) and [Tutor identity is STAFF-only](03_Nodejs_Frontend.md#student-profile-page).
- **Security**: a follow-up audit of every Express route's middleware found `DELETE /api/lessons/:id`, `POST`/`DELETE /api/tests`, `GET`/`DELETE /api/calendar-notes/:id`, and `POST /api/students` missing the `blockGuestApi` guard every sibling write route already had - a GUEST session could call any of them directly despite the UI hiding the corresponding buttons. The same audit found `GET /api/calendar-notes/:id` had no ownership check at all, letting any authenticated tutor read any other tutor's note (full description, creator, assignees) just by guessing or incrementing the id (IDOR) - a GENERIC tutor not involved with the note now gets `403`; STAFF is unaffected. See [03_Nodejs_Frontend.md - GUEST Role Access Control](03_Nodejs_Frontend.md#guest-role-access-control).
- **Security**: `Student`'s and `Pack`'s `@JsonIgnoreProperties(..., allowGetters = true)` looked like it excluded their `lessons`/`prenotations`/`tests`/`packs` collections from JSON, but `allowGetters = true` only skips a field on *deserialization* - the opposite of what the surrounding doc comment claimed. Every `GET /api/students*` call was actually serializing each student's full nested lesson/prenotation/test/pack history, grades included, to any authenticated caller, including GUEST. Both entities now use plain `@JsonIgnoreProperties({...})` with no `allowGetters`; the dedicated per-student endpoints remain the real source for this data elsewhere in the app. See [03_Nodejs_Frontend.md - Security note - nested entity leaks](03_Nodejs_Frontend.md#guest-role-access-control).
- **Security**: the GDPR erasure endpoints (`DELETE /api/admin/{tutors,guests}/:id/erasure`) returned the raw Java `User` response straight to the admin's browser, password hash included - the admin panel's own `Object.assign`-based state merge made this reachable on every erasure. Both now return only the fields the panel actually merges. `PUT /api/tickets/:id/manage`/`close` were also cleaned up to stop re-inserting the raw ticket's `userId`/`adminId` alongside the already-resolved requester/resolver usernames.
- **Security**: five more admin endpoints had the same raw-`User`-response bug as the erasure fix above - `PATCH /api/admin/tutors/:id/{role,status}`, `POST /api/admin/tutors`, `POST /api/admin/guests`, and `PATCH /api/admin/guests/:id` all leaked the password hash to the admin's browser (notably on account *creation*, where it's the hash of the password the admin just typed into the form). Separately, `POST`/`PUT`/`GET /api/calendar-notes*` returned the raw `CalendarNote` entity's nested `creator`/`tutors` fields - full `User` objects exposing each other tutor's username/mail/role/status to whoever created, edited, or read a note. All now whitelist/flatten their response the same way as everywhere else. See [03_Nodejs_Frontend.md - Security note - nested entity leaks](03_Nodejs_Frontend.md#guest-role-access-control).
- **Frontend**: every page loaded Tailwind CSS from the Play CDN (`cdn.tailwindcss.com`) at runtime - if that external script was ever unreachable, the whole site lost its styling. Tailwind is now built locally: a new `tailwind.config.js` (porting the same color palette that used to be set at runtime by the now-deleted `views/partials/theme-config.ejs`) compiles `css-src/tailwind.css` into `public/css/tailwind.css`, which every view links directly instead of loading the CDN script. `npm run build:css`/`watch:css` plus a `postinstall` hook keep it up to date automatically on install and in `npm run dev`/`dev:https` (via `concurrently`, alongside `nodemon`). `tailwindcss` is a regular `dependencies` entry (not dev-only) so the build still runs under a production-only install (`npm ci --production`). See [03_Nodejs_Frontend.md - Tailwind CSS (Local Build)](03_Nodejs_Frontend.md#tailwind-css-local-build).

---

## [2.4.1] - 2026-10-24

### Added
- **Student Profile**: STAFF can now delete a lesson package from its card - `DELETE /api/packs/:id`, restricted server-side to STAFF (`isStaff`), not just hidden from the UI for other roles. Deleting a pack keeps its lessons - they're unlinked (`packId` set to `null`), not deleted, via the existing `ON DELETE SET NULL` foreign key.

### Changed
- **Lessons**: editing a lesson now re-runs the same pack-assignment/splitting logic lesson creation already used. Extending a lesson's duration past its pack's remaining hours now splits it (the part that fits stays in the pack, the rest becomes a new unassigned lesson) instead of silently over-assigning it; changing the student or start time also re-evaluates which pack, if any, it should draw from.

### Fixed
- **Testing**: the Java test suite no longer needs a real Postgres connection to run - the one test that did (`BackendApiApplicationTests`) now boots against an in-memory H2 instance instead, so `mvn test` works the same on any machine regardless of whether the real database is up.
- **Notifications**: the 30-minutes-before-a-lesson reminder (and the once-daily reminder's "today" boundaries) built their search window with `toISOString()`, which is always UTC, then compared it against prenotation/note timestamps stored as naive local time - so reminders fired 1-2 hours late depending on the lesson's duration and CET/CEST. Both jobs now build their windows in the configured `TIMEZONE` instead.
- **Notifications**: some users with push enabled were never receiving notifications, with no way to tell why. A calendar note's description has no length cap and was sent verbatim as the push body, silently exceeding Web Push's hard payload-size limit for long notes; and every send failure other than an expired subscription (bad VAPID keys, rate-limiting, network errors, that same oversized-payload rejection) was a bare, untraceable log line with no user or endpoint attached. The body is now truncated to 500 characters before sending, and failures are logged with full context.
- **Calendar**: a GUEST saw a prenotation's creator's username instead of the assigned tutor's, and the "staff-assigned" styling on every single prenotation regardless of who created it - `canModify` is `false` for GUEST on every prenotation for a reason unrelated to who created it (GUEST never modifies anything), and the display logic didn't account for that.
- **Calendar**: the STAFF-only tutor filter matched a calendar note only against its creator, so a note one tutor created for another never showed up in the assigned tutor's filter - only the creator's. Notes now match the filter by creator or any assigned tutor.

---

## [2.4.0] - 2026-10-07

### Added
- **Notifications**: a push notification now goes out 30 minutes before a prenotation starts (configurable via `UPCOMING_LESSON_REMINDER_MINUTES`), to both the assigned tutor and the student's linked account - checked every minute, independent of the existing once-daily reminder job. Sent prenotation ids are tracked in memory to avoid re-notifying the same lesson on a later check.
- **Calendar**: a GENERIC tutor can no longer edit or delete a prenotation that STAFF created on their behalf - `PUT`/`DELETE /api/prenotations/:id` now check the prenotation's original creator (a field the `Prenotation` entity already tracked, just never enforced) and return `403` for anyone else with the GENERIC role. On the Calendar itself, such a prenotation now renders in a distinct darker blue with the creator's username shown underneath, and clicking it no longer opens the edit/delete modal at all.

### Fixed
- **Calendar**: editing a prenotation reassigned its `creatorId` to whoever made the edit, instead of preserving the original creator - harmless before, but would have silently broken the new creator-based authorization above after a prenotation's second edit.
- **Calendar**: `DELETE /api/prenotations/:id` was missing the `blockGuestApi` guard that `POST`/`PUT` already had, so a GUEST account could delete a prenotation by calling the endpoint directly.

---

## [2.3.8] - 2026-10-02

### Fixed
- **Reports**: the 2.3.7 fix for the students report crash wasn't the whole story - a real production student crashed `generateStudentsLessonsExcel` again with a different ExcelJS error: "The first or last character of worksheet name cannot be a single quotation mark." Excel's sheet-naming rules forbid a name starting or ending with an apostrophe, independently of the forbidden-character and uniqueness rules already handled. The inline sanitization in both `generateStudentsLessonsExcel` and `generateTutorMonthlyReport` was replaced with a shared `sanitizeSheetName()` helper (`excel.js`) that strips leading/trailing apostrophes too - including ones newly exposed by the 31-character truncation itself, which the previous version didn't account for either.

---

## [2.3.7] - 2026-10-02

### Fixed
- **Reports**: `GET /api/reports/lessons-by-student` (the "Download Students Report" button on the Staff Panel) crashed with a `500` in production for a real month's data. Root cause: `generateStudentsLessonsExcel` (`excel.js`) names each worksheet after a student's full name, but ExcelJS requires every sheet name in a workbook to be unique, and student full names have no database uniqueness constraint - two different students sharing a name (e.g. two "Mario Rossi") crashed `addWorksheet()` with "Worksheet name already exists". Sheet names are now deduplicated (the student's id is appended on collision) and sanitized against the characters Excel forbids in a sheet name (`\ / ? * [ ] :`). The same character sanitization was also applied to `generateTutorMonthlyReport`'s tutor-username sheet names as defensive hardening, even though usernames are already enforced unique so weren't at risk of the duplicate-name crash specifically.

---

## [2.3.6] - 2026-09-24

### Fixed
- **Calendar**: a long all-day note (especially one now showing "(👤 username)" for STAFF, see 2.3.5) could force its day's column wider than the week grid's other columns, misaligning the whole all-day notes row. The row's per-day cells are CSS grid items with no width constraint, so they refused to shrink below their content's size (`min-width: auto`, the grid default) - added `min-w-0 overflow-hidden` so each column respects the grid track width and the existing text truncation actually applies.

---

## [2.3.5] - 2026-09-23

### Added
- **Calendar**: STAFF now sees every tutor's calendar notes in the visible range, not just their own (assigned-to-or-created-by) - the same "see everything" visibility prenotations already had. A note that isn't the viewing STAFF's own shows the creator's username (👤 `<username>`), on both desktop and mobile, timed and all-day notes alike.
- **Calendar**: two new STAFF-only checkboxes next to the tutor filter - "Hide prenotations" and "Hide notes" - toggle each event type off independently, persisted the same way the tutor filter already is (`sessionStorage`, survives a page reload).

### Changed
- **Calendar**: the STAFF-only tutor filter dropdown now also scopes notes to the selected tutor (matched by creator), not just prenotations (matched by assigned tutor) - selecting a tutor previously still showed every tutor's notes.

---

## [2.3.4] - 2026-09-23

### Added
- **Login**: the tutor login page's password field now has a show/hide toggle (eye icon), matching the one already on the admin login page.

### Fixed
- **Staff Panel**: the on-page monthly tutor hours table (`GET /api/reports/tutor-monthly-hours`) still showed erased tutors - a separate, AJAX-fetched data source from `/staffPanel`'s own page-load tutor list, which was already fixed for this. Now excludes `anonymizedAt`-set tutors too.
- **Staff Panel**: the mobile sidebar's Calendar link pointed at a typo'd `/calendat` instead of `/calendar`.

---

## [2.3.3] - 2026-09-21

### Changed
- **Calendar performance**: `GET /calendar` used to fetch every prenotation and calendar note ever created (no date filter at all) and enrich each one with two uncached HTTP calls (student + tutor lookup) - the page got slower for STAFF the more prenotations accumulated over time, regardless of how few distinct students/tutors they actually referenced. Switched to on-demand per-week loading: the page now loads only a ±7-day window up front, using the Java backend's existing date-range endpoints (`/api/prenotations/date-range`, `/api/calendar-notes/date-range`, previously only used by the daily reminder job) instead of the unbounded ones, with a promise-memoized student/tutor lookup cache to eliminate the duplicate calls. Navigating to a week not yet loaded fetches it on demand from a new `GET /api/calendar/data` endpoint, cached client-side so an already-visited week isn't refetched. Also added HTTP keep-alive to every Java API call (`javaApiService.js`), instead of opening a fresh TCP+TLS connection per request.

### Fixed
- **Calendar**: editing or deleting a prenotation/note loaded via the on-demand fetch above silently failed - the edit-modal lookup read from `window.serverData.prenotations`/`calendarNotes` (the raw arrays), which only ever held the initial page load's data and was never updated by the new on-demand fetch. Both arrays are now kept in sync.

---

## [2.3.2] - 2026-09-16

### Fixed
- **Calendar**: the tutor filter button and its dropdown list used a hardcoded white text color, making tutor names unreadable in light theme. Both now use the theme-aware `text-foreground` token (black in light theme, white in dark theme) already used everywhere else in the app.

### Changed
- **Branding**: replaced the app icon SVG (`Nodejs/public/icons/icon.svg`) with a redrawn version.

---

## [2.3.1] - 2026-09-14

### Fixed
- **Erased accounts still selectable**: an erased (`anonymizedAt`-set) tutor or student kept showing up in every page's own "pick one" list, even though the admin-panel routes were already guarded against mutating one. `/home`, `/lessons`, and `/calendar` now exclude erased students from their Add Lesson/Prenotation/Note student dropdowns; `/calendar` and `/staffPanel` exclude erased tutors from their tutor filter/assign-to dropdowns and tutor list; `/reports` excludes erased students from its Add Evaluation dropdown; `/staffPanel` excludes erased students from its own student list too. Historical records that already reference an erased account (past lessons, prenotations, evaluations) are unaffected - only the selection lists are filtered. See [03_Nodejs_Frontend.md - GDPR Right to Erasure](03_Nodejs_Frontend.md#gdpr-right-to-erasure-admin-panel).

---

## [2.3.0] - 2026-09-14

### Added
- **GDPR-style account erasure**: `DELETE /api/{users,students,admins}/{id}` no longer hard-deletes the row - it anonymizes it in place (scrubs identifying fields, stamps a new `anonymized_at` column) and leaves everything else, including every `ON DELETE CASCADE` chain hanging off these tables, untouched. Prevents a GUEST erasure from cascading away their linked student's prenotations/lessons/tests/packs, which a hard delete would have done. Idempotent (`200` first time, `409` if already erased, `404` if the id doesn't exist). Contributed via a community PR.
- **Admin Panel: GDPR erasure UI**: the Java-side erasure above is now reachable from the admin panel - an "Erase" button on every tutor/guest/student card (`DELETE /api/admin/{tutors,guests,students}/:id/erasure`), gated by a type-the-username/name-to-confirm modal, with an **ERASED** badge and disabled controls once erased. Role-mismatch guards keep the tutor/guest erasure buttons from being used on the wrong kind of account. Also contributed via the same community PR; see [03_Nodejs_Frontend.md - GDPR Right to Erasure](03_Nodejs_Frontend.md#gdpr-right-to-erasure-admin-panel).
- **Node.js test suite**: the Node BFF had zero automated tests until now (no CI, no pre-commit hooks, `npm test` was a stub). Added a Jest/Supertest suite - 162 tests across 14 files - covering every route in `src/index.js` (58 total), with the Java backend mocked at the HTTP layer via `nock` since several routes call `https.request` directly rather than going through `javaApiService`. See [08_Testing_Guide.md - Node.js Frontend Testing](08_Testing_Guide.md#nodejs-frontend-testing).

### Fixed
- **Admin Panel erasure**: the `anonymizedAt` guard added on the tutor role/status PATCH routes above didn't cover three other routes that could still mutate an already-erased account: `PATCH /api/admin/guests/:id` could fully repopulate an erased guest's username/mail/password, `PATCH /api/admin/students/:id/class` could still change an erased student's class, and `PATCH /api/admin/students/:id/guest` could still link/unlink either side of an erased student or guest. All three now return `409`, matching the existing guard pattern.
- **Calendar**: on mobile, the toolbar's tutor-filter + color-legend row didn't wrap - the combined width of the tutor filter and all three legend items (including the longer Italian label "Assegnata da qualcun altro") exceeded the viewport, making the entire page horizontally scrollable. Both the outer row and the legend's own inner row now wrap onto additional lines on narrow screens instead.

---

## [2.2.0] - 2026-09-04

### Added
- **Web Push Notifications**: a daily reminder job (the app's first scheduled/recurring task) now sends a push at a configurable local time (`REMINDER_TIME`, default `07:00`, evaluated in a configurable `TIMEZONE`, default `Europe/Rome` - both in `.env`) for every prenotation and calendar note starting that same day. Prenotations remind the assigned tutor and the student's linked GUEST (if any); notes remind every assigned tutor, with no exclusions this time since it's a same-day reminder for everyone concerned rather than a "someone else did this" notice.

### Changed
- **Web Push Notifications**: prenotation/note push titles now name who made the change - "New Prenotation Assigned by \<username\>" (body: "For: \<student\>" / "At: \<DD/MM/YYYY HH:MM\>") and "New Note Assigned by \<username\>" - instead of the previous generic "New lesson booked"/"New task assigned". The tutor and the student's linked GUEST now get an identical prenotation payload (previously worded differently) from a single student lookup instead of two.

### Fixed
- **Deployment**: `Nodejs/package-lock.json` was gitignored, so it never traveled with `git pull` - each environment kept its own local copy, which silently drifted out of sync with `package.json` whenever a new dependency was added (as happened with `web-push`), causing `npm ci` to fail on the next deploy. Now tracked in git so every environment gets an already-synced lock file.

---

## [2.1.0] - 2026-09-03

### Added
- **Calendar**: STAFF's view now colors each tutor's prenotations differently, so it's clear at a glance whose slot is whose. A 48-color palette (12 well-separated hues x 4 lightness/saturation tiers, generated by `Nodejs/scripts/gen-tutor-palette.js`) is assigned deterministically per tutor ID; the logged-in tutor's own prenotations always stay the existing blue. Event text stays readable regardless of the assigned color (black in light theme, a softer off-white in dark theme) since only the background/border pick up the tutor's color.
- **Calendar**: notes are now colored by who created them - orange (unchanged) if the viewing tutor is the creator, red if it was created by someone else and just assigned to them. Text/background were tuned per-theme for contrast against the (now more opaque) tinted background.
- **Calendar**: the tutor filter is now a custom dropdown instead of a native `<select>`, so each tutor's row can show a small square in their prenotation color next to their name (a native `<option>` can't mix a colored icon with separately-colored text). The color legend gained a third, red swatch for "Assigned by someone else"; the existing blue and orange swatches were relabeled "Your Prenotation" and "Your Note".
- **Login**: new public `/privacy` and `/cookies` pages, linked from the login footer. `/privacy` explains that privacy consent is collected in person by the tutoring center at enrollment (this platform isn't the data controller) and points to the center's website or a direct request to review it; `/cookies` documents the single session cookie the app sets (`tutorly.sid`) and states there are no third-party, advertising, or tracking cookies. The footer's dead "Terms" and "Help" links were removed (no page to point them to); "Privacy" now links to the real page instead of `href="#"`.
- **Web Push Notifications**: standard Web Push (VAPID, not Firebase). A GUEST is notified when a lesson is booked for their linked student; a tutor (STAFF/GENERIC) is notified when a prenotation or calendar note is assigned to them. Subscriptions are stored per-browser/device in a new Postgres `push_subscription` table via the Java backend; sending is fire-and-forget from the Node server and never delays or breaks the triggering request. Available from Dashboard, Calendar, My Lessons, Reports, Staff Panel, and the Student Profile page.
- **Settings Menu**: the theme toggle, push-notification toggle, and logout - previously three separate items in the header/mobile menu - are now consolidated behind a single gear icon, opening a dropdown on desktop and an inline accordion on mobile. Rolled out to the same six pages as Web Push Notifications above.
- **Staff Panel**: a new on-page, live table shows every STAFF/GENERIC tutor's monthly hours (GUEST excluded, since GUEST accounts never teach), broken down by class type (M/S/U) with the same overlap-aware computation as the My Lessons statistics card - concomitant lessons are counted once, and time overlapping between two class types is credited only to the higher-priority one. Previously this data was only available as an Excel download. Includes month navigation, a tutor-name search box (client-side, no refetch), and a show/hide toggle collapsed by default.

### Fixed
- **Calendar**: a STAFF tutor who created a note for another tutor, without also assigning it to themselves, never saw that note on their own calendar - notes were fetched only by assignment (`GET /api/calendar-notes/tutor/:id`), not by authorship. Now also fetched by creator (`GET /api/calendar-notes/creator/:id`, an existing Java endpoint the Node route never called) and merged with the assigned list.
- **Calendar / Student Profile**: `GUEST` accounts could be selected as a tutor when creating/reassigning a lesson or prenotation, or as a note assignee - the "tutors" list fed to those UIs came straight from `GET /api/users` with no role filter. Filtered `role !== 'GUEST'` server-side in both `/calendar` and `/student/:id`, same as the existing `GET /api/admin/tutors` filter.
- **Calendar**: the "Add Prenotation"/"Add Note" buttons (desktop, mobile quick actions, and the slot-choice modal), plus the legend swatches sharing the same locale keys, read "Your Prenotation"/"Your Note" - shortened to "Prenotation"/"Note" ("Prenotazione"/"Nota" in Italian).

---

## [2.0.5] - 2026-09-01

### Fixed
- **Staff Panel**: the header's Tutorly logo linked to a static `home.html` file (a leftover from before the page was wired up to real routes) instead of `/home`, matching every other page's logo link.

### Removed
- **Login**: the dead "Become a Tutor" nav link, which pointed to `href="#"` with no actual signup flow behind it.

---

## [2.0.4] - 2026-08-20

### Added
- The "Add Lesson" modal (Dashboard, My Lessons) and the "Add Lesson"/"Add Note" modals opened from Calendar's header buttons (as opposed to clicking/dragging a grid slot, which keeps prefilling the clicked time) now default their date/time fields to today and the current time rounded down to the previous quarter-hour (e.g. `10:56` → `10:45`), matching the `step="900"` 15-minute increment every time input in the app already enforced. Previously these fields were either left blank or kept whatever value was last in them from an earlier session.

---

## [2.0.3] - 2026-08-13

### Fixed
- **Calendar**: the STAFF-only tutor filter reset back to "All tutors" on every page reload, including the redirects that follow adding or editing a note/prenotation - meaning it had to be re-selected after every single change. Now persisted via `sessionStorage`, with a fallback to "all" if the previously selected tutor no longer exists.
- **Navigation**: the Dashboard and Evaluations pages didn't highlight their own nav link when active (stayed styled like an unvisited link) - Calendar and My Lessons already did. Fixed to use the same active style everywhere.
- **Navigation**: the Staff Panel page showed just "Staff" for its own active nav link instead of "Staff Panel" / "Pannello Staff" - it was using a separate, never-translated `staffPanel.navLabel` key instead of the existing, correctly-translated `common.staffPanel` key already used everywhere else. Removed the now-unused key from both locale files.
- **Admin Panel**: creating a new tutor or `GUEST` account never recorded an `admin_creates_user` row - the join table (and its entity/repository) existed but nothing in the codebase ever wrote to it. `POST /api/users` now accepts an optional `adminId`; if present, an `AdminCreatesUser` audit record is created. The Node.js Admin Panel now sends the logged-in admin's session ID on both tutor and GUEST creation. See [01_Java_Backend_API.md - Users](01_Java_Backend_API.md#users).

### Added
- **Login**: hovering "Forgot password?" now shows a tooltip pointing users to contact an administrator, since the link never had a real reset flow behind it (`href="#"`). The link no longer navigates anywhere on click.

---

## [2.0.2] - 2026-08-07

### Fixed
- Creating a new student failed with a generic `500 Internal Server Error` from every entry point (the "Add Student" form and the Java API directly). Root cause: `User.createdCalendarNotes` and `User.calendarNotes` carried an unpaired Jackson `@JsonManagedReference` - `CalendarNote` never had the matching `@JsonBackReference` (it already prevents circular serialization its own way, via `@JsonIgnoreProperties`), so Jackson refused to build a deserializer for the `User` type. This only started failing once `Student` gained a `user` field for the GUEST-account link (2.0.0), since `POST /api/students` now has to resolve a `User` deserializer as part of `Student`'s. Fixed by removing the two orphaned annotations from `User.java` - no behavioral change on serialization, `GET /api/students` and friends were unaffected.

---

## [2.0.1] - 2026-08-07

### Fixed
- **Student Profile**: the "New Package" modal defaulted its start time to the exact current time (e.g. `10:56`) instead of following the app's 15-minute slot convention used everywhere else. Now rounds down to the previous quarter-hour (`10:56` → `10:45`) via a new `roundDownToQuarterHour()` helper. Only applies to the "now" fallback - opening the modal from an unassigned lesson still pre-fills that lesson's real start time unchanged.

---

## [2.0.0] - 2026-08-07

### Added

**Internationalization (i18n)**
- Automatic English/Italian translation for the Dashboard, Calendar, Lessons, Staff Panel, Login, Evaluations, and Student Profile pages, detected from the browser's `Accept-Language` header (no manual switcher). Admin, Admin Login, and the 404 page remain untranslated.
- `server_utilities/i18n.js`: language detection, dot-notation translation lookup with `{placeholder}` substitution, and an Express middleware exposing `t()`, `lang`, and `translations` to every EJS view via `res.locals`.
- `public/js/i18n.js`: client-side mirror of the same `t()` helper for dynamically-rendered content and alerts in `calendarScript.js`, `homeScript.js`, `lessonsScript.js`, `staffPanel.js`, `reports.js`, and `student.js`.
- `locales/en.json` / `locales/it.json` dictionaries covering navigation, shared modals, validation/error messages, and page-specific strings, including a `student` namespace that reuses `common`/`lessons`/`reports`/`calendar`/`staffPanel` keys wherever the text already matched.

**Calendar**
- Weekly repeat option for prenotations: create the same prenotation across a date range, same day-of-week and time each week, in one submission.
- Continuous multi-day notes: a single note can span a start date/time to an end date/time across multiple days instead of one record per day.
- "All day" flag for notes: skips manual time entry and takes each selected day in full; all-day notes render in a dedicated row above the hourly grid instead of stretched across it.

**Evaluations (Reports)**
- New `/reports` page tracking student test marks, wired end-to-end to the Java backend's existing `Test` entity (previously unused - no route rendered it and nothing persisted).
- Add/delete evaluations (`POST`/`DELETE /api/tests`) with a real student dropdown, a subject dropdown, a 0-10 mark with half-point steps, a date, and an optional description.
- Per-student statistics: running average and an inline SVG progress chart (marks over time plus running-average line), filterable by date range and a student-name search bar.
- "Reports" navigation link added to Dashboard, Calendar, Lessons, and Staff Panel; logout button added to the page header (desktop + mobile), matching every other page.
- `Test.subject` field (free text) plus `Nodejs/config/subjects.json`, a fixed, non-translated reference list of subject names used only to populate the "Add Evaluation" subject dropdown; the subject field is required in the "Add Evaluation" form.
- Statistics cards are now grouped by student **and** subject (previously just by student), each with its own average and chart, and a subject badge on the card header.
- Student search/autocomplete added to the "Add Evaluation" form (same UX as the Lessons/Calendar/Home student pickers).
- Full i18n coverage (English/Italian) for the Evaluations page and its "Reports" nav link everywhere it appears.

**Student Profile Page** (STAFF, and GUEST for their own assigned student - see GUEST Role Enforcement below)
- New `/student/:id` page: a per-student deep dive combining evaluations, hours, prenotations, and lesson packages across **every** tutor who has worked with that student (not just the viewing user) - see [03_Nodejs_Frontend.md - Student Profile Page](03_Nodejs_Frontend.md#student-profile-page).
- Marks chart grouped by **subject + tutor** pair, one colored line per group (10-color palette), with a card-grid legend showing each group's average; click a legend card to toggle that line on/off in the chart.
- Chart x-axis date labels thin out dynamically so they never overlap regardless of how many evaluations are plotted.
- From/To date filter (same UX/default range as Evaluations) drives the marks chart, the "All Tests" list, the "Hours per Month" breakdown, and both the "Avg mark" and "Tests" profile stats together; the third stat, "Month's Hours", always reflects the real current calendar month regardless of the filter.
- "Hours per Month" shown as exact hours/minutes (not decimal), capped to the 6 most recent months with lessons.
- Prenotations list (scrollable past ~5 entries) across every tutor, soonest-first; overdue ones shown in red and labeled "Expired" instead of "Pending".
- STAFF can click a prenotation to edit its date/time/tutor or delete it, reusing the same `PUT`/`DELETE /api/prenotations/:id` endpoints and edit-modal pattern as the Calendar page. GUEST accounts see the same cards but they aren't clickable.
- Logout button, real session-driven navigation (previously a static mockup with no route, no auth, and hardcoded sample data).

**Accounts, GUEST Role & Lesson Packages**
- `Tutor` entity/table renamed to `User`/`app_user` (`user` is a reserved SQL keyword in PostgreSQL) to make room for a `GUEST` role - an account type intended for a parent/guardian who should only see their linked student's data. The view-restriction is now fully implemented - see **GUEST Role Enforcement** below. See [06_Database_Migrations.md](06_Database_Migrations.md#manual-sql--code-migration-tutor--app_user-pack-table-guest-role).
- New `Student.id_user` (nullable FK to `app_user`): the `GUEST` account, if any, linked to a student.
- New `Pack` entity/table (id, hours, closure date, student) representing a prepaid block of tutoring hours; `Lesson.id_pack` (nullable) optionally links a lesson to the package it was drawn from.
- Java REST base path `/api/tutors` renamed to `/api/users` (`UserController`, formerly `TutorController`); every other controller's `/tutor/{tutorId}`-style sub-paths were deliberately left unchanged, since those describe the tutor *role* in that relationship, not the account type.

**GUEST Role Enforcement**
- `blockGuest`/`blockGuestApi` middleware (`server_utilities/authMiddleware.js`): `blockGuest` redirects `GUEST` sessions away from page routes (`/lessons`, `/staffPanel`, write-intent pages); `blockGuestApi` responds `403 JSON` on write API routes (`POST`/`PUT /api/lessons`, `/api/prenotations`, `/api/calendar-notes`, `/api/packs`, `PUT /api/packs/:id/close`). See [05_Service_Modules.md - authMiddleware.js](05_Service_Modules.md#authmiddlewarejs).
- Home and Calendar now data-scope to a `GUEST`'s assigned student(s) instead of a tutor's own lessons, via the new `fetchStudentsByGuest(guestId)` (`Nodejs/server_utilities/javaApiService.js`, calling `GET /api/students/guest/{userId}`).
- Home gained a `GUEST`-only "My Students" card grid (same card markup as Staff Panel's student list) linking to each assigned student's `/student/:id` page.
- `/student/:id` is now reachable by `GUEST` accounts, restricted to their own assigned student(s); Dashboard/Calendar lesson and prenotation rows, and the Student Profile page's prenotation/pack cards, are rendered without click handlers or pointer cursor for `GUEST` (not just gated in the handler, so nothing appears clickable that isn't).
- Nav links to `/lessons`, `/reports`, and `/staffPanel`, and every "Add Lesson/Note/Prenotation/Package" button, are hidden for `GUEST` in the relevant views; this is a UI courtesy only, the middleware above is the real enforcement boundary.

**Admin Panel - Guest Account Management**
- New "Guest Accounts" section in `/admin`, kept separate from the Tutors list: search, create-account form, and an edit modal (username/email, optional password change - blank leaves it unchanged, assigned-student list with per-student Unassign, and an "Assign a Student" dropdown with client-side search over the unassigned-student pool).
- New Java endpoints backing it: `GET /api/students/unassigned`, `GET /api/students/guest/{userId}`, `PATCH /api/students/{id}/guest`, and `PATCH /api/users/{id}/profile` (partial update - only touches `username`/`mail`/`password` fields that are actually present, unlike the existing `PUT /api/users/{id}`). See [01_Java_Backend_API.md - Users](01_Java_Backend_API.md#users) and [01_Java_Backend_API.md - Students](01_Java_Backend_API.md#students).
- New Node.js admin routes proxying the above: `GET/POST /api/admin/guests`, `PATCH /api/admin/guests/:id`, `GET /api/admin/guests/:id/students`, `GET /api/admin/students/unassigned`, `PATCH /api/admin/students/:id/guest`; `GET /api/admin/tutors` now excludes `GUEST` accounts.

**Bug fix: Student Profile hours scoped to one tutor**
- `/student/:id` previously fetched lessons via `fetchLessonsByTutorAndStudent(tutorId, studentId)`, so a STAFF (or now GUEST) viewer only ever saw hours/lessons involving *their own* account, not the student's full history. Now fetches `GET /api/lessons/student/:id` for every viewer, showing all lessons across all tutors; `fetchLessonsByTutorAndStudent` was removed as fully unused.

**i18n and Theme coverage extended to Student Profile and Evaluations**
- Student Profile (`student.ejs`/`student.js`) now has full English/Italian translation (new `student` locale namespace, ~36 keys, reusing `common`/`lessons`/`reports`/`calendar`/`staffPanel` keys wherever the text already matched) and the shared light/dark theme toggle - both pages previously carried their own hardcoded-dark inline Tailwind config, so the theme toggle silently did nothing on either.
- Fixed a bug the theme rollout exposed: the hand-built SVG mark charts on both pages hardcoded dark-only colors for the grid, axis labels, and dot strokes, which would have been broken/invisible in light mode. Both now read the active theme's CSS custom properties via a small `themeColor(varName)` helper, and `.scrollbar-thin` on both pages was switched from hardcoded dark colors to the same `rgb(var(--color-card))`/`rgb(var(--color-border))` pattern already used on the Calendar page.

**Lesson Packages - full feature** (STAFF manage, GUEST read-only)
- Full `Pack` REST API (`PackController`/`PackService`, previously entity + repository only): `GET/POST/PUT /api/packs`, `GET /api/packs/student/{studentId}`, `PUT /api/packs/{id}/close`, `DELETE /api/packs/{id}`. See [01_Java_Backend_API.md - Packs](01_Java_Backend_API.md#packs).
- `Pack` gained `createdAt` (audit-only) and `startTime` (required, user-editable) timestamp columns.
- New lessons are automatically drawn from the student's active pack when one is eligible (not closed, lesson starts after the pack's start time, hours still available); if a lesson only partially fits in the pack's remaining hours, it's **split into two lessons** - the portion that fits stays in the pack, the remainder is saved as a separate unassigned lesson.
- Creating a new pack retroactively absorbs the student's existing unassigned lessons starting at or after the pack's start time (same eligibility/splitting logic, processed chronologically until the pack's hours run out).
- `GET /api/packs/student/{studentId}` now reports each pack's `usedHours`, and for packs that are full and still open, `unassignedHours` and the earliest unassigned lesson's `firstUnassignedLessonStart`.
- Student Profile page: a "Packs" card below "Hours per Month" lists active packs with a progress bar; a full pack's card turns red with a "Close Package" button (`PUT /api/packs/:id/close`); if there are hours outside any pack, a "+ New Package" button opens the create-pack form pre-filled with the first unassigned lesson's date/time. The New Package form defaults Hours to 10 and Start Date/Time to now.
- `lesson.id_pack`'s FK changed from `ON DELETE CASCADE` to `ON DELETE SET NULL` - deleting a pack no longer deletes its lessons, only clears their `id_pack`. See [06_Database_Migrations.md](06_Database_Migrations.md#manual-sql-pack-timestamps-and-lessonid_pack-on-delete-set-null).

### Fixed
- `TestRepository.findByTutorId`/`findByStudentId` threw a 500 error (`UnknownPathException`) instead of returning results, because Spring Data JPA couldn't disambiguate the property path once `Test` gained `tutorId`/`studentId` JSON helper getters. Renamed to `findByTutor_Id`/`findByStudent_Id` (explicit underscore), matching the convention `LessonRepository` already used.
- `javaApiService.js`'s `fetchStudentData()` let a Java 404 reject the promise instead of resolving `null` like every other single-item fetch helper - this silently broke the Student Profile page's own "student not found" 404 handling, since the rejection was caught by the route's generic error handler (redirect to `/home`) before the explicit `if (!student)` check ever ran.

### Changed
- `Test.mark` changed from `Integer` to `Double` (DB column migrated to `double precision`) to support half-point grades, matching the 0-10 scale the Evaluations UI expects. See [06_Database_Migrations.md](06_Database_Migrations.md) for the manual SQL migration.
- `Test.mark`'s check constraint tightened from `0-30` (stale, unrelated to the app) to `0-10`, matching the scale the Evaluations UI has always enforced.
- `Database/init.sql` updated: `test` table gains a `subject` column, and its seed data now uses 0-10-scale marks with real subject names (previously an unrelated 0-30 scale with no subject); also updated for the `tutor` → `app_user` rename, the new `pack` table (`created_at`/`start_time` columns included), and `lesson.id_pack`'s `ON DELETE SET NULL` FK (see above).

### Removed
- `Database/POSTGRE_DB_CONFIG.TXT`: redundant near-duplicate of `Database/init.sql`'s schema (with plain-text passwords and no longer up to date).

---

## [1.3.0] - 2026-07-27

### Added
- Automatic English/Italian translation (i18n) for the Dashboard, Calendar, Lessons, Staff Panel, and Login pages.
- Weekly-repeat option for prenotations.
- "All day" flag and continuous multi-day calendar notes.

---

## [1.2.2] - 2026-07-21

### Added
- Light/dark theme toggle across all views.

### Fixed
- The Calendar now keeps the currently-viewed day/week after editing or deleting an event, instead of resetting to the default view.

---

## [1.2.1] - 2026-07-13

### Fixed
- A mobile drag-select/scroll conflict on the Calendar.
- A stale service-worker cache that could keep serving outdated assets.

---

## [1.2.0] - 2026-07-13

### Added
- Calendar: drag-to-select multi-hour time slots, click-to-add slots, and mobile quick actions.
- Mini-calendar days now link directly to the Calendar page for that date.

---

## [1.1.0] - 2026-07-09

### Added
- Lesson editing from the Dashboard and My Lessons pages.
- STAFF-only tutor filter in the Calendar.
- Automatic lesson creation from a prenotation.

---

## [1.0.4] - 2026-07-08

### Fixed
- Deduplicated overlapping hours in the monthly stats calculation.

### Added
- Mini-calendar event dots.
- Lesson IDs shown on history cards.

---

## [1.0.3] - 2026-07-07

### Added
- 30-day persisted tutor sessions.
- Scrollable dashboard modal on small screens.
- Newest-first lesson history.

### Changed
- The Calendar now defaults to an 8:00 start instead of midnight.

---

## [1.0.2] - 2026-07-06

### Added
- "Remember me for 30 days" login option.

### Fixed
- A calendar wording issue ("Add Prenotation").

---

## [1.0.1] - 2026-07-02

### Changed
- Centralized Java backend configuration.

### Fixed
- Lesson stats now include booked/in-progress lessons, not just completed ones.

---

## [1.0.0] - 2026-04-29

### Added

**Backend Architecture (Spring Boot & PostgreSQL)**
- Complete RESTful API architecture (Controller, Service, Repository, Entity layers).
- Centralized Exception Handling (`@RestControllerAdvice`) for standardized JSON error responses.
- Relational database schema with 8 entities (Users, Admins, Tutors, Students, Lessons, Prenotations, CalendarNotes, Tests).
- Database auto-generation and schema mapping (`ddl-auto=update`).
- Advanced Cloud-Ready Observability system using AspectJ (AOP) for automatic Controller/Service logging without boilerplate.
- MDC (Mapped Diagnostic Context) distributed tracking via injected `traceId` for each HTTP request.
- Logback configurable Profiles (Dev/Prod) with ANSI-colored, fixed-column, tabular CLI logs.
- API Key Authentication via HTTP Interceptors for secure endpoint access.
- Complete HTTPS/SSL Support activated natively via Self-Signed Certificates (`keystore.p12`).
- Desktop Launcher Application (Java Swing) for quick database configuration and server booting with real-time log tailing.

**Frontend Web Application (Node.js, Express, EJS)**
- Fully responsive Web interface using EJS server-side rendering.
- Role-Based Access Control (RBAC) with dual authentication systems: Admin Panel and Tutor Staff Panel.
- Progressive Web App (PWA) setup with Service Workers and custom manifest definitions for caching.
- Secure Session Management with configurable durations.
- Password Security Migration to bcrypt hashing.
- Excel Report Generation logic for lessons, monthly statistics, and student reports.
- Advanced CLI Logger (`logger.js`, `adminLogger.js`) featuring colored outputs and login attempt tracking (`admin_login_attempts.txt`).
- Custom API Aggregation module (`javaApiService.js`) to seamlessly map frontend requests to the Java backend.
- Local HTTPS Support setup for dual-layer secure development.

**Documentation**
- Comprehensive standardized documentation structure covering architecture, Database schema, PWA setup, and HTTPS config.
- Centralized Glossary, Testing Guide, Deployment Guide, and Contribution Guidelines.

### Security
- All passwords cryptographically hashed using `bcrypt`.
- API Key validation for all sensitive backend requests.
- Secure session management and validation.
- CORS configuration for API security restriction.

---

## Component Versions

### Current Stack (v1.0.0)

| Component | Version | Technology |
|-----------|---------|------------|
| Java Backend API | 1.0.0 | Spring Boot 3.4.1, Java 21 |
| Node.js Frontend | 1.0.0 | Express.js 4.18.2, Node.js 18+ |
| GUI Launcher | 1.0.0 | Java Swing, Java 21 |
| Database | 1.0.0 | PostgreSQL 12+ |

### Core Dependencies

**Java Backend:**
- Spring Boot 3.4.1
- Spring Data JPA
- Hibernate 6.x
- PostgreSQL Driver 42.7.1
- AspectJ (Weaver & Runtime) 1.9.21
- Maven 3.8+

**Node.js Frontend:**
- Express.js 4.18.2
- EJS 3.1.9
- bcrypt 5.1.1
- express-session 1.18.2
- ExcelJS 4.4.0
- Node.js 18.x+

## Migration Guides

### Migrating to v1.2.0

**IMPORTANT**: This version changes password storage from plain text to bcrypt hashes.

1. Backup your database before upgrading
2. Update Java backend to v1.2.0
3. Update Node.js frontend to v1.2.0
4. Run the password migration script:
   ```bash
   cd Nodejs
   node migrations/hashExistingPasswords.js
   ```
5. Verify all users can log in
6. Delete backup if everything works

### Migrating to v1.0.0 from Beta

1. Update database schema (Hibernate will auto-update)
2. Install new dependencies:
   ```bash
   cd Java/backend-api && mvn clean install
   cd Nodejs && npm install
   ```
3. Update configuration files with new settings
4. Restart all services

---

## Breaking Changes

### v1.2.0
- **Password Authentication**: Plain text passwords no longer supported. Must run migration script.
- **API Security**: All API requests now require `X-API-Key` header.
- **HTTPS**: Backend now requires HTTPS. Update client configurations.

### v1.0.0
- **Database Schema**: Significant schema changes from beta. Not backward compatible.
- **API Endpoints**: Several endpoints renamed for consistency.
- **Authentication**: New session-based authentication system.

---

## Known Issues

### Current Issues (v2.2.0)
- [ ] No automated tests for frontend routes
- [ ] Self-signed certificates show browser warnings (expected in development)
- [ ] Large Excel exports may timeout (optimization planned)

### Resolved Issues
- [x] ~~Session timeout causing unexpected logouts~~ (Fixed in v1.1.0)
- [x] ~~Foreign key constraint errors on cascade delete~~ (Fixed in v1.0.0)
- [x] ~~Plain text password storage~~ (Fixed in v1.2.0)

---

## Contributing

See [10_Contributing_Guide.md](10_Contributing_Guide.md) for guidelines on contributing to this project.

All notable changes should be documented in this file when creating pull requests.

---

## Links

- **Documentation**: [README.md](README.md)
- **Repository**: https://github.com/skenny-dev/Tutorly (placeholder)
- **Issues**: GitHub Issues
- **License**: [LICENSE.txt](LICENSE.txt)

---

**Maintained by**: Tutorly Development Team (Skenny)  
**Email**: skenny.dev@gmail.com  
**Last Updated**: November 20, 2026
