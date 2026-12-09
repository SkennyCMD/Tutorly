/**
 *
 * Calendar Management Script
 *
 * 
 * Comprehensive calendar interface for managing lessons (prenotations) and notes.
 * 
 * Features:
 * - Week view (desktop) and day view (mobile)
 * - Create/edit/delete lessons (prenotations)
 * - Create/edit/delete calendar notes
 * - Manage students
 * - Tutor assignment (STAFF role)
 * - Overlapping event detection and display
 * - Real-time student search and filtering
 * - Role-based access control
 * 
 * Event Types:
 * - Lesson (prenotation): Student tutoring session with specific tutor
 * - Note: Calendar reminder/task assigned to tutor(s)
 * 
 * User Roles:
 * - STAFF: Can assign lessons/notes to any tutor, full access
 * - Regular Tutor: Can only create/edit own lessons/notes
 * 
 * Timezone Handling:
 * - All dates parsed as local time to avoid timezone shifts
 * - Server data (ISO strings) converted to local Date objects
 * 
 * Dependencies:
 * - Backend API: /api/prenotations, /api/calendar-notes, /api/students
 * - Server data: window.serverData (prenotations, calendarNotes, students, tutors)
 * ============================================================================
 */

// ============================================================================
// Global State
// ============================================================================

// Array of all calendar events (lessons + notes)
let events = [];

// ============================================================================
// Date/Time Utilities
// ============================================================================

/**
 * Parse ISO datetime string as local time (ignores timezone).
 * 
 * Prevents timezone conversion issues when displaying events.
 * Strips timezone info and parses directly into local Date object.
 * 
 * @param {string} dateString - ISO datetime string (e.g., "2024-03-15T14:30:00.000Z")
 * @returns {Date} Local Date object
 */
function parseAsLocalDate(dateString) {
  // Remove timezone info and parse as local
  const cleanDate = dateString.replace(/\.\d{3}Z?$/, '').replace(/[+-]\d{2}:\d{2}$/, '');
  const [datePart, timePart] = cleanDate.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hour, minute, second = 0] = (timePart || '00:00:00').split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute, second);
}


// Data Initialization


// Debug: Log server data for troubleshooting
console.log('Server Data:', window.serverData);
console.log('Prenotations:', window.serverData?.prenotations);
console.log('Calendar Notes:', window.serverData?.calendarNotes);

/**
 * Build one grid event per day a note spans, so a continuous multi-day note
 * (e.g. Mon 14:00 to Wed 10:00) renders on every day it covers instead of
 * only appearing on its start day.
 *
 * - First day: from the note's actual start time to end of day
 * - Full days in between (if any): all day (00:00-23:59)
 * - Last day: from start of day to the note's actual end time
 * - Single-day note: unchanged, just the actual start/end time
 *
 * All segments share the note's id/description, so editing or deleting from
 * any day's segment still operates on the whole note.
 *
 * @param {Object} note - Calendar note from window.serverData.calendarNotes,
 *   already reduced server-side to {id, description, startTime, endTime,
 *   creatorId, creatorUsername, tutorIds} - see calendarDataService.js.
 * @returns {Array} One event object per day the note spans
 */
function buildNoteSegments(note) {
  const startMoment = parseAsLocalDate(note.startTime);
  const endMoment = parseAsLocalDate(note.endTime);

  const startDay = new Date(startMoment.getFullYear(), startMoment.getMonth(), startMoment.getDate());
  const endDay = new Date(endMoment.getFullYear(), endMoment.getMonth(), endMoment.getDate());

  const segments = [];
  const cursor = new Date(startDay);

  while (cursor <= endDay) {
    const isFirstDay = cursor.getTime() === startDay.getTime();
    const isLastDay = cursor.getTime() === endDay.getTime();

    segments.push({
      id: note.id,
      type: 'note',
      description: note.description,
      date: formatDate(cursor),
      startTime: isFirstDay ? startMoment.toTimeString().slice(0, 5) : '00:00',
      endTime: isLastDay ? endMoment.toTimeString().slice(0, 5) : '23:59',
      isMultiDay: !(isFirstDay && isLastDay),
      assignees: ['myself'], // Default assignees
      creatorId: note.creatorId,
      creatorUsername: note.creatorUsername,
      tutorIds: note.tutorIds || []
    });

    cursor.setDate(cursor.getDate() + 1);
  }

  return segments;
}

/**
 * Whether an event segment spans a full day (00:00-23:59) - either a
 * middle day of a multi-day note (see buildNoteSegments) or a single-day
 * note explicitly set to run the whole day. These are shown as a compact
 * chip above the hourly grid instead of stretched across all 24 hours.
 *
 * @param {Object} event - Event to check
 * @returns {boolean}
 */
function isAllDayNote(event) {
  return (event.type === 'note' || event.type === 'exception') && event.startTime === '00:00' && event.endTime === '23:59';
}

/**
 * Convert a range's worth of server prenotations/notes into the unified
 * event format and merge them into the shared `events` array, skipping any
 * event already present (by id+type) - matters once ranges are fetched
 * on demand (see ensureRangeLoaded below), since a re-visited or slightly
 * overlapping range must not duplicate events already loaded.
 *
 * Called once at startup with window.serverData (the range the server
 * pre-loaded), and again each time ensureRangeLoaded fetches a new week.
 *
 * @param {Object} data
 * @param {Array} [data.prenotations] - Raw prenotations from the server
 * @param {Array} [data.calendarNotes] - Raw calendar notes from the server
 */
function mergeServerDataIntoEvents(data) {
  if (data && data.prenotations && data.prenotations.length) {
    console.log('Converting', data.prenotations.length, 'prenotations');
    const existingLessonIds = new Set(events.filter(e => e.type === 'lesson').map(e => e.id));

    // Also keep window.serverData.prenotations/calendarNotes (the raw,
    // unflattened shape) up to date - openEditPrenotationModal/openEditNoteModal
    // look prenotations/notes up there by id to populate the edit form, not in
    // the flattened `events` array below (which drops fields like studentId
    // and the full tutor/student objects that only the raw shape has).
    const existingRawPrenotationIds = new Set((window.serverData.prenotations || []).map(p => p.id));
    data.prenotations.forEach(prenotation => {
      if (!existingRawPrenotationIds.has(prenotation.id)) {
        window.serverData.prenotations.push(prenotation);
      }
    });

    data.prenotations.forEach(prenotation => {
      if (existingLessonIds.has(prenotation.id)) return;

      const startDate = parseAsLocalDate(prenotation.startTime);
      const endDate = parseAsLocalDate(prenotation.endTime);

      // Format date in local timezone to avoid timezone shifts
      const year = startDate.getFullYear();
      const month = String(startDate.getMonth() + 1).padStart(2, '0');
      const day = String(startDate.getDate()).padStart(2, '0');
      const localDateStr = `${year}-${month}-${day}`;

      events.push({
        id: prenotation.id,
        type: 'lesson',
        firstName: prenotation.studentName || 'Unknown',
        lastName: prenotation.studentSurname || '',
        classType: prenotation.studentClass || '',
        tutorUsername: prenotation.tutorUsername || '',
        tutorId: prenotation.tutorId,
        creatorId: prenotation.creatorId,
        creatorUsername: prenotation.creatorUsername || '',
        // False only for a GENERIC tutor viewing a prenotation STAFF created on their
        // behalf - gates whether clicking the event opens the edit/delete modal at all.
        canModify: prenotation.canModify !== false,
        date: localDateStr,
        startTime: startDate.toTimeString().slice(0, 5),
        endTime: endDate.toTimeString().slice(0, 5)
      });
    });
  }

  if (data && data.calendarNotes && data.calendarNotes.length) {
    console.log('Converting', data.calendarNotes.length, 'calendar notes');
    const existingNoteIds = new Set(events.filter(e => e.type === 'note').map(e => e.id));

    const existingRawNoteIds = new Set((window.serverData.calendarNotes || []).map(n => n.id));
    data.calendarNotes.forEach(note => {
      if (!existingRawNoteIds.has(note.id)) {
        window.serverData.calendarNotes.push(note);
      }
    });

    data.calendarNotes.forEach(note => {
      if (existingNoteIds.has(note.id)) return;
      events.push(...buildNoteSegments(note));
    });
  }

  // Exception days (presence/absence requests) - always empty for non-STAFF,
  // see calendarDataService.js. Rendered as a single-day all-day chip
  // (isAllDayNote), never a multi-day segment like notes since an
  // exception_day row always covers exactly one date.
  if (data && data.exceptionDays && data.exceptionDays.length) {
    const existingExceptionIds = new Set(events.filter(e => e.type === 'exception').map(e => e.id));

    const existingRawExceptionIds = new Set((window.serverData.exceptionDays || []).map(e => e.id));
    data.exceptionDays.forEach(exception => {
      if (!existingRawExceptionIds.has(exception.id)) {
        window.serverData.exceptionDays.push(exception);
      }
    });

    data.exceptionDays.forEach(exception => {
      if (existingExceptionIds.has(exception.id)) return;
      events.push({
        id: exception.id,
        type: 'exception',
        date: exception.day,
        startTime: '00:00',
        endTime: '23:59',
        excType: exception.type, // 'present' | 'absent'
        status: exception.status, // 'approved' | 'pending'
        tutorId: exception.tutorId,
        tutorUsername: exception.tutorUsername || 'Unknown',
        // An 'absent' exception's own optional early-departure/late-arrival
        // window (see exceptionChipInfo) - distinct from startTime/endTime
        // above, which are just this all-day chip's own display span.
        excStartTime: exception.startTime || null,
        excEndTime: exception.endTime || null
      });
    });
  }
}

mergeServerDataIntoEvents(window.serverData);

console.log('Total events loaded:', events.length);
console.log('Events:', events);

/**
 * Get the date the calendar should initially display.
 *
 * Reads a `?date=YYYY-MM-DD` query param, set when redirected here after
 * creating a prenotation/note (see handleLessonSubmit/handleNoteSubmit),
 * so the calendar opens on that date instead of always resetting to today.
 *
 * @returns {Date} Date to initialize the week/day view with
 */
function getInitialCalendarDate() {
  const params = new URLSearchParams(window.location.search);
  const dateParam = params.get('date');
  if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    const [year, month, day] = dateParam.split('-').map(Number);
    return new Date(year, month - 1, day);
  }
  return new Date();
}

// Current week start for desktop week view
let currentWeekStart = getWeekStart(getInitialCalendarDate());

// Current date for mobile day view
let currentMobileDate = getInitialCalendarDate();

// Tutor filter (STAFF only): 'all' shows every tutor's prenotations, otherwise a tutor ID.
// Restored from sessionStorage so it survives a page refresh/reload (e.g. after
// adding or editing a note/prenotation, which redirects back to /calendar).
let tutorFilterId = sessionStorage.getItem('calendarTutorFilter') || 'all';

// Show/hide toggles for prenotations and notes (STAFF only, see #hideLessonsCheckbox/
// #hideNotesCheckbox in calendar.ejs) - independent of the tutor filter above.
// Same sessionStorage-persistence pattern as tutorFilterId.
let hideLessons = sessionStorage.getItem('calendarHideLessons') === 'true';
let hideNotes = sessionStorage.getItem('calendarHideNotes') === 'true';

// Date/start/end time of the grid slot last clicked or dragged, pending a Note
// vs Prenotation choice from the slot chooser modal (see handleGridPointerUp)
let pendingSlot = null;

// Counter for generating new event IDs
let eventIdCounter = events.length > 0 ? Math.max(...events.map(e => e.id)) + 1 : 1;

// Student data and filtered results for search
let allStudents = [];
let filteredStudents = [];

/**
 * Get today's date as YYYY-MM-DD string.
 * 
 * @returns {string} Today's date in ISO format
 */
function getTodayString() {

  const today = new Date();
  return today.toISOString().split('T')[0];
}

/**
 * Get the Monday of the week containing the given date.
 * 
 * @param {Date} date - Reference date
 * @returns {Date} Monday of that week
 */
function getWeekStart(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  return new Date(d.setDate(diff));
}

/**
 * Format Date object as YYYY-MM-DD string.
 * 
 * @param {Date} date - Date to format
 * @returns {string} Date string in YYYY-MM-DD format
 */
function formatDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Set of "YYYY-MM-DD_YYYY-MM-DD" full-week range keys already fetched this
// session - always a Monday-Sunday week, even when triggered by mobile
// day-stepping, so cache granularity stays consistent and request count
// stays bounded. Best-effort seeded from the range the server pre-loaded;
// if it doesn't line up exactly with a Monday-aligned week (it's a ±7-day
// window, not necessarily week-aligned), the first navigation just fetches
// once more - not a bug, see GET /calendar in index.js for why.
const fetchedRanges = new Set();
if (window.serverData && window.serverData.initialRangeStart && window.serverData.initialRangeEnd) {
  fetchedRanges.add(`${window.serverData.initialRangeStart}_${window.serverData.initialRangeEnd}`);
}

/**
 * Show/hide the loading indicator(s) and disable the week/day nav controls
 * while a range fetch is in flight, so rapid clicking can't stack
 * overlapping requests.
 *
 * @param {boolean} isLoading
 */
function setCalendarLoading(isLoading) {
  document.querySelectorAll('.calendar-loading-indicator').forEach(el => el.classList.toggle('hidden', !isLoading));
  ['prevWeek', 'nextWeek', 'todayBtn', 'prevDay', 'nextDay'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = isLoading;
  });
}

/**
 * Ensure the full Monday-Sunday week containing `weekStartDate` has been
 * fetched, fetching it from GET /api/calendar/data if it hasn't been yet.
 * Fetched events are merged into the shared `events` array (see
 * mergeServerDataIntoEvents) - callers should re-render after this resolves.
 *
 * @param {Date} weekStartDate - Any date; the containing Monday-Sunday week is fetched
 */
