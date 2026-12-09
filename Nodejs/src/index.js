/**
 * Tutorly - Main Server Application
 * 
 * Express.js server for managing tutoring sessions, lessons, and student data.
 * Communicates with a Java Backend API for data persistence.
 * Features:
 * - Dual authentication (tutors and admins)
 * - Session management with bcrypt password hashing
 * - Role-based access control (STAFF, GENERIC, ADMIN)
 * - Comprehensive logging system with color-coded output
 * - Excel report generation
 * - RESTful API endpoints
 */

//------------------------------------------------------------------------------------------------------
// DEPENDENCIES
const express = require('express');
const session = require('express-session');
const path = require('path');
const bcrypt = require('bcrypt');
const https = require('https');
const http = require('http');
const fs = require('fs');

// Excel generation utilities
const { generateLessonsExcel, generateStudentsLessonsExcel, generateTutorMonthlyReport } = require('../server_utilities/excel');

// Admin logging utilities
const { logAdminLoginAttempt } = require('../server_utilities/adminLogger');

// Authentication services
const { authenticateTutor, authenticateAdmin } = require('../server_utilities/authService');
const { isAuthenticated, isAdmin, isStaff, blockGuest, blockGuestApi } = require('../server_utilities/authMiddleware');
const { hashPassword, logAuthAttempt } = require('../server_utilities/passwordService');

// Logging utilities
const { logError, logSuccess, logWarning, logInfo, requestLogger } = require('../server_utilities/logger');
const FileSessionStore = require('../server_utilities/fileSessionStore');
const { i18nMiddleware } = require('../server_utilities/i18n');
// Java API communication services
const { 
    fetchFromJavaAPI,
    fetchTutorData,
    fetchAdminData,
    fetchCalendarNotesByTutor,
    fetchCalendarNotesByDateRange,
    fetchLessonsByTutor,
    fetchAllLessons,
    fetchAllPrenotations,
    fetchPrenotationById,
    fetchPrenotationsByTutor,
    fetchPrenotationsByStudent,
    fetchStudentData,
    fetchAllStudents,
    fetchTestsByTutor,
    fetchTestsByStudent,
    fetchAllTests,
    fetchPacksByStudent,
    fetchStudentsByGuest,
    upsertPushSubscription,
    deletePushSubscriptionByEndpoint,
    fetchAllAvailability,
    fetchAllExceptionDays,
    fetchAllTickets,
    fetchAllDashboardNotes,
    fetchDashboardNotesByUser
} = require('../server_utilities/javaApiService');

// Shared range-bounded fetch/enrich logic for the Calendar page - see
// server_utilities/calendarDataService.js
const { getCalendarDataForRange } = require('../server_utilities/calendarDataService');

// Pure data-shaping logic for the Availability page - see
// server_utilities/availabilityDataService.js
const { buildTutorAvailability, getPendingExceptions } = require('../server_utilities/availabilityDataService');

// Web Push notification sender (VAPID, not Firebase) - see server_utilities/pushService.js
const { sendPushToUser, stripMarkdown } = require('../server_utilities/pushService');

// Daily reminder job (prenotations/notes starting today) - self-initializes on require,
// see server_utilities/reminderScheduler.js
require('../server_utilities/reminderScheduler');

// Daily midnight cleanup of expired dashboard notes' see_dashboard_note rows -
// self-initializes on require, see server_utilities/dashboardNoteScheduler.js
require('../server_utilities/dashboardNoteScheduler');

// Renders config/privacy-notice.md (gitignored, center-specific) for the /privacy
// page - see server_utilities/privacyNotice.js
const { ensurePrivacyNoticeFile, getPrivacyNoticeHtml } = require('../server_utilities/privacyNotice');
ensurePrivacyNoticeFile();

/**
 * Format a local "YYYY-MM-DDTHH:MM:SS" datetime string as "DD/MM/YYYY HH:MM"
 * for push notification bodies. String-sliced rather than parsed into a Date
 * object, since these datetime strings are already local wall-clock values
 * (see POST /api/prenotations) - going through Date would risk a timezone
 * shift depending on the server's own timezone.
 * @param {string} dateTimeStr
 * @returns {string}
 */
function formatNotificationDateTime(dateTimeStr) {
    const [datePart, timePart] = dateTimeStr.split('T');
    const [year, month, day] = datePart.split('-');
    const [hour, minute] = timePart.split(':');
    return `${day}/${month}/${year} ${hour}:${minute}`;
}

// Fixed reference list of subjects for the Evaluations ("Add Evaluation") form
const subjectsList = require('../config/subjects.json');

// Configuration constants
const { 
    JAVA_API_URL, 
    JAVA_API_KEY, 
    JAVA_API_HOST,
    JAVA_API_PORT,
    PORT,
    HTTPS_PORT,
    USE_HTTPS,
    SSL_KEY_PATH,
    SSL_CERT_PATH,
    TUTOR_SESSION_SECRET, 
    ADMIN_SESSION_SECRET,
    TUTOR_SESSION_DURATION,
    ADMIN_SESSION_DURATION,
    POWERED_BY_TEXT,
    VAPID_PUBLIC_KEY
} = require('../server_utilities/config');

function createJavaApiRequestOptions(pathname, method = 'GET', body = null) {
    const headers = {
        'X-API-Key': JAVA_API_KEY
    };

    if (body) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = Buffer.byteLength(body);
    }

    return {
        hostname: JAVA_API_HOST,
        port: JAVA_API_PORT,
        path: pathname,
        method,
        headers,
        rejectUnauthorized: false
    };
}

//------------------------------------------------------------------------------------------------------
// EXPRESS APP INITIALIZATION
const app = express();

// Tagline shown next to the Tutorly logo on every page (see config.js);
// app.locals is merged into every EJS render automatically
app.locals.poweredByText = POWERED_BY_TEXT;

// Trust the first hop reverse proxy (e.g. nginx terminating HTTPS in front of
// this Node process on a VPS deploy). Without this, Express ignores the
// X-Forwarded-Proto header, so req.secure (and therefore the session
// cookie's `secure: 'auto'` below) would always read as plain HTTP even when
// the public-facing connection is actually HTTPS.
app.set('trust proxy', 1);

//------------------------------------------------------------------------------------------------------
// MIDDLEWARE CONFIGURATION 
// Parse JSON request bodies
app.use(express.json());
// Parse URL-encoded request bodies
app.use(express.urlencoded({ extended: true }));
// Serve static files (CSS, JS, images)
app.use(express.static(path.join(__dirname, '../public')));
// Detect the tutor's device language (Accept-Language header) and expose a
// t() translation helper to every EJS template via res.locals
app.use(i18nMiddleware);

//------------------------------------------------------------------------------------------------------
// SESSION MANAGEMENT
// Unified session configuration for both tutors and admins
// Uses the same session store to allow proper username tracking in logs
const sessionStore = new FileSessionStore(path.join(__dirname, '../data/session-store.json'));
const sessionMiddleware = session({
    name: 'tutorly.sid',
    secret: TUTOR_SESSION_SECRET,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: TUTOR_SESSION_DURATION, // 30 days - longer duration for tutors
        httpOnly: true,                  // Prevent XSS attacks
        // 'auto' marks the cookie Secure whenever the request is actually HTTPS,
        // whether Node terminates TLS itself (USE_HTTPS=true) or a trusted
        // reverse proxy does and forwards X-Forwarded-Proto (see 'trust proxy'
        // above) - unlike the previous `secure: USE_HTTPS`, which stayed false
        // (no Secure flag) behind a proxy even though the public connection
        // was HTTPS.
        secure: 'auto',
        // 'strict' (the previous value) withholds the cookie on any top-level
        // navigation that isn't initiated from within the same site's browsing
        // context - including a PWA's "cold start" when relaunched from its
        // home-screen icon after being fully closed, since that has no
        // referring page. That silently dropped the "remember me" session on
        // mobile: the cookie was still valid and unexpired, the browser just
        // wouldn't attach it to that first request. 'lax' still blocks the
        // cookie on cross-site POST/PUT/DELETE (the actual CSRF risk) while
        // allowing it on top-level GET navigations like a PWA relaunch.
        sameSite: 'lax'                  // CSRF protection without breaking PWA relaunch
    }
});

// Apply session middleware globally to make req.session available everywhere
app.use(sessionMiddleware);

// Request logging middleware (must be after session middleware to access req.session)
app.use(requestLogger);

// Keep references for backward compatibility with existing route definitions
const tutorSession = (req, res, next) => next();
const adminSession = (req, res, next) => next();

//------------------------------------------------------------------------------------------------------
// VIEW ENGINE SETUP
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../views'));

//------------------------------------------------------------------------------------------------------
// !!! ROUTES  !!!

// !! PUBLIC ROUTES !!

/**
 * Root route - Redirect to home if authenticated, otherwise to login
 */
app.get('/', tutorSession, (req, res) => {
    if (req.session && req.session.userId) {
        res.redirect('/home');
    } else {
        res.redirect('/login');
    }
});

/**
 * Tutor login page
 * GET /login - Display login form
 */
app.get('/login', tutorSession, (req, res) => {
    if (req.session && req.session.userId) {
        return res.redirect('/home');
    }
    res.render('login', { error: null });
});

/**
 * Privacy policy page
 * GET /privacy - Public page explaining that privacy consent is handled by the
 * tutoring center at enrollment, not by this platform. Linked from the login footer.
 * Also renders the center's own full notice from config/privacy-notice.md, if
 * the center has filled it in - see server_utilities/privacyNotice.js
 */
app.get('/privacy', (req, res) => {
    res.render('privacy', { privacyNoticeHtml: getPrivacyNoticeHtml() });
});

/**
 * Cookie policy page
 * GET /cookies - Public page explaining cookie usage, linked from the login footer
 */
app.get('/cookies', (req, res) => {
    res.render('cookies');
});

/**
 * Admin login page
 * GET /adminLogin - Display admin login form
 */
app.get('/adminLogin', adminSession, (req, res) => {
    if (req.session && req.session.adminId) {
        return res.redirect('/admin');
    }
    res.render('adminLogin', { error: null });
});

/**
 * Admin login authentication
 * POST /adminLogin - Authenticate admin credentials with bcrypt
 * Logs all authentication attempts with hashes for debugging
 */
app.post('/adminLogin', adminSession, async (req, res) => {
    const { username, password } = req.body;
    const clientIp = req.ip || req.connection.remoteAddress;

    try {
        // Authenticate admin with bcrypt password verification
        const authResult = await authenticateAdmin(username, password);

        if (authResult === null) {
            logAuthAttempt('admin', username, clientIp, false, null, null);
            logAdminLoginAttempt(username, clientIp, false);
            return res.render('adminLogin', { error: 'Username or password incorrect' });
        }

        if (!authResult.adminId) {
            // Password incorrect - show both hashes for comparison
            logAuthAttempt('admin', username, clientIp, false, authResult.passwordHash, authResult.dbHash);
            logAdminLoginAttempt(username, clientIp, false);
            return res.render('adminLogin', { error: 'Username or password incorrect' });
        }

        // Create session with admin data
        req.session.adminId = authResult.adminId;
        req.session.adminUsername = username;
        req.session.role = 'admin';

        logAuthAttempt('admin', username, clientIp, true, authResult.passwordHash, authResult.dbHash);
        logAdminLoginAttempt(username, clientIp, true);
        logSuccess(`Admin login successful: ${username}`, req);
        res.redirect('/admin');
    } catch (error) {
        logError(`Admin login error for ${username}: ${error.message}`, req, { error: error.stack });
        logAuthAttempt('admin', username, clientIp, false, null, null);
        logAdminLoginAttempt(username, clientIp, false);
        res.render('adminLogin', { error: 'Error during login. Please ensure the Java server is running.' });
    }
});

/**
 * Admin dashboard
 * GET /admin - Display admin panel (requires admin authentication)
 */
app.get('/admin', adminSession, isAdmin, (req, res) => {
    res.render('admin', {
        adminUsername: req.session.adminUsername,
        adminId: req.session.adminId
    });
});

/**
 * Dashboard notes (admin)
 * GET /dashboardNotes - Display the dashboard notes manager (requires admin authentication)
 * Every admin manages the same shared board - unlike Tickets, there's no
 * per-admin scoping here, just the full list; the client splits it into
 * active/expired and sorts it, same architecture as the Ticketing page.
 */
app.get('/dashboardNotes', adminSession, isAdmin, async (req, res) => {
    const viewerLocals = {
        adminUsername: req.session.adminUsername,
        adminId: req.session.adminId
    };

    try {
        const rawNotes = await fetchAllDashboardNotes();
        // dashboardNotes.js (the admin's own read-only Active/Expired board) only
        // ever reads content/expiration.
        const notes = rawNotes.map(note => ({
            content: note.content,
            expiration: note.expiration
        }));
        res.render('dashboardNotes', { ...viewerLocals, notes });
    } catch (error) {
        logError('Error fetching dashboard notes', req, { error: error.message });
        res.render('dashboardNotes', { ...viewerLocals, notes: [] });
    }
});

/**
 * Publish a new dashboard note
 * POST /api/dashboard-notes
 * Body: { content, expiresAt } (expiresAt: "YYYY-MM-DD", the last day the
 * note stays active)
 * Admin only. adminId is always the caller's own admin session id, never
 * client-supplied. expiresAt is forwarded as the end of that calendar day
 * (23:59:59), so the note stays active through the whole selected date
 * regardless of what time it is "now".
 *
 * Notifications: pushes every recipient the note was fanned out to
 * (see_dashboard_note - every active STAFF/GENERIC user at publication
 * time, per DashboardNoteService.createNote), fire-and-forget after the
 * HTTP response is already sent - see Web Push Notifications in
 * docs/03_Nodejs_Frontend.md.
 */
app.post('/api/dashboard-notes', adminSession, isAdmin, async (req, res) => {
    try {
        const { content, expiresAt } = req.body;
        if (!content || !content.trim()) {
            return res.status(400).json({ error: 'Note content is required.' });
        }
        if (!expiresAt) {
            return res.status(400).json({ error: 'Expiration date is required.' });
        }

        const postData = JSON.stringify({
            content,
            expiration: `${expiresAt}T23:59:59`,
            adminId: req.session.adminId
        });

        logInfo('Publishing dashboard note', req, { adminId: req.session.adminId });

        const options = createJavaApiRequestOptions('/api/dashboard-notes', 'POST', postData);

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            httpsRes.on('data', (chunk) => { data += chunk; });
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 201) {
                    logSuccess('Dashboard note published successfully', req, { adminId: req.session.adminId });
                    res.status(201).json({ success: true, message: 'Dashboard note published' });

                    // Fire-and-forget: notify every recipient this note was fanned
                    // out to (see_dashboard_note, populated by the Java service -
                    // every active STAFF/GENERIC user at publication time). Never
                    // awaited, so a slow/failed send can't delay or break the
                    // response above.
                    try {
                        const note = JSON.parse(data);
                        // content is Markdown (can also contain raw HTML, e.g. <br>) -
                        // a push notification only ever renders plain text, so the
                        // literal source would otherwise show up unformatted.
                        const plainTextBody = stripMarkdown(content);
                        (note.recipients || []).forEach((recipient) => {
                            sendPushToUser(recipient.id, {
                                title: `New Dashboard Note by ${req.session.adminUsername}`,
                                body: plainTextBody,
                                url: '/home',
                                tag: `dashboard-note-${note.id}`
                            });
                        });
                    } catch (e) {
                        logError('Could not parse dashboard note response to notify recipients', req, { error: e.message });
                    }
                } else {
                    logError(`Error publishing dashboard note, status: ${httpsRes.statusCode}`, req, { response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to publish dashboard note' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for dashboard note publication', req, { error: error.message });
            res.status(500).json({ error: 'Failed to publish dashboard note' });
        });

        httpsReq.write(postData);
        httpsReq.end();
    } catch (error) {
        logError('Error publishing dashboard note', req, { error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to publish dashboard note' });
    }
});

/**
 * Mark a dashboard note as viewed ("Sign as viewed" on the home/dashboard page)
 * POST /api/dashboard-notes/:noteId/viewed
 * Removes this user's own see_dashboard_note row - see DashboardNoteService.markAsViewed.
 * userId is always the logged-in user's own session ID, never trusted from the
 * client, so a user can only ever clear their own row.
 */
app.post('/api/dashboard-notes/:noteId/viewed', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const noteId = parseInt(req.params.noteId, 10);
        if (!Number.isInteger(noteId)) {
            return res.status(400).json({ error: 'Invalid note ID' });
        }

        const userId = req.session.userId;
        await fetchFromJavaAPI(`/api/dashboard-notes/${noteId}/user/${userId}`, 'DELETE');
        logInfo('Dashboard note marked as viewed', req, { noteId, userId });
        res.json({ success: true });
    } catch (error) {
        logError('Error marking dashboard note as viewed', req, { error: error.message });
        res.status(500).json({ error: 'Failed to mark note as viewed' });
    }
});

/**
 * Support tickets (admin)
 * GET /ticketing - Display the support ticket board (requires admin authentication)
 */
/**
 * Support ticket board
 * GET /ticketing
 * Reachable by an admin (full management board: every open ticket, plus
 * whichever managing/closed ones they're handling) or by a STAFF/GENERIC
 * tutor (read-only - their own tickets only, every status, no manage/close
 * actions - those require an admin identity, which a tutor account doesn't
 * have). A GUEST, or anyone with neither an admin nor a tutor session, is
 * redirected away - role is always re-verified fresh from the Java API for a
 * tutor session, never trusted from req.session.role alone.
 */