async function ensureRangeLoaded(weekStartDate) {
  const weekStart = getWeekStart(weekStartDate);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  const rangeKey = `${formatDate(weekStart)}_${formatDate(weekEnd)}`;
  if (fetchedRanges.has(rangeKey)) return;

  setCalendarLoading(true);
  try {
    const start = `${formatDate(weekStart)}T00:00:00`;
    const end = `${formatDate(weekEnd)}T23:59:59`;
    const response = await fetch(`/api/calendar/data?start=${start}&end=${end}`, { credentials: 'same-origin' });
    if (!response.ok) throw new Error(`Failed to load calendar data (${response.status})`);
    const data = await response.json();
    mergeServerDataIntoEvents(data);
    fetchedRanges.add(rangeKey);
  } catch (error) {
    console.error('Error loading calendar range:', error);
    // rangeKey is deliberately left out of fetchedRanges so the next
    // navigation into this week retries instead of showing it empty forever.
  } finally {
    setCalendarLoading(false);
  }
}

/**
 * Format Date object as human-readable string (e.g., "Jan 15, 2024").
 * 
 * @param {Date} date - Date to format
 * @returns {string} Human-readable date string
 */
function formatDateDisplay(date) {
  const months = t('common.monthsShort');
  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

/**
 * Get day of week name from Date object.
 * 
 * @param {Date} date - Date to get day name for
 * @returns {string} Day name (e.g., "Monday")
 */
function getDayName(date) {
  const days = t('common.daysFull');
  return days[date.getDay()];
}


// Initialization


/**
 * Initialize calendar on page load.
 * 
 * - Renders week view (desktop)
 * - Renders mobile day view
 * - Sets up event listeners
 * - Loads students and tutors
 */
document.addEventListener('DOMContentLoaded', () => {
  setupTutorFilter();
  renderWeekView();
  renderMobileDayView();
  setupEventListeners();
  setupGridDragSelection();
  setupNoteAllDayToggle();
  setupEditNoteAllDayToggle();
  setupLessonRepeatToggle();
  setDefaultDates();
  loadStudents();
  loadTutors();

  // Drop the ?date= param now that it's been used to position the view, so a
  // later manual refresh of this URL doesn't keep pinning the calendar to it
  if (new URLSearchParams(window.location.search).has('date')) {
    const url = new URL(window.location.href);
    url.searchParams.delete('date');
    window.history.replaceState({}, '', url);
  }
});

/**
 * Scroll the calendar container to the default start hour.
 *
 * Keeps the full day available while opening the view already focused on the
 * morning instead of the top of the grid.
 */
function scrollCalendarToDefaultHour() {
  const container = document.getElementById('calendarScrollContainer');
  if (!container) return;

  const defaultHour = 8;
  const hourHeight = 60;
  container.scrollTop = defaultHour * hourHeight;
}


// Data Loading


/**
 * Load students from server data.
 * 
 * Populates global student arrays and updates dropdown.
 */
async function loadStudents() {
  try {
    allStudents = window.serverData?.students || [];
    filteredStudents = allStudents;
    updateStudentDropdown();
  } catch (error) {
    console.error('Error loading students:', error);
  }
}

/**
 * Load tutors from server data.
 * 
 * Updates assignees container for note creation.
 */
async function loadTutors() {
  try {
    const tutors = window.serverData?.tutors || [];
    updateAssigneesContainer(tutors);
  } catch (error) {
    console.error('Error loading tutors:', error);
  }
}

/**
 * Update assignees container with tutor checkboxes.
 * 
 * STAFF users see all tutors, regular users see only themselves.
 * Each tutor gets a colored avatar with initials.
 * 
 * @param {Array} tutors - Array of tutor objects
 */
function updateAssigneesContainer(tutors) {
  const container = document.getElementById('assigneesContainer');
  if (!container) return;

  const currentUserId = window.serverData?.currentUserId;
  const userRole = window.serverData?.userRole;
  const isStaff = userRole === 'STAFF';

  // Color classes for tutor avatars
  const colors = [
    'bg-primary/20 text-primary',
    'bg-blue-500/20 text-blue-400',
    'bg-green-500/20 text-green-400',
    'bg-pink-500/20 text-pink-400',
    'bg-purple-500/20 text-purple-400',
    'bg-orange-500/20 text-orange-400',
    'bg-teal-500/20 text-teal-400'
  ];

  container.innerHTML = '';

  // STAFF sees all tutors, regular users see only themselves
  const filteredTutors = isStaff ? tutors : tutors.filter(t => t.id === currentUserId);

  if (filteredTutors.length === 0) {
    container.innerHTML = `<p class="text-sm text-muted p-3">${t('common.noTutorsAvailableToAssign')}</p>`;
    return;
  }

  filteredTutors.forEach((tutor, index) => {
    const colorClass = colors[index % colors.length];
    const initials = (tutor.name?.substring(0, 1) || '') + (tutor.surname?.substring(0, 1) || '');
    const displayName = tutor.username + (tutor.id === currentUserId ? t('common.youSuffix') : '');

    const label = document.createElement('label');
    label.className = 'checkbox-item flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer hover:bg-muted transition-colors';

    label.innerHTML = `
      <input type="checkbox" name="assignees" value="${tutor.id}" class="w-4 h-4 rounded border-border bg-background accent-primary">
      <div class="flex items-center gap-2">
        <div class="w-7 h-7 ${colorClass} rounded-full flex items-center justify-center">
          <span class="text-xs font-medium">${initials.toUpperCase()}</span>
        </div>
        <span class="text-sm text-foreground">${displayName}</span>
      </div>
    `;

    container.appendChild(label);
  });
}

/**
 * Update student dropdown with filtered student list.
 * 
 * Shows student name, surname, class, and description.
 */
function updateStudentDropdown() {
  const select = document.getElementById('studentSelect');
  select.innerHTML = '<option value="">-- Select a student --</option>';

  filteredStudents.forEach(student => {
    const option = document.createElement('option');
    option.value = student.id;
    let displayText = `${student.name} ${student.surname} (${student.studentClass})`;
    if (student.description && student.description.trim() !== '') {
      displayText += ` - ${student.description}`;
    }
    option.textContent = displayText;
    select.appendChild(option);
  });
}

/**
 * Filter students based on search term.
 * 
 * Updates dropdown and auto-expands to show multiple matches.
 * 
 * @param {string} searchTerm - Search query for student names
 */
function filterStudents(searchTerm) {
  const term = searchTerm.toLowerCase();
  const select = document.getElementById('studentSelect');

  filteredStudents = allStudents.filter(student => {
    const fullName = `${student.name} ${student.surname}`.toLowerCase();
    return fullName.includes(term);
  });
  updateStudentDropdown();

  // Auto-open dropdown and show multiple options when typing
  if (term.length > 0 && filteredStudents.length > 0) {
    select.size = Math.min(filteredStudents.length + 1, 8); // Show up to 8 options
  } else {
    select.size = 1; // Reset to default dropdown
  }
}

/**
 * Set default dates (today) for lesson and note forms.
 */
function setDefaultDates() {
  const today = getTodayString();
  document.getElementById('lessonDate').value = today;
  document.getElementById('noteStartDate').value = today;
  document.getElementById('noteEndDate').value = today;
}


// Tutor Filter (STAFF only)


/**
 * Populate the tutor filter dropdown (STAFF only) and wire up selection to
 * re-render the calendar showing only the selected tutor's prenotations.
 * Not present in the DOM for non-STAFF users.
 *
 * Custom dropdown (button + popover list), not a native <select>: each row
 * shows a small swatch in that tutor's actual prenotation color (blue for
 * the logged-in tutor, their palette color otherwise - see
 * applyTutorColor()) next to their name in the theme's plain text color -
 * only the swatch carries color, a plain <option> can't mix the two.
 */
function setupTutorFilter() {
  const btn = document.getElementById('tutorFilterBtn');
  const menu = document.getElementById('tutorFilterMenu');
  const swatch = document.getElementById('tutorFilterSwatch');
  const label = document.getElementById('tutorFilterLabel');
  if (!btn || !menu || !swatch || !label) return;

  const tutors = window.serverData?.tutors || [];
  const currentUserId = window.serverData?.currentUserId;

  const colorVarFor = (tutorId) =>
    tutorId === currentUserId ? '--color-lesson' : getTutorColorVar(tutorId);

  function optionRow(value, text, colorVar) {
    const row = document.createElement('div');
    row.className = 'flex items-center gap-2 px-3 py-1.5 text-sm text-foreground cursor-pointer hover:bg-secondary';
    row.dataset.value = value;
    if (colorVar) {
      const dot = document.createElement('span');
      dot.className = 'w-2.5 h-2.5 rounded-sm shrink-0';
      dot.style.backgroundColor = `rgb(var(${colorVar}))`;
      row.appendChild(dot);
    } else {
      // Keep "All Tutors" aligned with the swatched rows below it
      const spacer = document.createElement('span');
      spacer.className = 'w-2.5 h-2.5 shrink-0';
      row.appendChild(spacer);
    }
    const nameSpan = document.createElement('span');
    nameSpan.textContent = text;
    row.appendChild(nameSpan);
    return row;
  }

  menu.innerHTML = '';
  menu.appendChild(optionRow('all', t('calendar.allTutors'), null));
  tutors.forEach(tutor => {
    menu.appendChild(optionRow(String(tutor.id), tutor.username, colorVarFor(tutor.id)));
  });

  // Restore the previously selected tutor, if it still exists in the list
  if (tutorFilterId !== 'all' && !tutors.some(tutor => String(tutor.id) === String(tutorFilterId))) {
    tutorFilterId = 'all';
    sessionStorage.removeItem('calendarTutorFilter');
  }

  function selectTutor(value) {
    tutorFilterId = value;
    if (tutorFilterId === 'all') {
      sessionStorage.removeItem('calendarTutorFilter');
      swatch.classList.add('hidden');
      label.textContent = t('calendar.allTutors');
    } else {
      sessionStorage.setItem('calendarTutorFilter', tutorFilterId);
      const tutor = tutors.find(t2 => String(t2.id) === String(tutorFilterId));
      swatch.classList.remove('hidden');
      swatch.style.backgroundColor = `rgb(var(${colorVarFor(Number(tutorFilterId))}))`;
      label.textContent = tutor ? tutor.username : t('calendar.allTutors');
    }
  }

  selectTutor(tutorFilterId);

  menu.addEventListener('click', (e) => {
    const row = e.target.closest('[data-value]');
    if (!row) return;
    selectTutor(row.dataset.value);
    menu.classList.add('hidden');
    renderWeekView();
    renderMobileDayView();
  });

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    menu.classList.toggle('hidden');
  });

  document.addEventListener('click', () => menu.classList.add('hidden'));
}

/**
 * Filter events for rendering based on the selected tutor and the
 * show/hide-prenotations/notes toggles (all STAFF only).
 *
 * A prenotation ('lesson' type) is matched against its assigned tutor;
 * a note is matched against its creator - so selecting a tutor in the
 * filter scopes both to that tutor's own prenotations and their own notes.
 * The hideLessons/hideNotes toggles apply independently of the tutor filter.
 *
 * @param {Array} eventsToFilter - Events to filter
 * @returns {Array} Events visible under the current tutor filter + toggles
 */
function filterEventsByTutor(eventsToFilter) {
  return eventsToFilter.filter(event => {
    if (event.type === 'lesson') {
      if (hideLessons) return false;
      return tutorFilterId === 'all' || String(event.tutorId) === String(tutorFilterId);
    }
    if (event.type === 'note') {
      if (hideNotes) return false;
      if (tutorFilterId === 'all') return true;
      // Matches the creator OR any assigned tutor - a note created by one
      // tutor for another must still show up in the assigned tutor's filter,
      // not just the creator's (same "concerns this tutor" rule the server
      // already uses to decide visibility for GENERIC/GUEST, see
      // calendarDataService.js).
      const matchesCreator = String(event.creatorId) === String(tutorFilterId);
      const matchesAssignee = (event.tutorIds || []).some(id => String(id) === String(tutorFilterId));
      return matchesCreator || matchesAssignee;
    }
    if (event.type === 'exception') {
      return tutorFilterId === 'all' || String(event.tutorId) === String(tutorFilterId);
    }
    return true;
  });
}


// Week View Rendering (Desktop)


/**
 * Render complete week view (header, day labels, time grid).
 */
function renderWeekView() {
  renderWeekHeader();
  renderDayHeaders();
  renderAllDayNotesRow();
  renderTimeGrid();
  requestAnimationFrame(scrollCalendarToDefaultHour);
}

/**
 * Render week header with date range label.
 * 
 * Shows range like "January 15 - 21, 2024" or "Jan 30 - Feb 5, 2024".
 */
function renderWeekHeader() {
  const endOfWeek = new Date(currentWeekStart);
  endOfWeek.setDate(endOfWeek.getDate() + 6);

  const months = t('common.months');

  let label = '';
  if (currentWeekStart.getMonth() === endOfWeek.getMonth()) {
    label = `${months[currentWeekStart.getMonth()]} ${currentWeekStart.getDate()} - ${endOfWeek.getDate()}, ${currentWeekStart.getFullYear()}`;
  } else if (currentWeekStart.getFullYear() === endOfWeek.getFullYear()) {
    label = `${months[currentWeekStart.getMonth()]} ${currentWeekStart.getDate()} - ${months[endOfWeek.getMonth()]} ${endOfWeek.getDate()}, ${currentWeekStart.getFullYear()}`;
  } else {
    label = `${months[currentWeekStart.getMonth()]} ${currentWeekStart.getDate()}, ${currentWeekStart.getFullYear()} - ${months[endOfWeek.getMonth()]} ${endOfWeek.getDate()}, ${endOfWeek.getFullYear()}`;
  }

  document.getElementById('currentWeekLabel').textContent = label;
}

/**
 * Render day headers (Mon-Sun) with dates.
 * 
 * Highlights today with primary color.
 */
function renderDayHeaders() {
  const container = document.getElementById('dayHeaders');
  const days = t('common.days');
  const today = new Date();

  let html = '';
  for (let i = 0; i < 7; i++) {
    const date = new Date(currentWeekStart);
    date.setDate(date.getDate() + i);

    const isToday = date.toDateString() === today.toDateString();

    html += `
      <div class="p-2 text-center border-l border-border">
        <span class="text-xs text-muted-foreground">${days[i]}</span>
        <div class="mt-1 w-8 h-8 mx-auto rounded-full flex items-center justify-center ${isToday ? 'bg-primary text-primary-foreground' : 'text-foreground'}">
          <span class="text-sm font-medium">${date.getDate()}</span>
        </div>
      </div>
    `;
  }

  container.innerHTML = html;
}