app.get('/ticketing', async (req, res) => {
    const isAdminViewer = !!(req.session && req.session.adminId);
    let viewerRole = null;

    if (!isAdminViewer) {
        if (!(req.session && req.session.userId)) {
            return res.redirect('/login');
        }
        try {
            const tutorData = await fetchTutorData(req.session.userId);
            viewerRole = tutorData ? tutorData.role : null;
        } catch (error) {
            logError('Error verifying role for ticketing page', req, { error: error.message });
            return res.redirect('/home');
        }
        if (viewerRole !== 'STAFF' && viewerRole !== 'GENERIC') {
            return res.redirect('/home');
        }
    }

    const viewerLocals = {
        isAdminViewer,
        adminUsername: req.session.adminUsername || null,
        user: isAdminViewer ? null : { username: req.session.username, role: viewerRole }
    };

    try {
        const rawTickets = await fetchAllTickets();

        // Admin: open tickets are a shared pool everyone sees, plus whichever
        // managing/closed ones they're personally handling - another admin's
        // never reaches this page at all, not just hidden client-side.
        // Tutor (STAFF/GENERIC): only their own tickets, any status - read-only.
        const visibleTickets = isAdminViewer
            ? rawTickets.filter(ticket => ticket.status === 'open' || ticket.adminId === req.session.adminId)
            : rawTickets.filter(ticket => ticket.userId === req.session.userId);

        // Shared caches so repeated requesters/resolvers across tickets aren't re-fetched
        const userCache = new Map();
        const getUsername = async (id) => {
            if (id == null) return null;
            if (!userCache.has(id)) {
                userCache.set(id, fetchTutorData(id));
            }
            const cachedUser = await userCache.get(id);
            return cachedUser ? cachedUser.username : null;
        };
        const adminCache = new Map();
        const getAdminUsername = async (id) => {
            if (id == null) return null;
            if (!adminCache.has(id)) {
                adminCache.set(id, fetchAdminData(id));
            }
            const cachedAdmin = await adminCache.get(id);
            return cachedAdmin ? cachedAdmin.username : null;
        };

        const tickets = await Promise.all(visibleTickets.map(async ticket => ({
            id: ticket.id,
            content: ticket.content,
            creation: ticket.creation,
            status: ticket.status,
            closure: ticket.closure,
            comment: ticket.comment,
            requesterUsername: await getUsername(ticket.userId),
            resolverUsername: await getAdminUsername(ticket.adminId)
        })));

        res.render('ticketing', { ...viewerLocals, tickets });
    } catch (error) {
        logError('Error fetching tickets', req, { error: error.message });
        res.render('ticketing', { ...viewerLocals, tickets: [] });
    }
});

/**
 * Submit a new support ticket
 * POST /api/tickets
 * Body: { content }
 * STAFF/GENERIC only (blocked for GUEST, and an admin has no tutor session
 * to authenticate this with at all). userId is always the caller's own
 * session userId, never client-supplied - always saved "open" with no admin
 * assigned, regardless of what's in the request body.
 */
app.post('/api/tickets', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { content } = req.body;
        if (!content || !content.trim()) {
            return res.status(400).json({ error: 'Please describe your issue.' });
        }

        const postData = JSON.stringify({ content, userId: req.session.userId });

        logInfo('Submitting new ticket', req, { userId: req.session.userId });

        const options = createJavaApiRequestOptions('/api/tickets', 'POST', postData);

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            httpsRes.on('data', (chunk) => { data += chunk; });
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 201) {
                    logSuccess('Ticket submitted successfully', req, { userId: req.session.userId });
                    res.status(201).json({ success: true, message: 'Ticket submitted' });
                } else {
                    logError(`Error submitting ticket, status: ${httpsRes.statusCode}`, req, { response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to submit ticket' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for ticket submission', req, { error: error.message });
            res.status(500).json({ error: 'Failed to submit ticket' });
        });

        httpsReq.write(postData);
        httpsReq.end();
    } catch (error) {
        logError('Error submitting ticket', req, { error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to submit ticket' });
    }
});

/**
 * An admin picks up an open ticket, moving it to "managing"
 * PUT /api/tickets/:id/manage
 * Admin only. adminId is always the caller's own admin session id, never
 * client-supplied.
 */
app.put('/api/tickets/:id/manage', adminSession, isAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const postData = JSON.stringify({ adminId: req.session.adminId });

        logInfo('Starting to manage ticket', req, { id });

        const options = createJavaApiRequestOptions(`/api/tickets/${id}/manage`, 'PUT', postData);

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            httpsRes.on('data', (chunk) => { data += chunk; });
            httpsRes.on('end', async () => {
                if (httpsRes.statusCode === 200) {
                    logSuccess('Ticket moved to managing', req, { id });
                    let ticket;
                    try { ticket = JSON.parse(data); } catch (e) { ticket = null; }
                    // Re-enrich with the same requester/resolver usernames the
                    // initial page load carries, so the client's in-place
                    // update doesn't lose them.
                    if (ticket) {
                        const [requesterUsername, resolverUsername] = await Promise.all([
                            ticket.userId != null ? fetchTutorData(ticket.userId).then(u => u ? u.username : null).catch(() => null) : null,
                            ticket.adminId != null ? fetchAdminData(ticket.adminId).then(a => a ? a.username : null).catch(() => null) : null
                        ]);
                        // Raw Java Ticket response (nested user/admin relations) - same
                        // explicit whitelist GET /ticketing already uses, not the raw object.
                        ticket = {
                            id: ticket.id, content: ticket.content, creation: ticket.creation,
                            status: ticket.status, closure: ticket.closure, comment: ticket.comment,
                            requesterUsername, resolverUsername
                        };
                    }
                    res.json({ success: true, message: 'Ticket moved to managing', ticket });
                } else {
                    logError(`Error managing ticket, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to update ticket' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API to manage ticket', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to update ticket' });
        });

        httpsReq.write(postData);
        httpsReq.end();
    } catch (error) {
        logError('Error managing ticket', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to update ticket' });
    }
});

/**
 * An admin closes a ticket being managed, optionally with a resolution comment
 * PUT /api/tickets/:id/close
 * Body: { comment } (optional)
 * Admin only. adminId is always the caller's own admin session id, never
 * client-supplied.
 */
app.put('/api/tickets/:id/close', adminSession, isAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { comment } = req.body;
        const postData = JSON.stringify({ adminId: req.session.adminId, comment: comment || null });

        logInfo('Closing ticket', req, { id });

        const options = createJavaApiRequestOptions(`/api/tickets/${id}/close`, 'PUT', postData);

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            httpsRes.on('data', (chunk) => { data += chunk; });
            httpsRes.on('end', async () => {
                if (httpsRes.statusCode === 200) {
                    logSuccess('Ticket closed', req, { id });
                    let rawTicket;
                    try { rawTicket = JSON.parse(data); } catch (e) { rawTicket = null; }
                    // Re-enrich with the same requester/resolver usernames the
                    // initial page load carries, so the client's in-place
                    // update doesn't lose them. Raw Java Ticket response (nested
                    // user/admin relations) - same explicit whitelist GET
                    // /ticketing already uses, not the raw object.
                    let ticket = null;
                    if (rawTicket) {
                        const [requesterUsername, resolverUsername] = await Promise.all([
                            rawTicket.userId != null ? fetchTutorData(rawTicket.userId).then(u => u ? u.username : null).catch(() => null) : null,
                            rawTicket.adminId != null ? fetchAdminData(rawTicket.adminId).then(a => a ? a.username : null).catch(() => null) : null
                        ]);
                        ticket = {
                            id: rawTicket.id, content: rawTicket.content, creation: rawTicket.creation,
                            status: rawTicket.status, closure: rawTicket.closure, comment: rawTicket.comment,
                            requesterUsername, resolverUsername
                        };
                    }
                    res.json({ success: true, message: 'Ticket closed', ticket });

                    // Fire-and-forget: let the requester know their ticket was
                    // closed. Never awaited, so a slow/failed send can't delay
                    // or break the response above.
                    if (rawTicket && rawTicket.userId != null) {
                        sendPushToUser(rawTicket.userId, {
                            title: 'Ticket Closed',
                            body: 'A ticket you opened has been closed',
                            url: '/ticketing',
                            tag: `ticket-${rawTicket.id}`
                        });
                    }
                } else {
                    logError(`Error closing ticket, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to close ticket' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API to close ticket', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to close ticket' });
        });

        httpsReq.write(postData);
        httpsReq.end();
    } catch (error) {
        logError('Error closing ticket', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to close ticket' });
    }
});

/**
 * Tutor logout
 * GET /logout - Destroy tutor session and redirect to login
 */
app.get('/logout', tutorSession, (req, res) => {
    const username = req.session?.username || 'unknown';
    req.session.destroy((err) => {
        if (err) {
            logError(`Error destroying tutor session for ${username}: ${err.message}`, req);
        } else {
            logInfo(`Tutor logged out: ${username}`, req);
        }
        res.redirect('/login');
    });
});

/**
 * Admin logout
 * GET /adminLogout - Destroy admin session and redirect to admin login
 */
app.get('/adminLogout', adminSession, (req, res) => {
    const username = req.session?.adminUsername || 'unknown';
    req.session.destroy((err) => {
        if (err) {
            logError(`Error destroying admin session for ${username}: ${err.message}`, req);
        } else {
            logInfo(`Admin logged out: ${username}`, req);
        }
        res.redirect('/adminLogin');
    });
});

/**
 * Tutor login authentication
 * POST /login - Authenticate tutor credentials with bcrypt
 * Checks for blocked accounts and logs all authentication attempts
 */
app.post('/login', tutorSession, async (req, res) => {
    const { username, password } = req.body;
    const clientIp = req.ip || req.connection.remoteAddress;

    try {
        // Authenticate tutor with bcrypt password verification
        const authResult = await authenticateTutor(username, password);

        if (authResult === null) {
            logAuthAttempt('tutor', username, clientIp, false, null, null);
            return res.render('login', { error: res.locals.t('login.errors.invalidCredentials') });
        }

        if (!authResult.tutorId) {
            // Check if account is blocked
            if (authResult.blocked) {
                logAuthAttempt('tutor', username, clientIp, false, authResult.passwordHash, authResult.dbHash);
                return res.render('login', { error: res.locals.t('login.errors.accountBlocked') });
            }
            // Password incorrect - show both hashes for comparison
            logAuthAttempt('tutor', username, clientIp, false, authResult.passwordHash, authResult.dbHash);
            return res.render('login', { error: res.locals.t('login.errors.invalidCredentials') });
        }

        // Create session with tutor data
        req.session.userId = authResult.tutorId;
        req.session.username = username;
        req.session.role = authResult.tutorData.role.toLowerCase();

        // Honor "Remember me" checkbox: if present, keep session for TUTOR_SESSION_DURATION,
        // otherwise make it a browser-session cookie (expires when browser closes).
        try {
            const remember = req.body && req.body.remember;
            if (remember) {
                req.session.cookie.maxAge = TUTOR_SESSION_DURATION;
                req.session.cookie.expires = new Date(Date.now() + TUTOR_SESSION_DURATION);
                logInfo(`Tutor login with remember: ${username}`, req);
            } else {
                // session cookie (no persistent expiry)
                req.session.cookie.maxAge = null;
                req.session.cookie.expires = false;
                logInfo(`Tutor login without remember: ${username}`, req);
            }
        } catch (e) {
            // If anything goes wrong, fall back to default session settings
            logWarning(`Could not apply remember-me for ${username}: ${e.message}`, req);
        }

        logAuthAttempt('tutor', username, clientIp, true, authResult.passwordHash, authResult.dbHash);
        logSuccess(`Tutor login successful: ${username}`, req);
        req.session.save((saveError) => {
            if (saveError) {
                logWarning(`Could not save tutor session for ${username}: ${saveError.message}`, req);
            }
            res.redirect('/home');
        });
    } catch (error) {
        logError(`Login error for tutor ${username}: ${error.message}`, req, { error: error.stack });
        logAuthAttempt('tutor', username, clientIp, false, null, null);
        res.render('login', { error: res.locals.t('login.errors.serverError') });
    }
});

// !! AUTHENTICATED TUTOR ROUTES !!

/**
 * Home dashboard
 * GET /home - Display tutor's home page with today's lessons and tasks
 * Shows: calendar notes (tasks), lessons, prenotations, and students
 */
app.get('/home', tutorSession, isAuthenticated, async (req, res) => {
    try {
        const tutorId = req.session.userId;
        const userRole = req.session.role; 
        
        // Fetch tutor data to get the role
        const tutorData = await fetchTutorData(tutorId);
        const isStaff = tutorData && tutorData.role === 'STAFF';
        
        // Get today's date range
        const now = new Date();
        const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
        const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
        const startTime = startOfDay.toISOString().slice(0, 19);
        const endTime = endOfDay.toISOString().slice(0, 19);
        
        // Fetch tasks (calendar notes)
        let calendarNotes = [];
        if (isStaff) {
            calendarNotes = await fetchCalendarNotesByDateRange(startTime, endTime);
        } else {
            const allNotes = await fetchCalendarNotesByTutor(tutorId);
            calendarNotes = allNotes.filter(note => {
                const noteStart = new Date(note.startTime);
                return noteStart >= startOfDay && noteStart <= endOfDay;
            });
        }
        
        const tasks = calendarNotes.map(note => ({
            text: note.description || 'No description',
            startTime: note.startTime,
            endTime: note.endTime
        }));
        
        // Fetch lessons, prenotations, students, (GUEST only) the students assigned to
        // this guest, and this user's own dashboard notes (skipped for GUEST - they're
        // never fanned out to see_dashboard_note either, see DashboardNoteService.createNote)
        const [allLessons, allPrenotations, students, assignedStudents, allDashboardNotes] = await Promise.all([
            fetchAllLessons(),
            fetchAllPrenotations(),
            fetchAllStudents(),
            userRole === 'guest' ? fetchStudentsByGuest(tutorId) : Promise.resolve(null),
            userRole === 'guest' ? Promise.resolve([]) : fetchDashboardNotesByUser(tutorId)
        ]);

        // Only still-active notices, soonest-expiring first - expired ones belong on
        // the admin's own Dashboard Notes management page, not here. The raw
        // DashboardNote also carries the full authoring admin and every other
        // recipient's account (username/mail/role/status) - the widget only ever
        // shows the note's own content, so only id/content reach the client.
        const dashboardNotes = (allDashboardNotes || [])
            .filter(note => new Date(note.expiration) >= now)
            .sort((a, b) => new Date(a.expiration) - new Date(b.expiration))
            .map(note => ({ id: note.id, content: note.content }));

        let lessons, prenotations;
        if (userRole === 'guest') {
            // GUEST accounts have no lessons/prenotations of their own - show their
            // assigned student(s)' instead
            const assignedStudentIds = new Set((assignedStudents || []).map(s => s.id));
            lessons = allLessons.filter(lesson => assignedStudentIds.has(lesson.studentId));
            prenotations = allPrenotations.filter(prenotation => assignedStudentIds.has(prenotation.studentId));
        } else {
            lessons = allLessons.filter(lesson => lesson.tutorId === tutorId);
            prenotations = allPrenotations.filter(prenotation => prenotation.tutorId === tutorId);
        }
        
        // Filter to only today's lessons and fetch student data
        const todayLessonsPromises = lessons.filter(lesson => {
            const lessonStart = new Date(lesson.startTime);
            return lessonStart >= startOfDay && lessonStart <= endOfDay;
        }).map(async lesson => {
            const studentId = lesson.studentId;
            const student = studentId ? await fetchStudentData(studentId) : null;
            
            return {
                id: `lesson-${lesson.id}`,
                lessonId: lesson.id,
                studentId,
                firstName: student?.name || 'Unknown',
                lastName: student?.surname || '',
                classType: student?.studentClass || 'N/A',
                startTime: lesson.startTime,
                endTime: lesson.endTime,
                description: lesson.description || '',
                type: 'lesson',
                status: 'Done'
            };
        });
        
        // Filter to only today's prenotations and fetch student data
        const todayPrenotationsPromises = prenotations.filter(prenotation => {
            const prenotationStart = new Date(prenotation.startTime);
            return prenotationStart >= startOfDay && prenotationStart <= endOfDay;
        }).map(async prenotation => {
            const studentId = prenotation.studentId;
            const student = studentId ? await fetchStudentData(studentId) : null;
            
            return {
                id: `prenotation-${prenotation.id}`,
                prenotationId: prenotation.id,
                studentId,
                firstName: student?.name || 'Unknown',
                lastName: student?.surname || '',
                classType: student?.studentClass || 'N/A',
                startTime: prenotation.startTime,
                endTime: prenotation.endTime,
                type: 'prenotation',
                status: prenotation.flag ? 'Confirmed' : 'Pending'
            };
        });
        
        const todayLessons = await Promise.all(todayLessonsPromises);
        const todayPrenotations = await Promise.all(todayPrenotationsPromises);
        
        // Combine and sort by start time
        const combinedLessons = [...todayLessons, ...todayPrenotations].sort((a, b) => {
            return a.startTime.localeCompare(b.startTime);
        });

        // GUEST-only: cards for the student(s) assigned to this guest, each with their
        // average mark (same computation as the Staff Panel's student cards), linking
        // through to the full student profile page
        let guestStudents = [];
        if (userRole === 'guest') {
            const testsPerStudent = await Promise.all(
                (assignedStudents || []).map(s => fetchTestsByStudent(s.id))
            );
            guestStudents = (assignedStudents || []).map((s, idx) => {
                const marks = (testsPerStudent[idx] || [])
                    .map(t => t.mark)
                    .filter(m => m != null);
                const avgMark = marks.length ? marks.reduce((sum, m) => sum + m, 0) / marks.length : null;
                return {
                    id: s.id,
                    name: s.name,
                    surname: s.surname,
                    studentClass: s.studentClass,
                    description: s.description || '',
                    avgMark
                };
            });
        }

        // Erased students shouldn't be offered when creating a new lesson. A GUEST
        // can't create lessons at all (the "Add Lesson" UI is hidden for them) and
        // may only ever see their own assigned student(s), never the full roster.
        // modalShared.js's student picker only ever reads id/name/surname/
        // studentClass/description - status/anonymizedAt/userId never reach it.
        const studentsForClient = (userRole === 'guest' ? (assignedStudents || []) : (students || []))
            .filter(s => !s.anonymizedAt)
            .map(s => ({ id: s.id, name: s.name, surname: s.surname, studentClass: s.studentClass, description: s.description || '' }));

        res.render('home', {
            userId: req.session.userId,
            user: { username: req.session.username, role: tutorData ? tutorData.role : userRole },
            tasks: tasks,
            lessons: combinedLessons,
            students: studentsForClient,
            guestStudents,
            dashboardNotes
        });
    } catch (error) {
        logError('Error fetching home data', req, { error: error.message });
        res.render('home', {
            username: req.session.username,
            userId: req.session.userId,
            role: 'GENERIC',
            tasks: [],
            lessons: [],
            students: [],
            guestStudents: [],
            dashboardNotes: []
        });
    }
});

/**
 * Home dashboard mini calendar - event indicator dates
 * GET /api/dashboard/calendar-events?month=YYYY-MM
 * Returns the list of dates within the given month that have at least one
 * lesson, prenotation, or task for the current tutor, so the mini calendar
 * on the home page can render a dot under those days.
 */
app.get('/api/dashboard/calendar-events', tutorSession, isAuthenticated, async (req, res) => {
    try {
        const tutorId = req.session.userId;
        const tutorData = await fetchTutorData(tutorId);
        const isStaff = tutorData && tutorData.role === 'STAFF';

        const { month } = req.query; // Format: YYYY-MM (e.g., "2026-02")
        if (!month || !/^\d{4}-\d{2}$/.test(month)) {
            return res.status(400).json({ error: 'Invalid month format. Use YYYY-MM (e.g., 2026-02)' });
        }

        const [year, monthNum] = month.split('-').map(Number);
        const startOfMonth = new Date(year, monthNum - 1, 1, 0, 0, 0);
        const endOfMonth = new Date(year, monthNum, 0, 23, 59, 59);
        const startTime = startOfMonth.toISOString().slice(0, 19);
        const endTime = endOfMonth.toISOString().slice(0, 19);

        // Fetch tasks (calendar notes) for the month
        let calendarNotes = [];
        if (isStaff) {
            calendarNotes = await fetchCalendarNotesByDateRange(startTime, endTime);
        } else {
            const allNotes = await fetchCalendarNotesByTutor(tutorId);
            calendarNotes = allNotes.filter(note => {
                const noteStart = new Date(note.startTime);
                return noteStart >= startOfMonth && noteStart <= endOfMonth;
            });
        }

        // Fetch lessons and prenotations, filtered to the month
        const userRole = req.session.role;
        const [allLessons, allPrenotations, assignedStudents] = await Promise.all([
            fetchAllLessons(),
            fetchAllPrenotations(),
            userRole === 'guest' ? fetchStudentsByGuest(tutorId) : Promise.resolve(null)
        ]);

        const isInMonth = (dateString) => {
            const date = new Date(dateString);
            return date >= startOfMonth && date <= endOfMonth;
        };

        let lessons, prenotations;
        if (userRole === 'guest') {
            const assignedStudentIds = new Set((assignedStudents || []).map(s => s.id));
            lessons = allLessons.filter(lesson => assignedStudentIds.has(lesson.studentId) && isInMonth(lesson.startTime));
            prenotations = allPrenotations.filter(prenotation => assignedStudentIds.has(prenotation.studentId) && isInMonth(prenotation.startTime));
        } else {
            lessons = allLessons.filter(lesson => lesson.tutorId === tutorId && isInMonth(lesson.startTime));
            prenotations = allPrenotations.filter(prenotation => prenotation.tutorId === tutorId && isInMonth(prenotation.startTime));
        }

        // Collect unique dates (YYYY-MM-DD) that have at least one event
        const dateSet = new Set();
        const addDate = (dateString) => {
            const date = new Date(dateString);
            const y = date.getFullYear();
            const m = String(date.getMonth() + 1).padStart(2, '0');
            const d = String(date.getDate()).padStart(2, '0');
            dateSet.add(`${y}-${m}-${d}`);
        };

        lessons.forEach(lesson => addDate(lesson.startTime));
        prenotations.forEach(prenotation => addDate(prenotation.startTime));
        calendarNotes.forEach(note => addDate(note.startTime));

        res.json({ dates: Array.from(dateSet) });
    } catch (error) {
        logError('Error fetching dashboard calendar events', req, { month: req.query.month, error: error.message });
        res.status(500).json({ error: 'Failed to fetch calendar events', dates: [] });
    }
});

/**
 * Dashboard view
 * GET /dashboard - Display tutor dashboard
 */
/*
app.get('/dashboard', tutorSession, isAuthenticated, (req, res) => {
    res.render('dashboard', {
        username: req.session.username,
        role: req.session.role
    });
});
*/

/**
 * Calendar view
 * GET /calendar - Display calendar with prenotations and notes
 * STAFF role: sees all prenotations
 * GENERIC role: sees only own prenotations
 */
app.get('/calendar', tutorSession, isAuthenticated, async (req, res) => {
    try {
        const tutorId = req.session.userId;
        const userRole = req.session.role;

        // Fetch tutor data to get the role
        const tutorData = await fetchTutorData(tutorId);
        const isStaff = tutorData && tutorData.role === 'STAFF';
        const isGuest = userRole === 'guest';

        // Only the initially-displayed window is fetched/enriched server-side -
        // everything else is fetched on demand as the tutor navigates (see
        // GET /api/calendar/data below). ±7 days around the requested/today's
        // date is deliberately not an exact replica of the client's Monday-
        // aligned week (see getWeekStart() in calendarScript.js) - it's cheaper
        // to keep one date-math implementation correct than two in sync, and
        // the client's own fetch-on-navigate silently fills in the exact week
        // on first navigation if the boundaries don't line up perfectly.
        const dateParam = req.query.date;
        const initialDate = (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam))
            ? (() => { const [y, m, d] = dateParam.split('-').map(Number); return new Date(y, m - 1, d); })()
            : new Date();
        const rangeStart = new Date(initialDate);
        rangeStart.setDate(rangeStart.getDate() - 7);
        rangeStart.setHours(0, 0, 0);
        const rangeEnd = new Date(initialDate);
        rangeEnd.setDate(rangeEnd.getDate() + 7);
        rangeEnd.setHours(23, 59, 59);
        const startTime = rangeStart.toISOString().slice(0, 19);
        const endTime = rangeEnd.toISOString().slice(0, 19);

        const [calendarData, students, allUsers, assignedStudents] = await Promise.all([
            getCalendarDataForRange({ tutorId, isStaff, isGuest, startTime, endTime }),
            fetchFromJavaAPI('/api/students'),
            fetchFromJavaAPI('/api/users'),
            isGuest ? fetchStudentsByGuest(tutorId) : Promise.resolve(null)
        ]);

        // GUEST accounts aren't tutors - exclude them from the tutor filter dropdown
        // and every "assign to" list (lesson/prenotation tutor, note assignees).
        // Erased tutors are excluded too - they shouldn't be assignable anymore.
        // /api/users returns full accounts (password hash included) - the client
        // only ever needs id/username, so only those are forwarded to the browser.
        const tutors = (allUsers || [])
            .filter(u => u.role !== 'GUEST' && !u.anonymizedAt)
            .map(u => ({ id: u.id, username: u.username }));

        res.render('calendar', {
            userId: req.session.userId,
            user: { username: req.session.username, role: tutorData ? tutorData.role : userRole },
            prenotations: calendarData.prenotations,
            calendarNotes: calendarData.calendarNotes,
            // STAFF-only all-day chips, see getCalendarDataForRange - always
            // empty for GENERIC/GUEST.
            exceptionDays: calendarData.exceptionDays,
            // Erased students shouldn't be offered when creating a new prenotation.
            // A GUEST can't create prenotations at all (the "Add" UI is hidden for
            // them) and may only ever see their own assigned student(s), never the
            // full roster. modalShared.js's picker only reads id/name/surname/
            // studentClass/description.
            students: (isGuest ? (assignedStudents || []) : (students || []))
                .filter(s => !s.anonymizedAt)
                .map(s => ({ id: s.id, name: s.name, surname: s.surname, studentClass: s.studentClass, description: s.description || '' })),
            tutors: tutors || [],
            initialRangeStart: startTime,
            initialRangeEnd: endTime
        });
    } catch (error) {
        logError('Error fetching calendar data', req, { error: error.message });
        res.render('calendar', {
            username: req.session.username,
            userId: req.session.userId,
            role: 'GENERIC',
            prenotations: [],
            calendarNotes: [],
            exceptionDays: [],
            students: [],
            tutors: [],
            initialRangeStart: '',
            initialRangeEnd: ''
        });
    }
});

/**
 * On-demand calendar data for a date range
 * GET /api/calendar/data?start=YYYY-MM-DDTHH:MM:SS&end=YYYY-MM-DDTHH:MM:SS
 * Fetched by calendarScript.js when the tutor navigates to a week that
 * hasn't been loaded yet - see the initial GET /calendar handler above for
 * the same role-based visibility rules applied server-side on first load.
 */
app.get('/api/calendar/data', tutorSession, isAuthenticated, async (req, res) => {
    try {
        const { start, end } = req.query;
        const isValidDateTime = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value);
        if (!isValidDateTime(start) || !isValidDateTime(end)) {
            return res.status(400).json({ error: 'start and end are required, in YYYY-MM-DDTHH:MM:SS format' });
        }

        const tutorId = req.session.userId;
        const userRole = req.session.role;
        const tutorData = await fetchTutorData(tutorId);
        const isStaff = tutorData && tutorData.role === 'STAFF';
        const isGuest = userRole === 'guest';

        const calendarData = await getCalendarDataForRange({ tutorId, isStaff, isGuest, startTime: start, endTime: end });
        res.json(calendarData);
    } catch (error) {
        logError('Error fetching calendar range data', req, { error: error.message });
        res.status(500).json({ error: 'Failed to fetch calendar data' });
    }
});

/**
 * Lessons view
 * GET /lessons - Display all lessons and prenotations for the logged-in tutor
 * Shows confirmed lessons and pending prenotations
 */
app.get('/lessons', tutorSession, isAuthenticated, blockGuest, async (req, res) => {
    try {
        const tutorId = req.session.userId;
        const userRole = req.session.role; 
        
        // Fetch all required data in parallel
        const [tutorData, students, allLessons, allPrenotations] = await Promise.all([
            fetchTutorData(tutorId),
            fetchAllStudents(),
            fetchLessonsByTutor(tutorId),
            fetchAllPrenotations()
        ]);
        
        // Enrich lessons with student data
        const lessonsWithStudents = await Promise.all(allLessons.map(async lesson => {
            const studentId = lesson.studentId;
            const student = studentId ? await fetchStudentData(studentId) : null;
            
            return {
                id: lesson.id,
                studentId,
                firstName: student?.name || 'Unknown',
                lastName: student?.surname || '',
                classType: student?.studentClass || 'M',
                startTime: lesson.startTime,
                endTime: lesson.endTime,
                description: lesson.description || ''
            };
        }));
        
        // Filter prenotations by tutor ID and enrich with student data
        const tutorPrenotations = allPrenotations.filter(prenotation => prenotation.tutorId === tutorId);
        const prenotationsWithStudents = await Promise.all(tutorPrenotations.map(async prenotation => {
            const studentId = prenotation.studentId;
            const student = studentId ? await fetchStudentData(studentId) : null;
            
            return {
                id: prenotation.id,
                studentId,
                firstName: student?.name || 'Unknown',
                lastName: student?.surname || '',
                classType: student?.studentClass || 'M',
                startTime: prenotation.startTime,
                endTime: prenotation.endTime,
                confirmed: prenotation.flag
            };
        }));

        res.render('lessons', {
            userId: req.session.userId,
            user: { username: req.session.username, role: tutorData ? tutorData.role : userRole },
            // Erased students shouldn't be offered when creating a new lesson.
            // modalShared.js's student picker only reads id/name/surname/
            // studentClass/description.
            students: (students || [])
                .filter(s => !s.anonymizedAt)
                .map(s => ({ id: s.id, name: s.name, surname: s.surname, studentClass: s.studentClass, description: s.description || '' })),
            lessons: lessonsWithStudents,
            totalLessons: allLessons.length,
            prenotations: prenotationsWithStudents
        });
    } catch (error) {
        logError('Error fetching lessons data', req, { error: error.message });
        res.render('lessons', {
            username: req.session.username,
            userId: req.session.userId,
            role: 'GENERIC',
            students: [],
            lessons: [],
            totalLessons: 0,
            prenotations: []
        });
    }
});

/**
 * Tutor availability view
 * GET /availability - Display a tutor's weekly availability schedule
 * GENERIC and STAFF only - blockGuest excludes GUEST, and tutorSession/isAuthenticated
 * (checking req.session.userId) already excludes ADMIN, whose session uses a separate
 * adminId instead, same as every other tutor-only page
 */
app.get('/availability', tutorSession, isAuthenticated, blockGuest, async (req, res) => {
    try {
        const [tutorData, allUsers, allAvailability, allExceptionDays] = await Promise.all([
            fetchTutorData(req.session.userId),
            fetchFromJavaAPI('/api/users'),
            fetchAllAvailability(),
            fetchAllExceptionDays()
        ]);

        const role = tutorData ? tutorData.role : req.session.role;
        // A GENERIC tutor only ever sees their own schedule, never other
        // tutors' - STAFF manage everyone's, so they see the full list
        const restrictToTutorId = role === 'STAFF' ? null : req.session.userId;

        res.render('availability', {
            userId: req.session.userId,
            user: { username: req.session.username, role },
            tutors: buildTutorAvailability({ users: allUsers, availability: allAvailability, exceptionDays: allExceptionDays, restrictToTutorId }),
            pendingExceptions: getPendingExceptions({ users: allUsers, exceptionDays: allExceptionDays, restrictToTutorId })
        });
    } catch (error) {
        logError('Error fetching data for availability page', req, { error: error.message });
        res.render('availability', {
            userId: req.session.userId,
            user: { username: req.session.username, role: req.session.role },
            tutors: [],
            pendingExceptions: []
        });
    }
});

/**
 * Create a new recurring availability slot
 * POST /api/availability
 * Body: { tutorId, weekDay, startTime, endTime }
 * STAFF only - setting up a tutor's regular weekly schedule is a management
 * action, unlike submitting an exception request below (which any tutor does
 * for themselves)
 */