/**
 * Build the label + CSS classes for an exception-day all-day chip (STAFF
 * only - see calendarDataService.js). Green for an approved/pending
 * presence - also a late-arrival-only partial absence, since that reads as
 * "Present from HH:MM" (see exceptionAbsenceNote) - red for every other
 * absence (plain full-day, early departure, or a mid-day gap). Pending
 * requests are drawn lighter/dashed since they're not yet confirmed,
 * consistent with the pending-request styling on the Availability page.
 *
 * @param {Object} exception - An 'exception' event (see mergeServerDataIntoEvents)
 * @returns {{label: string, classes: string}}
 */
// Describes an 'absent' exception's optional partial-day window the same
// way the Availability page does (absenceTimeLabel() in availability.js,
// reusing its own locale keys here rather than duplicating them) -
// "Absent from 15:00" (early departure), "Present from 11:00" (late
// arrival), both combined, or '' for a plain full-day absence.
function exceptionAbsenceNote(exception) {
  const hasStart = !!exception.excStartTime;
  const hasEnd = !!exception.excEndTime;
  if (hasStart && hasEnd) {
    return t('availability.absentBetween', { start: exception.excStartTime, end: exception.excEndTime });
  }
  if (hasStart) return t('availability.absentFromTime', { time: exception.excStartTime });
  if (hasEnd) return t('availability.presentFromTime', { time: exception.excEndTime });
  return '';
}

function exceptionChipInfo(exception) {
  const isPresent = exception.excType === 'present';
  const isPending = exception.status === 'pending';
  const absenceNote = isPresent ? '' : exceptionAbsenceNote(exception);
  // A 'present' exception's own time range (always set, unlike 'absent's
  // optional partial one - see calendarDataService.js) wasn't shown on this
  // chip at all before, unlike the Availability page's own display of it.
  const presenceTimeRange = isPresent && exception.excStartTime && exception.excEndTime
    ? ` ${exception.excStartTime}–${exception.excEndTime}`
    : '';
  const typeLabel = isPresent ? `${t('calendar.exceptionPresence')}${presenceTimeRange}` : (absenceNote || t('calendar.exceptionAbsence'));
  const label = isPending
    ? t('calendar.exceptionChipPending', { tutor: exception.tutorUsername, type: typeLabel })
    : t('calendar.exceptionChipApproved', { tutor: exception.tutorUsername, type: typeLabel });

  // A late-arrival-only partial absence reads as "Present from HH:MM" (see
  // exceptionAbsenceNote) - green, same as a 'present' exception, since the
  // chip is now literally saying the tutor is present from that point on.
  // Every other case (plain full absence, early departure, or a mid-day
  // gap - all still phrased as "Absent...") stays red.
  const isLateArrivalOnly = !isPresent && !!exception.excEndTime && !exception.excStartTime;
  const readsAsPresent = isPresent || isLateArrivalOnly;

  const colorClasses = readsAsPresent
    ? (isPending ? 'bg-green-600/10 border-green-600 text-green-700 dark:text-green-400 border-dashed' : 'bg-green-600/20 border-green-600 text-green-700 dark:text-green-400')
    : (isPending ? 'bg-destructive/10 border-destructive text-destructive border-dashed' : 'bg-destructive/20 border-destructive text-destructive');

  return { label, classes: `border-l-[3px] ${colorClasses}` };
}

/**
 * Render the all-day notes row above the desktop week grid: one chip per
 * all-day note (see isAllDayNote), positioned under its matching day header
 * instead of stretched across all 24 hours in the grid below. Hides the
 * whole row when the visible week has no all-day notes.
 */
function renderAllDayNotesRow() {
  const row = document.getElementById('allDayRow');
  const container = document.getElementById('allDayNotesContainer');
  if (!row || !container) return;

  // GUEST accounts can't modify anything - chips render read-only (no pointer cursor, no click handler)
  const isGuest = window.serverData?.userRole === 'GUEST';

  const currentUserId = window.serverData?.currentUserId;
  const isStaff = window.serverData?.userRole === 'STAFF';

  const visibleEvents = filterEventsByTutor(events);
  let html = '';
  let hasAny = false;

  for (let day = 0; day < 7; day++) {
    const date = new Date(currentWeekStart);
    date.setDate(date.getDate() + day);
    const dateStr = formatDate(date);

    const notesForDay = visibleEvents.filter(e => isAllDayNote(e) && e.type === 'note' && e.date === dateStr);
    const exceptionsForDay = visibleEvents.filter(e => isAllDayNote(e) && e.type === 'exception' && e.date === dateStr);
    if (notesForDay.length > 0 || exceptionsForDay.length > 0) hasAny = true;

    html += `
      <div class="p-1 space-y-0.5 border-l border-border min-w-0 overflow-hidden">
        ${exceptionsForDay.map(exception => {
          const { label, classes } = exceptionChipInfo(exception);
          return `
          <div class="${classes} text-[10px] px-1.5 py-0.5 rounded truncate" title="${label}">${label}</div>
        `;
        }).join('')}
        ${notesForDay.map(note => {
          const showCreator = isStaff && note.creatorId !== currentUserId && note.creatorUsername;
          const label = showCreator ? `${note.description} (👤 ${note.creatorUsername})` : note.description;
          return `
          <div class="event-note${isOwnNote(note) ? '' : ' event-note-other'} text-[10px] px-1.5 py-0.5 rounded truncate ${isGuest ? '' : 'cursor-pointer'}" ${isGuest ? '' : `onclick="openEditNoteModal(${note.id})"`} title="${label}">${label}</div>
        `;
        }).join('')}
      </div>
    `;
  }

  container.innerHTML = html;
  row.classList.toggle('hidden', !hasAny);
}

/**
 * Render time grid (24 hours x 7 days).
 *
 * Creates grid cells for each hour of each day.
 * Then renders all events on the grid.
 */
function renderTimeGrid() {
  const container = document.getElementById('timeGrid');
  let html = '';

  // Time column + 7 day columns
  for (let hour = 0; hour < 24; hour++) {
    // Time label
    html += `
      <div class="time-slot flex items-start justify-end pr-2 pt-1">
        <span class="text-xs text-muted-foreground">${hour.toString().padStart(2, '0')}:00</span>
      </div>
    `;

    // Day columns
    for (let day = 0; day < 7; day++) {
      const date = new Date(currentWeekStart);
      date.setDate(date.getDate() + day);
      const dateStr = formatDate(date);

      html += `<div class="day-column time-slot relative cursor-pointer" data-date="${dateStr}" data-hour="${hour}"></div>`;
    }
  }

  container.innerHTML = html;

  // Render events on the grid after grid is created
  renderEventsOnGrid();
}


// Event Rendering (Desktop)


/**
 * Render all events on the week grid.
 * 
 * Features:
 * - Detects overlapping events
 * - Adjusts width and position for overlaps
 * - Adds click handlers for editing
 * - Shows tutor name for STAFF users
 */
function renderEventsOnGrid() {
  // Clear existing events from previous render
  document.querySelectorAll('.event').forEach(el => el.remove());

  // GUEST accounts can't modify anything - events render read-only (no pointer cursor, no click handler)
  const isGuest = window.serverData?.userRole === 'GUEST';

  // Apply the STAFF-only tutor filter (notes are unaffected, see filterEventsByTutor);
  // all-day notes are rendered separately in the all-day row, not in the hourly grid
  const visibleEvents = filterEventsByTutor(events).filter(e => !isAllDayNote(e));

  /**
   * Check if two events overlap in time.
   * 
   * @param {Object} event1 - First event
   * @param {Object} event2 - Second event
   * @returns {boolean} True if events overlap
   */
  function eventsOverlap(event1, event2) {
    if (event1.date !== event2.date) return false;

    const start1 = parseInt(event1.startTime.replace(':', ''));
    const end1 = parseInt(event1.endTime.replace(':', ''));
    const start2 = parseInt(event2.startTime.replace(':', ''));
    const end2 = parseInt(event2.endTime.replace(':', ''));

    return start1 < end2 && start2 < end1;
  }

  // Group overlapping events
  const eventGroups = [];
  visibleEvents.forEach(event => {
    let addedToGroup = false;
    for (let group of eventGroups) {
      if (group.some(e => eventsOverlap(e, event))) {
        group.push(event);
        addedToGroup = true;
        break;
      }
    }
    if (!addedToGroup) {
      eventGroups.push([event]);
    }
  });

  visibleEvents.forEach(event => {
    const startHour = parseInt(event.startTime.split(':')[0]);
    const startMinutes = parseInt(event.startTime.split(':')[1]);
    const endHour = parseInt(event.endTime.split(':')[0]);
    const endMinutes = parseInt(event.endTime.split(':')[1]);

    // Calculate height based on duration (60px per hour)
    const duration = (endHour * 60 + endMinutes) - (startHour * 60 + startMinutes);
    const heightPx = (duration / 60) * 60;
    const topOffset = (startMinutes / 60) * 60;

    // Find the group this event belongs to
    let overlappingGroup = [];
    for (let group of eventGroups) {
      if (group.includes(event)) {
        overlappingGroup = group;
        break;
      }
    }

    const eventIndex = overlappingGroup.indexOf(event);
    const totalOverlapping = overlappingGroup.length;

    // Calculate width and left position to show overlapping events side-by-side
    const widthPercent = totalOverlapping > 1 ? (100 / totalOverlapping) - 1 : 98;
    const leftPercent = totalOverlapping > 1 ? eventIndex * (100 / totalOverlapping) : 1;

    const cell = document.querySelector(`.day-column[data-date="${event.date}"][data-hour="${startHour}"]`);

    if (cell) {
      // Create event element with calculated position and size
      const eventEl = document.createElement('div');
      eventEl.className = `event event-${event.type}${event.type === 'note' && !isOwnNote(event) ? ' event-note-other' : ''}${event.type === 'lesson' && !isGuest && !event.canModify ? ' event-lesson-staff-assigned' : ''}`;
      eventEl.style.top = `${topOffset}px`;
      eventEl.style.height = `${heightPx}px`;
      eventEl.style.minHeight = '20px';
      eventEl.style.width = `${widthPercent}%`;
      eventEl.style.left = `${leftPercent}%`;
      eventEl.style.right = 'auto';

      // Add click handler based on event type - GUEST accounts can't modify anything,
      // and a lesson STAFF created on a GENERIC tutor's behalf can't be clicked by them.
      const eventId = event.id;
      const eventType = event.type;
      const canClick = eventType === 'lesson' ? event.canModify : true;
      if (!isGuest && canClick) {
        eventEl.style.cursor = 'pointer';
        console.log('[Desktop] Setting up click for:', eventType, 'ID:', eventId);
        if (eventType === 'lesson') {
          eventEl.addEventListener('click', (e) => {
            console.log('[Desktop] Clicked lesson ID:', eventId);
            e.stopPropagation();
            openEditPrenotationModal(eventId);
          });
        } else if (eventType === 'note') {
          eventEl.addEventListener('click', (e) => {
            console.log('[Desktop] Clicked note ID:', eventId);
            e.stopPropagation();
            openEditNoteModal(eventId);
          });
        }
      }

      if (event.type === 'lesson') {
        const currentUserId = window.serverData?.currentUserId;
        const isStaff = window.serverData?.userRole === 'STAFF';
        // GUEST always sees the assigned tutor (there's no "own" lesson to
        // compare against); STAFF only when viewing someone else's.
        const showTutor = isGuest || (isStaff && event.tutorId !== currentUserId);
        // GENERIC viewing a lesson STAFF assigned to them - canModify is false
        // for GUEST too (they never modify anything), so this must exclude GUEST
        // explicitly, or they'd see the creator's name instead of the tutor's.
        const showAssignedBy = !isGuest && !event.canModify && event.creatorUsername;

        applyTutorColor(eventEl, event.tutorId);

        eventEl.innerHTML = `
          <div class="font-medium truncate">${event.firstName} ${event.lastName}</div>
          <div class="opacity-75 truncate">${event.classType} · ${event.startTime}</div>
          ${showTutor ? `<div class="opacity-60 text-xs truncate">👤 ${event.tutorUsername}</div>` : ''}
          ${showAssignedBy ? `<div class="opacity-60 text-xs truncate">👤 ${event.creatorUsername}</div>` : ''}
        `;
      } else {
        const currentUserId = window.serverData?.currentUserId;
        const isStaff = window.serverData?.userRole === 'STAFF';
        const showCreator = isStaff && event.creatorId !== currentUserId && event.creatorUsername;

        eventEl.innerHTML = `
          <div class="font-medium truncate">${event.description}</div>
          <div class="opacity-75 truncate">${event.startTime}</div>
          ${showCreator ? `<div class="opacity-60 text-xs truncate">👤 ${event.creatorUsername}</div>` : ''}
        `;
      }

      cell.appendChild(eventEl);
    }
  });
}


// Mobile Day View Rendering


/**
 * Render mobile day view with current date.
 * 
 * Shows single day with date label and day name.
 */
function renderMobileDayView() {
  const dateLabel = document.getElementById('mobileDateLabel');
  const dayLabel = document.getElementById('mobileDayLabel');

  dateLabel.textContent = formatDateDisplay(currentMobileDate);
  dayLabel.textContent = getDayName(currentMobileDate);

  renderMobileAllDayNotes();
  renderMobileTimeGrid();
  requestAnimationFrame(scrollCalendarToDefaultHour);
}

/**
 * Render the all-day notes row above the mobile hourly grid, for whichever
 * day is currently being viewed (see isAllDayNote). Hidden when that day
 * has no all-day notes.
 */
function renderMobileAllDayNotes() {
  const row = document.getElementById('mobileAllDayRow');
  if (!row) return;

  // GUEST accounts can't modify anything - chips render read-only (no pointer cursor, no click handler)
  const isGuest = window.serverData?.userRole === 'GUEST';
  const currentUserId = window.serverData?.currentUserId;
  const isStaff = window.serverData?.userRole === 'STAFF';

  const dateStr = formatDate(currentMobileDate);
  const visibleEvents = filterEventsByTutor(events).filter(e => isAllDayNote(e) && e.date === dateStr);
  const notesForDay = visibleEvents.filter(e => e.type === 'note');
  const exceptionsForDay = visibleEvents.filter(e => e.type === 'exception');

  const exceptionChips = exceptionsForDay.map(exception => {
    const { label, classes } = exceptionChipInfo(exception);
    return `<div class="${classes} text-xs px-2 py-1 rounded truncate" title="${label}">${label}</div>`;
  }).join('');
  const noteChips = notesForDay.map(note => {
    const showCreator = isStaff && note.creatorId !== currentUserId && note.creatorUsername;
    const label = showCreator ? `${note.description} (👤 ${note.creatorUsername})` : note.description;
    return `
    <div class="event-note${isOwnNote(note) ? '' : ' event-note-other'} text-xs px-2 py-1 rounded truncate ${isGuest ? '' : 'cursor-pointer'}" ${isGuest ? '' : `onclick="openEditNoteModal(${note.id})"`} title="${label}">${label}</div>
  `;
  }).join('');
  row.innerHTML = exceptionChips + noteChips;
  row.classList.toggle('hidden', visibleEvents.length === 0);
}

/**
 * Render mobile time grid (24 hours for single day).
 * 
 * Similar to desktop but shows only one day column.
 */
function renderMobileTimeGrid() {
  const container = document.getElementById('mobileTimeGrid');
  const dateStr = formatDate(currentMobileDate);

  let html = '';

  for (let hour = 0; hour < 24; hour++) {
    html += `
      <div class="time-slot flex items-start justify-end pr-2 pt-1">
        <span class="text-xs text-muted-foreground">${hour.toString().padStart(2, '0')}:00</span>
      </div>
      <div class="day-column time-slot relative cursor-pointer" data-date="${dateStr}" data-hour="${hour}" data-mobile="true"></div>
    `;
  }

  container.innerHTML = html;

  // Render events for the mobile view
  renderMobileEvents();
}

/**
 * Render events on mobile day view.
 * 
 * Similar to desktop rendering but for single day.
 * Handles overlapping events the same way.
 */
function renderMobileEvents() {
  const dateStr = formatDate(currentMobileDate);
  // GUEST accounts can't modify anything - events render read-only (no pointer cursor, no click handler)
  const isGuest = window.serverData?.userRole === 'GUEST';
  // Apply the STAFF-only tutor filter (notes are unaffected, see filterEventsByTutor);
  // all-day notes are rendered separately in the all-day row, not in the hourly grid
  const dayEvents = filterEventsByTutor(events.filter(e => e.date === dateStr)).filter(e => !isAllDayNote(e));

  /**
   * Check if two events overlap in time (mobile version).
   * 
   * @param {Object} event1 - First event
   * @param {Object} event2 - Second event
   * @returns {boolean} True if events overlap
   */
  function eventsOverlap(event1, event2) {
    const start1 = parseInt(event1.startTime.replace(':', ''));
    const end1 = parseInt(event1.endTime.replace(':', ''));
    const start2 = parseInt(event2.startTime.replace(':', ''));
    const end2 = parseInt(event2.endTime.replace(':', ''));

    return start1 < end2 && start2 < end1;
  }

  // Group overlapping events
  const eventGroups = [];
  dayEvents.forEach(event => {
    let addedToGroup = false;
    for (let group of eventGroups) {
      if (group.some(e => eventsOverlap(e, event))) {
        group.push(event);
        addedToGroup = true;
        break;
      }
    }
    if (!addedToGroup) {
      eventGroups.push([event]);
    }
  });

  dayEvents.forEach(event => {
    const startHour = parseInt(event.startTime.split(':')[0]);
    const startMinutes = parseInt(event.startTime.split(':')[1]);
    const endHour = parseInt(event.endTime.split(':')[0]);
    const endMinutes = parseInt(event.endTime.split(':')[1]);

    const duration = (endHour * 60 + endMinutes) - (startHour * 60 + startMinutes);
    const heightPx = (duration / 60) * 60;
    const topOffset = (startMinutes / 60) * 60;

    // Find the group this event belongs to
    let overlappingGroup = [];
    for (let group of eventGroups) {
      if (group.includes(event)) {
        overlappingGroup = group;
        break;
      }
    }

    const eventIndex = overlappingGroup.indexOf(event);
    const totalOverlapping = overlappingGroup.length;

    const widthPercent = totalOverlapping > 1 ? (100 / totalOverlapping) - 1 : 98;
    const leftPercent = totalOverlapping > 1 ? eventIndex * (100 / totalOverlapping) : 1;

    const cell = document.querySelector(`.day-column[data-date="${dateStr}"][data-hour="${startHour}"][data-mobile="true"]`);

    if (cell) {
      const eventEl = document.createElement('div');
      eventEl.className = `event event-${event.type}${event.type === 'note' && !isOwnNote(event) ? ' event-note-other' : ''}${event.type === 'lesson' && !isGuest && !event.canModify ? ' event-lesson-staff-assigned' : ''}`;
      eventEl.style.top = `${topOffset}px`;
      eventEl.style.height = `${heightPx}px`;
      eventEl.style.minHeight = '20px';
      eventEl.style.width = `${widthPercent}%`;
      eventEl.style.left = `${leftPercent}%`;
      eventEl.style.right = 'auto';

      // Add click handler based on event type - GUEST accounts can't modify anything,
      // and a lesson STAFF created on a GENERIC tutor's behalf can't be clicked by them.
      const eventId = event.id;
      const eventType = event.type;
      const canClick = eventType === 'lesson' ? event.canModify : true;
      if (!isGuest && canClick) {
        eventEl.style.cursor = 'pointer';
        if (eventType === 'lesson') {
          eventEl.addEventListener('click', (e) => {
            e.stopPropagation();
            openEditPrenotationModal(eventId);
          });
        } else if (eventType === 'note') {
          eventEl.addEventListener('click', (e) => {
            e.stopPropagation();
            openEditNoteModal(eventId);
          });
        }
      }

      if (event.type === 'lesson') {
        const currentUserId = window.serverData?.currentUserId;
        const isStaff = window.serverData?.userRole === 'STAFF';
        // GUEST always sees the assigned tutor (there's no "own" lesson to
        // compare against); STAFF only when viewing someone else's.
        const showTutor = isGuest || (isStaff && event.tutorId !== currentUserId);
        // GENERIC viewing a lesson STAFF assigned to them - canModify is false
        // for GUEST too (they never modify anything), so this must exclude GUEST
        // explicitly, or they'd see the creator's name instead of the tutor's.
        const showAssignedBy = !isGuest && !event.canModify && event.creatorUsername;

        applyTutorColor(eventEl, event.tutorId);

        eventEl.innerHTML = `
          <div class="font-medium truncate">${event.firstName} ${event.lastName}</div>
          <div class="opacity-75 truncate">${event.classType} · ${event.startTime} - ${event.endTime}</div>
          ${showTutor ? `<div class="opacity-60 text-xs truncate">👤 ${event.tutorUsername}</div>` : ''}
          ${showAssignedBy ? `<div class="opacity-60 text-xs truncate">👤 ${event.creatorUsername}</div>` : ''}
        `;
      } else {
        const currentUserId = window.serverData?.currentUserId;
        const isStaff = window.serverData?.userRole === 'STAFF';
        const showCreator = isStaff && event.creatorId !== currentUserId && event.creatorUsername;

        eventEl.innerHTML = `
          <div class="font-medium truncate">${event.description}</div>
          <div class="opacity-75 truncate">${event.startTime} - ${event.endTime}</div>
          ${showCreator ? `<div class="opacity-60 text-xs truncate">👤 ${event.creatorUsername}</div>` : ''}
        `;
      }

      cell.appendChild(eventEl);
    }
  });
}


// Event Listeners Setup


/**
 * Set up all event listeners for calendar interactions.
 * 
 * Includes:
 * - Mobile menu toggle
 * - Week/day navigation
 * - Modal open/close
 * - Form submissions
 * - Student search
 */
function setupEventListeners() {
  // Mobile menu
  document.getElementById('menuToggle').addEventListener('click', () => {
    document.getElementById('mobileMenu').classList.add('open');
    document.getElementById('menuOverlay').classList.remove('hidden');
  });

  document.getElementById('closeMenu').addEventListener('click', closeMenu);
  document.getElementById('menuOverlay').addEventListener('click', closeMenu);

  // Week navigation - fetches the target week first if it hasn't been
  // loaded yet (see ensureRangeLoaded)
  document.getElementById('prevWeek').addEventListener('click', async () => {
    currentWeekStart.setDate(currentWeekStart.getDate() - 7);
    await ensureRangeLoaded(currentWeekStart);
    renderWeekView();
  });

  document.getElementById('nextWeek').addEventListener('click', async () => {
    currentWeekStart.setDate(currentWeekStart.getDate() + 7);
    await ensureRangeLoaded(currentWeekStart);
    renderWeekView();
  });

  document.getElementById('todayBtn').addEventListener('click', async () => {
    currentWeekStart = getWeekStart(new Date());
    currentMobileDate = new Date();
    await ensureRangeLoaded(currentWeekStart);
    renderWeekView();
    renderMobileDayView();
  });

  // Mobile day navigation - still cached/fetched by full week (see
  // ensureRangeLoaded) even though this steps a day at a time, so crossing
  // into a new week triggers at most one fetch, not one per day.
  document.getElementById('prevDay').addEventListener('click', async () => {
    currentMobileDate.setDate(currentMobileDate.getDate() - 1);
    await ensureRangeLoaded(currentMobileDate);
    renderMobileDayView();
  });

  document.getElementById('nextDay').addEventListener('click', async () => {
    currentMobileDate.setDate(currentMobileDate.getDate() + 1);
    await ensureRangeLoaded(currentMobileDate);
    renderMobileDayView();
  });

  // Show/hide prenotations/notes toggles (STAFF only - absent from the DOM
  // for every other role, see calendar.ejs)
  const hideLessonsCheckbox = document.getElementById('hideLessonsCheckbox');
  if (hideLessonsCheckbox) {
    hideLessonsCheckbox.checked = hideLessons;
    hideLessonsCheckbox.addEventListener('change', () => {
      hideLessons = hideLessonsCheckbox.checked;
      if (hideLessons) {
        sessionStorage.setItem('calendarHideLessons', 'true');
      } else {
        sessionStorage.removeItem('calendarHideLessons');
      }
      renderWeekView();
      renderMobileDayView();
    });
  }

  const hideNotesCheckbox = document.getElementById('hideNotesCheckbox');
  if (hideNotesCheckbox) {
    hideNotesCheckbox.checked = hideNotes;
    hideNotesCheckbox.addEventListener('change', () => {
      hideNotes = hideNotesCheckbox.checked;
      if (hideNotes) {
        sessionStorage.setItem('calendarHideNotes', 'true');
      } else {
        sessionStorage.removeItem('calendarHideNotes');
      }
      renderWeekView();
      renderMobileDayView();
    });
  }

  // Modal buttons - absent for GUEST accounts, which can't create anything
  const addLessonBtn = document.getElementById('addLessonBtn');
  if (addLessonBtn) addLessonBtn.addEventListener('click', openLessonModal);
  const addNoteBtn = document.getElementById('addNoteBtn');
  if (addNoteBtn) addNoteBtn.addEventListener('click', openNoteModal);

  // Forms
  document.getElementById('lessonForm').addEventListener('submit', handleLessonSubmit);
  document.getElementById('noteForm').addEventListener('submit', handleNoteSubmit);
  document.getElementById('addStudentForm').addEventListener('submit', handleAddStudentSubmit);

  // Student search - real-time filtering
  document.getElementById('studentSearch').addEventListener('input', (e) => {
    filterStudents(e.target.value);
  });
}

// Edit student search filter - updates edit modal dropdown
document.getElementById('editStudentSearch').addEventListener('input', function (e) {
  filterEditStudents(e.target.value);
});

/**
 * Close mobile menu.
 */
function closeMenu() {
  document.getElementById('mobileMenu').classList.remove('open');
  document.getElementById('menuOverlay').classList.add('hidden');
}


// Time Slot Chooser (click or drag on the grid to add a Prenotation or Note)


// Snap drag selection to 15-minute increments (grid cells are 60px = 60 minutes tall)
const SNAP_MINUTES = 15;

// A drag shorter than this is treated as a plain click and defaults to a 1-hour slot
const MIN_DRAG_MINUTES = 15;

// Active drag-to-select state, or null when not dragging
// { date, mobile, startMinutes, currentMinutes }
let dragSelection = null;

// The single overlay element showing the in-progress drag selection
let dragOverlayEl = null;

/**
 * Resolve the element under a mouse or touch event.
 *
 * Needed because touchmove/touchend keep e.target pinned to whatever element
 * the gesture started on - elementFromPoint gives the element actually under
 * the finger right now (or at its last position, for touchend).
 *
 * @param {MouseEvent|TouchEvent} e
 * @returns {Element|null}
 */
function getEventTargetElement(e) {
  const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
  if (touch) {
    return document.elementFromPoint(touch.clientX, touch.clientY);
  }
  return e.target;
}

/**
 * Convert a mouse/touch event's vertical position within a grid cell into
 * minutes-since-midnight, snapped to the nearest 15-minute mark.
 *
 * @param {MouseEvent|TouchEvent} e
 * @param {Element} cell - The `.day-column[data-hour]` cell the pointer is over
 * @returns {number} Minutes since midnight (0-1440), snapped to 15 minutes
 */
function getSnappedMinutesFromEvent(e, cell) {
  const rect = cell.getBoundingClientRect();
  const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
  const clientY = touch ? touch.clientY : e.clientY;
  const offsetY = clientY - rect.top;
  const hour = parseInt(cell.dataset.hour, 10);
  const snappedMinuteInHour = Math.round(offsetY / SNAP_MINUTES) * SNAP_MINUTES;
  return Math.max(0, Math.min(24 * 60, hour * 60 + snappedMinuteInHour));
}

/**
 * Format minutes-since-midnight as an HH:mm string.
 *
 * @param {number} totalMinutes
 * @returns {string}
 */