app.post('/api/availability', tutorSession, isAuthenticated, isStaff, async (req, res) => {
    try {
        const { tutorId, weekDay, startTime, endTime } = req.body;

        if (!tutorId || !weekDay || !startTime || !endTime) {
            return res.status(400).json({ error: 'Tutor, week day, and start/end time are required' });
        }

        const availabilityData = {
            tutorId: parseInt(tutorId),
            weekDay: parseInt(weekDay),
            startTime,
            endTime
        };

        logInfo('Creating new availability slot', req, availabilityData);

        const postData = JSON.stringify(availabilityData);
        const options = createJavaApiRequestOptions('/api/availability', 'POST', postData);

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            httpsRes.on('data', (chunk) => { data += chunk; });
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 201) {
                    logSuccess('Availability slot created successfully', req, availabilityData);
                    res.status(201).json({ success: true, message: 'Availability slot created' });
                } else {
                    logError(`Error creating availability slot, status: ${httpsRes.statusCode}`, req, { response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to create availability slot' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for availability creation', req, { error: error.message });
            res.status(500).json({ error: 'Failed to create availability slot' });
        });

        httpsReq.write(postData);
        httpsReq.end();
    } catch (error) {
        logError('Error creating availability slot', req, { error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to create availability slot' });
    }
});

/**
 * Update an existing recurring availability slot's day/time range
 * PUT /api/availability/:id
 * Body: { weekDay, startTime, endTime }
 * STAFF only, same rationale as creating one. The slot's tutor is never
 * reassigned here - only clicking "Edit" on one of their own slots in the
 * week view (see public/js/availability.js) opens this.
 */
app.put('/api/availability/:id', tutorSession, isAuthenticated, isStaff, async (req, res) => {
    try {
        const { id } = req.params;
        const { weekDay, startTime, endTime } = req.body;

        if (!weekDay || !startTime || !endTime) {
            return res.status(400).json({ error: 'Week day and start/end time are required' });
        }

        const availabilityData = { weekDay: parseInt(weekDay), startTime, endTime };

        logInfo('Updating availability slot', req, { id, ...availabilityData });

        const postData = JSON.stringify(availabilityData);
        const options = createJavaApiRequestOptions(`/api/availability/${id}`, 'PUT', postData);

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            httpsRes.on('data', (chunk) => { data += chunk; });
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200) {
                    logSuccess('Availability slot updated successfully', req, { id });
                    res.json({ success: true, message: 'Availability slot updated' });
                } else {
                    logError(`Error updating availability slot, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to update availability slot' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for availability update', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to update availability slot' });
        });

        httpsReq.write(postData);
        httpsReq.end();
    } catch (error) {
        logError('Error updating availability slot', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to update availability slot' });
    }
});

/**
 * Delete a recurring availability slot
 * DELETE /api/availability/:id
 * STAFF only, same rationale as creating/updating one.
 */
app.delete('/api/availability/:id', tutorSession, isAuthenticated, isStaff, async (req, res) => {
    try {
        const { id } = req.params;

        logInfo('Deleting availability slot', req, { id });

        const options = createJavaApiRequestOptions(`/api/availability/${id}`, 'DELETE');

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            httpsRes.on('data', (chunk) => { data += chunk; });
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 204) {
                    logSuccess('Availability slot deleted successfully', req, { id });
                    res.json({ success: true, message: 'Availability slot deleted' });
                } else {
                    logError(`Error deleting availability slot, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to delete availability slot' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for availability deletion', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to delete availability slot' });
        });

        httpsReq.end();
    } catch (error) {
        logError('Error deleting availability slot', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to delete availability slot' });
    }
});

/**
 * Delete every recurring availability slot, for every tutor - the "danger
 * zone" action on the Availability page (see public/js/availability.js).
 * DELETE /api/availability
 * Body: { confirmText }, must exactly equal AVAILABILITY_WIPE_CONFIRM_TEXT
 * STAFF only. The confirmation phrase is enforced here too, not just in the
 * modal's submit button being disabled client-side - a direct API call still
 * can't skip it. There's no further undo once this succeeds.
 */
const AVAILABILITY_WIPE_CONFIRM_TEXT = 'DELETE ALL';
app.delete('/api/availability', tutorSession, isAuthenticated, isStaff, async (req, res) => {
    try {
        const { confirmText } = req.body;

        if (confirmText !== AVAILABILITY_WIPE_CONFIRM_TEXT) {
            return res.status(400).json({ error: `Type "${AVAILABILITY_WIPE_CONFIRM_TEXT}" exactly to confirm.` });
        }

        logWarning('Deleting ALL availability slots for ALL tutors', req);

        const options = createJavaApiRequestOptions('/api/availability', 'DELETE');

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            httpsRes.on('data', (chunk) => { data += chunk; });
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200) {
                    logWarning('All availability slots deleted', req, { response: data });
                    res.json({ success: true, message: 'All availability slots deleted' });
                } else {
                    logError(`Error deleting all availability slots, status: ${httpsRes.statusCode}`, req, { response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to delete all availability slots' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for bulk availability deletion', req, { error: error.message });
            res.status(500).json({ error: 'Failed to delete all availability slots' });
        });

        httpsReq.end();
    } catch (error) {
        logError('Error deleting all availability slots', req, { error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to delete all availability slots' });
    }
});

/**
 * Submit a new exception day request (present or absent) for the logged-in
 * tutor
 * POST /api/exception-days
 * Body: { type, day, startTime, endTime } - startTime/endTime are required
 * for type 'present' (the exceptional presence window), and optional for
 * type 'absent' (an early-departure time, a late-arrival time, or both -
 * see ExceptionDayService.createExceptionDay on the Java side for the exact
 * semantics). Omitted/null for a plain full-day absence.
 * GENERIC and STAFF (not GUEST) - tutorId is always the caller's own session
 * userId, never client-supplied, so a tutor can only request an exception for
 * themselves. Always created as "pending" by the Java side - approving/
 * refusing it is a separate, not-yet-built STAFF action.
 */
app.post('/api/exception-days', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { type, day, startTime, endTime } = req.body;

        if (!type || !day) {
            return res.status(400).json({ error: 'Type and day are required' });
        }
        if (type === 'present' && (!startTime || !endTime)) {
            return res.status(400).json({ error: 'Start and end time are required for a present exception' });
        }

        const exceptionData = {
            tutorId: req.session.userId,
            type,
            day,
            startTime: startTime || null,
            endTime: endTime || null
        };

        logInfo('Submitting new exception day', req, exceptionData);

        const postData = JSON.stringify(exceptionData);
        const options = createJavaApiRequestOptions('/api/exception-days', 'POST', postData);

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            httpsRes.on('data', (chunk) => { data += chunk; });
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 201) {
                    logSuccess('Exception day submitted successfully', req, exceptionData);
                    res.status(201).json({ success: true, message: 'Exception day submitted' });

                    // Fire-and-forget: notify every active STAFF member (other than the
                    // submitter, in case a STAFF tutor requests one for themselves) that
                    // a new request needs review. Never awaited, so a slow/failed send
                    // can't delay or break the response above.
                    let createdException;
                    try { createdException = JSON.parse(data); } catch (e) { createdException = null; }
                    const exceptionId = createdException ? createdException.id : null;

                    fetchFromJavaAPI('/api/users').then((allUsers) => {
                        (allUsers || [])
                            .filter(u => u.role === 'STAFF' && u.status === 'ACTIVE' && !u.anonymizedAt && u.id !== req.session.userId)
                            .forEach((staff) => {
                                sendPushToUser(staff.id, {
                                    title: 'New Availability Request',
                                    body: `${req.session.username} requested ${type === 'present' ? 'a presence' : 'an absence'} on ${day}`,
                                    url: '/availability',
                                    tag: `exception-day-${exceptionId}`
                                });
                            });
                    }).catch((error) => {
                        logError('Error fetching STAFF list to notify about new exception day', req, { error: error.message });
                    });
                } else {
                    logError(`Error submitting exception day, status: ${httpsRes.statusCode}`, req, { response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to submit exception day' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for exception day submission', req, { error: error.message });
            res.status(500).json({ error: 'Failed to submit exception day' });
        });

        httpsReq.write(postData);
        httpsReq.end();
    } catch (error) {
        logError('Error submitting exception day', req, { error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to submit exception day' });
    }
});

/**
 * Shared handler for approving/refusing a pending exception day.
 * STAFF only; the reviewing staffId is always the caller's own session
 * userId, never client-supplied.
 */
function reviewExceptionDay(action) {
    return async (req, res) => {
        try {
            const { id } = req.params;
            const reviewData = { staffId: req.session.userId };

            logInfo(`${action === 'approve' ? 'Approving' : 'Refusing'} exception day`, req, { id, ...reviewData });

            const postData = JSON.stringify(reviewData);
            const options = createJavaApiRequestOptions(`/api/exception-days/${id}/${action}`, 'PUT', postData);

            const httpsReq = https.request(options, (httpsRes) => {
                let data = '';
                httpsRes.on('data', (chunk) => { data += chunk; });
                httpsRes.on('end', () => {
                    if (httpsRes.statusCode === 200) {
                        logSuccess(`Exception day ${action}d successfully`, req, { id });
                        // Forward the updated exception back - lets the client patch its
                        // local state (pending list + calendar) without a full page reload
                        let exception;
                        try { exception = JSON.parse(data); } catch (e) { exception = null; }
                        res.json({ success: true, message: `Exception day ${action}d`, exception });

                        // Fire-and-forget: let the requester know the outcome. Never
                        // awaited, so a slow/failed send can't delay or break the
                        // response above.
                        if (exception && exception.tutorId != null) {
                            const approved = action === 'approve';
                            sendPushToUser(exception.tutorId, {
                                title: approved ? 'Request Approved' : 'Request Refused',
                                body: `Your ${exception.type === 'present' ? 'presence' : 'absence'} request for ${exception.day} was ${approved ? 'approved' : 'refused'}`,
                                url: '/availability',
                                tag: `exception-day-${exception.id}`
                            });
                        }
                    } else {
                        logError(`Error ${action}ing exception day, status: ${httpsRes.statusCode}`, req, { id, response: data });
                        res.status(httpsRes.statusCode).json({ error: data || `Failed to ${action} exception day` });
                    }
                });
            });

            httpsReq.on('error', (error) => {
                logError(`Error calling Java API to ${action} exception day`, req, { id, error: error.message });
                res.status(500).json({ error: `Failed to ${action} exception day` });
            });

            httpsReq.write(postData);
            httpsReq.end();
        } catch (error) {
            logError(`Error ${action}ing exception day`, req, { id: req.params.id, error: error.message, stack: error.stack });
            res.status(500).json({ error: `Failed to ${action} exception day` });
        }
    };
}

/**
 * Approve a pending exception day
 * PUT /api/exception-days/:id/approve
 * STAFF only
 */
app.put('/api/exception-days/:id/approve', tutorSession, isAuthenticated, isStaff, reviewExceptionDay('approve'));

/**
 * Refuse a pending exception day
 * PUT /api/exception-days/:id/refuse
 * STAFF only
 */
app.put('/api/exception-days/:id/refuse', tutorSession, isAuthenticated, isStaff, reviewExceptionDay('refuse'));

/**
 * Delete an exception day outright - presence or absence, pending or
 * already approved. Mainly for removing an approved exception that's
 * currently overriding a tutor's schedule, since approve/refuse can't
 * undo that once applied.
 * DELETE /api/exception-days/:id
 * STAFF only.
 */
app.delete('/api/exception-days/:id', tutorSession, isAuthenticated, isStaff, async (req, res) => {
    try {
        const { id } = req.params;

        logInfo('Deleting exception day', req, { id });

        const options = createJavaApiRequestOptions(`/api/exception-days/${id}`, 'DELETE');

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            httpsRes.on('data', (chunk) => { data += chunk; });
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 204) {
                    logSuccess('Exception day deleted successfully', req, { id });
                    res.json({ success: true, message: 'Exception day deleted' });
                } else {
                    logError(`Error deleting exception day, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to delete exception day' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for exception day deletion', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to delete exception day' });
        });

        httpsReq.end();
    } catch (error) {
        logError('Error deleting exception day', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to delete exception day' });
    }
});

/**
 * Staff panel
 * GET /staffPanel - Display staff management panel (STAFF role only)
 * Allows viewing and managing all tutors
 */
app.get('/staffPanel', tutorSession, isAuthenticated, blockGuest, async (req, res) => {
    try {
        const tutorId = req.session.userId;
        const userRole = req.session.role;
        
        // Fetch tutor data to verify STAFF role
        const tutorData = await fetchTutorData(tutorId);
        
        // Check if user is STAFF
        if (!tutorData || tutorData.role !== 'STAFF') {
            return res.redirect('/home');
        }
        
        // Fetch all tutors, students, and tests (for per-student average marks)
        const [allTutors, allStudents, allTests] = await Promise.all([
            fetchFromJavaAPI('/api/users'),
            fetchAllStudents(),
            fetchAllTests()
        ]);

        // Group marks by student to compute each student's average
        const marksByStudent = {};
        (allTests || []).forEach(test => {
            if (test.mark == null) return;
            if (!marksByStudent[test.studentId]) marksByStudent[test.studentId] = [];
            marksByStudent[test.studentId].push(test.mark);
        });

        // Erased students shouldn't show up in the Staff Panel's student list
        const studentsWithAvg = (allStudents || []).filter(student => !student.anonymizedAt).map(student => {
            const marks = marksByStudent[student.id] || [];
            const avgMark = marks.length
                ? marks.reduce((sum, m) => sum + m, 0) / marks.length
                : null;
            return {
                id: student.id,
                name: student.name,
                surname: student.surname,
                studentClass: student.studentClass,
                description: student.description || '',
                avgMark
            };
        });

        res.render('staffPanel', {
            userId: req.session.userId,
            user: { username: req.session.username, role: tutorData.role },
            // Erased tutors shouldn't show up in the Staff Panel's tutor list either.
            // /api/users returns full accounts (password hash included) - only
            // id/username/role are ever used client-side, so only those are sent.
            tutors: (allTutors || [])
                .filter(t => !t.anonymizedAt)
                .map(t => ({ id: t.id, username: t.username, role: t.role })),
            students: studentsWithAvg
        });
    } catch (error) {
        logError('Error accessing staff panel', req, { error: error.message });
        res.redirect('/home');
    }
});

/**
 * Evaluations page
 * GET /reports - Display student evaluations and marks tracking
 */
app.get('/reports', tutorSession, isAuthenticated, blockGuest, async (req, res) => {
    try {
        const tutorId = req.session.userId;

        const [tutorData, students, tests] = await Promise.all([
            fetchTutorData(tutorId),
            fetchAllStudents(),
            fetchTestsByTutor(tutorId)
        ]);

        // Enrich tests with student data for display (Test only stores studentId)
        const evaluationsWithStudents = await Promise.all(tests.map(async test => {
            const studentId = test.studentId;
            const student = studentId ? await fetchStudentData(studentId) : null;

            return {
                id: test.id,
                studentId,
                firstName: student?.name || 'Unknown',
                lastName: student?.surname || '',
                mark: test.mark,
                day: test.day,
                subject: test.subject || '',
                description: test.description || ''
            };
        }));

        res.render('reports', {
            userId: req.session.userId,
            user: { username: req.session.username, role: tutorData ? tutorData.role : req.session.role },
            // Erased students shouldn't be offered when adding a new evaluation.
            // reports.js's student picker only ever reads id/name/surname.
            students: (students || [])
                .filter(s => !s.anonymizedAt)
                .map(s => ({ id: s.id, name: s.name, surname: s.surname })),
            evaluations: evaluationsWithStudents,
            subjects: subjectsList
        });
    } catch (error) {
        logError('Error accessing reports page', req, { error: error.message });
        res.render('reports', {
            userId: req.session.userId,
            user: { username: req.session.username, role: req.session.role },
            students: [],
            evaluations: [],
            subjects: subjectsList
        });
    }
});

/**
 * Student profile page
 * GET /student/:id - Display a single student's profile page
 */
app.get('/student/:id', tutorSession, isAuthenticated, async (req, res) => {
    try {
        const tutorId = req.session.userId;
        const studentId = parseInt(req.params.id, 10);

        if (isNaN(studentId)) {
            return res.status(404).render('404', {
                user: { userId: req.session.userId, username: req.session.username, role: req.session.role },
                isAuthenticated: true
            });
        }

        const [tutorData, student] = await Promise.all([
            fetchTutorData(tutorId),
            fetchStudentData(studentId)
        ]);

        const isStaff = tutorData && tutorData.role === 'STAFF';
        const isGuest = tutorData && tutorData.role === 'GUEST';

        // STAFF may view any student. GUEST accounts may only view students assigned
        // to them (see Student.id_user) - everyone else is denied.
        let isAuthorized = isStaff;
        let assignedStudentIds = null;
        if (isGuest) {
            const assignedStudents = await fetchStudentsByGuest(tutorId);
            assignedStudentIds = new Set((assignedStudents || []).map(s => s.id));
            isAuthorized = assignedStudentIds.has(studentId);
        }

        if (!isAuthorized) {
            return res.redirect('/home');
        }

        if (!student) {
            return res.status(404).render('404', {
                user: { userId: req.session.userId, username: req.session.username, role: tutorData ? tutorData.role : req.session.role },
                isAuthenticated: true
            });
        }

        // Tests, prenotations, and lessons/hours all span every tutor who has ever dealt
        // with this student (full history) - not just the viewing tutor's own sessions
        const [tests, lessonsData, prenotationsData, allUsers, packsData] = await Promise.all([
            fetchTestsByStudent(studentId),
            fetchFromJavaAPI(`/api/lessons/student/${studentId}`),
            fetchPrenotationsByStudent(studentId),
            fetchFromJavaAPI('/api/users'),
            fetchPacksByStudent(studentId)
        ]);

        // GUEST accounts aren't tutors - exclude them from the prenotation
        // reassignment tutor list. /api/users returns full accounts (password
        // hash included) - the client only ever needs id/username, so only
        // those are forwarded to the browser.
        const allTutors = (allUsers || [])
            .filter(u => u.role !== 'GUEST')
            .map(u => ({ id: u.id, username: u.username }));

        // A pack is still active if it has no closure date
        const activePacks = (packsData || [])
            .filter(pack => pack.closure == null)
            .map(pack => ({
                id: pack.id,
                hours: pack.hours,
                usedHours: pack.usedHours || 0,
                unassignedHours: pack.unassignedHours || 0,
                firstUnassignedLessonStart: pack.firstUnassignedLessonStart || null,
                checked: pack.checked || 'open'
            }));

        // Shared cache so tests and prenotations don't re-fetch the same tutor twice
        const tutorCache = new Map();
        const getTutorName = async (id) => {
            if (id == null) return 'Unknown';
            if (!tutorCache.has(id)) {
                tutorCache.set(id, fetchTutorData(id));
            }
            const cachedTutor = await tutorCache.get(id);
            return cachedTutor ? cachedTutor.username : 'Unknown';
        };

        // Who tested/taught/booked this student is only exposed to STAFF - a
        // GUEST sees their own student's history (marks, dates, times) but
        // never the tutor's identity, so tutorId/tutorName are omitted from
        // the payload entirely rather than just hidden client-side.
        const evaluations = await Promise.all(tests.map(async test => {
            const entry = {
                id: test.id,
                mark: test.mark,
                day: test.day,
                subject: test.subject || '',
                description: test.description || ''
            };
            if (isStaff) {
                entry.tutorId = test.tutorId;
                entry.tutorName = await getTutorName(test.tutorId);
            }
            return entry;
        }));

        const prenotations = await Promise.all(prenotationsData.map(async prenotation => {
            const entry = {
                id: prenotation.id,
                startTime: prenotation.startTime,
                endTime: prenotation.endTime,
                flag: prenotation.flag
            };
            if (isStaff) {
                entry.tutorId = prenotation.tutorId;
                entry.tutorName = await getTutorName(prenotation.tutorId);
            }
            return entry;
        }));

        // Same restriction for lessons.
        const lessons = await Promise.all((lessonsData || []).map(async lesson => {
            const entry = {
                startTime: lesson.startTime,
                endTime: lesson.endTime
            };
            if (isStaff) {
                entry.tutorName = await getTutorName(lesson.tutorId);
            }
            return entry;
        }));

        res.render('student', {
            userId: req.session.userId,
            user: { username: req.session.username, role: tutorData.role },
            // student.js only ever reads id/name/surname/studentClass.
            student: { id: student.id, name: student.name, surname: student.surname, studentClass: student.studentClass },
            evaluations,
            lessons,
            prenotations,
            tutors: allTutors || [],
            packs: activePacks
        });
    } catch (error) {
        logError('Error accessing student profile page', req, { studentId: req.params.id, error: error.message });
        res.redirect('/home');
    }
});

// ! REPORT GENERATION API ROUTES (STAFF only) !

/**
 * Generate Excel report for lessons in a specific month
 * GET /api/reports/lessons-by-month?month=YYYY-MM
 * Returns: Excel file download with lessons grouped by tutor
 */
app.get('/api/reports/lessons-by-month', tutorSession, isAuthenticated, isStaff, async (req, res) => {
    try {
        const { month } = req.query; // Format: YYYY-MM (e.g., "2026-02")
        
        if (!month || !/^\d{4}-\d{2}$/.test(month)) {
            return res.status(400).json({ error: 'Invalid month format. Use YYYY-MM (e.g., 2026-02)' });
        }

        // Parse month and calculate start/end dates
        const [year, monthNum] = month.split('-').map(Number);
        const startDate = new Date(year, monthNum - 1, 1, 0, 0, 0);
        const endDate = new Date(year, monthNum, 0, 23, 59, 59);
        
        const startTime = startDate.toISOString().slice(0, 19);
        const endTime = endDate.toISOString().slice(0, 19);

        // Fetch lessons from Java API
        const lessons = await fetchFromJavaAPI(`/api/lessons/date-range?start=${startTime}&end=${endTime}`);
        
        if (!lessons || lessons.length === 0) {
            return res.status(404).json({ error: 'No lessons found for this month' });
        }

        // Generate Excel using utility function
        const { workbook, fileName } = await generateLessonsExcel(
            lessons,
            fetchStudentData,
            fetchTutorData,
            monthNum,
            year
        );

        // Set response headers for file download
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

        // Write to response
        await workbook.xlsx.write(res);
        res.end();
        
        logSuccess('Lessons report generated', req, { month, fileName });

    } catch (error) {
        logError('Error generating Excel report', req, { month: req.query.month, error: error.message });
        res.status(500).json({ error: 'Failed to generate report' });
    }
});

/**
 * Generate Excel report for lessons grouped by student in a specific month
 * GET /api/reports/lessons-by-student?month=YYYY-MM
 * Returns: Excel file download with lessons grouped by student
 */
app.get('/api/reports/lessons-by-student', tutorSession, isAuthenticated, isStaff, async (req, res) => {
    try {
        const { month } = req.query; // Format: YYYY-MM (e.g., "2026-02")
        
        if (!month || !/^\d{4}-\d{2}$/.test(month)) {
            return res.status(400).json({ error: 'Invalid month format. Use YYYY-MM (e.g., 2026-02)' });
        }

        // Parse month and calculate start/end dates
        const [year, monthNum] = month.split('-').map(Number);
        const startDate = new Date(year, monthNum - 1, 1, 0, 0, 0);
        const endDate = new Date(year, monthNum, 0, 23, 59, 59);
        
        const startTime = startDate.toISOString().slice(0, 19);
        const endTime = endDate.toISOString().slice(0, 19);

        // Fetch lessons from Java API
        const lessons = await fetchFromJavaAPI(`/api/lessons/date-range?start=${startTime}&end=${endTime}`);
        
        if (!lessons || lessons.length === 0) {
            return res.status(404).json({ error: 'No lessons found for this month' });
        }

        // Generate Excel using utility function
        const { workbook, fileName } = await generateStudentsLessonsExcel(
            lessons,
            fetchStudentData,
            fetchTutorData,
            monthNum,
            year
        );

        // Set response headers for file download
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

        // Write to response
        await workbook.xlsx.write(res);
        res.end();
        
        logSuccess('Students lessons report generated', req, { month, fileName });

    } catch (error) {
        logError('Error generating students Excel report', req, { month: req.query.month, error: error.message });
        res.status(500).json({ error: 'Failed to generate report' });
    }
});

/**
 * Generate yearly tutors statistics report
 * GET /api/reports/tutors-monthly-stats?year=YYYY
 * Returns: Excel file with monthly statistics for each tutor across 12 months
 */
app.get('/api/reports/tutors-monthly-stats', tutorSession, isAuthenticated, isStaff, async (req, res) => {
    try {
        const { year } = req.query; // Format: YYYY (e.g., "2026")
        
        if (!year || !/^\d{4}$/.test(year)) {
            return res.status(400).json({ error: 'Invalid year format. Use YYYY (e.g., 2026)' });
        }

        const yearNum = parseInt(year);
        
        // Calculate start/end dates for the entire year
        const startDate = new Date(yearNum, 0, 1, 0, 0, 0);
        const endDate = new Date(yearNum, 11, 31, 23, 59, 59);
        
        const startTime = startDate.toISOString().slice(0, 19);
        const endTime = endDate.toISOString().slice(0, 19);

        // Fetch all lessons for the year from Java API
        const lessons = await fetchFromJavaAPI(`/api/lessons/date-range?start=${startTime}&end=${endTime}`);
        
        if (!lessons || lessons.length === 0) {
            return res.status(404).json({ error: 'No lessons found for this year' });
        }

        // Fetch all tutors
        const tutors = await fetchFromJavaAPI('/api/users');
        
        if (!tutors || tutors.length === 0) {
            return res.status(404).json({ error: 'No tutors found' });
        }

        // Generate Excel using utility function
        const { workbook, filename } = await generateTutorMonthlyReport(
            lessons,
            tutors,
            fetchStudentData,
            yearNum
        );

        // Set response headers for file download
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

        // Write to response
        await workbook.xlsx.write(res);
        res.end();
        
        logSuccess('Tutors monthly stats report generated', req, { year, filename });

    } catch (error) {
        logError('Error generating tutors monthly stats report', req, { year: req.query.year, error: error.message });
        res.status(500).json({ error: 'Failed to generate report' });
    }
});

/**
 * Monthly hours per tutor, for the on-page Staff Panel table (JSON, not an Excel download).
 * GET /api/reports/tutor-monthly-hours?month=YYYY-MM
 * Returns: { tutors: [{id, username}], lessonsByTutor: { [tutorId]: [{classType, startTime, endTime}] } }
 * Covers STAFF and GENERIC tutors only (GUEST accounts never teach).
 */
app.get('/api/reports/tutor-monthly-hours', tutorSession, isAuthenticated, isStaff, async (req, res) => {
    try {
        const { month } = req.query; // Format: YYYY-MM (e.g., "2026-02")

        if (!month || !/^\d{4}-\d{2}$/.test(month)) {
            return res.status(400).json({ error: 'Invalid month format. Use YYYY-MM (e.g., 2026-02)' });
        }

        const [year, monthNum] = month.split('-').map(Number);
        const startDate = new Date(year, monthNum - 1, 1, 0, 0, 0);
        const endDate = new Date(year, monthNum, 0, 23, 59, 59);

        const startTime = startDate.toISOString().slice(0, 19);
        const endTime = endDate.toISOString().slice(0, 19);

        const [lessons, allUsers] = await Promise.all([
            fetchFromJavaAPI(`/api/lessons/date-range?start=${startTime}&end=${endTime}`),
            fetchFromJavaAPI('/api/users')
        ]);

        // Erased tutors shouldn't show up in the Staff Panel's hours table either
        const tutors = (allUsers || []).filter(u => (u.role === 'STAFF' || u.role === 'GENERIC') && !u.anonymizedAt);

        // Fetch each unique student referenced this month only once, not once per lesson
        const uniqueStudentIds = [...new Set((lessons || []).map(l => l.studentId).filter(Boolean))];
        const studentEntries = await Promise.all(uniqueStudentIds.map(async id => [id, await fetchStudentData(id)]));
        const studentById = new Map(studentEntries);

        const lessonsByTutor = {};
        (lessons || []).forEach(lesson => {
            const student = lesson.studentId ? studentById.get(lesson.studentId) : null;
            (lessonsByTutor[lesson.tutorId] = lessonsByTutor[lesson.tutorId] || []).push({
                classType: student?.studentClass || 'M',
                startTime: lesson.startTime,
                endTime: lesson.endTime
            });
        });

        res.json({
            tutors: tutors.map(t => ({ id: t.id, username: t.username })),
            lessonsByTutor
        });
    } catch (error) {
        logError('Error fetching tutor monthly hours', req, { month: req.query.month, error: error.message });
        res.status(500).json({ error: 'Failed to fetch tutor monthly hours' });
    }
});

app.get('/logout', tutorSession, (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            logError('Error destroying session', req, { error: err.message });
        }
        res.redirect('/login');
    });
});

app.post('/logout', tutorSession, (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            logError('Logout error', req, { error: err.message });
        }
        res.redirect('/login');
    });
});

// !!! AUTHENTICATION & SESSION API ROUTES !!!

/**
 * Check authentication status
 * GET /api/auth/status
 * Returns: JSON with authentication status and user info if logged in
 */
app.get('/api/auth/status', tutorSession, (req, res) => {
    if (req.session && req.session.userId) {
        res.json({
            authenticated: true,
            user: {
                id: req.session.userId,
                username: req.session.username,
                role: req.session.role
            }
        });
    } else {
        res.json({ authenticated: false });
    }
});

// !!! LESSONS API ROUTES !!!

/**
 * Create a new lesson
 * POST /api/lessons
 * Body: { studentId, description, lessonDate, startTime, endTime }
 * Supports multiple date/time formats for flexibility
 */
app.post('/api/lessons', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { studentId, description, lessonDate, startTime, endTime } = req.body;
        const tutorId = req.session.userId;
        
        let startDateTime, endDateTime;
        
        // Check if lessonDate is provided
        if (lessonDate) {
            // Use the provided date
            const [startHour, startMinute] = startTime.split(':');
            const [endHour, endMinute] = endTime.split(':');
            
            const startHourPadded = String(startHour).padStart(2, '0');
            const startMinutePadded = String(startMinute).padStart(2, '0');
            const endHourPadded = String(endHour).padStart(2, '0');
            const endMinutePadded = String(endMinute).padStart(2, '0');
            
            startDateTime = `${lessonDate}T${startHourPadded}:${startMinutePadded}:00`;
            endDateTime = `${lessonDate}T${endHourPadded}:${endMinutePadded}:00`;
        } else if (startTime.includes('T')) {
            // Already in full format, use as is
            startDateTime = startTime;
            endDateTime = endTime;
        } else {
            // Old format (HH:MM), use today's date
            const today = new Date();
            const [startHour, startMinute] = startTime.split(':');
            const [endHour, endMinute] = endTime.split(':');
            
            // Create datetime string in local time without UTC conversion
            const year = today.getFullYear();
            const month = String(today.getMonth() + 1).padStart(2, '0');
            const day = String(today.getDate()).padStart(2, '0');
            const startHourPadded = String(startHour).padStart(2, '0');
            const startMinutePadded = String(startMinute).padStart(2, '0');
            const endHourPadded = String(endHour).padStart(2, '0');
            const endMinutePadded = String(endMinute).padStart(2, '0');
            
            startDateTime = `${year}-${month}-${day}T${startHourPadded}:${startMinutePadded}:00`;
            endDateTime = `${year}-${month}-${day}T${endHourPadded}:${endMinutePadded}:00`;
        }
        
        const lessonData = {
            description: description || '',
            startTime: startDateTime,
            endTime: endDateTime,
            tutorId: parseInt(tutorId),
            studentId: parseInt(studentId)
        };
        
        logInfo('Creating new lesson', req, { studentId, tutorId });
        
        const postData = JSON.stringify(lessonData);
        
        const options = createJavaApiRequestOptions('/api/lessons', 'POST', postData);
        
        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            
            httpsRes.on('data', (chunk) => {
                data += chunk;
            });
            
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 201) {
                    logSuccess('Lesson created successfully', req, { studentId, tutorId });
                    try {
                        const lesson = JSON.parse(data);
                        res.json(lesson);
                    } catch (e) {
                        res.json({ success: true, message: 'Lesson created' });
                    }
                } else {
                    logError(`Error creating lesson, status: ${httpsRes.statusCode}`, req, { response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to create lesson' });
                }
            });
        });
        
        httpsReq.on('error', (error) => {
            logError('Error calling Java API for lesson creation', req, { error: error.message });
            res.status(500).json({ error: 'Failed to create lesson' });
        });
        
        httpsReq.write(postData);
        httpsReq.end();
        
    } catch (error) {
        logError('Error creating lesson', req, { error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to create lesson' });
    }
});

/**
 * Update an existing lesson
 * PUT /api/lessons/:id
 * Body: { studentId, description, lessonDate, startTime, endTime }
 * Same date/time format support as creation
 */
app.put('/api/lessons/:id', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { id } = req.params;
        const { studentId, description, lessonDate, startTime, endTime } = req.body;
        const tutorId = req.session.userId;

        let startDateTime, endDateTime;

        if (lessonDate) {
            const [startHour, startMinute] = startTime.split(':');
            const [endHour, endMinute] = endTime.split(':');

            const startHourPadded = String(startHour).padStart(2, '0');
            const startMinutePadded = String(startMinute).padStart(2, '0');
            const endHourPadded = String(endHour).padStart(2, '0');
            const endMinutePadded = String(endMinute).padStart(2, '0');

            startDateTime = `${lessonDate}T${startHourPadded}:${startMinutePadded}:00`;
            endDateTime = `${lessonDate}T${endHourPadded}:${endMinutePadded}:00`;
        } else if (startTime.includes('T')) {
            startDateTime = startTime;
            endDateTime = endTime;
        } else {
            const today = new Date();
            const [startHour, startMinute] = startTime.split(':');
            const [endHour, endMinute] = endTime.split(':');

            const year = today.getFullYear();
            const month = String(today.getMonth() + 1).padStart(2, '0');
            const day = String(today.getDate()).padStart(2, '0');
            const startHourPadded = String(startHour).padStart(2, '0');
            const startMinutePadded = String(startMinute).padStart(2, '0');
            const endHourPadded = String(endHour).padStart(2, '0');
            const endMinutePadded = String(endMinute).padStart(2, '0');

            startDateTime = `${year}-${month}-${day}T${startHourPadded}:${startMinutePadded}:00`;
            endDateTime = `${year}-${month}-${day}T${endHourPadded}:${endMinutePadded}:00`;
        }

        const lessonData = {
            description: description || '',
            startTime: startDateTime,
            endTime: endDateTime,
            tutorId: parseInt(tutorId),
            studentId: parseInt(studentId)
        };

        logInfo('Updating lesson', req, { id, studentId, tutorId });

        const postData = JSON.stringify(lessonData);

        const options = createJavaApiRequestOptions(`/api/lessons/${id}`, 'PUT', postData);

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';

            httpsRes.on('data', (chunk) => {
                data += chunk;
            });

            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 201) {
                    logSuccess('Lesson updated successfully', req, { id });
                    try {
                        const lesson = JSON.parse(data);
                        res.json(lesson);
                    } catch (e) {
                        res.json({ success: true, message: 'Lesson updated' });
                    }
                } else {
                    logError(`Error updating lesson, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to update lesson' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for lesson update', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to update lesson' });
        });

        httpsReq.write(postData);
        httpsReq.end();

    } catch (error) {
        logError('Error updating lesson', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to update lesson' });
    }
});

/**
 * Delete a lesson
 * DELETE /api/lessons/:id
 */
app.delete('/api/lessons/:id', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { id } = req.params;

        logInfo('Deleting lesson', req, { id });

        const options = createJavaApiRequestOptions(`/api/lessons/${id}`, 'DELETE');

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';

            httpsRes.on('data', (chunk) => {
                data += chunk;
            });

            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 204) {
                    logSuccess('Lesson deleted successfully', req, { id });
                    res.json({ success: true, message: 'Lesson deleted' });
                } else {
                    logError(`Error deleting lesson, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to delete lesson' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for lesson deletion', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to delete lesson' });
        });

        httpsReq.end();

    } catch (error) {
        logError('Error deleting lesson', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to delete lesson' });
    }
});

// !!! TESTS (EVALUATIONS) API ROUTES !!!

/**
 * Create a new test/evaluation
 * POST /api/tests
 * Body: { studentId, mark, date, subject, description }
 * tutorId is always the logged-in tutor - there's no tutor-assignment field on this form.
 */
app.post('/api/tests', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { studentId, mark, date, subject, description } = req.body;
        const tutorId = req.session.userId;

        if (!studentId || !date) {
            return res.status(400).json({ error: 'Student and date are required' });
        }

        const testData = {
            day: date,
            description: description || '',
            mark: mark !== undefined && mark !== null && mark !== '' ? parseFloat(mark) : null,
            subject: subject || null,
            tutorId: parseInt(tutorId),
            studentId: parseInt(studentId)
        };

        logInfo('Creating new test/evaluation', req, { studentId, tutorId });

        const postData = JSON.stringify(testData);

        const options = createJavaApiRequestOptions('/api/tests', 'POST', postData);

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';

            httpsRes.on('data', (chunk) => {
                data += chunk;
            });

            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 201) {
                    logSuccess('Test created successfully', req, { studentId, tutorId });
                    try {
                        const test = JSON.parse(data);
                        res.status(201).json(test);
                    } catch (e) {
                        res.status(201).json({ success: true, message: 'Test created' });
                    }
                } else {
                    logError(`Error creating test, status: ${httpsRes.statusCode}`, req, { response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to create test' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for test creation', req, { error: error.message });
            res.status(500).json({ error: 'Failed to create test' });
        });

        httpsReq.write(postData);
        httpsReq.end();

    } catch (error) {
        logError('Error creating test', req, { error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to create test' });
    }
});

/**
 * Delete a test/evaluation
 * DELETE /api/tests/:id
 */
app.delete('/api/tests/:id', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { id } = req.params;

        logInfo('Deleting test', req, { id });

        const options = createJavaApiRequestOptions(`/api/tests/${id}`, 'DELETE');

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';

            httpsRes.on('data', (chunk) => {
                data += chunk;
            });

            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 204) {
                    logSuccess('Test deleted successfully', req, { id });
                    res.json({ success: true, message: 'Test deleted' });
                } else {
                    logError(`Error deleting test, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to delete test' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for test deletion', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to delete test' });
        });

        httpsReq.end();

    } catch (error) {
        logError('Error deleting test', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to delete test' });
    }
});