function formatMinutesAsTime(totalMinutes) {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, totalMinutes));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Draw (or move) the semi-transparent overlay showing the current drag
 * selection. Reuses the same absolute-positioning-within-the-start-hour-cell
 * trick already used for multi-hour events (see renderEventsOnGrid), so it
 * can visually overflow into the cells below without special-casing layout.
 */
function renderDragOverlay() {
  if (!dragSelection) return;

  const rangeStart = Math.min(dragSelection.startMinutes, dragSelection.currentMinutes);
  const rangeEnd = Math.max(dragSelection.startMinutes, dragSelection.currentMinutes);
  const displayEnd = Math.max(rangeEnd, rangeStart + SNAP_MINUTES);

  const cellHour = Math.floor(rangeStart / 60);
  const topWithinCell = rangeStart - cellHour * 60;

  const container = document.getElementById(dragSelection.mobile ? 'mobileTimeGrid' : 'timeGrid');
  if (!container) return;

  const mobileAttr = dragSelection.mobile ? '[data-mobile="true"]' : '';
  const cell = container.querySelector(`.day-column[data-date="${dragSelection.date}"][data-hour="${cellHour}"]${mobileAttr}`);
  if (!cell) return;

  if (!dragOverlayEl) {
    dragOverlayEl = document.createElement('div');
    dragOverlayEl.className = 'absolute left-0.5 right-0.5 rounded-md pointer-events-none bg-primary/25 border-2 border-primary z-20';
  }
  if (dragOverlayEl.parentElement !== cell) {
    cell.appendChild(dragOverlayEl);
  }

  dragOverlayEl.style.top = `${topWithinCell}px`;
  dragOverlayEl.style.height = `${displayEnd - rangeStart}px`;
}

/**
 * Remove the drag selection overlay from the DOM, if present.
 */
function removeDragOverlay() {
  if (dragOverlayEl && dragOverlayEl.parentElement) {
    dragOverlayEl.parentElement.removeChild(dragOverlayEl);
  }
  dragOverlayEl = null;
}

// Timestamp of the last real touch event, used to ignore the synthetic
// mouse events (mousedown/mousemove/mouseup) browsers fire shortly after a
// touch interaction - without this, a single tap on a touch device would
// trigger both the touch flow and a duplicate mouse flow
let lastTouchTime = 0;

/**
 * Start a drag selection when pressing down (mouse) on an empty part of the
 * grid. Clicks on an existing event block are ignored here (they have their
 * own click handler with e.stopPropagation()). Touch uses a separate
 * long-press-gated flow (see handleGridTouchStart) so a normal scroll swipe
 * isn't hijacked into selecting a time range.
 *
 * @param {MouseEvent} e
 */
function handleGridPointerDown(e) {
  if (Date.now() - lastTouchTime < 500) return; // ignore synthetic mouse event after a real touch

  const target = getEventTargetElement(e);
  if (!target || target.closest('.event')) return;

  const cell = target.closest('.day-column');
  if (!cell || !cell.dataset.date) return;

  const minutes = getSnappedMinutesFromEvent(e, cell);
  dragSelection = {
    date: cell.dataset.date,
    mobile: cell.dataset.mobile === 'true',
    startMinutes: minutes,
    currentMinutes: minutes
  };
  renderDragOverlay();

  if (e.cancelable) e.preventDefault();
}

/**
 * Extend the drag selection as the mouse moves, snapping to 15 minutes.
 * Movement outside the starting day's column is ignored (the selection
 * clamps to whichever time was last valid within that day).
 *
 * @param {MouseEvent} e
 */
function handleGridPointerMove(e) {
  if (Date.now() - lastTouchTime < 500) return;
  if (!dragSelection) return;

  const target = getEventTargetElement(e);
  const mobileAttr = dragSelection.mobile ? '[data-mobile="true"]' : '';
  const cell = target && target.closest(`.day-column[data-date="${dragSelection.date}"]${mobileAttr}`);
  if (!cell) return;

  dragSelection.currentMinutes = getSnappedMinutesFromEvent(e, cell);
  renderDragOverlay();

  if (e.cancelable) e.preventDefault();
}

/**
 * Finish the drag selection and open the Prenotation/Note chooser.
 *
 * A drag shorter than MIN_DRAG_MINUTES (including a plain click with no
 * movement) defaults to a 1-hour slot starting at the pressed point.
 */
function handleGridPointerUp() {
  if (!dragSelection) return;

  // GUEST accounts can't create anything - don't open the slot chooser at all
  if (window.serverData?.userRole === 'GUEST') {
    removeDragOverlay();
    dragSelection = null;
    return;
  }

  const { date } = dragSelection;
  const rangeStart = Math.min(dragSelection.startMinutes, dragSelection.currentMinutes);
  let rangeEnd = Math.max(dragSelection.startMinutes, dragSelection.currentMinutes);

  if (rangeEnd - rangeStart < MIN_DRAG_MINUTES) {
    rangeEnd = Math.min(24 * 60, rangeStart + 60);
  }

  removeDragOverlay();
  dragSelection = null;

  pendingSlot = {
    date,
    startTime: formatMinutesAsTime(rangeStart),
    endTime: formatMinutesAsTime(rangeEnd)
  };
  document.getElementById('slotChoiceModal').classList.add('open');
}

// How long a touch must be held, without much movement, before it commits to
// drag-select mode. Below this, a touch is left alone so the browser's
// normal scroll gesture isn't hijacked into selecting a time range.
const TOUCH_LONG_PRESS_MS = 350;

// Movement (px) beyond which a pending touch is treated as a scroll/swipe
// rather than the start of a long-press
const TOUCH_MOVE_CANCEL_PX = 10;

// A touch that hasn't yet been resolved as a long-press (drag-select), a
// scroll, or a tap. Null once resolved either way.
// { cell, startX, startY, timer }
let touchPending = null;

/**
 * Begin tracking a touch without committing to anything yet. Only after
 * TOUCH_LONG_PRESS_MS has passed with little movement does this become a
 * drag selection - a quick swipe is left alone so it can scroll normally,
 * and a quick tap falls back to the default 1-hour slot in handleGridTouchEnd.
 *
 * @param {TouchEvent} e
 */
function handleGridTouchStart(e) {
  lastTouchTime = Date.now();

  const target = getEventTargetElement(e);
  if (!target || target.closest('.event')) return;

  const cell = target.closest('.day-column');
  if (!cell || !cell.dataset.date) return;

  const touch = e.touches[0];
  touchPending = {
    cell,
    startX: touch.clientX,
    startY: touch.clientY,
    timer: setTimeout(() => {
      const minutes = getSnappedMinutesFromEvent(e, cell);
      dragSelection = {
        date: cell.dataset.date,
        mobile: cell.dataset.mobile === 'true',
        startMinutes: minutes,
        currentMinutes: minutes
      };
      renderDragOverlay();
      touchPending = null;
    }, TOUCH_LONG_PRESS_MS)
  };
  // No preventDefault yet - if this turns out to be a scroll, let it scroll
}

/**
 * While a touch is still pending, cancel the long-press if the finger has
 * moved enough to look like a scroll/swipe. Once committed to drag-select
 * mode, extend the selection and block the page from scrolling underneath it.
 *
 * @param {TouchEvent} e
 */
function handleGridTouchMove(e) {
  lastTouchTime = Date.now();

  if (touchPending) {
    const touch = e.touches[0];
    const movedEnough =
      Math.abs(touch.clientX - touchPending.startX) > TOUCH_MOVE_CANCEL_PX ||
      Math.abs(touch.clientY - touchPending.startY) > TOUCH_MOVE_CANCEL_PX;
    if (movedEnough) {
      clearTimeout(touchPending.timer);
      touchPending = null;
    }
    return; // don't interfere with scrolling while still deciding
  }

  if (!dragSelection) return;

  const target = getEventTargetElement(e);
  const mobileAttr = dragSelection.mobile ? '[data-mobile="true"]' : '';
  const cell = target && target.closest(`.day-column[data-date="${dragSelection.date}"]${mobileAttr}`);
  if (cell) {
    dragSelection.currentMinutes = getSnappedMinutesFromEvent(e, cell);
    renderDragOverlay();
  }

  // Actively drag-selecting: stop the page from scrolling under the gesture
  if (e.cancelable) e.preventDefault();
}

/**
 * Resolve the touch on release. If the long-press never committed (a quick
 * tap or an already-cancelled scroll), treat it as a plain tap - a single
 * point that handleGridPointerUp will default to a 1-hour slot.
 *
 * @param {TouchEvent} e
 */
function handleGridTouchEnd(e) {
  lastTouchTime = Date.now();

  if (touchPending) {
    clearTimeout(touchPending.timer);
    const cell = touchPending.cell;
    touchPending = null;

    const minutes = getSnappedMinutesFromEvent(e, cell);
    dragSelection = {
      date: cell.dataset.date,
      mobile: cell.dataset.mobile === 'true',
      startMinutes: minutes,
      currentMinutes: minutes
    };
  }

  handleGridPointerUp();
}

/**
 * Wire up mouse and touch listeners for drag-to-select on both the desktop
 * week grid and the mobile day grid. Uses event delegation on the (stable)
 * grid containers plus document-level move/up listeners, since re-rendering
 * the grid only replaces its children, not the containers themselves.
 */
function setupGridDragSelection() {
  const timeGrid = document.getElementById('timeGrid');
  const mobileTimeGrid = document.getElementById('mobileTimeGrid');

  [timeGrid, mobileTimeGrid].forEach(container => {
    if (!container) return;
    container.addEventListener('mousedown', handleGridPointerDown);
    // Passive: touchstart itself never blocks scrolling - the decision to
    // take over the gesture happens later, in handleGridTouchMove
    container.addEventListener('touchstart', handleGridTouchStart, { passive: true });
  });

  document.addEventListener('mousemove', handleGridPointerMove);
  document.addEventListener('mouseup', handleGridPointerUp);

  document.addEventListener('touchmove', handleGridTouchMove, { passive: false });
  document.addEventListener('touchend', handleGridTouchEnd);
}

/**
 * Close the slot chooser modal without creating anything.
 */
function closeSlotChoiceModal() {
  document.getElementById('slotChoiceModal').classList.remove('open');
  pendingSlot = null;
}

/**
 * User picked Prenotation or Note from the slot chooser - close it and open
 * the corresponding form pre-filled with the clicked slot's date/time.
 *
 * @param {'lesson'|'note'} type - Which form to open
 */
function chooseSlotOption(type) {
  const slot = pendingSlot;
  document.getElementById('slotChoiceModal').classList.remove('open');
  pendingSlot = null;

  if (!slot) return;

  if (type === 'lesson') {
    openLessonModal(slot);
  } else {
    openNoteModal(slot);
  }
}


// Lesson Modal


/**
 * Open lesson (prenotation) creation modal.
 *
 * - Resets student search
 * - Shows tutor assignment for STAFF users
 * - Auto-assigns to current user
 *
 * @param {{date: string, startTime: string, endTime: string}} [prefill] - Optional
 *   date/time to prefill the form with (e.g. from clicking a calendar time slot).
 *   When omitted, defaults to today and the previous quarter-hour.
 */
function openLessonModal(prefill) {
  document.getElementById('addLessonModal').classList.add('open');
  // Reset search when opening modal
  document.getElementById('studentSearch').value = '';
  filteredStudents = allStudents;
  updateStudentDropdown();
  // Reset dropdown to normal size
  document.getElementById('studentSelect').size = 1;
  closeMenu();

  // Start unchecked/hidden each time the modal opens, regardless of how it was left before
  document.getElementById('lessonRepeat').checked = false;
  document.getElementById('lessonRepeatFrom').value = '';
  document.getElementById('lessonRepeatUntil').value = '';
  updateLessonRepeatFields();

  if (prefill) {
    document.getElementById('lessonDate').value = prefill.date;
    document.getElementById('lessonStartTime').value = prefill.startTime;
    document.getElementById('lessonEndTime').value = prefill.endTime;
  } else {
    // Not opened from a grid slot (e.g. the "+ Add Lesson" header button) -
    // default to today and the previous quarter-hour, +1 hour for the end time
    const defaultStart = roundDownToQuarterHour(new Date());
    const defaultEnd = new Date(defaultStart.getTime() + 60 * 60 * 1000);
    document.getElementById('lessonDate').value = getTodayString();
    document.getElementById('lessonStartTime').value = formatTimeForInput(defaultStart);
    document.getElementById('lessonEndTime').value = formatTimeForInput(defaultEnd);
  }

  // Auto-assign to current user
  const currentUserId = window.serverData?.currentUserId;
  const userRole = window.serverData?.userRole;
  const isStaff = userRole === 'STAFF';

  // Hide "Assign To" section if not STAFF
  const lessonAssignToSection = document.getElementById('lessonAssignToSection');
  if (lessonAssignToSection) {
    lessonAssignToSection.style.display = isStaff ? 'block' : 'none';
  }

  // Populate tutors in lesson modal
  populateLessonTutors();

  // Auto-check current user's checkbox
  setTimeout(() => {
    if (currentUserId) {
      const myselfCheckbox = document.querySelector(`input[name="lessonTutors"][value="${currentUserId}"]`);
      if (myselfCheckbox) {
        myselfCheckbox.checked = true;
      }
    }
  }, 100);
}

/**
 * Close lesson creation modal and reset form.
 */
function closeLessonModal() {
  document.getElementById('addLessonModal').classList.remove('open');
  document.getElementById('lessonForm').reset();
  document.getElementById('studentSelect').size = 1;
  updateLessonRepeatFields();
  setDefaultDates();
}

/**
 * Show/hide the "Repeat From"/"Repeat Until" fields based on the "Repeat
 * weekly" checkbox, defaulting "Repeat From" to the main lesson date the
 * first time it's shown.
 */
function updateLessonRepeatFields() {
  const checkbox = document.getElementById('lessonRepeat');
  const fields = document.getElementById('lessonRepeatFields');
  const repeatFromInput = document.getElementById('lessonRepeatFrom');
  if (!checkbox || !fields || !repeatFromInput) return;

  const isRepeating = checkbox.checked;
  fields.classList.toggle('hidden', !isRepeating);

  if (isRepeating && !repeatFromInput.value) {
    repeatFromInput.value = document.getElementById('lessonDate').value;
  }
}

/**
 * Wire up the "Repeat weekly" checkbox to show/hide the repeat date fields.
 */
function setupLessonRepeatToggle() {
  const checkbox = document.getElementById('lessonRepeat');
  if (checkbox) {
    checkbox.addEventListener('change', updateLessonRepeatFields);
  }
}


// Note Modal


/**
 * Open calendar note creation modal.
 *
 * - Shows assignee selection for STAFF users
 * - Auto-assigns to current user
 *
 * @param {{date: string, startTime: string, endTime: string}} [prefill] - Optional
 *   date/time to prefill the form with (e.g. from clicking a calendar time slot).
 *   When omitted, defaults to today and the previous quarter-hour.
 */
function openNoteModal(prefill) {
  document.getElementById('addNoteModal').classList.add('open');
  closeMenu();

  // Start unchecked/visible each time the modal opens, regardless of how it was left before
  document.getElementById('noteAllDay').checked = false;
  updateNoteAllDayFields();

  if (prefill) {
    document.getElementById('noteStartDate').value = prefill.date;
    document.getElementById('noteEndDate').value = prefill.date;
    document.getElementById('noteStartTime').value = prefill.startTime;
    document.getElementById('noteEndTime').value = prefill.endTime;
  } else {
    // Not opened from a grid slot (e.g. the "+ Add Note" header button) -
    // default to today and the previous quarter-hour, +1 hour for the end time
    const defaultStart = roundDownToQuarterHour(new Date());
    const defaultEnd = new Date(defaultStart.getTime() + 60 * 60 * 1000);
    const today = getTodayString();
    document.getElementById('noteStartDate').value = today;
    document.getElementById('noteEndDate').value = today;
    document.getElementById('noteStartTime').value = formatTimeForInput(defaultStart);
    document.getElementById('noteEndTime').value = formatTimeForInput(defaultEnd);
  }

  // Auto-assign to current user
  const currentUserId = window.serverData?.currentUserId;
  const userRole = window.serverData?.userRole;
  const isStaff = userRole === 'STAFF';

  // Hide "Assign To" section if not STAFF
  const assignToSection = document.getElementById('assignToSection');
  if (assignToSection) {
    assignToSection.style.display = isStaff ? 'block' : 'none';
  }

  // Auto-check current user's checkbox
  setTimeout(() => {
    if (currentUserId) {
      const myselfCheckbox = document.querySelector(`input[name="assignees"][value="${currentUserId}"]`);
      if (myselfCheckbox) {
        myselfCheckbox.checked = true;
      }
    }
  }, 100);
}

/**
 * Close note creation modal and reset form.
 */
function closeNoteModal() {
  document.getElementById('addNoteModal').classList.remove('open');
  document.getElementById('noteForm').reset();
  updateNoteAllDayFields();
  setDefaultDates();
}

/**
 * Show/hide the Note form's time fields based on the "All day" checkbox,
 * and toggle their `required` attribute to match - hidden fields shouldn't
 * block submission.
 */
function updateNoteAllDayFields() {
  const checkbox = document.getElementById('noteAllDay');
  const timeFields = document.getElementById('noteTimeFields');
  const startTimeInput = document.getElementById('noteStartTime');
  const endTimeInput = document.getElementById('noteEndTime');
  if (!checkbox || !timeFields || !startTimeInput || !endTimeInput) return;

  const isAllDay = checkbox.checked;
  timeFields.classList.toggle('hidden', isAllDay);
  startTimeInput.required = !isAllDay;
  endTimeInput.required = !isAllDay;
}

/**
 * Wire up the Note form's "All day" checkbox to show/hide the time fields.
 */
function setupNoteAllDayToggle() {
  const checkbox = document.getElementById('noteAllDay');
  if (checkbox) {
    checkbox.addEventListener('change', updateNoteAllDayFields);
  }
}

/**
 * Open student creation modal.
 */
function openAddStudentModal() {
  document.getElementById('addStudentModal').classList.add('open');
}

/**
 * Close student creation modal and reset form.
 */
function closeAddStudentModal() {
  document.getElementById('addStudentModal').classList.remove('open');
  document.getElementById('addStudentForm').reset();
}


// Form Submission Handlers


/**
 * Handle student creation form submission.
 * 
 * Creates new student and adds to dropdown.
 * Auto-selects the new student after creation.
 * 
 * @param {Event} e - Form submit event
 */
async function handleAddStudentSubmit(e) {
  e.preventDefault();

  const name = document.getElementById('studentName').value;
  const surname = document.getElementById('studentSurname').value;
  const studentClass = document.getElementById('studentClass').value;
  const description = document.getElementById('studentDescription').value;

  try {
    const response = await fetch('/api/students', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name,
        surname,
        studentClass,
        description
      })
    });

    if (response.ok) {
      const newStudent = await response.json();
      alert(t('home.success.studentAdded'));
      closeAddStudentModal();

      // Add to students list
      allStudents.push(newStudent);
      filteredStudents.push(newStudent);
      updateStudentDropdown();

      // Auto-select the new student
      document.getElementById('studentSelect').value = newStudent.id;
    } else {
      const error = await response.json();
      alert(t('home.errors.addStudentFailed', { error: error.error || t('home.errors.unknownError') }));
    }
  } catch (error) {
    console.error('Error adding student:', error);
    alert(t('home.errors.addStudentRetry'));
  }
}

/**
 * Populate lesson tutors container (radio buttons).
 * 
 * Used in lesson creation modal.
 * Shows all tutors with colored avatars.
 */
function populateLessonTutors() {
  const container = document.getElementById('lessonTutorsContainer');
  if (!container) return;

  const tutors = window.serverData?.tutors || [];
  const currentUserId = window.serverData?.currentUserId;

  const colors = [
    'bg-primary/20 text-primary',
    'bg-blue-500/20 text-blue-400',
    'bg-green-500/20 text-green-400',
    'bg-pink-500/20 text-pink-400',
    'bg-purple-500/20 text-purple-400',
    'bg-orange-500/20 text-orange-400',
    'bg-teal-500/20 text-teal-400'
  ];

  container.innerHTML = '';

  if (tutors.length === 0) {
    container.innerHTML = `<p class="text-sm text-muted p-3">${t('common.noTutorsAvailable')}</p>`;
    return;
  }

  tutors.forEach((tutor, index) => {
    const colorClass = colors[index % colors.length];
    const initials = (tutor.name?.substring(0, 1) || '') + (tutor.surname?.substring(0, 1) || '');
    const displayName = tutor.username + (tutor.id === currentUserId ? t('common.youSuffix') : '');

    const label = document.createElement('label');
    label.className = 'checkbox-item flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer hover:bg-muted transition-colors';

    label.innerHTML = `
      <input type="radio" name="lessonTutors" value="${tutor.id}" class="w-4 h-4 rounded border-border bg-background accent-primary">
      <div class="flex items-center gap-2">
        <div class="w-7 h-7 ${colorClass} rounded-full flex items-center justify-center">
          <span class="text-xs font-medium">${initials.toUpperCase()}</span>
        </div>
        <span class="text-sm text-foreground">${displayName}</span>
      </div>
    `;

    container.appendChild(label);
  });
}

/**
 * Auto-assign lesson to current user (radio button).
 * 
 * Helper function for lesson modal.
 */
function assignLessonToMyself() {
  const currentUserId = window.serverData?.currentUserId;
  if (!currentUserId) return;

  const myselfRadio = document.querySelector(`input[name="lessonTutors"][value="${currentUserId}"]`);
  if (myselfRadio) {
    myselfRadio.checked = true;
  }
}

/**
 * Auto-assign note to current user (checkbox).
 * 
 * Helper function for note modal.
 */
function assignToMyself() {
  const currentUserId = window.serverData?.currentUserId;
  if (!currentUserId) return;

  const myselfCheckbox = document.querySelector(`input[name="assignees"][value="${currentUserId}"]`);
  if (myselfCheckbox) {
    myselfCheckbox.checked = true;
  }
}

/**
 * Tick (or untick) every tutor checkbox in the note form at once, following
 * the "Assign to all tutors" checkbox's own state - STAFF only, see
 * calendar.ejs (the checkbox itself is only rendered for STAFF, and
 * updateAssigneesContainer() only lists every tutor, rather than just the
 * current user, for STAFF too).
 *
 * Helper function for note modal.
 */
function toggleAssignAllTutors() {
  const selectAll = document.getElementById('noteAssignAllTutors');
  if (!selectAll) return;

  document.querySelectorAll('input[name="assignees"]').forEach((checkbox) => {
    checkbox.checked = selectAll.checked;
  });
}

/**
 * Handle lesson (prenotation) creation form submission.
 * 
 * Validates student selection and times.
 * For STAFF: uses selected tutor or defaults to current user.
 * For regular users: assigns to current user.
 * Reloads page on success to refresh data.
 * 
 * @param {Event} e - Form submit event
 */
async function handleLessonSubmit(e) {
  e.preventDefault();

  const studentId = document.getElementById('studentSelect').value;
  const lessonDate = document.getElementById('lessonDate').value;
  const startTime = document.getElementById('lessonStartTime').value;
  const endTime = document.getElementById('lessonEndTime').value;
  const isRepeating = document.getElementById('lessonRepeat').checked;
  const repeatFrom = document.getElementById('lessonRepeatFrom').value;
  const repeatUntil = document.getElementById('lessonRepeatUntil').value;

  if (!studentId) {
    alert(t('common.validation.selectStudent'));
    return;
  }

  if (!startTime || !endTime) {
    alert(t('common.validation.enterStartEndTimes'));
    return;
  }

  // Single occurrence by default; "Repeat weekly" creates one prenotation
  // per week (same day-of-week and time) from Repeat From to Repeat Until
  let occurrenceDates = [lessonDate];

  if (isRepeating) {
    if (!repeatFrom || !repeatUntil) {
      alert(t('calendar.errors.repeatDatesRequired'));
      return;
    }

    occurrenceDates = getWeeklyOccurrences(repeatFrom, repeatUntil);

    if (occurrenceDates === null) {
      alert(t('calendar.errors.repeatUntilAfterFrom'));
      return;
    }

    if (occurrenceDates.length > MAX_REPEAT_OCCURRENCES) {
      alert(t('calendar.errors.repeatRangeTooLarge', { count: occurrenceDates.length, max: MAX_REPEAT_OCCURRENCES }));
      return;
    }
  }

  // Get selected tutor (for STAFF users)
  const selectedTutorRadio = document.querySelector('input[name="lessonTutors"]:checked');
  let assignedTutorId = selectedTutorRadio ? parseInt(selectedTutorRadio.value) : null;

  // If no tutor selected, default to current user
  if (!assignedTutorId) {
    assignedTutorId = window.serverData?.currentUserId;
  }

  try {
    const results = await Promise.all(
      occurrenceDates.map(date => createPrenotation({ studentId, date, startTime, endTime, tutorId: assignedTutorId }))
    );
    const failedDates = results.filter(r => !r.ok).map(r => r.date);

    if (failedDates.length === 0) {
      alert(occurrenceDates.length === 1
        ? t('calendar.success.prenotationCreated')
        : t('calendar.success.prenotationCreatedMultiple', { count: occurrenceDates.length }));
    } else {
      alert(t('calendar.errors.createPrenotationsPartial', {
        succeeded: occurrenceDates.length - failedDates.length,
        total: occurrenceDates.length,
        dates: failedDates.join(', ')
      }));
    }

    closeLessonModal();

    // Reload the calendar showing the week the new prenotation was added to,
    // instead of resetting back to the current week
    window.location.href = `/calendar?date=${lessonDate}`;
  } catch (error) {
    console.error('Error creating prenotation:', error);
    alert(t('calendar.errors.createPrenotationRetry'));
  }
}

/**
 * Create a single prenotation via the API for one date.
 *
 * @param {{studentId: string, date: string, startTime: string, endTime: string, tutorId: number}} params
 * @returns {Promise<{ok: boolean, date: string}>} Whether creation succeeded, and for which date
 */
async function createPrenotation({ studentId, date, startTime, endTime, tutorId }) {
  const [year, month, day] = date.split('-');
  const startDateTime = `${year}-${month}-${day}T${startTime}:00`;
  const endDateTime = `${year}-${month}-${day}T${endTime}:00`;

  const payload = {
    studentId,
    startTime: startDateTime,
    endTime: endDateTime
  };

  // Add tutorId if different from current user
  if (tutorId && tutorId !== window.serverData?.currentUserId) {
    payload.tutorId = tutorId;
  }

  try {
    const response = await fetch('/api/prenotations', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    return { ok: response.ok, date };
  } catch (error) {
    console.error(`Error creating prenotation for ${date}:`, error);
    return { ok: false, date };
  }
}

// Safety cap on how many weekly occurrences "Repeat weekly" can create at
// once, to avoid an accidental multi-year repeat from a typo'd end date
const MAX_REPEAT_OCCURRENCES = 52;

/**
 * Build the list of weekly occurrence dates (YYYY-MM-DD), stepping 7 days
 * at a time from fromDateStr through untilDateStr inclusive.
 *
 * @param {string} fromDateStr - First occurrence date (YYYY-MM-DD)
 * @param {string} untilDateStr - Last date an occurrence may fall on (YYYY-MM-DD)
 * @returns {string[]|null} Occurrence dates, or null if untilDateStr is before fromDateStr
 */
function getWeeklyOccurrences(fromDateStr, untilDateStr) {
  const [fy, fm, fd] = fromDateStr.split('-').map(Number);
  const [uy, um, ud] = untilDateStr.split('-').map(Number);
  const from = new Date(fy, fm - 1, fd);
  const until = new Date(uy, um - 1, ud);

  if (until < from) return null;

  const dates = [];
  const cursor = new Date(from);
  while (cursor <= until) {
    dates.push(formatDate(cursor));
    cursor.setDate(cursor.getDate() + 7);
  }
  return dates;
}

/**
 * Get the number of whole days a date range touches (inclusive), used to
 * sanity-check a note's range before creating it.
 *
 * @param {string} startDateStr - Start date (YYYY-MM-DD)
 * @param {string} endDateStr - End date (YYYY-MM-DD)
 * @returns {number|null} Days spanned (1 for a single day), or null if end is before start
 */
function getDaySpan(startDateStr, endDateStr) {
  const [sy, sm, sd] = startDateStr.split('-').map(Number);
  const [ey, em, ed] = endDateStr.split('-').map(Number);
  const start = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);

  if (end < start) return null;

  return Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1;
}