// !!! PACKS (LESSON PACKAGES) API ROUTES !!!

/**
 * Create a new lesson package for a student
 * POST /api/packs
 * Body: { studentId, hours }
 */
app.post('/api/packs', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { studentId, hours, startDate, startTime } = req.body;

        if (!studentId || !hours || !startDate || !startTime) {
            return res.status(400).json({ error: 'Student, hours, and start date/time are required' });
        }

        const packData = {
            startTime: `${startDate}T${startTime}:00`,
            hours: parseFloat(hours),
            studentId: parseInt(studentId)
        };

        logInfo('Creating new pack', req, { studentId, hours, startDate, startTime });

        const postData = JSON.stringify(packData);

        const options = createJavaApiRequestOptions('/api/packs', 'POST', postData);

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';

            httpsRes.on('data', (chunk) => {
                data += chunk;
            });

            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 201) {
                    logSuccess('Pack created successfully', req, { studentId, hours });
                    try {
                        const pack = JSON.parse(data);
                        res.status(201).json(pack);
                    } catch (e) {
                        res.status(201).json({ success: true, message: 'Pack created' });
                    }
                } else {
                    logError(`Error creating pack, status: ${httpsRes.statusCode}`, req, { response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to create pack' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for pack creation', req, { error: error.message });
            res.status(500).json({ error: 'Failed to create pack' });
        });

        httpsReq.write(postData);
        httpsReq.end();

    } catch (error) {
        logError('Error creating pack', req, { error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to create pack' });
    }
});