// Safety cap on how many days a single note can span, to avoid an accidental
// multi-year note from a typo'd end date
const MAX_NOTE_RANGE_DAYS = 90;

/**
 * Handle calendar note creation form submission.
 *
 * Validates description, date range, and times, then creates a single
 * continuous note running from Start Date + Start Time to End Date + End
 * Time (use the same date in both fields for a single-day note). The note
 * is rendered on every day it spans (see buildNoteSegments).
 * For STAFF: assigns to selected tutors. For regular users: assigns to
 * current user only. Redirects to the calendar on the note's start date.
 *
 * @param {Event} e - Form submit event
 */
async function handleNoteSubmit(e) {
  e.preventDefault();

  const description = document.getElementById('noteDescription').value;
  const noteStartDate = document.getElementById('noteStartDate').value;
  const noteEndDate = document.getElementById('noteEndDate').value;
  const isAllDay = document.getElementById('noteAllDay').checked;
  let startTime = document.getElementById('noteStartTime').value;
  let endTime = document.getElementById('noteEndTime').value;

  // All day: take each selected day in full instead of a manually-entered range
  if (isAllDay) {
    startTime = '00:00';
    endTime = '23:59';
  }

  if (!description) {
    alert(t('common.validation.enterDescription'));
    return;
  }

  if (!noteStartDate || !noteEndDate) {
    alert(t('common.validation.selectStartEndDate'));
    return;
  }

  if (!startTime || !endTime) {
    alert(t('common.validation.enterStartEndTimes'));
    return;
  }

  const daySpan = getDaySpan(noteStartDate, noteEndDate);

  if (daySpan === null) {
    alert(t('common.validation.endDateAfterStart'));
    return;
  }

  if (daySpan > MAX_NOTE_RANGE_DAYS) {
    alert(t('calendar.errors.noteRangeTooLarge', { count: daySpan, max: MAX_NOTE_RANGE_DAYS }));
    return;
  }

  // Compare the full start/end moments (not just the dates) so a same-day
  // note can't end before it starts
  const startMoment = new Date(`${noteStartDate}T${startTime}`);
  const endMoment = new Date(`${noteEndDate}T${endTime}`);
  if (endMoment <= startMoment) {
    alert(t('common.validation.endDateTimeAfterStart'));
    return;
  }

  // Get selected assignee tutor IDs
  const assigneeCheckboxes = document.querySelectorAll('input[name="assignees"]:checked');
  let tutorIds = Array.from(assigneeCheckboxes).map(cb => parseInt(cb.value));

  // If no tutors selected (non-STAFF users), default to current user
  if (tutorIds.length === 0) {
    const currentUserId = window.serverData?.currentUserId;
    if (currentUserId) {
      tutorIds = [currentUserId];
    }
  }

  // A single continuous note: starts at Start Date/Time, ends at End Date/Time
  const startDateTime = `${noteStartDate}T${startTime}:00`;
  const endDateTime = `${noteEndDate}T${endTime}:00`;

  try {
    const response = await fetch('/api/calendar-notes', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        description,
        startTime: startDateTime,
        endTime: endDateTime,
        tutorIds: tutorIds
      })
    });

    if (response.ok) {
      alert(t('calendar.success.noteCreated'));
      closeNoteModal();

      // Reload the calendar showing the note's start date, instead of
      // resetting back to the current week
      window.location.href = `/calendar?date=${noteStartDate}`;
    } else {
      const error = await response.json();
      alert(t('calendar.errors.createNoteFailed', { error: error.error || t('calendar.errors.unknownError') }));
    }
  } catch (error) {
    console.error('Error creating calendar note:', error);
    alert(t('calendar.errors.createNoteRetry'));
  }
}


// Edit Prenotation Modal


/**
 * Open edit modal for existing prenotation.
 * 
 * Populates form with current prenotation data.
 * Shows tutor assignment for STAFF users.
 * 
 * @param {number} prenotationId - ID of prenotation to edit
 */
window.openEditPrenotationModal = function (prenotationId) {
  // GUEST accounts can't modify anything - events aren't even rendered with this handler
  // wired up for them, but guard here too in case it's ever called directly
  if (window.serverData?.userRole === 'GUEST') return;

  console.log('[PRENOTATION] Opening modal for ID:', prenotationId);
  console.log('[PRENOTATION] Available prenotations:', window.serverData.prenotations);
  const prenotation = window.serverData.prenotations.find(p => p.id === prenotationId);
  console.log('[PRENOTATION] Found:', prenotation);
  if (!prenotation) {
    console.error('Prenotation not found for ID:', prenotationId);
    return;
  }

  // A GENERIC tutor can't open the edit/delete modal for a prenotation STAFF
  // created on their behalf - the click handler already filters these out, but
  // this guards any other path that might call this function directly.
  if (prenotation.canModify === false) return;

  console.log('[PRENOTATION] Step 1: Setting prenotation ID');
  // Populate form fields
  const editPrenotationIdElement = document.getElementById('editPrenotationId');
  console.log('[PRENOTATION] editPrenotationId element:', editPrenotationIdElement);
  if (!editPrenotationIdElement) {
    console.error('[PRENOTATION] ERROR: editPrenotationId element not found!');
    return;
  }
  editPrenotationIdElement.value = prenotation.id;

  console.log('[PRENOTATION] Step 2: Setting student');
  // Set student
  const studentId = prenotation.student?.id || prenotation.studentId;
  console.log('[PRENOTATION] Student ID:', studentId);

  console.log('[PRENOTATION] Step 3: Updating student dropdown');
  updateEditStudentDropdown('');

  // Select the student after populating the dropdown
  const studentSelect = document.getElementById('editStudentSelect');
  studentSelect.value = studentId;

  console.log('[PRENOTATION] Step 4: Setting dates');
  // Set date and times
  const startDate = parseAsLocalDate(prenotation.startTime);
  const endDate = parseAsLocalDate(prenotation.endTime);
  document.getElementById('editPrenotationDate').value = formatDateForInput(startDate);
  document.getElementById('editPrenotationStartTime').value = formatTimeForInput(startDate);
  document.getElementById('editPrenotationEndTime').value = formatTimeForInput(endDate);

  console.log('[PRENOTATION] Step 5: Checking STAFF role');
  // Populate tutor assignment for STAFF
  const assignToSection = document.getElementById('editPrenotationAssignToSection');
  if (window.serverData.userRole === 'STAFF') {
    console.log('[PRENOTATION] User is STAFF, populating tutors');
    assignToSection.style.display = 'block';

    const container = document.getElementById('editPrenotationTutorsContainer');
    container.innerHTML = '';

    const assignedTutorId = prenotation.tutor?.id || prenotation.tutorId;

    console.log('[PRENOTATION] Sample tutor object:', window.serverData.tutors[0]);

    window.serverData.tutors.forEach(tutor => {
      const isAssigned = assignedTutorId === tutor.id;
      const radioDiv = document.createElement('div');
      radioDiv.className = 'flex items-center';
      // Tutors have username field, not name/surname
      const tutorName = tutor.username || `Tutor ${tutor.id}`;
      radioDiv.innerHTML = `
        <input type="radio" id="editTutor${tutor.id}" name="editAssignToTutor" 
                value="${tutor.id}" ${isAssigned ? 'checked' : ''}
                class="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 focus:ring-blue-500">
        <label for="editTutor${tutor.id}" class="ml-2 text-sm font-medium text-white">
          ${tutorName}
        </label>
      `;
      container.appendChild(radioDiv);
    });
  } else {
    // Hide assign section for non-STAFF users
    assignToSection.style.display = 'none';
  }

  console.log('[PRENOTATION] Step 6: Opening modal');
  const modalElement = document.getElementById('editPrenotationModal');
  console.log('[PRENOTATION] Modal element:', modalElement);
  if (!modalElement) {
    console.error('[PRENOTATION] ERROR: editPrenotationModal element not found!');
    return;
  }
  console.log('[PRENOTATION] Modal classes before:', modalElement.className);
  modalElement.classList.add('open');
  console.log('[PRENOTATION] Modal classes after:', modalElement.className);
  console.log('[PRENOTATION] Modal opened successfully');
};

/**
 * Close edit prenotation modal and reset form.
 */
window.closeEditPrenotationModal = function () {
  document.getElementById('editPrenotationModal').classList.remove('open');
  document.getElementById('editPrenotationForm').reset();

  // Reset student select size
  const select = document.getElementById('editStudentSelect');
  select.size = 1;
};

/**
 * Delete prenotation after confirmation.
 * 
 * Shows confirm dialog and reloads page on success.
 */
window.deletePrenotation = async function () {
  if (!confirm(t('calendar.confirm.deletePrenotation'))) return;

  const prenotationId = document.getElementById('editPrenotationId').value;
  const prenotationDate = document.getElementById('editPrenotationDate').value;

  try {
    const response = await fetch(`/api/prenotations/${prenotationId}`, {
      method: 'DELETE',
      credentials: 'same-origin'
    });

    if (response.ok) {
      alert(t('calendar.success.prenotationDeleted'));
      closeEditPrenotationModal();

      // Reload the calendar showing the day the deleted prenotation was on,
      // instead of resetting back to the current week
      window.location.href = `/calendar?date=${prenotationDate}`;
    } else {
      const error = await response.json();
      alert(t('calendar.errors.deletePrenotationFailed', { error: error.error || t('calendar.errors.unknownError') }));
    }
  } catch (error) {
    console.error('Error deleting prenotation:', error);
    alert(t('calendar.errors.deletePrenotationRetry'));
  }
};

/**
 * Handle edit prenotation form submission.
 * 
 * Updates prenotation with new data.
 * For STAFF: can change assigned tutor.
 * Reloads page on success.
 */
document.getElementById('editPrenotationForm').addEventListener('submit', async function (e) {
  e.preventDefault();

  const prenotationId = document.getElementById('editPrenotationId').value;
  const studentId = document.getElementById('editStudentSelect').value;
  const prenotationDate = document.getElementById('editPrenotationDate').value;
  const startTime = document.getElementById('editPrenotationStartTime').value;
  const endTime = document.getElementById('editPrenotationEndTime').value;

  if (!studentId || studentId === '') {
    alert(t('common.validation.selectStudent'));
    return;
  }

  if (!startTime || !endTime) {
    alert(t('common.validation.enterStartEndTimes'));
    return;
  }

  // Get selected tutor (for STAFF users) or use current user
  let tutorId = window.serverData.currentUserId;
  if (window.serverData.userRole === 'STAFF') {
    const selectedTutor = document.querySelector('input[name="editAssignToTutor"]:checked');
    if (selectedTutor) {
      tutorId = parseInt(selectedTutor.value);
    }
  }

  const [year, month, day] = prenotationDate.split('-');
  const startDateTime = `${year}-${month}-${day}T${startTime}:00`;
  const endDateTime = `${year}-${month}-${day}T${endTime}:00`;

  try {
    const response = await fetch(`/api/prenotations/${prenotationId}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        studentId: parseInt(studentId),
        startTime: startDateTime,
        endTime: endDateTime,
        tutorId: tutorId
      })
    });

    if (response.ok) {
      alert(t('calendar.success.prenotationUpdated'));
      closeEditPrenotationModal();

      // Reload the calendar showing the (possibly new) day the prenotation
      // is now on, instead of resetting back to the current week
      window.location.href = `/calendar?date=${prenotationDate}`;
    } else {
      const error = await response.json();
      alert(t('calendar.errors.updatePrenotationFailed', { error: error.error || t('calendar.errors.unknownError') }));
    }
  } catch (error) {
    console.error('Error updating prenotation:', error);
    alert(t('calendar.errors.updatePrenotationRetry'));
  }
});

/**
 * Filter students in edit modal based on search term.
 * 
 * Shows/hides options and adjusts dropdown size.
 * 
 * @param {string} searchTerm - Search query
 */
function filterEditStudents(searchTerm) {
  const select = document.getElementById('editStudentSelect');
  const options = select.querySelectorAll('option');
  let visibleCount = 0;

  options.forEach(option => {
    if (option.value === '') {
      option.style.display = 'none';
      return;
    }

    const text = option.textContent.toLowerCase();
    const matches = text.includes(searchTerm.toLowerCase());
    option.style.display = matches ? '' : 'none';
    if (matches) visibleCount++;
  });

  select.size = Math.min(Math.max(visibleCount, 1), 8);
}

/**
 * Update student dropdown in edit prenotation modal.
 * 
 * Filters students by search term and populates dropdown.
 * 
 * @param {string} searchTerm - Filter query
 */
function updateEditStudentDropdown(searchTerm) {
  const select = document.getElementById('editStudentSelect');
  select.innerHTML = '<option value="">-- Select Student --</option>';

  const students = window.serverData.students || [];
  const filteredStudents = students.filter(student => {
    const studentClass = student.studentClass || student.class || '';
    const fullName = `${student.name} ${student.surname} (${studentClass})`.toLowerCase();
    return fullName.includes(searchTerm.toLowerCase());
  });

  filteredStudents.forEach(student => {
    const option = document.createElement('option');
    option.value = student.id;
    const studentClass = student.studentClass || student.class || '';
    const displayText = `${student.name} ${student.surname} (${studentClass})`;
    option.textContent = student.description ? `${displayText} - ${student.description}` : displayText;
    select.appendChild(option);
  });

  const visibleCount = filteredStudents.length;
  select.size = Math.min(Math.max(visibleCount, 1), 8);
}


// Edit Calendar Note Modal


/**
 * Open edit modal for existing calendar note.
 * 
 * Fetches full note details from server (including assignees).
 * Only creator can edit the note.
 * Shows assignee selection for STAFF users.
 * 
 * @param {number} noteId - ID of note to edit
 */
window.openEditNoteModal = async function (noteId) {
  // GUEST accounts can't modify anything - events aren't even rendered with this handler
  // wired up for them, but guard here too in case it's ever called directly
  if (window.serverData?.userRole === 'GUEST') return;

  console.log('[NOTE] Opening modal for ID:', noteId);
  const note = window.serverData.calendarNotes.find(n => n.id === noteId);
  console.log('[NOTE] Found in local data:', note);
  if (!note) {
    console.error('Note not found for ID:', noteId);
    return;
  }

  // Fetch full note details from server to get tutors list
  console.log('[NOTE] Fetching full details from server...');
  try {
    const response = await fetch(`/api/calendar-notes/${noteId}`, { credentials: 'same-origin' });
    if (!response.ok) {
      throw new Error('Failed to fetch note details');
    }
    const fullNote = await response.json();
    console.log('[NOTE] Full note from server:', fullNote);
    console.log('[NOTE] Tutor IDs:', fullNote.tutorIds);

    // Check if current user is the creator
    const currentUserId = window.serverData.currentUserId;
    const creatorId = fullNote.creatorId;
    console.log('[NOTE] Current user ID:', currentUserId, 'Creator ID:', creatorId);

    if (creatorId && creatorId !== currentUserId) {
      alert(t('calendar.errors.onlyCreatorCanEditNote'));
      return;
    }

    // Populate form fields
    document.getElementById('editNoteId').value = fullNote.id;
    document.getElementById('editNoteDescription').value = fullNote.description;

    // Set date range and times (startDate/endDate may differ for a continuous multi-day note)
    const startDate = parseAsLocalDate(fullNote.startTime);
    const endDate = parseAsLocalDate(fullNote.endTime);
    document.getElementById('editNoteStartDate').value = formatDateForInput(startDate);
    document.getElementById('editNoteEndDate').value = formatDateForInput(endDate);

    const startTimeStr = formatTimeForInput(startDate);
    const endTimeStr = formatTimeForInput(endDate);
    const isAllDay = startTimeStr === '00:00' && endTimeStr === '23:59';

    // Note: 23:59 doesn't align with the time inputs' step="900" (15-minute)
    // grid, so writing it into the field's value makes the (hidden, but still
    // validated) input fail native constraint validation and silently block
    // the next submit. When all-day, leave both fields at the step-valid
    // 00:00 instead - the actual 00:00/23:59 override happens in JS on
    // submit regardless of what these fields contain (see the submit handler).
    document.getElementById('editNoteStartTime').value = isAllDay ? '00:00' : startTimeStr;
    document.getElementById('editNoteEndTime').value = isAllDay ? '00:00' : endTimeStr;

    // Pre-check "All day" if the note already runs from 00:00 to 23:59
    document.getElementById('editNoteAllDay').checked = isAllDay;
    updateEditNoteAllDayFields();

    // Populate assignees (only for STAFF users)
    const assignToSection = document.getElementById('editNoteAssignToSection');
    if (window.serverData.userRole === 'STAFF') {
      assignToSection.style.display = 'block';

      const container = document.getElementById('editNoteAssigneesContainer');
      container.innerHTML = '';

      // Get assigned tutor IDs from full note details
      const assignedTutorIds = fullNote.tutorIds || [];
      console.log('[NOTE] Assigned tutor IDs:', assignedTutorIds);

      window.serverData.tutors.forEach(tutor => {
        const isAssigned = assignedTutorIds.includes(tutor.id);
        const checkboxDiv = document.createElement('div');
        checkboxDiv.className = 'flex items-center';
        const tutorName = tutor.username || `Tutor ${tutor.id}`;
        checkboxDiv.innerHTML = `
          <input type="checkbox" id="editAssignee${tutor.id}" name="editAssignees" 
                  value="${tutor.id}" ${isAssigned ? 'checked' : ''}
                  class="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500">
          <label for="editAssignee${tutor.id}" class="ml-2 text-sm font-medium text-white">
            ${tutorName}
          </label>
        `;
        container.appendChild(checkboxDiv);
      });
    } else {
      // Hide assign section for non-STAFF users
      assignToSection.style.display = 'none';
    }

    document.getElementById('editNoteModal').classList.add('open');
  } catch (error) {
    console.error('Error fetching note details:', error);
    alert(t('calendar.errors.loadNoteDetailsFailed'));
  }
};

/**
 * Close edit note modal and reset form.
 */
window.closeEditNoteModal = function () {
  document.getElementById('editNoteModal').classList.remove('open');
  document.getElementById('editNoteForm').reset();
  updateEditNoteAllDayFields();
};

/**
 * Show/hide the Edit Note form's time fields based on the "All day"
 * checkbox, and toggle their `required` attribute to match.
 */
function updateEditNoteAllDayFields() {
  const checkbox = document.getElementById('editNoteAllDay');
  const timeFields = document.getElementById('editNoteTimeFields');
  const startTimeInput = document.getElementById('editNoteStartTime');
  const endTimeInput = document.getElementById('editNoteEndTime');
  if (!checkbox || !timeFields || !startTimeInput || !endTimeInput) return;

  const isAllDay = checkbox.checked;
  timeFields.classList.toggle('hidden', isAllDay);
  startTimeInput.required = !isAllDay;
  endTimeInput.required = !isAllDay;
}

/**
 * Wire up the Edit Note form's "All day" checkbox to show/hide the time fields.
 */
function setupEditNoteAllDayToggle() {
  const checkbox = document.getElementById('editNoteAllDay');
  if (checkbox) {
    checkbox.addEventListener('change', updateEditNoteAllDayFields);
  }
}

/**
 * Delete calendar note after confirmation.
 * 
 * Shows confirm dialog and reloads page on success.
 */
window.deleteNote = async function () {
  if (!confirm(t('calendar.confirm.deleteNote'))) return;

  const noteId = document.getElementById('editNoteId').value;
  const noteStartDate = document.getElementById('editNoteStartDate').value;

  try {
    const response = await fetch(`/api/calendar-notes/${noteId}`, {
      method: 'DELETE',
      credentials: 'same-origin'
    });

    if (response.ok) {
      alert(t('calendar.success.noteDeleted'));
      closeEditNoteModal();

      // Reload the calendar showing the day the deleted note started on,
      // instead of resetting back to the current week
      window.location.href = `/calendar?date=${noteStartDate}`;
    } else {
      const error = await response.json();
      alert(t('calendar.errors.deleteNoteFailed', { error: error.error || t('calendar.errors.unknownError') }));
    }
  } catch (error) {
    console.error('Error deleting note:', error);
    alert(t('calendar.errors.deleteNoteRetry'));
  }
};

/**
 * Handle edit note form submission.
 *
 * Updates note with new data - a continuous note from Start Date/Time to
 * End Date/Time, same as creation (see handleNoteSubmit).
 * For STAFF: can change assignees.
 * For regular users: keeps current user as assignee.
 * Reloads page on success.
 */
document.getElementById('editNoteForm').addEventListener('submit', async function (e) {
  e.preventDefault();

  const noteId = document.getElementById('editNoteId').value;
  const description = document.getElementById('editNoteDescription').value;
  const noteStartDate = document.getElementById('editNoteStartDate').value;
  const noteEndDate = document.getElementById('editNoteEndDate').value;
  const isAllDay = document.getElementById('editNoteAllDay').checked;
  let startTime = document.getElementById('editNoteStartTime').value;
  let endTime = document.getElementById('editNoteEndTime').value;

  // All day: take each selected day in full instead of a manually-entered range
  if (isAllDay) {
    startTime = '00:00';
    endTime = '23:59';
  }

  if (!description) {
    alert(t('common.validation.enterDescription'));
    return;
  }

  if (!noteStartDate || !noteEndDate) {
    alert(t('common.validation.selectStartEndDate'));
    return;
  }

  if (!startTime || !endTime) {
    alert(t('common.validation.enterStartEndTimes'));
    return;
  }

  const daySpan = getDaySpan(noteStartDate, noteEndDate);

  if (daySpan === null) {
    alert(t('common.validation.endDateAfterStart'));
    return;
  }

  if (daySpan > MAX_NOTE_RANGE_DAYS) {
    alert(t('calendar.errors.noteRangeTooLarge', { count: daySpan, max: MAX_NOTE_RANGE_DAYS }));
    return;
  }

  const startMoment = new Date(`${noteStartDate}T${startTime}`);
  const endMoment = new Date(`${noteEndDate}T${endTime}`);
  if (endMoment <= startMoment) {
    alert(t('common.validation.endDateTimeAfterStart'));
    return;
  }

  // Get selected assignee tutor IDs (only if STAFF, otherwise keep existing assignments)
  let tutorIds;
  if (window.serverData.userRole === 'STAFF') {
    const assigneeCheckboxes = document.querySelectorAll('input[name="editAssignees"]:checked');
    tutorIds = Array.from(assigneeCheckboxes).map(cb => parseInt(cb.value));

    // If no tutors selected, default to current user
    if (tutorIds.length === 0) {
      tutorIds = [window.serverData.currentUserId];
    }
  } else {
    // For non-STAFF users, keep current user as the only assignee
    tutorIds = [window.serverData.currentUserId];
  }

  const startDateTime = `${noteStartDate}T${startTime}:00`;
  const endDateTime = `${noteEndDate}T${endTime}:00`;

  try {
    const response = await fetch(`/api/calendar-notes/${noteId}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        description,
        startTime: startDateTime,
        endTime: endDateTime,
        tutorIds: tutorIds
      })
    });

    if (response.ok) {
      alert(t('calendar.success.noteUpdated'));
      closeEditNoteModal();

      // Reload the calendar showing the (possibly new) day the note now
      // starts on, instead of resetting back to the current week
      window.location.href = `/calendar?date=${noteStartDate}`;
    } else {
      const error = await response.json();
      alert(t('calendar.errors.updateNoteFailed', { error: error.error || t('calendar.errors.unknownError') }));
    }
  } catch (error) {
    console.error('Error updating note:', error);
    alert(t('calendar.errors.updateNoteRetry'));
  }
});


// Date/Time Formatting Helpers


/**
 * Format Date object for input field (YYYY-MM-DD).
 * 
 * @param {Date} date - Date to format
 * @returns {string} Date string for input value
 */
function formatDateForInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Format Date object for time input field (HH:mm).
 * 
 * @param {Date} date - Date to format
 * @returns {string} Time string for input value
 */
function formatTimeForInput(date) {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Rounds down to the previous quarter-hour (e.g. 10:56 -> 10:45), matching
 * the 15-minute step every time input in the app uses.
 *
 * @param {Date} date - Date to round down
 * @returns {Date} A new Date rounded down to the nearest quarter-hour
 */
function roundDownToQuarterHour(date) {
  const rounded = new Date(date);
  rounded.setMinutes(Math.floor(rounded.getMinutes() / 15) * 15, 0, 0);
  return rounded;
}

// Per-tutor color palette (STAFF Calendar view only) - see theme.css. The
// logged-in tutor's own prenotations always keep the default --color-lesson
// blue (event-lesson class, untouched); this is only for other tutors'.
const TUTOR_COLOR_VARS = [
  '--color-tutor-1', '--color-tutor-2', '--color-tutor-3', '--color-tutor-4', '--color-tutor-5', '--color-tutor-6',
  '--color-tutor-7', '--color-tutor-8', '--color-tutor-9', '--color-tutor-10', '--color-tutor-11', '--color-tutor-12',
  '--color-tutor-13', '--color-tutor-14', '--color-tutor-15', '--color-tutor-16', '--color-tutor-17', '--color-tutor-18',
  '--color-tutor-19', '--color-tutor-20', '--color-tutor-21', '--color-tutor-22', '--color-tutor-23', '--color-tutor-24',
  '--color-tutor-25', '--color-tutor-26', '--color-tutor-27', '--color-tutor-28', '--color-tutor-29', '--color-tutor-30',
  '--color-tutor-31', '--color-tutor-32', '--color-tutor-33', '--color-tutor-34', '--color-tutor-35', '--color-tutor-36',
  '--color-tutor-37', '--color-tutor-38', '--color-tutor-39', '--color-tutor-40', '--color-tutor-41', '--color-tutor-42',
  '--color-tutor-43', '--color-tutor-44', '--color-tutor-45', '--color-tutor-46', '--color-tutor-47', '--color-tutor-48'
];

/**
 * Get a deterministic, theme-aware CSS color variable for a tutor, so the
 * same tutor always gets the same color across renders/reloads.
 *
 * @param {number} tutorId - Tutor's user ID
 * @returns {string} CSS custom property name (e.g. '--color-tutor-3')
 */
function getTutorColorVar(tutorId) {
  const index = Math.abs(Number(tutorId)) % TUTOR_COLOR_VARS.length;
  return TUTOR_COLOR_VARS[index];
}

/**
 * Apply a tutor's palette color to a lesson/prenotation event box's
 * background/border, unless it belongs to the currently logged-in tutor
 * (who always stays blue). Text color is left alone - see .event-lesson in
 * calendar.css, which always uses --color-foreground for readability.
 *
 * @param {HTMLElement} eventEl - The rendered event box
 * @param {number} tutorId - The event's tutor ID
 */
function applyTutorColor(eventEl, tutorId) {
  const currentUserId = window.serverData?.currentUserId;
  const isStaff = window.serverData?.userRole === 'STAFF';
  if (!isStaff || tutorId === currentUserId) return;

  const colorVar = getTutorColorVar(tutorId);
  eventEl.style.backgroundColor = `rgb(var(${colorVar}) / 0.2)`;
  eventEl.style.borderLeftColor = `rgb(var(${colorVar}))`;
  // Text stays --color-foreground (black in light theme, white in dark) for
  // readability - only the background/border carry the tutor's color.
}

/**
 * Whether a calendar note was created by the currently logged-in tutor.
 * Notes with no known creator (shouldn't happen - id_creator is required
 * server-side) default to "own" rather than flagging them as assigned.
 *
 * @param {Object} noteEvent - A 'note'-type event (see buildNoteSegments)
 * @returns {boolean}
 */
function isOwnNote(noteEvent) {
  const currentUserId = window.serverData?.currentUserId;
  return noteEvent.creatorId == null || noteEvent.creatorId === currentUserId;
}