/**
 * Close a lesson package (sets its closure date to today)
 * PUT /api/packs/:id/close
 */
app.put('/api/packs/:id/close', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { id } = req.params;

        logInfo('Closing pack', req, { id });

        const options = createJavaApiRequestOptions(`/api/packs/${id}/close`, 'PUT');

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';

            httpsRes.on('data', (chunk) => {
                data += chunk;
            });

            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200) {
                    logSuccess('Pack closed successfully', req, { id });
                    res.json({ success: true, message: 'Pack closed' });
                } else {
                    logError(`Error closing pack, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to close pack' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for pack closure', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to close pack' });
        });

        httpsReq.end();

    } catch (error) {
        logError('Error closing pack', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to close pack' });
    }
});

/**
 * Mark a lesson package as checked (paid/settled)
 * PUT /api/packs/:id/checked
 * STAFF only - this is a one-way flag (no endpoint reopens it) and is a
 * prerequisite on the Java side for closing the pack via /close below.
 */
app.put('/api/packs/:id/checked', tutorSession, isAuthenticated, isStaff, async (req, res) => {
    try {
        const { id } = req.params;

        logInfo('Marking pack as checked', req, { id });

        const options = createJavaApiRequestOptions(`/api/packs/${id}/checked`, 'PUT');

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';

            httpsRes.on('data', (chunk) => {
                data += chunk;
            });

            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200) {
                    logSuccess('Pack marked as checked successfully', req, { id });
                    res.json({ success: true, message: 'Pack marked as checked' });
                } else {
                    logError(`Error marking pack as checked, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to mark pack as checked' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for marking pack as checked', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to mark pack as checked' });
        });

        httpsReq.end();

    } catch (error) {
        logError('Error marking pack as checked', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to mark pack as checked' });
    }
});

/**
 * Delete a lesson package
 * DELETE /api/packs/:id
 * STAFF only - the Java side's `lesson.id_pack` FK is ON DELETE SET NULL
 * (Database/init.sql), so any lessons already logged against this pack are
 * kept and simply unlinked, not deleted along with it.
 */
app.delete('/api/packs/:id', tutorSession, isAuthenticated, isStaff, async (req, res) => {
    try {
        const { id } = req.params;

        logInfo('Deleting pack', req, { id });

        const options = createJavaApiRequestOptions(`/api/packs/${id}`, 'DELETE');

        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';

            httpsRes.on('data', (chunk) => {
                data += chunk;
            });

            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 204) {
                    logSuccess('Pack deleted successfully', req, { id });
                    res.json({ success: true, message: 'Pack deleted' });
                } else {
                    logError(`Error deleting pack, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to delete pack' });
                }
            });
        });

        httpsReq.on('error', (error) => {
            logError('Error calling Java API for pack deletion', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to delete pack' });
        });

        httpsReq.end();

    } catch (error) {
        logError('Error deleting pack', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to delete pack' });
    }
});

// !!! PUSH NOTIFICATIONS API ROUTES !!!
// Web Push (VAPID, not Firebase). GUEST accounts must be able to subscribe
// too (to receive notifications for their own device), so none of these are
// behind blockGuestApi - only isAuthenticated.

/**
 * Get the VAPID public key so the client can create a push subscription
 * GET /api/push/vapid-public-key
 */
app.get('/api/push/vapid-public-key', tutorSession, isAuthenticated, (req, res) => {
    res.json({ publicKey: VAPID_PUBLIC_KEY || null });
});

/**
 * Save (or update) the current user's push subscription for this device
 * POST /api/push/subscribe
 * Body: { subscription: PushSubscription.toJSON() }
 */
app.post('/api/push/subscribe', tutorSession, isAuthenticated, async (req, res) => {
    try {
        const { subscription } = req.body;
        if (!subscription || !subscription.endpoint || !subscription.keys) {
            return res.status(400).json({ error: 'Invalid subscription' });
        }

        const saved = await upsertPushSubscription(req.session.userId, subscription, req.headers['user-agent']);
        if (!saved) {
            return res.status(500).json({ error: 'Failed to save subscription' });
        }

        logInfo('Push subscription saved', req);
        res.status(201).json({ success: true });
    } catch (error) {
        logError('Error saving push subscription', req, { error: error.message });
        res.status(500).json({ error: 'Failed to save subscription' });
    }
});

/**
 * Remove a push subscription for this device (explicit opt-out)
 * POST /api/push/unsubscribe
 * Body: { endpoint }
 */
app.post('/api/push/unsubscribe', tutorSession, isAuthenticated, async (req, res) => {
    try {
        const { endpoint } = req.body;
        if (!endpoint) {
            return res.status(400).json({ error: 'endpoint is required' });
        }

        await deletePushSubscriptionByEndpoint(endpoint);
        logInfo('Push subscription removed', req);
        res.json({ success: true });
    } catch (error) {
        logError('Error removing push subscription', req, { error: error.message });
        res.status(500).json({ error: 'Failed to remove subscription' });
    }
});

// !!! PRENOTATIONS (BOOKINGS) API ROUTES !!!

/**
 * Create a new prenotation (lesson booking)
 * POST /api/prenotations
 * Body: { studentId, startTime, endTime, tutorId (optional for STAFF) }
 * STAFF can create prenotations for other tutors
 */
app.post('/api/prenotations', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { studentId, startTime, endTime, tutorId: requestedTutorId } = req.body;
        const currentUserId = req.session.userId;
        
        // Use requested tutorId if provided (for STAFF), otherwise use current user
        const tutorId = requestedTutorId || currentUserId;
        
        let startDateTime, endDateTime;
        
        // Check if startTime is already in full datetime format (YYYY-MM-DDTHH:MM:SS)
        if (startTime.includes('T')) {
            // Already in full format, use as is
            startDateTime = startTime;
            endDateTime = endTime;
        } else {
            // Old format (HH:MM), use today's date
            const today = new Date();
            const [startHour, startMinute] = startTime.split(':');
            const [endHour, endMinute] = endTime.split(':');
            
            // Create datetime string in local time without UTC conversion
            const year = today.getFullYear();
            const month = String(today.getMonth() + 1).padStart(2, '0');
            const day = String(today.getDate()).padStart(2, '0');
            const startHourPadded = String(startHour).padStart(2, '0');
            const startMinutePadded = String(startMinute).padStart(2, '0');
            const endHourPadded = String(endHour).padStart(2, '0');
            const endMinutePadded = String(endMinute).padStart(2, '0');
            
            startDateTime = `${year}-${month}-${day}T${startHourPadded}:${startMinutePadded}:00`;
            endDateTime = `${year}-${month}-${day}T${endHourPadded}:${endMinutePadded}:00`;
        }
        
        // Build prenotation DTO with IDs
        const prenotationData = {
            startTime: startDateTime,
            endTime: endDateTime,
            flag: false,
            studentId: parseInt(studentId),
            tutorId: parseInt(tutorId),
            creatorId: parseInt(currentUserId) // Always use the current logged-in user as creator
        };
        
        logInfo('Creating prenotation', req, { studentId, tutorId, startDateTime, endDateTime });
        
        const postData = JSON.stringify(prenotationData);
        
        const options = createJavaApiRequestOptions('/api/prenotations/create', 'POST', postData);
        
        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            
            httpsRes.on('data', (chunk) => {
                data += chunk;
            });
            
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 201) {
                    logSuccess('Prenotation created successfully', req, { data });
                    try {
                        const prenotation = JSON.parse(data);
                        res.json(prenotation);

                        // Fire-and-forget push notifications - never awaited, so a slow/failed
                        // send can't delay or break the response above. Both recipients (the
                        // assigned tutor and the student's linked GUEST, if any) get the same
                        // payload, so the student is fetched once and reused for both.
                        fetchStudentData(studentId).then((student) => {
                            const studentName = student ? `${student.name} ${student.surname}` : 'Unknown';
                            const pushPayload = {
                                title: `New Prenotation Assigned by ${req.session.username}`,
                                body: `For: ${studentName}\nAt: ${formatNotificationDateTime(startDateTime)}`,
                                url: '/calendar',
                                tag: `prenotation-${prenotation.id}`
                            };
                            if (parseInt(tutorId) !== parseInt(currentUserId)) {
                                sendPushToUser(tutorId, pushPayload);
                            }
                            if (student && student.userId) {
                                sendPushToUser(student.userId, pushPayload);
                            }
                        }).catch((error) => logError('Error looking up student for push notification', req, { error: error.message }));
                    } catch (e) {
                        res.json({ success: true, message: 'Prenotation created' });
                    }
                } else {
                    logError(`Error creating prenotation, status: ${httpsRes.statusCode}`, req, { response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to create prenotation' });
                }
            });
        });
        
        httpsReq.on('error', (error) => {
            logError('Error calling Java API for prenotation creation', req, { error: error.message });
            res.status(500).json({ error: 'Failed to create prenotation' });
        });
        
        httpsReq.write(postData);
        httpsReq.end();
        
    } catch (error) {
        logError('Error creating prenotation', req, { error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to create prenotation' });
    }
});

/**
 * Update an existing prenotation
 * PUT /api/prenotations/:id
 * Body: { studentId, startTime, endTime, tutorId (optional for STAFF) }
 */
app.put('/api/prenotations/:id', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { id } = req.params;
        const { studentId, startTime, endTime, tutorId: requestedTutorId } = req.body;
        const currentUserId = req.session.userId;

        // A GENERIC tutor can only edit prenotations they created themselves - one STAFF
        // created on their behalf is off-limits, so the existing creator must be checked
        // against the session before anything is forwarded to Java.
        const existingPrenotation = await fetchPrenotationById(id);
        if (!existingPrenotation) {
            return res.status(404).json({ error: 'Prenotation not found' });
        }
        if (req.session.role === 'generic' && parseInt(existingPrenotation.creatorId) !== parseInt(currentUserId)) {
            logError('GENERIC tutor attempted to edit a staff-created prenotation', req, { id, creatorId: existingPrenotation.creatorId });
            return res.status(403).json({ error: 'This prenotation was created by staff and cannot be modified' });
        }

        // Use requested tutorId if provided (for STAFF), otherwise use current user
        const tutorId = requestedTutorId || currentUserId;

        // Build prenotation DTO with IDs - the original creator is preserved rather than
        // reassigned to whoever edits it, so this check stays correct across future edits.
        const prenotationData = {
            startTime: startTime,
            endTime: endTime,
            flag: false,
            studentId: parseInt(studentId),
            tutorId: parseInt(tutorId),
            creatorId: parseInt(existingPrenotation.creatorId)
        };
        
        logInfo('Updating prenotation', req, { id, studentId, tutorId, startTime, endTime });
        
        const postData = JSON.stringify(prenotationData);
        
        const options = createJavaApiRequestOptions(`/api/prenotations/${id}`, 'PUT', postData);
        
        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            
            httpsRes.on('data', (chunk) => {
                data += chunk;
            });
            
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 201) {
                    logSuccess('Prenotation updated successfully', req, { id });
                    try {
                        const prenotation = JSON.parse(data);
                        res.json(prenotation);
                    } catch (e) {
                        res.json({ success: true, message: 'Prenotation updated' });
                    }
                } else {
                    logError(`Error updating prenotation, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to update prenotation' });
                }
            });
        });
        
        httpsReq.on('error', (error) => {
            logError('Error calling Java API for prenotation update', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to update prenotation' });
        });
        
        httpsReq.write(postData);
        httpsReq.end();
        
    } catch (error) {
        logError('Error updating prenotation', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to update prenotation' });
    }
});

/**
 * Delete a prenotation
 * DELETE /api/prenotations/:id
 */
app.delete('/api/prenotations/:id', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { id } = req.params;
        const currentUserId = req.session.userId;

        // Same rule as the PUT handler above: a GENERIC tutor can only delete a
        // prenotation they created themselves, not one STAFF created on their behalf.
        const existingPrenotation = await fetchPrenotationById(id);
        if (!existingPrenotation) {
            return res.status(404).json({ error: 'Prenotation not found' });
        }
        if (req.session.role === 'generic' && parseInt(existingPrenotation.creatorId) !== parseInt(currentUserId)) {
            logError('GENERIC tutor attempted to delete a staff-created prenotation', req, { id, creatorId: existingPrenotation.creatorId });
            return res.status(403).json({ error: 'This prenotation was created by staff and cannot be deleted' });
        }

        logInfo('Deleting prenotation', req, { id });
        
        const options = createJavaApiRequestOptions(`/api/prenotations/${id}`, 'DELETE');
        
        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            
            httpsRes.on('data', (chunk) => {
                data += chunk;
            });
            
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 204) {
                    logSuccess('Prenotation deleted successfully', req, { id });
                    res.json({ success: true, message: 'Prenotation deleted' });
                } else {
                    logError(`Error deleting prenotation, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to delete prenotation' });
                }
            });
        });
        
        httpsReq.on('error', (error) => {
            logError('Error calling Java API for prenotation deletion', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to delete prenotation' });
        });
        
        httpsReq.end();
        
    } catch (error) {
        logError('Error deleting prenotation', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to delete prenotation' });
    }
});

// !!! CALENDAR NOTES API ROUTES !!!

/**
 * The raw Java CalendarNote's creator/tutors are full nested User objects
 * (username, mail, role, status, anonymizedAt) - calendarScript.js only
 * ever reads their id/username, so only those are forwarded instead of
 * every assignee's account. Same flattening as calendarDataService.js's
 * getCalendarDataForRange, applied here for the single-note CRUD routes.
 */
function flattenCalendarNote(note) {
    return {
        id: note.id,
        description: note.description,
        startTime: note.startTime,
        endTime: note.endTime,
        creatorId: note.creator?.id ?? null,
        creatorUsername: note.creator?.username || null,
        tutorIds: (note.tutors || []).map(t => t.id)
    };
}

/**
 * Create a new calendar note (task/reminder)
 * POST /api/calendar-notes
 * Body: { description, startTime, endTime, tutorIds[] }
 * Can be shared with multiple tutors
 */
app.post('/api/calendar-notes', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { description, startTime, endTime, tutorIds } = req.body;
        const creatorId = req.session.userId;
        
        if (!description || !startTime || !endTime) {
            return res.status(400).json({ error: 'Description, start time, and end time are required' });
        }
        
        // Build calendar note data with DTO format
        const calendarNoteData = {
            description: description,
            startTime: startTime,
            endTime: endTime,
            creatorId: parseInt(creatorId),
            tutorIds: tutorIds || [] // Empty array if no tutors selected
        };
        
        logInfo('Creating calendar note', req, { description, startTime, endTime, tutorIds });
        
        const postData = JSON.stringify(calendarNoteData);
        
        const options = createJavaApiRequestOptions('/api/calendar-notes', 'POST', postData);
        
        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            
            httpsRes.on('data', (chunk) => {
                data += chunk;
            });
            
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 201) {
                    logSuccess('Calendar note created successfully', req);
                    try {
                        const note = JSON.parse(data);
                        res.json(flattenCalendarNote(note));

                        // Fire-and-forget: notify each assigned tutor except the creator.
                        // Never awaited, so a slow/failed send can't delay or break the response above.
                        (tutorIds || []).forEach((assignedTutorId) => {
                            if (parseInt(assignedTutorId) !== parseInt(creatorId)) {
                                sendPushToUser(assignedTutorId, {
                                    title: `New Note Assigned by ${req.session.username}`,
                                    body: description,
                                    url: '/calendar',
                                    tag: `calendar-note-${note.id}`
                                });
                            }
                        });
                    } catch (e) {
                        res.json({ success: true, message: 'Calendar note created' });
                    }
                } else {
                    logError(`Error creating calendar note, status: ${httpsRes.statusCode}`, req, { response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to create calendar note' });
                }
            });
        });
        
        httpsReq.on('error', (error) => {
            logError('Error calling Java API for calendar note creation', req, { error: error.message });
            res.status(500).json({ error: 'Failed to create calendar note' });
        });
        
        httpsReq.write(postData);
        httpsReq.end();
        
    } catch (error) {
        logError('Error creating calendar note', req, { error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to create calendar note' });
    }
});

/**
 * Get a single calendar note by ID
 * GET /api/calendar-notes/:id
 */
app.get('/api/calendar-notes/:id', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { id } = req.params;
        const note = await fetchFromJavaAPI(`/api/calendar-notes/${id}`);

        if (!note) {
            return res.status(404).json({ error: 'Note not found' });
        }

        // GENERIC tutors may only read a note they created or are assigned to -
        // without this, any authenticated tutor could read any note (full
        // description, creator, assignees) just by guessing/incrementing the id.
        // STAFF can read any note, same as everywhere else in the app.
        const currentUserId = req.session.userId;
        const isInvolved = (note.creator && note.creator.id === currentUserId) ||
            (note.tutors || []).some(t => t.id === currentUserId);
        if (req.session.role === 'generic' && !isInvolved) {
            logWarning('Unauthorized attempt to view calendar note', req, { noteId: id });
            return res.status(403).json({ error: 'You do not have access to this note' });
        }

        res.json(flattenCalendarNote(note));
    } catch (error) {
        logError('Error fetching calendar note', req, { id: req.params.id, error: error.message });
        res.status(500).json({ error: 'Failed to fetch calendar note' });
    }
});

/**
 * Update a calendar note
 * PUT /api/calendar-notes/:id
 * Body: { description, startTime, endTime, tutorIds[] }
 * Only the creator can edit the note (authorization check included)
 */
app.put('/api/calendar-notes/:id', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { id } = req.params;
        const { description, startTime, endTime, tutorIds } = req.body;
        const currentUserId = req.session.userId;
        
        if (!description || !startTime || !endTime) {
            return res.status(400).json({ error: 'Description, start time, and end time are required' });
        }
        
        // Fetch the note to verify creator
        const existingNote = await fetchFromJavaAPI(`/api/calendar-notes/${id}`);
        if (existingNote && existingNote.creator && existingNote.creator.id !== currentUserId) {
            logWarning('Unauthorized attempt to edit calendar note', req, { noteId: id, noteCreatorId: existingNote.creator.id });
            return res.status(403).json({ error: 'Only the creator can edit this note' });
        }
        
        // Build calendar note data with DTO format
        const calendarNoteData = {
            description: description,
            startTime: startTime,
            endTime: endTime,
            creatorId: parseInt(currentUserId),
            tutorIds: tutorIds || []
        };
        
        logInfo('Updating calendar note', req, { id, description });
        
        const postData = JSON.stringify(calendarNoteData);
        
        const options = createJavaApiRequestOptions(`/api/calendar-notes/${id}`, 'PUT', postData);
        
        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            
            httpsRes.on('data', (chunk) => {
                data += chunk;
            });
            
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 201) {
                    logSuccess('Calendar note updated successfully', req, { id });
                    try {
                        const note = JSON.parse(data);
                        res.json(flattenCalendarNote(note));
                    } catch (e) {
                        res.json({ success: true, message: 'Calendar note updated' });
                    }
                } else {
                    logError(`Error updating calendar note, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to update calendar note' });
                }
            });
        });
        
        httpsReq.on('error', (error) => {
            logError('Error calling Java API for calendar note update', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to update calendar note' });
        });
        
        httpsReq.write(postData);
        httpsReq.end();
        
    } catch (error) {
        logError('Error updating calendar note', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to update calendar note' });
    }
});

/**
 * Delete a calendar note
 * DELETE /api/calendar-notes/:id
 * Only the creator can delete the note (authorization check included)
 */
app.delete('/api/calendar-notes/:id', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { id } = req.params;
        const currentUserId = req.session.userId;
        
        // Fetch the note to verify creator
        const existingNote = await fetchFromJavaAPI(`/api/calendar-notes/${id}`);
        if (existingNote && existingNote.creator && existingNote.creator.id !== currentUserId) {
            logWarning('Unauthorized attempt to delete calendar note', req, { noteId: id, noteCreatorId: existingNote.creator.id });
            return res.status(403).json({ error: 'Only the creator can delete this note' });
        }
        
        logInfo('Deleting calendar note', req, { id });
        
        const options = createJavaApiRequestOptions(`/api/calendar-notes/${id}?userId=${currentUserId}`, 'DELETE');
        
        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            
            httpsRes.on('data', (chunk) => {
                data += chunk;
            });
            
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 204) {
                    logSuccess('Calendar note deleted successfully', req, { id });
                    res.json({ success: true, message: 'Calendar note deleted' });
                } else {
                    logError(`Error deleting calendar note, status: ${httpsRes.statusCode}`, req, { id, response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to delete calendar note' });
                }
            });
        });
        
        httpsReq.on('error', (error) => {
            logError('Error calling Java API for calendar note deletion', req, { id, error: error.message });
            res.status(500).json({ error: 'Failed to delete calendar note' });
        });
        
        httpsReq.end();
        
    } catch (error) {
        logError('Error deleting calendar note', req, { id: req.params.id, error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to delete calendar note' });
    }
});

// !!! STUDENTS API ROUTES !!!

/**
 * Create a new student
 * POST /api/students
 * Body: { name, surname, studentClass, description (optional) }
 * studentClass must be M (Middle), S (Secondary), or U (University)
 */
app.post('/api/students', tutorSession, isAuthenticated, blockGuestApi, async (req, res) => {
    try {
        const { name, surname, studentClass, description } = req.body;
        
        if (!name || !surname || !studentClass) {
            return res.status(400).json({ error: 'Name, surname, and class are required' });
        }
        
        // Validate class
        if (!['M', 'S', 'U'].includes(studentClass)) {
            return res.status(400).json({ error: 'Class must be M, S, or U' });
        }
        
        // Build student data
        const studentData = {
            name: name,
            surname: surname,
            studentClass: studentClass,
            description: description || '',
            status: 'ACTIVE'
        };
        
        logInfo('Creating student', req, { name, surname, studentClass });
        
        const postData = JSON.stringify(studentData);
        
        const options = createJavaApiRequestOptions('/api/students', 'POST', postData);
        
        const httpsReq = https.request(options, (httpsRes) => {
            let data = '';
            
            httpsRes.on('data', (chunk) => {
                data += chunk;
            });
            
            httpsRes.on('end', () => {
                if (httpsRes.statusCode === 200 || httpsRes.statusCode === 201) {
                    logSuccess('Student created successfully', req, { name, surname });
                    try {
                        const student = JSON.parse(data);
                        res.json(student);
                    } catch (e) {
                        res.json({ success: true, message: 'Student created' });
                    }
                } else {
                    logError(`Error creating student, status: ${httpsRes.statusCode}`, req, { response: data });
                    res.status(httpsRes.statusCode).json({ error: data || 'Failed to create student' });
                }
            });
        });
        
        httpsReq.on('error', (error) => {
            logError('Error calling Java API for student creation', req, { error: error.message });
            res.status(500).json({ error: 'Failed to create student' });
        });
        
        httpsReq.write(postData);
        httpsReq.end();
        
    } catch (error) {
        logError('Error creating student', req, { error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Failed to create student' });
    }
});

// !!! ADMIN API ROUTES (Admin only) !!!

/**
 * Get all tutors
 * GET /api/admin/tutors
 * Returns list of all tutors in the system (GENERIC/STAFF only - GUEST accounts
 * are managed separately, see /api/admin/guests)
 */
app.get('/api/admin/tutors', adminSession, isAdmin, async (req, res) => {
    try {
        const users = await fetchFromJavaAPI('/api/users', 'GET');
        // /api/users returns full accounts (password hash included) - the admin
        // panel only ever displays/needs these fields, so only those go out.
        const tutors = (users || [])
            .filter(u => u.role !== 'GUEST')
            .map(u => ({ id: u.id, username: u.username, role: u.role, status: u.status, anonymizedAt: u.anonymizedAt }));
        res.json(tutors);
    } catch (error) {
        logError('Error fetching tutors', req, { error: error.message });
        res.status(500).json({ error: 'Failed to fetch tutors' });
    }
});

/**
 * Get all guest accounts
 * GET /api/admin/guests
 * Returns list of all GUEST-role users in the system (e.g. parents/guardians)
 */
app.get('/api/admin/guests', adminSession, isAdmin, async (req, res) => {
    try {
        const guests = await fetchFromJavaAPI('/api/users/role/GUEST', 'GET');
        // /api/users/role/GUEST returns full accounts (password hash included) -
        // the admin panel only ever displays/needs these fields, so only those go out.
        res.json((guests || []).map(g => ({ id: g.id, username: g.username, role: g.role, mail: g.mail, anonymizedAt: g.anonymizedAt })));
    } catch (error) {
        logError('Error fetching guest accounts', req, { error: error.message });
        res.status(500).json({ error: 'Failed to fetch guest accounts' });
    }
});

/**
 * Get all students
 * GET /api/admin/students
 * Returns list of all students in the system
 */
app.get('/api/admin/students', adminSession, isAdmin, async (req, res) => {
    try {
        const students = await fetchFromJavaAPI('/api/students', 'GET');
        // admin.js's roster/duplicate-detection rendering only ever reads
        // id/name/surname/studentClass/description/anonymizedAt.
        res.json((students || []).map(s => ({
            id: s.id, name: s.name, surname: s.surname, studentClass: s.studentClass,
            description: s.description || '', anonymizedAt: s.anonymizedAt
        })));
    } catch (error) {
        logError('Error fetching students', req, { error: error.message });
        res.status(500).json({ error: 'Failed to fetch students' });
    }
});

/**
 * Change tutor role
 * PATCH /api/admin/tutors/:id/role
 * Body: { role: 'STAFF' | 'GENERIC' }
 * Updates tutor's role for access control
 */
app.patch('/api/admin/tutors/:id/role', adminSession, isAdmin, async (req, res) => {
    try {
        const tutorId = req.params.id;
        const { role } = req.body;

        if (!role || !['STAFF', 'GENERIC'].includes(role)) {
            return res.status(400).json({ error: 'Role must be STAFF or GENERIC' });
        }

        // Erasure is terminal - an anonymized account's role/status can't be changed back
        const existingTutor = await fetchFromJavaAPI(`/api/users/${tutorId}`, 'GET');
        if (existingTutor?.anonymizedAt) {
            return res.status(409).json({ error: 'This account has been erased and can no longer be modified' });
        }

        // Use the specific PATCH endpoint for role update
        const updatedTutor = await fetchFromJavaAPI(`/api/users/${tutorId}/role`, 'PATCH', { role });

        logSuccess('Tutor role updated', req, { tutorId, role });
        // Raw User response (password hash included) - admin.js only reads
        // id/username/role/status/anonymizedAt.
        res.json({ id: updatedTutor.id, username: updatedTutor.username, role: updatedTutor.role, status: updatedTutor.status, anonymizedAt: updatedTutor.anonymizedAt });
    } catch (error) {
        logError('Error updating tutor role', req, { tutorId: req.params.id, error: error.message });
        if (error.statusCode === 404) {
            return res.status(404).json({ error: 'Tutor not found' });
        }
        res.status(500).json({ error: 'Failed to update tutor role' });
    }
});

/**
 * Change tutor status (block/unblock)
 * PATCH /api/admin/tutors/:id/status
 * Body: { status: 'ACTIVE' | 'BLOCKED' }
 * Used to block misbehaving tutors or reactivate accounts
 */
app.patch('/api/admin/tutors/:id/status', adminSession, isAdmin, async (req, res) => {
    try {
        const tutorId = req.params.id;
        const { status } = req.body;

        if (!status || !['ACTIVE', 'BLOCKED'].includes(status)) {
            return res.status(400).json({ error: 'Status must be ACTIVE or BLOCKED' });
        }

        // Erasure is terminal - don't let a DISCONTINUED (erased) account be flipped back to ACTIVE/BLOCKED
        const existingTutor = await fetchFromJavaAPI(`/api/users/${tutorId}`, 'GET');
        if (existingTutor?.anonymizedAt) {
            return res.status(409).json({ error: 'This account has been erased and can no longer be modified' });
        }

        // Use the specific PATCH endpoint for status update
        const updatedTutor = await fetchFromJavaAPI(`/api/users/${tutorId}/status`, 'PATCH', { status });

        logSuccess('Tutor status updated', req, { tutorId, status });
        // Raw User response (password hash included) - admin.js only reads
        // id/username/role/status/anonymizedAt.
        res.json({ id: updatedTutor.id, username: updatedTutor.username, role: updatedTutor.role, status: updatedTutor.status, anonymizedAt: updatedTutor.anonymizedAt });
    } catch (error) {
        logError('Error updating tutor status', req, { tutorId: req.params.id, error: error.message });
        if (error.statusCode === 404) {
            return res.status(404).json({ error: 'Tutor not found' });
        }
        res.status(500).json({ error: 'Failed to update tutor status' });
    }
});

/**
 * Create a new tutor
 * POST /api/admin/tutors
 * Body: { username, password, role: 'STAFF' | 'GENERIC' }
 * Password is automatically hashed with bcrypt before storing
 */
app.post('/api/admin/tutors', adminSession, isAdmin, async (req, res) => {
    try {
        const { username, password, role } = req.body;

        logInfo('Creating new tutor', req, { username, role });

        if (!username || !password) {
            return res.status(400).json({ error: 'Username and password are required' });
        }

        if (!role || !['STAFF', 'GENERIC'].includes(role)) {
            return res.status(400).json({ error: 'Role must be STAFF or GENERIC' });
        }

        if (password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters' });
        }

        // Hash password with bcrypt before saving
        const hashedPassword = await hashPassword(password);
        logInfo('Password hashed for new tutor', req, { username });

        const tutorData = {
            username: username,
            password: hashedPassword,
            role: role,
            status: 'ACTIVE',
            adminId: req.session.adminId
        };

        const newTutor = await fetchFromJavaAPI('/api/users', 'POST', tutorData);

        logSuccess('Tutor created successfully', req, { username });
        // Raw User response (password hash included) - admin.js only reads
        // id/username/role/status/anonymizedAt.
        res.status(201).json({ id: newTutor.id, username: newTutor.username, role: newTutor.role, status: newTutor.status, anonymizedAt: newTutor.anonymizedAt });
    } catch (error) {
        logError('Error creating tutor', req, { error: error.message, stack: error.stack });
        if (error.statusCode === 409) {
            return res.status(409).json({ error: 'Username already exists' });
        }
        res.status(500).json({ error: 'Failed to create tutor' });
    }
});

/**
 * Create a new guest account
 * POST /api/admin/guests
 * Body: { username, mail, password }
 * Password is automatically hashed with bcrypt before storing. Role is always GUEST.
 */
app.post('/api/admin/guests', adminSession, isAdmin, async (req, res) => {
    try {
        const { username, mail, password } = req.body;

        logInfo('Creating new guest account', req, { username, mail });

        if (!username || !mail || !password) {
            return res.status(400).json({ error: 'Username, email, and password are required' });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
            return res.status(400).json({ error: 'Invalid email address' });
        }

        if (password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters' });
        }

        // Hash password with bcrypt before saving
        const hashedPassword = await hashPassword(password);
        logInfo('Password hashed for new guest account', req, { username });

        const guestData = {
            username: username,
            password: hashedPassword,
            mail: mail,
            role: 'GUEST',
            status: 'ACTIVE',
            adminId: req.session.adminId
        };

        const newGuest = await fetchFromJavaAPI('/api/users', 'POST', guestData);

        logSuccess('Guest account created successfully', req, { username });
        // Raw User response (password hash included) - admin.js only reads
        // id/username/role/mail/anonymizedAt.
        res.status(201).json({ id: newGuest.id, username: newGuest.username, role: newGuest.role, mail: newGuest.mail, anonymizedAt: newGuest.anonymizedAt });
    } catch (error) {
        logError('Error creating guest account', req, { error: error.message, stack: error.stack });
        if (error.statusCode === 409) {
            return res.status(409).json({ error: 'Username already exists' });
        }
        res.status(500).json({ error: 'Failed to create guest account' });
    }
});

/**
 * Change student class
 * PATCH /api/admin/students/:id/class
 * Body: { studentClass: 'M' | 'S' | 'U' }
 * M = Middle School, S = Secondary School, U = University
 */
app.patch('/api/admin/students/:id/class', adminSession, isAdmin, async (req, res) => {
    try {
        const studentId = req.params.id;
        const { studentClass } = req.body;

        if (!studentClass || !['M', 'S', 'U'].includes(studentClass)) {
            return res.status(400).json({ error: 'Class must be M, S, or U' });
        }

        // Fetch current student data
        const student = await fetchFromJavaAPI(`/api/students/${studentId}`, 'GET');
        if (!student) {
            return res.status(404).json({ error: 'Student not found' });
        }

        // Erasure is terminal - an anonymized student's record can't be changed back
        if (student.anonymizedAt) {
            return res.status(409).json({ error: 'This student has been erased and can no longer be modified' });
        }

        // Update student class
        student.studentClass = studentClass;
        const updatedStudent = await fetchFromJavaAPI(`/api/students/${studentId}`, 'PUT', student);
        
        logSuccess('Student class updated', req, { studentId, studentClass });
        res.json(updatedStudent);
    } catch (error) {
        logError('Error updating student class', req, { studentId: req.params.id, error: error.message });
        res.status(500).json({ error: 'Failed to update student class' });
    }
});

/**
 * Rename a student
 * PATCH /api/admin/students/:id/name
 * Body: { name, surname }
 * Edited directly from the student list on the admin's home/panel page.
 *
 * Forwards straight to Java's own PATCH /api/students/:id/name (not a
 * fetch-then-PUT-the-whole-object round trip, unlike .../class above) -
 * that generic PUT silently clears the student's linked GUEST account,
 * since Student.user is never deserialized from JSON. See
 * StudentController#updateStudentName's Javadoc on the Java side.
 */
app.patch('/api/admin/students/:id/name', adminSession, isAdmin, async (req, res) => {
    try {
        const studentId = req.params.id;
        const { name, surname } = req.body;

        if (!name || !name.trim() || !surname || !surname.trim()) {
            return res.status(400).json({ error: 'Name and surname are required' });
        }

        const updatedStudent = await fetchFromJavaAPI(`/api/students/${studentId}/name`, 'PATCH', {
            name: name.trim(),
            surname: surname.trim()
        });

        logSuccess('Student renamed', req, { studentId, name: name.trim(), surname: surname.trim() });
        res.json(updatedStudent);
    } catch (error) {
        logError('Error renaming student', req, { studentId: req.params.id, error: error.message });
        if (error.statusCode === 404) {
            return res.status(404).json({ error: 'Student not found' });
        }
        if (error.statusCode === 409) {
            return res.status(409).json({ error: 'This student has been erased and can no longer be modified' });
        }
        res.status(500).json({ error: 'Failed to rename student' });
    }
});

/**
 * Merge a duplicate student into another, then permanently delete the duplicate
 * POST /api/admin/students/:id/merge
 * Body: { mergeId }
 * :id is the student to keep; mergeId is the duplicate to merge away.
 *
 * Used by the "Possible Duplicate Students" list on the admin's home/panel
 * page. Forwards straight to Java's POST /api/students/:id/merge, which
 * reassigns every lesson/prenotation/test/pack from mergeId to :id (and
 * carries over mergeId's linked GUEST account if :id doesn't already have
 * one) before hard-deleting mergeId - a real delete, not the anonymizing
 * erasure DELETE /api/admin/students/:id/erasure uses. See
 * StudentService#mergeStudents's Javadoc on the Java side for the full contract.
 */
app.post('/api/admin/students/:id/merge', adminSession, isAdmin, async (req, res) => {
    try {
        const studentId = req.params.id;
        const { mergeId } = req.body;

        if (!mergeId) {
            return res.status(400).json({ error: 'mergeId is required' });
        }

        const mergedStudent = await fetchFromJavaAPI(`/api/students/${studentId}/merge`, 'POST', { mergeId });

        logSuccess('Students merged', req, { studentId, mergeId });
        res.json(mergedStudent);
    } catch (error) {
        logError('Error merging students', req, { studentId: req.params.id, mergeId: req.body.mergeId, error: error.message });
        if (error.statusCode === 400) {
            return res.status(400).json({ error: 'Failed to merge students - check both IDs exist' });
        }
        res.status(500).json({ error: 'Failed to merge students' });
    }
});

/**
 * Update a guest account's profile (username, email, and optionally password)
 * PATCH /api/admin/guests/:id
 * Body: { username, mail, password? }
 * Password is only changed if provided (and re-hashed with bcrypt here before forwarding).
 */
app.patch('/api/admin/guests/:id', adminSession, isAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { username, mail, password } = req.body;

        if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
            return res.status(400).json({ error: 'Invalid email address' });
        }

        // Erasure is terminal - an anonymized account's profile can't be repopulated
        const existingGuest = await fetchFromJavaAPI(`/api/users/${id}`, 'GET');
        if (existingGuest?.anonymizedAt) {
            return res.status(409).json({ error: 'This account has been erased and can no longer be modified' });
        }

        const profileData = { username, mail };

        if (password) {
            if (password.length < 8) {
                return res.status(400).json({ error: 'Password must be at least 8 characters' });
            }
            profileData.password = await hashPassword(password);
            logInfo('Password hashed for guest account update', req, { id });
        }

        const updatedGuest = await fetchFromJavaAPI(`/api/users/${id}/profile`, 'PATCH', profileData);

        logSuccess('Guest account profile updated', req, { id, username, mail, passwordChanged: !!password });
        // Raw User response (password hash included) - admin.js only reads
        // id/username/role/mail/anonymizedAt.
        res.json({ id: updatedGuest.id, username: updatedGuest.username, role: updatedGuest.role, mail: updatedGuest.mail, anonymizedAt: updatedGuest.anonymizedAt });
    } catch (error) {
        logError('Error updating guest account', req, { id: req.params.id, error: error.message });
        if (error.statusCode === 409) {
            return res.status(409).json({ error: 'Username already exists' });
        }
        res.status(500).json({ error: 'Failed to update guest account' });
    }
});

/**
 * Get students not linked to any guest account
 * GET /api/admin/students/unassigned
 * Used to populate the pool of students a guest account can be assigned to.
 */
app.get('/api/admin/students/unassigned', adminSession, isAdmin, async (req, res) => {
    try {
        const students = await fetchFromJavaAPI('/api/students/unassigned', 'GET');
        // The "Assign a Student" dropdown only ever reads id/name/surname.
        res.json((students || []).map(s => ({ id: s.id, name: s.name, surname: s.surname })));
    } catch (error) {
        logError('Error fetching unassigned students', req, { error: error.message });
        res.status(500).json({ error: 'Failed to fetch unassigned students' });
    }
});

/**
 * Get students assigned to a specific guest account
 * GET /api/admin/guests/:id/students
 */
app.get('/api/admin/guests/:id/students', adminSession, isAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const students = await fetchFromJavaAPI(`/api/students/guest/${id}`, 'GET');
        // renderAssignedStudents only ever reads id/name/surname.
        res.json((students || []).map(s => ({ id: s.id, name: s.name, surname: s.surname })));
    } catch (error) {
        logError('Error fetching guest\'s assigned students', req, { id: req.params.id, error: error.message });
        res.status(500).json({ error: 'Failed to fetch assigned students' });
    }
});

/**
 * Assign or unassign a student's guest account
 * PATCH /api/admin/students/:id/guest
 * Body: { userId } - the guest's user ID, or null to unassign
 */
app.patch('/api/admin/students/:id/guest', adminSession, isAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { userId } = req.body;

        // Erasure is terminal - neither side of an erased student/guest link can be changed
        const existingStudent = await fetchFromJavaAPI(`/api/students/${id}`, 'GET');
        if (existingStudent?.anonymizedAt) {
            return res.status(409).json({ error: 'This student has been erased and can no longer be modified' });
        }
        if (userId) {
            const existingGuest = await fetchFromJavaAPI(`/api/users/${userId}`, 'GET');
            if (existingGuest?.anonymizedAt) {
                return res.status(409).json({ error: 'This guest account has been erased and can no longer be assigned' });
            }
        }

        const updatedStudent = await fetchFromJavaAPI(`/api/students/${id}/guest`, 'PATCH', { userId: userId || null });

        logSuccess('Student guest assignment updated', req, { studentId: id, userId });
        res.json(updatedStudent);
    } catch (error) {
        logError('Error updating student guest assignment', req, { studentId: req.params.id, error: error.message });
        res.status(500).json({ error: 'Failed to update student guest assignment' });
    }
});

/**
 * GDPR right-to-erasure for a tutor (GENERIC/STAFF) account.
 * DELETE /api/admin/tutors/:id/erasure
 * Anonymizes the account's PII in place (Java side) rather than deleting it -
 * lesson/test/prenotation/calendar-note history stays intact. Irreversible.
 */
app.delete('/api/admin/tutors/:id/erasure', adminSession, isAdmin, async (req, res) => {
    try {
        const tutorId = req.params.id;

        // /api/users/{id} DELETE doesn't discriminate by role - make sure this route
        // (meant for GENERIC/STAFF) isn't used to erase a GUEST account by id
        const existingUser = await fetchFromJavaAPI(`/api/users/${tutorId}`, 'GET');
        if (existingUser?.role === 'GUEST') {
            return res.status(400).json({ error: 'This account is a guest, not a tutor - use the guest erasure endpoint' });
        }

        const erased = await fetchFromJavaAPI(`/api/users/${tutorId}`, 'DELETE');

        logSuccess('Tutor erased (GDPR right to erasure)', req, { tutorId });
        // Raw User response (password hash included) - admin.js only merges
        // id/username/role/status/anonymizedAt into its local tutor list.
        res.json({ id: erased.id, username: erased.username, role: erased.role, status: erased.status, anonymizedAt: erased.anonymizedAt });
    } catch (error) {
        logError('Error erasing tutor', req, { tutorId: req.params.id, error: error.message });
        if (error.statusCode === 404) {
            return res.status(404).json({ error: 'Tutor not found' });
        }
        if (error.statusCode === 409) {
            return res.status(409).json({ error: 'This tutor was already erased' });
        }
        res.status(500).json({ error: 'Failed to erase tutor' });
    }
});

/**
 * GDPR right-to-erasure for a guest (GUEST-role) account.
 * DELETE /api/admin/guests/:id/erasure
 * Guests are app_user rows too, so this proxies to the same Java erase endpoint
 * as tutors. Anonymizing (not deleting) the account also means the student(s)
 * linked via student.id_user are never cascade-affected.
 */
app.delete('/api/admin/guests/:id/erasure', adminSession, isAdmin, async (req, res) => {
    try {
        const guestId = req.params.id;

        // /api/users/{id} DELETE doesn't discriminate by role - make sure this route
        // (meant for GUEST accounts) isn't used to erase a tutor/staff account by id
        const existingUser = await fetchFromJavaAPI(`/api/users/${guestId}`, 'GET');
        if (existingUser && existingUser.role !== 'GUEST') {
            return res.status(400).json({ error: 'This account is not a guest - use the tutor erasure endpoint' });
        }

        const erased = await fetchFromJavaAPI(`/api/users/${guestId}`, 'DELETE');

        logSuccess('Guest account erased (GDPR right to erasure)', req, { guestId });
        // Raw User response (password hash included) - admin.js only merges
        // id/username/role/mail/anonymizedAt into its local guest list.
        res.json({ id: erased.id, username: erased.username, role: erased.role, mail: erased.mail, anonymizedAt: erased.anonymizedAt });
    } catch (error) {
        logError('Error erasing guest account', req, { guestId: req.params.id, error: error.message });
        if (error.statusCode === 404) {
            return res.status(404).json({ error: 'Guest account not found' });
        }
        if (error.statusCode === 409) {
            return res.status(409).json({ error: 'This guest account was already erased' });
        }
        res.status(500).json({ error: 'Failed to erase guest account' });
    }
});

/**
 * GDPR right-to-erasure for a student.
 * DELETE /api/admin/students/:id/erasure
 * Anonymizes the student's PII in place (Java side) rather than deleting the
 * row - their lesson/test/prenotation/pack history stays intact. Irreversible.
 */
app.delete('/api/admin/students/:id/erasure', adminSession, isAdmin, async (req, res) => {
    try {
        const studentId = req.params.id;
        const erased = await fetchFromJavaAPI(`/api/students/${studentId}`, 'DELETE');

        logSuccess('Student erased (GDPR right to erasure)', req, { studentId });
        res.json(erased);
    } catch (error) {
        logError('Error erasing student', req, { studentId: req.params.id, error: error.message });
        if (error.statusCode === 404) {
            return res.status(404).json({ error: 'Student not found' });
        }
        if (error.statusCode === 409) {
            return res.status(409).json({ error: 'This student was already erased' });
        }
        res.status(500).json({ error: 'Failed to erase student' });
    }
});

// !!! ERROR HANDLERS !!!

/**
 * 404 Not Found handler
 * Renders custom 404 page with user context if authenticated
 */
app.use((req, res) => {
    const hasSession = req.session && (req.session.userId || req.session.adminId);
    res.status(404).render('404', {
        user: hasSession && req.session.userId ? {
            userId: req.session.userId,
            username: req.session.username,
            role: req.session.role
        } : null,
        isAuthenticated: hasSession && !!req.session.userId
    });
});

//------------------------------------------------------------------------------------------------------
// !!! SERVER INITIALIZATION !!!

/**
 * Function to load SSL certificates for HTTPS
 * Returns null if certificates are not found or cannot be loaded
 */
function loadSSLCertificates() {
    try {
        const keyPath = path.join(__dirname, '..', SSL_KEY_PATH);
        const certPath = path.join(__dirname, '..', SSL_CERT_PATH);

        // Check if certificate files exist
        if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
            logError('SSL certificates not found!');
            logInfo('Run: npm run generate-cert to create self-signed certificates');
            return null;
        }

        return {
            key: fs.readFileSync(keyPath),
            cert: fs.readFileSync(certPath)
        };
    } catch (error) {
        logError(`Error loading SSL certificates: ${error.message}`);
        return null;
    }
}

/**
 * Start the server with HTTPS support if enabled
 * Falls back to HTTP if HTTPS is not configured or certificates are missing
 */
// Only bind real ports when this file is run directly (`node src/index.js`) -
// not when it's `require()`d, e.g. by the test suite via supertest, which
// drives the exported `app` in-process without needing a listening socket.
if (require.main === module) {
    if (USE_HTTPS) {
        const sslOptions = loadSSLCertificates();

        if (sslOptions) {
            // Create HTTPS server
            const httpsServer = https.createServer(sslOptions, app);
            httpsServer.listen(HTTPS_PORT, () => {
                logSuccess(`HTTPS Server running on https://localhost:${HTTPS_PORT}`);
                logWarning('Using self-signed certificate: browser will show security warning');
                logInfo('Click "Advanced" → "Proceed to localhost" to continue');
            });

            // Create HTTP server for redirect to HTTPS
            const httpApp = express();
            httpApp.use((req, res) => {
                const redirectUrl = `https://${req.headers.host.split(':')[0]}:${HTTPS_PORT}${req.url}`;
                res.redirect(301, redirectUrl);
            });

            const httpServer = http.createServer(httpApp);
            httpServer.listen(PORT, () => {
                logInfo(`HTTP Server (port ${PORT}) redirecting to HTTPS`);
            });
        } else {
            // Fallback to HTTP if certificates are not available
            logWarning('Falling back to HTTP (SSL certificates not available)');
            app.listen(PORT, () => {
                console.log(`Tutorly server running at http://localhost:${PORT}`);
            });
        }
    } else {
        // Start HTTP server only (development mode)
        app.listen(PORT, () => {
            console.log(`Tutorly server running at http://localhost:${PORT}`);
        });
    }
}

module.exports = app;
