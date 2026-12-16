/* ==========================================================================
   BunkSmart — Core Application Engine (Vanilla JS, 100% Offline)
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEY = 'bunksmart_app_v1';
  const THEME_KEY = 'bunksmart_theme';
  const BACKUP_TS_KEY = 'lastBackupTimestamp';

  const DAY_KEYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const WEEK_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const DAY_FULL_NAMES = {
    Mon: 'Monday',
    Tue: 'Tuesday',
    Wed: 'Wednesday',
    Thu: 'Thursday',
    Fri: 'Friday',
    Sat: 'Saturday',
    Sun: 'Sunday'
  };
  const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WEEK_MODES = ['working', 'off', '1_3', '2_4'];
  const WEEK_MODE_LABELS = {
    working: 'Working Day',
    off: 'Every Week Off',
    '1_3': '1st & 3rd Off',
    '2_4': '2nd & 4th Off'
  };
  const BACKUP_INTERVAL_DAYS = {
    weekly: 7,
    biweekly: 15,
    monthly: 30,
    off: 0
  };
  const VIEW_TITLES = {
    dashboard: 'Dashboard',
    timetable: 'Timetable & Schedule',
    holidays: 'Holidays & Breaks',
    exams: 'Exam Schedule',
    settings: 'Settings & Sync'
  };

  /* ------------------------- Date & String Helpers ------------------------- */

  function getTodayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function isoOk(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  }

  function timeOk(v) {
    return typeof v === 'string' && /^\d{2}:\d{2}$/.test(v);
  }

  function parseISO(dateISO) {
    const parts = dateISO.split('-').map(Number);
    const y = parts[0];
    const m = parts[1];
    const d = parts[2];
    return { y, m, d, date: new Date(y, m - 1, d) };
  }

  function getWeekDayKey(dateISO) {
    const { date } = parseISO(dateISO);
    return DAY_KEYS[date.getDay()];
  }

  function getMonthOccurrence(dateISO) {
    const { d } = parseISO(dateISO);
    return Math.ceil(d / 7);
  }

  function ordinal(n) {
    if (n === 1) return '1st';
    if (n === 2) return '2nd';
    if (n === 3) return '3rd';
    return `${n}th`;
  }

  function formatReadableDate(dateISO) {
    if (!isoOk(dateISO)) return dateISO || '';
    const { m, d, date } = parseISO(dateISO);
    const dow = DAY_KEYS[date.getDay()];
    return `${dow}, ${MONTH_SHORT[m - 1]} ${d}`;
  }

  function countDaysInclusive(startISO, endISO) {
    const a = parseISO(startISO).date;
    const b = parseISO(endISO).date;
    const diff = Math.round((b - a) / 86400000);
    return diff >= 0 ? diff + 1 : 1;
  }

  function daysUntilISO(dateISO) {
    const today = parseISO(getTodayISO()).date;
    const target = parseISO(dateISO).date;
    return Math.round((target - today) / 86400000);
  }

  function uid(prefix) {
    return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function cleanId(v) {
    return String(v == null ? '' : v).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
  }

  function txt(v, fallback, maxLen) {
    const s = String(v == null ? '' : v).trim().slice(0, maxLen || 120);
    return s || fallback;
  }

  function nonNegInt(v) {
    return Math.max(0, Math.min(100000, Math.floor(Number(v) || 0)));
  }

  function signedInt(v) {
    const n = Math.trunc(Number(v) || 0);
    return Math.max(-100000, Math.min(100000, n));
  }

  function clampTarget(v, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.round(Math.min(100, Math.max(0, n)) * 100) / 100;
  }

  function formatTargetNum(v) {
    const n = clampTarget(v, 75);
    return Number.isInteger(n) ? String(n) : String(n);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'BS';
    return parts.slice(0, 2).map((p) => Array.from(p)[0].toUpperCase()).join('') || 'BS';
  }

  function formatTimestamp(ts) {
    if (!ts || !Number.isFinite(ts)) return 'Never';
    const d = new Date(ts);
    const y = d.getFullYear();
    const m = MONTH_SHORT[d.getMonth()];
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${m} ${day}, ${y} ${hh}:${mm}`;
  }

  /* ------------------------- State & Sanitization ------------------------- */

  function createDefaultWeekSchedule() {
    return {
      Mon: 'working',
      Tue: 'working',
      Wed: 'working',
      Thu: 'working',
      Fri: 'working',
      Sat: 'off',
      Sun: 'off'
    };
  }

  function createDefaultTimetable() {
    return { Mon: [], Tue: [], Wed: [], Thu: [], Fri: [], Sat: [], Sun: [] };
  }

  function createDefaultState() {
    const nowTs = getInitialBackupTimestamp();
    return {
      profile: {
        name: '',
        college: '',
        course: '',
        semester: '',
        photo: ''
      },
      overallTarget: 75,
      subjectTarget: 75,
      weekSchedule: createDefaultWeekSchedule(),
      subjects: [],
      timetable: createDefaultTimetable(),
      exams: [],
      holidays: [],
      logs: [],
      backup: {
        schedule: 'weekly',
        lastBackupTimestamp: nowTs,
        nagActive: false
      }
    };
  }

  function getInitialBackupTimestamp() {
    try {
      const stored = Number(localStorage.getItem(BACKUP_TS_KEY));
      if (Number.isFinite(stored) && stored > 0) return stored;
    } catch (e) {}
    return Date.now();
  }

  function sanitizeState(raw, isImport) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.subjects)) return null;

    const pr = raw.profile && typeof raw.profile === 'object' ? raw.profile : {};
    const photo = typeof pr.photo === 'string' &&
      /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(pr.photo)
      ? pr.photo
      : '';

    const weekSchedule = createDefaultWeekSchedule();
    if (raw.weekSchedule && typeof raw.weekSchedule === 'object') {
      WEEK_ORDER.forEach((day) => {
        if (WEEK_MODES.includes(raw.weekSchedule[day])) {
          weekSchedule[day] = raw.weekSchedule[day];
        }
      });
    }

    const holidays = (Array.isArray(raw.holidays) ? raw.holidays : [])
      .filter((x) => x && isoOk(x.startDate))
      .map((x) => ({
        id: cleanId(x.id) || uid('h'),
        name: txt(x.name, 'Holiday', 80),
        startDate: x.startDate,
        endDate: isoOk(x.endDate) && x.endDate >= x.startDate ? x.endDate : x.startDate
      }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    const subjectIds = new Set();
    const rawSubjects = raw.subjects.filter((x) => x && typeof x === 'object').slice(0, 120);

    const tt = createDefaultTimetable();
    const idMap = new Map();
    const preliminarySubjects = rawSubjects.map((x) => {
      const oldId = cleanId(x.id);
      let id = oldId || uid('s');
      while (subjectIds.has(id)) id = uid('s');
      subjectIds.add(id);
      if (oldId) idMap.set(oldId, id);
      return { raw: x, id };
    });

    const validLogTypes = ['attended', 'missed', 'cancelled'];
    const logs = (Array.isArray(raw.logs) ? raw.logs : [])
      .filter((x) => x && validLogTypes.includes(x.type) && isoOk(x.date))
      .slice(0, 3000)
      .map((x) => {
        const mappedSid = idMap.get(cleanId(x.subjectId)) || cleanId(x.subjectId);
        const l = {
          id: cleanId(x.id) || uid('l'),
          subjectId: mappedSid,
          subjectName: txt(x.subjectName, 'Subject', 80),
          type: x.type,
          date: x.date
        };
        if (x.slotId) l.slotId = cleanId(x.slotId);
        return l;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const isHolDate = (dateISO) => holidays.some((h) => dateISO >= h.startDate && dateISO <= h.endDate);

    const subjects = preliminarySubjects.map(({ raw: x, id }) => {
      const hasBase = x.baseAttended !== undefined && x.baseHeld !== undefined;
      let baseAttended, baseHeld, baseCancelled;
      if (hasBase) {
        baseAttended = signedInt(x.baseAttended);
        baseHeld = signedInt(x.baseHeld);
        baseCancelled = signedInt(x.baseCancelled);
      } else {
        // Legacy format migration: compute active logs and derive base
        let logA = 0, logH = 0, logC = 0;
        logs.forEach((l) => {
          if (l.subjectId !== id || isHolDate(l.date)) return;
          if (l.type === 'attended') { logA += 1; logH += 1; }
          else if (l.type === 'missed') { logH += 1; }
          else if (l.type === 'cancelled') { logC += 1; }
        });
        baseAttended = Math.max(0, nonNegInt(x.attended) - logA);
        baseHeld = Math.max(0, nonNegInt(x.held) - logH);
        baseCancelled = Math.max(0, nonNegInt(x.cancelled) - logC);
      }
      return {
        id,
        name: txt(x.name, 'Untitled Subject', 80),
        baseAttended,
        baseHeld,
        baseCancelled
      };
    });

    WEEK_ORDER.forEach((day) => {
      const arr = raw.timetable && Array.isArray(raw.timetable[day]) ? raw.timetable[day] : [];
      arr.forEach((x) => {
        if (!x || !timeOk(x.start) || !timeOk(x.end)) return;
        const sid = idMap.get(cleanId(x.subjectId)) || cleanId(x.subjectId);
        if (subjectIds.has(sid)) {
          tt[day].push({
            id: cleanId(x.id) || uid('t'),
            subjectId: sid,
            start: x.start,
            end: x.end
          });
        }
      });
    });

    const exams = (Array.isArray(raw.exams) ? raw.exams : [])
      .filter((x) => x && isoOk(x.date))
      .map((x) => ({
        id: cleanId(x.id) || uid('e'),
        subject: txt(x.subject, 'Exam', 80),
        date: x.date,
        start: timeOk(x.start) ? x.start : '',
        end: timeOk(x.end) ? x.end : ''
      }));

    const overallTarget = clampTarget(
      raw.overallTarget !== undefined ? raw.overallTarget : raw.target,
      75
    );
    const subjectTarget = clampTarget(
      raw.subjectTarget !== undefined ? raw.subjectTarget : raw.target,
      75
    );

    const bRaw = raw.backup && typeof raw.backup === 'object' ? raw.backup : {};
    const schedule = ['weekly', 'biweekly', 'monthly', 'off'].includes(bRaw.schedule)
      ? bRaw.schedule
      : 'weekly';

    let lastBackupTimestamp = Number(bRaw.lastBackupTimestamp);
    if (!Number.isFinite(lastBackupTimestamp) || lastBackupTimestamp <= 0) {
      lastBackupTimestamp = getInitialBackupTimestamp();
    }
    if (isImport) {
      // Preserves current device backup schedule if importing from sync code without backup metadata
      if (!bRaw.lastBackupTimestamp) lastBackupTimestamp = Date.now();
    }

    return {
      profile: {
        name: txt(pr.name, '', 80),
        college: txt(pr.college, '', 120),
        course: txt(pr.course, '', 120),
        semester: txt(pr.semester, '', 60),
        photo
      },
      overallTarget,
      subjectTarget,
      weekSchedule,
      subjects,
      timetable: tt,
      exams,
      holidays,
      logs,
      backup: {
        schedule,
        lastBackupTimestamp,
        nagActive: Boolean(bRaw.nagActive)
      }
    };
  }

  let saveWarned = false;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = sanitizeState(JSON.parse(raw), false);
        if (parsed) {
          // Sync top-level lastBackupTimestamp if modified externally
          const extTs = Number(localStorage.getItem(BACKUP_TS_KEY));
          if (Number.isFinite(extTs) && extTs > 0) {
            parsed.backup.lastBackupTimestamp = extTs;
          } else {
            localStorage.setItem(BACKUP_TS_KEY, String(parsed.backup.lastBackupTimestamp));
          }
          return parsed;
        }
      }
    } catch (e) {}
    const fresh = createDefaultState();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
      localStorage.setItem(BACKUP_TS_KEY, String(fresh.backup.lastBackupTimestamp));
    } catch (e) {}
    return fresh;
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      localStorage.setItem(BACKUP_TS_KEY, String(state.backup.lastBackupTimestamp));
    } catch (e) {
      if (!saveWarned) {
        saveWarned = true;
        showToast('Storage full or blocked — download a backup!', 4500);
      }
    }
  }

  /* ------------------------- App Runtime State ------------------------- */

  let state = loadState();
  let currentView = 'dashboard';
  let activeDay = getWeekDayKey(getTodayISO());
  let selectedLogDate = getTodayISO();
  let logDateTouched = false;
  let pendingPhotoData = null;
  let pendingHolidayCommit = null;
  let pendingImportState = null;
  let toastTimer = null;

  /* ------------------------- Theme Engine ------------------------- */

  function getSavedThemePreference() {
    try {
      const v = localStorage.getItem(THEME_KEY);
      if (v === 'light' || v === 'dark' || v === 'system') return v;
    } catch (e) {}
    return 'dark';
  }

  function resolveTheme(pref) {
    if (pref === 'system') {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark';
    }
    return pref === 'light' ? 'light' : 'dark';
  }

  function applyTheme(pref, persist) {
    const resolved = resolveTheme(pref);
    document.documentElement.setAttribute('data-theme', resolved);
    const meta = document.getElementById('metaThemeColor');
    if (meta) meta.setAttribute('content', resolved === 'light' ? '#f4f5f8' : '#000000');

    if (persist) {
      try { localStorage.setItem(THEME_KEY, pref); } catch (e) {}
    }

    const sun = document.getElementById('themeIconSun');
    const moon = document.getElementById('themeIconMoon');
    if (sun && moon) {
      sun.classList.toggle('hidden', resolved !== 'dark');
      moon.classList.toggle('hidden', resolved === 'dark');
    }

    document.querySelectorAll('#themeModeSelector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.themeChoice === pref);
    });
  }

  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onSystemChange = () => {
      if (getSavedThemePreference() === 'system') applyTheme('system', false);
    };
    if (mq.addEventListener) mq.addEventListener('change', onSystemChange);
    else if (mq.addListener) mq.addListener(onSystemChange);
  }

  /* ------------------------- Holiday & Off-Day Rules ------------------------- */

  function getHolidayForDate(dateISO) {
    if (!isoOk(dateISO)) return null;
    return state.holidays.find((h) => dateISO >= h.startDate && dateISO <= h.endDate) || null;
  }

  function isLogPaused(log) {
    return getHolidayForDate(log.date) !== null;
  }

  function getWeekOffInfo(dateISO) {
    if (!isoOk(dateISO)) return { isOff: false, mode: 'working', badge: '', detail: '' };
    const dayKey = getWeekDayKey(dateISO);
    const mode = state.weekSchedule[dayKey] || 'working';
    const occ = getMonthOccurrence(dateISO);
    const { m } = parseISO(dateISO);
    const monthName = MONTH_SHORT[m - 1];
    const fullDay = DAY_FULL_NAMES[dayKey];
    const occText = `${ordinal(occ)} ${fullDay} of ${monthName}`;

    if (mode === 'off') {
      return {
        isOff: true,
        mode,
        badge: 'Weekly Off',
        detail: `${fullDay} is configured as Every Week Off.`
      };
    }
    if (mode === '1_3' && (occ === 1 || occ === 3)) {
      return {
        isOff: true,
        mode,
        badge: '1st & 3rd Off',
        detail: `${occText} — locked by 1st & 3rd Off schedule.`
      };
    }
    if (mode === '2_4' && (occ === 2 || occ === 4)) {
      return {
        isOff: true,
        mode,
        badge: '2nd & 4th Off',
        detail: `${occText} — locked by 2nd & 4th Off schedule.`
      };
    }
    return {
      isOff: false,
      mode,
      badge: 'Working Day',
      detail: `${occText}${mode !== 'working' ? ` (${WEEK_MODE_LABELS[mode]} — working today)` : ''}`
    };
  }

  function getDateLockInfo(dateISO) {
    if (!isoOk(dateISO)) {
      return { locked: true, reason: 'invalid', label: 'Invalid Date', detail: 'Select a valid date.' };
    }
    if (dateISO > getTodayISO()) {
      return { locked: true, reason: 'future', label: 'Future Date', detail: 'Cannot log attendance for future dates.' };
    }
    const hol = getHolidayForDate(dateISO);
    if (hol) {
      const range = hol.startDate === hol.endDate ? hol.startDate : `${hol.startDate} to ${hol.endDate}`;
      return {
        locked: true,
        reason: 'holiday',
        label: 'Holiday Lock',
        detail: `${hol.name} (${range})`
      };
    }
    const weekInfo = getWeekOffInfo(dateISO);
    if (weekInfo.isOff) {
      return {
        locked: true,
        reason: 'weekoff',
        label: weekInfo.badge,
        detail: weekInfo.detail
      };
    }
    return {
      locked: false,
      reason: 'working',
      label: weekInfo.badge,
      detail: weekInfo.detail
    };
  }

  /* ------------------------- Attendance Math Engine ------------------------- */

  function getSubjectCounts(subj) {
    let attended = subj.baseAttended;
    let held = subj.baseHeld;
    let cancelled = subj.baseCancelled;
    let pausedCount = 0;

    state.logs.forEach((l) => {
      if (l.subjectId !== subj.id) return;
      if (isLogPaused(l)) {
        pausedCount += 1;
        return;
      }
      if (l.type === 'attended') {
        attended += 1;
        held += 1;
      } else if (l.type === 'missed') {
        held += 1;
      } else if (l.type === 'cancelled') {
        cancelled += 1;
      }
    });

    return {
      attended: Math.max(0, attended),
      held: Math.max(0, held),
      cancelled: Math.max(0, cancelled),
      pausedCount
    };
  }

  function meets(attended, held, target) {
    if (held <= 0) return false;
    const tBasis = Math.round(clampTarget(target, 75) * 10000);
    return attended * 1000000 >= tBasis * held;
  }

  function fmtPct(attended, held) {
    if (held <= 0) return '0.0';
    return (Math.floor((attended * 1000) / held) / 10).toFixed(1);
  }

  function skipCount(attended, held, target) {
    const t = clampTarget(target, 75);
    if (held <= 0 || attended > held || !meets(attended, held, t)) return 0;
    if (t <= 0) return Infinity;
    if (t >= 100) return 0;
    const tBasis = Math.round(t * 10000);
    let k = Math.max(0, Math.floor((attended * 1000000 - tBasis * held) / tBasis));
    while (k > 0 && !meets(attended, held + k, t)) k -= 1;
    while (meets(attended, held + k + 1, t)) k += 1;
    return k;
  }

  function needCount(attended, held, target) {
    const t = clampTarget(target, 75);
    if (t >= 100) return attended === held ? 0 : Infinity;
    if (meets(attended, held, t)) return 0;
    const tBasis = Math.round(t * 10000);
    let n = Math.max(1, Math.ceil((tBasis * held - 1000000 * attended) / (1000000 - tBasis)));
    while (!meets(attended + n, held + n, t)) n += 1;
    while (n > 1 && meets(attended + n - 1, held + n - 1, t)) n -= 1;
    return n;
  }

  function calcAdvice(attended, held, target) {
    const t = clampTarget(target, 75);
    const tStr = formatTargetNum(t);
    if (held === 0) return 'No classes held yet.';
    if (attended > held) return 'Attended cannot exceed held — click Edit to fix.';
    if (meets(attended, held, t)) {
      if (t <= 0) return 'Target is 0% — safe regardless of missed classes.';
      if (t >= 100) return 'At 100%. Cannot miss any class.';
      const canMiss = skipCount(attended, held, t);
      if (canMiss === 0) return `On the edge — missing next class drops below ${tStr}%.`;
      const word = canMiss === 1 ? 'class' : 'classes';
      return `Can bunk ${canMiss} more ${word} and stay ≥ ${tStr}%.`;
    }
    if (t >= 100) return '100% is no longer reachable.';
    const need = needCount(attended, held, t);
    const word = need === 1 ? 'class' : 'classes';
    return `Must attend next ${need} ${word} in a row to reach ${tStr}%.`;
  }

  function getSubjectZone(attended, held, target) {
    if (held === 0) return { cls: 'neutral', text: 'No Classes' };
    if (attended > held) return { cls: 'edge', text: 'Check Numbers' };
    if (!meets(attended, held, target)) return { cls: 'danger', text: 'Danger Zone' };
    const t = clampTarget(target, 75);
    if (t > 0 && skipCount(attended, held, t) === 0) return { cls: 'edge', text: 'On the Edge' };
    return { cls: 'safe', text: 'Safe Zone' };
  }

  /* ------------------------- Backup & Sync Helpers ------------------------- */

  function isBackupOverdue() {
    const sched = state.backup.schedule;
    if (sched === 'off') return false;
    const days = BACKUP_INTERVAL_DAYS[sched] || 7;
    const intervalMs = days * 86400000;
    const lastTs = state.backup.lastBackupTimestamp || 0;
    return Date.now() - lastTs >= intervalMs;
  }

  function b64enc(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    }
    return btoa(bin);
  }

  function b64dec(code) {
    const raw = String(code || '').trim().replace(/^BUNKSMART1:/i, '').replace(/\s+/g, '');
    const bin = atob(raw);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  function generateSyncCode() {
    const payload = {
      ...state,
      profile: { ...state.profile, photo: '' }
    };
    return 'BUNKSMART1:' + b64enc(JSON.stringify(payload));
  }

  function downloadBackupNow() {
    const exportData = {
      app: 'BunkSmart',
      version: 1,
      exportedAt: new Date().toISOString(),
      ...state,
      subjects: state.subjects.map((s) => {
        const c = getSubjectCounts(s);
        return { ...s, attended: c.attended, held: c.held, cancelled: c.cancelled };
      })
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BunkSmart_Backup_${getTodayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);

    state.backup.lastBackupTimestamp = Date.now();
    state.backup.nagActive = false;
    saveState();
    closeModal('backupPromptModal');
    renderBackupStatus();
    showToast('Backup downloaded: BunkSmart_Backup_' + getTodayISO() + '.json');
  }

  /* ------------------------- UI Feedback & Modals ------------------------- */

  function showToast(msg, duration) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), duration || 2800);
  }

  function showSyncStatus(msg, isErr) {
    const el = document.getElementById('syncStatusMsg');
    if (!el) return;
    el.textContent = msg;
    el.className = `status-feedback ${isErr ? 'err' : 'ok'}`;
    el.classList.remove('hidden');
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('hidden');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  }

  function setView(viewName) {
    if (!VIEW_TITLES[viewName]) return;
    currentView = viewName;
    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === 'view-' + viewName);
    });
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === viewName);
    });
    document.getElementById('headerViewTitle').textContent = VIEW_TITLES[viewName];
    if (viewName === 'settings') {
      document.getElementById('syncCodeBox').value = generateSyncCode();
      document.getElementById('syncStatusMsg').classList.add('hidden');
      syncSettingsInputs();
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ------------------------- Actions ------------------------- */

  function logSubjectAction(subjectId, actionType, slotId) {
    const subj = state.subjects.find((s) => s.id === subjectId);
    if (!subj) return;

    const dateStr = selectedLogDate || getTodayISO();
    const lock = getDateLockInfo(dateStr);
    if (lock.locked) {
      showToast(`Locked (${lock.label}): ${lock.detail}`, 3400);
      return;
    }

    const logType = { attend: 'attended', miss: 'missed', cancel: 'cancelled' }[actionType];
    if (!logType) return;

    if (slotId) {
      const logDow = getWeekDayKey(dateStr);
      const slot = (state.timetable[logDow] || []).find((sl) => sl.id === slotId);
      if (!slot) return;
      if (state.logs.some((l) => l.slotId === slotId && l.date === dateStr)) {
        showToast('This slot is already marked for ' + dateStr);
        return;
      }
    }

    const entry = {
      id: uid('l'),
      subjectId: subj.id,
      subjectName: subj.name,
      type: logType,
      date: dateStr
    };
    if (slotId) entry.slotId = slotId;

    state.logs.unshift(entry);
    state.logs.sort((a, b) => b.date.localeCompare(a.date));
    saveState();
    render();
  }

  function undoLog(logId) {
    const idx = state.logs.findIndex((l) => l.id === logId);
    if (idx === -1) return;
    state.logs.splice(idx, 1);
    saveState();
    render();
  }

  function findOverlappingLogs(startDate, endDate) {
    return state.logs.filter((l) => l.date >= startDate && l.date <= endDate);
  }

  function requestHolidayCommit(mode, payload) {
    const overlaps = findOverlappingLogs(payload.startDate, payload.endDate);
    if (overlaps.length === 0) {
      applyHolidayCommit(mode, payload);
      return;
    }

    pendingHolidayCommit = { mode, payload };
    const rangeLabel = payload.startDate === payload.endDate
      ? payload.startDate
      : `${payload.startDate} → ${payload.endDate}`;
    document.getElementById('overlapRangeLabel').textContent = rangeLabel;

    const list = document.getElementById('overlapDatesList');
    list.innerHTML = '';
    overlaps.forEach((l) => {
      const row = document.createElement('div');
      row.className = 'overlap-item';
      row.innerHTML = `
        <span class="mono-num"><strong>${escapeHtml(l.date)}</strong> · ${escapeHtml(l.subjectName)}</span>
        <span class="type-pill ${escapeHtml(l.type)}">${escapeHtml(l.type)}</span>
      `;
      list.appendChild(row);
    });
    openModal('holidayOverlapModal');
  }

  function applyHolidayCommit(mode, payload) {
    if (mode === 'add') {
      state.holidays.push({
        id: uid('h'),
        name: payload.name,
        startDate: payload.startDate,
        endDate: payload.endDate
      });
    } else if (mode === 'edit') {
      const hol = state.holidays.find((h) => h.id === payload.id);
      if (hol) {
        hol.name = payload.name;
        hol.startDate = payload.startDate;
        hol.endDate = payload.endDate;
      }
      closeModal('editHolidayModal');
    }
    state.holidays.sort((a, b) => a.startDate.localeCompare(b.startDate));
    saveState();
    render();
  }

  function openImportPreview(incomingState) {
    pendingImportState = incomingState;
    document.getElementById('importCurrentSummary').textContent =
      `${state.subjects.length} subjects, ${state.logs.length} logs`;
    document.getElementById('previewSubjectsCount').textContent = String(incomingState.subjects.length);
    document.getElementById('previewLogsCount').textContent = String(incomingState.logs.length);
    document.getElementById('previewHolidaysCount').textContent = String(incomingState.holidays.length);

    if (incomingState.logs.length > 0) {
      const dates = incomingState.logs.map((l) => l.date).sort();
      const first = dates[0];
      const last = dates[dates.length - 1];
      document.getElementById('previewDateRange').textContent = first === last ? first : `${first} → ${last}`;
    } else {
      document.getElementById('previewDateRange').textContent = 'No logs';
    }
    openModal('importPreviewModal');
  }

  /* ------------------------- Rendering ------------------------- */

  function renderAvatar(el, photo, name) {
    if (!el) return;
    if (photo) {
      el.textContent = '';
      const img = document.createElement('img');
      img.src = photo;
      img.alt = 'Profile avatar';
      el.appendChild(img);
    } else {
      el.textContent = getInitials(name);
    }
  }

  function renderBackupStatus() {
    const overdue = isBackupOverdue();
    const nagActive = state.backup.schedule !== 'off' && (state.backup.nagActive || false);

    // Nag banner is shown whenever nagActive is true (after user closed prompt without downloading)
    const banner = document.getElementById('backupNagBanner');
    if (banner) {
      banner.classList.toggle('hidden', !nagActive);
    }

    const sidebarChip = document.getElementById('sidebarBackupStatus');
    if (sidebarChip) {
      if (state.backup.schedule === 'off') {
        sidebarChip.className = 'sidebar-backup-chip';
        sidebarChip.innerHTML = '<span>Backups</span><strong>Off</strong>';
      } else if (nagActive || overdue) {
        sidebarChip.className = 'sidebar-backup-chip overdue';
        sidebarChip.innerHTML = '<span>Backup Overdue</span><strong>Action Needed</strong>';
      } else {
        sidebarChip.className = 'sidebar-backup-chip';
        sidebarChip.innerHTML = `<span>Backup (${escapeHtml(state.backup.schedule)})</span><strong>OK</strong>`;
      }
    }

    const statusPill = document.getElementById('backupStatusPill');
    if (statusPill) {
      if (state.backup.schedule === 'off') {
        statusPill.className = 'status-pill neutral';
        statusPill.textContent = 'Reminders Off';
      } else if (nagActive || overdue) {
        statusPill.className = 'status-pill danger';
        statusPill.textContent = 'Backup Overdue';
      } else {
        statusPill.className = 'status-pill safe';
        statusPill.textContent = 'Up to Date';
      }
    }

    const lastDisp = document.getElementById('lastBackupDisplay');
    if (lastDisp) {
      lastDisp.textContent = formatTimestamp(state.backup.lastBackupTimestamp);
    }
  }

  function syncSettingsInputs() {
    const oStr = formatTargetNum(state.overallTarget);
    const sStr = formatTargetNum(state.subjectTarget);
    document.getElementById('overallTargetInput').value = oStr;
    document.getElementById('overallTargetRange').value = state.overallTarget;
    document.getElementById('overallTargetDisplay').textContent = oStr + '%';

    document.getElementById('subjectTargetInput').value = sStr;
    document.getElementById('subjectTargetRange').value = state.subjectTarget;
    document.getElementById('subjectTargetDisplay').textContent = sStr + '%';

    document.getElementById('backupScheduleSelect').value = state.backup.schedule;

    document.getElementById('settingsNameInput').value = state.profile.name;
    document.getElementById('settingsCollegeInput').value = state.profile.college;
    document.getElementById('settingsCourseInput').value = state.profile.course;
    document.getElementById('settingsSemesterInput').value = state.profile.semester;
    pendingPhotoData = state.profile.photo || '';
    renderAvatar(document.getElementById('settingsAvatarPreview'), pendingPhotoData, state.profile.name);
  }

  function renderProfileUI() {
    const p = state.profile;
    const displayName = p.name || 'Student Profile';
    const subParts = [p.course, p.semester, p.college].filter(Boolean);
    const subText = subParts.length ? subParts.join(' · ') : 'Optional · Tap to personalize';

    document.getElementById('sidebarProfileName').textContent = displayName;
    document.getElementById('sidebarProfileSub').textContent = subText;
    document.getElementById('headerSubtitle').textContent = subParts.length
      ? subParts.join(' · ')
      : 'Track attendance & bunk margins offline';

    renderAvatar(document.getElementById('sidebarAvatar'), p.photo, p.name);
    renderAvatar(document.getElementById('mobileHeaderAvatar'), p.photo, p.name);

    const oStr = formatTargetNum(state.overallTarget);
    const sStr = formatTargetNum(state.subjectTarget);
    document.getElementById('headerOverallTargetVal').textContent = oStr + '%';
    document.getElementById('headerSubjectTargetVal').textContent = sStr + '%';
  }

  function renderSelectedDateCard(lockInfo) {
    const dow = getWeekDayKey(selectedLogDate);
    const occ = getMonthOccurrence(selectedLogDate);
    document.getElementById('selectedDateHeading').textContent =
      `${formatReadableDate(selectedLogDate)} · ${ordinal(occ)} ${DAY_FULL_NAMES[dow]}`;

    const badge = document.getElementById('selectedDateBadge');
    const lockPill = document.getElementById('headerDateLockPill');
    const lockBanner = document.getElementById('dateLockBanner');

    if (lockInfo.locked) {
      badge.className = 'status-pill lock';
      badge.textContent = lockInfo.label;
      lockPill.classList.remove('hidden');
      lockPill.textContent = lockInfo.label;
      lockBanner.classList.remove('hidden');
      document.getElementById('dateLockTitle').textContent = `Attendance Locked — ${lockInfo.label}`;
      document.getElementById('dateLockReason').textContent = lockInfo.detail;
    } else {
      badge.className = 'status-pill safe';
      badge.textContent = 'Working Day';
      lockPill.classList.add('hidden');
      lockBanner.classList.add('hidden');
    }

    // Today's / Selected Date's scheduled timetable slots quick view
    const slotsWrap = document.getElementById('dashboardTodaySlots');
    const daySlots = (state.timetable[dow] || []).slice().sort((a, b) => a.start.localeCompare(b.start));
    slotsWrap.innerHTML = '';

    if (daySlots.length === 0) {
      slotsWrap.innerHTML = `<div class="empty-inline">No classes scheduled for ${DAY_FULL_NAMES[dow]}.</div>`;
      return;
    }

    daySlots.forEach((slot) => {
      const subj = state.subjects.find((s) => s.id === slot.subjectId);
      if (!subj) return;
      const done = state.logs.find((l) => l.slotId === slot.id && l.date === selectedLogDate);
      const disabledAttr = (lockInfo.locked || done) ? 'disabled' : '';
      const lockTitle = lockInfo.locked ? ` title="${escapeHtml(lockInfo.detail)}"` : '';

      const row = document.createElement('div');
      row.className = 'list-row';
      row.innerHTML = `
        <div class="list-row-main">
          <span class="list-title">${escapeHtml(subj.name)}</span>
          <span class="list-meta mono-num">${escapeHtml(slot.start)} – ${escapeHtml(slot.end)}${done ? ` · Marked ${escapeHtml(done.type)}` : ''}</span>
        </div>
        <div class="list-row-actions">
          ${done ? `
            <span class="type-pill ${escapeHtml(done.type)}">${escapeHtml(done.type)}</span>
            ${lockInfo.locked ? '' : `<button type="button" class="link-btn" data-undo-id="${done.id}">Undo</button>`}
          ` : `
            <button type="button" class="action-btn attend btn-sm" data-dash-tt="attend" data-subject-id="${subj.id}" data-slot-id="${slot.id}" ${disabledAttr}${lockTitle}>+1</button>
            <button type="button" class="action-btn miss btn-sm" data-dash-tt="miss" data-subject-id="${subj.id}" data-slot-id="${slot.id}" ${disabledAttr}${lockTitle}>Miss</button>
            <button type="button" class="action-btn cancel btn-sm" data-dash-tt="cancel" data-subject-id="${subj.id}" data-slot-id="${slot.id}" ${disabledAttr}${lockTitle}>Can</button>
          `}
        </div>
      `;
      slotsWrap.appendChild(row);
    });
  }

  function renderDashboard(lockInfo) {
    let totalAttended = 0;
    let totalHeld = 0;
    let totalCancelled = 0;
    const belowSubjects = [];
    const invalidSubjects = [];
    let totalSafeSubjectSkips = 0;

    const computed = state.subjects.map((s) => {
      const c = getSubjectCounts(s);
      const invalid = c.attended > c.held;
      totalCancelled += c.cancelled;
      if (invalid) {
        invalidSubjects.push(s.name);
      } else {
        totalAttended += c.attended;
        totalHeld += c.held;
        if (c.held > 0 && !meets(c.attended, c.held, state.subjectTarget)) {
          belowSubjects.push(s.name);
        } else if (c.held > 0) {
          const sk = skipCount(c.attended, c.held, state.subjectTarget);
          if (Number.isFinite(sk)) totalSafeSubjectSkips += sk;
        }
      }
      return { subj: s, counts: c, invalid };
    });

    // Overall Hero Card
    const overallPctEl = document.getElementById('overallPctText');
    const overallFracEl = document.getElementById('overallFractionText');
    const overallCanEl = document.getElementById('overallCancelledText');
    const overallBadge = document.getElementById('overallBadge');
    const overallBar = document.getElementById('overallProgressBar');
    const overallMarker = document.getElementById('overallTargetMarker');
    const overallAdvice = document.getElementById('overallAdviceText');

    overallFracEl.textContent = `${totalAttended} / ${totalHeld} held`;
    overallCanEl.textContent = `${totalCancelled} cancelled`;
    overallMarker.style.left = `${Math.min(100, Math.max(0, state.overallTarget))}%`;

    const oStr = formatTargetNum(state.overallTarget);
    const sStr = formatTargetNum(state.subjectTarget);

    if (totalHeld === 0) {
      overallPctEl.textContent = '0.0%';
      overallBar.style.width = '0%';
      overallBar.className = 'progress-fill neutral';
      overallBadge.className = 'status-pill neutral';
      overallBadge.textContent = 'No Classes';
      overallAdvice.textContent = state.subjects.length === 0
        ? 'Add your subjects to start tracking attendance and bunk margins.'
        : 'Mark a class below to compute your overall aggregate and bunk margins.';
    } else {
      const pctNum = (totalAttended / totalHeld) * 100;
      overallPctEl.textContent = fmtPct(totalAttended, totalHeld) + '%';
      overallBar.style.width = `${Math.min(100, pctNum).toFixed(1)}%`;

      const overallOk = meets(totalAttended, totalHeld, state.overallTarget);
      const overallSkip = skipCount(totalAttended, totalHeld, state.overallTarget);

      if (!overallOk) {
        overallBar.className = 'progress-fill danger';
        overallBadge.className = 'status-pill danger';
        overallBadge.textContent = 'Danger Zone';
        let msg = `Overall is below ${oStr}%. ${calcAdvice(totalAttended, totalHeld, state.overallTarget)}`;
        if (belowSubjects.length > 0) {
          msg += ` Also below ${sStr}% subject target: ${belowSubjects.join(', ')}.`;
        }
        overallAdvice.textContent = msg;
      } else if (belowSubjects.length > 0 || invalidSubjects.length > 0 || (state.overallTarget > 0 && overallSkip === 0)) {
        overallBar.className = 'progress-fill edge';
        overallBadge.className = 'status-pill edge';
        overallBadge.textContent = 'On the Edge';
        const notes = [];
        if (belowSubjects.length > 0) {
          notes.push(`${belowSubjects.join(', ')} ${belowSubjects.length === 1 ? 'is' : 'are'} below your ${sStr}% per-subject target`);
        }
        if (invalidSubjects.length > 0) {
          notes.push(`${invalidSubjects.join(', ')} ${invalidSubjects.length === 1 ? 'has' : 'have'} attended > held (click Edit to fix)`);
        }
        if (state.overallTarget >= 100) {
          notes.push('at 100% overall target — cannot miss any class');
        } else if (overallSkip === 0) {
          notes.push(`overall margin is 0 classes above ${oStr}%`);
        } else if (Number.isFinite(overallSkip)) {
          notes.push(`aggregate allows ${overallSkip} ${overallSkip === 1 ? 'bunk' : 'bunks'} above ${oStr}%`);
        }
        overallAdvice.textContent = `Overall ≥ ${oStr}%, but ` + notes.join('; ') + '.';
      } else {
        overallBar.className = 'progress-fill safe';
        overallBadge.className = 'status-pill safe';
        overallBadge.textContent = 'Safe Zone';
        if (state.overallTarget <= 0) {
          overallAdvice.textContent = `Overall target is 0% and every subject meets ${sStr}%.`;
        } else {
          const word = overallSkip === 1 ? 'class' : 'classes';
          overallAdvice.textContent =
            `Overall ≥ ${oStr}% and every subject ≥ ${sStr}%. Aggregate buffer: can bunk ${overallSkip} ${word} overall (${totalSafeSubjectSkips} combined across subject limits).`;
        }
      }
    }

    renderSelectedDateCard(lockInfo);

    // Subjects Grid
    document.getElementById('subjectCountText').textContent = String(state.subjects.length);
    const grid = document.getElementById('subjectsGrid');
    grid.innerHTML = '';

    if (computed.length === 0) {
      grid.innerHTML = `
        <div class="empty-card">
          No subjects added yet. Click <strong>+ Add Subject</strong> to start tracking your classes.
        </div>
      `;
    } else {
      computed.forEach(({ subj, counts, invalid }) => {
        const zone = getSubjectZone(counts.attended, counts.held, state.subjectTarget);
        const pctWidth = counts.held > 0 && !invalid ? Math.min(100, (counts.attended / counts.held) * 100).toFixed(1) : '0';
        const pctDisplay = invalid ? '—' : fmtPct(counts.attended, counts.held) + '%';
        const disabledAttr = lockInfo.locked ? 'disabled' : '';
        const lockTooltip = lockInfo.locked ? ` title="Locked (${escapeHtml(lockInfo.label)}): ${escapeHtml(lockInfo.detail)}"` : '';

        const card = document.createElement('article');
        card.className = 'subject-card';
        card.innerHTML = `
          <div class="subject-card-head">
            <div>
              <h3 class="subject-name">${escapeHtml(subj.name)}</h3>
              <p class="subject-counts mono-num">
                ${counts.attended} / ${counts.held} held · ${counts.cancelled} cancelled${counts.pausedCount ? ` · ${counts.pausedCount} paused` : ''}
              </p>
            </div>
            <div class="subject-head-right">
              <span class="status-pill ${zone.cls}">${zone.text}</span>
              <button type="button" class="btn btn-ghost btn-sm" data-subject-edit="${subj.id}">Edit</button>
            </div>
          </div>

          <div class="subject-metric-row">
            <span class="subject-pct mono-num">${pctDisplay}</span>
            <div class="progress-track">
              <div class="progress-fill ${zone.cls}" style="width: ${pctWidth}%"></div>
              <div class="progress-marker" style="left: ${Math.min(100, Math.max(0, state.subjectTarget))}%" title="Subject Target: ${sStr}%"></div>
            </div>
          </div>

          <p class="advice-text">${escapeHtml(calcAdvice(counts.attended, counts.held, state.subjectTarget))}</p>

          ${lockInfo.locked ? `<div class="lock-hint-inline">🔒 ${escapeHtml(lockInfo.label)} — logging disabled for ${escapeHtml(selectedLogDate)}</div>` : ''}

          <div class="subject-actions">
            <button type="button" class="action-btn attend" data-subject-action="attend" data-subject-id="${subj.id}" ${disabledAttr}${lockTooltip}>+1 Attended</button>
            <button type="button" class="action-btn miss" data-subject-action="miss" data-subject-id="${subj.id}" ${disabledAttr}${lockTooltip}>+1 Missed</button>
            <button type="button" class="action-btn cancel" data-subject-action="cancel" data-subject-id="${subj.id}" ${disabledAttr}${lockTooltip}>+1 Cancelled</button>
          </div>
        `;
        grid.appendChild(card);
      });
    }

    // Activity Log
    const logList = document.getElementById('activityLogList');
    logList.innerHTML = '';
    if (state.logs.length === 0) {
      logList.innerHTML = '<div class="empty-inline">No classes logged yet.</div>';
    } else {
      state.logs.slice(0, 40).forEach((entry) => {
        const paused = isLogPaused(entry);
        const row = document.createElement('div');
        row.className = `list-row${paused ? ' paused' : ''}`;
        row.innerHTML = `
          <div class="list-row-inline">
            <span class="list-meta mono-num">${escapeHtml(entry.date)}</span>
            <span class="list-title">${escapeHtml(entry.subjectName)}</span>
          </div>
          <div class="list-row-actions">
            ${paused ? '<span class="type-pill paused-tag" title="Excluded while holiday is active">Paused (Holiday)</span>' : ''}
            <span class="type-pill ${escapeHtml(entry.type)}">${escapeHtml(entry.type)}</span>
            <button type="button" class="link-btn danger" data-undo-id="${entry.id}">${paused ? 'Remove' : 'Undo'}</button>
          </div>
        `;
        logList.appendChild(row);
      });
    }

    // Dashboard Upcoming Exams
    const dashExams = document.getElementById('dashboardExamsList');
    dashExams.innerHTML = '';
    const today = getTodayISO();
    const upcoming = state.exams
      .filter((ex) => ex.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 5);

    if (upcoming.length === 0) {
      dashExams.innerHTML = '<div class="empty-inline">No upcoming exams scheduled.</div>';
    } else {
      upcoming.forEach((ex) => {
        const diff = daysUntilISO(ex.date);
        const diffLabel = diff === 0 ? 'Today' : (diff === 1 ? 'Tomorrow' : `In ${diff}d`);
        const row = document.createElement('div');
        row.className = 'list-row';
        row.innerHTML = `
          <div class="list-row-main">
            <span class="list-title">${escapeHtml(ex.subject)}</span>
            <span class="list-meta mono-num">${escapeHtml(ex.date)}${ex.start ? ` · ${escapeHtml(ex.start)}–${escapeHtml(ex.end)}` : ''}</span>
          </div>
          <span class="status-pill ${diff <= 2 ? 'edge' : 'neutral'} mono-num">${diffLabel}</span>
        `;
        dashExams.appendChild(row);
      });
    }
  }

  function renderTimetable(lockInfo) {
    // Weekly Schedule Rules
    const rulesGrid = document.getElementById('weekRulesGrid');
    rulesGrid.innerHTML = '';
    WEEK_ORDER.forEach((day) => {
      const mode = state.weekSchedule[day] || 'working';
      const row = document.createElement('div');
      row.className = 'week-rule-row';
      row.innerHTML = `
        <span class="week-day-name">${DAY_FULL_NAMES[day]}</span>
        <select class="input-control" data-week-rule="${day}" aria-label="${DAY_FULL_NAMES[day]} schedule mode">
          <option value="working" ${mode === 'working' ? 'selected' : ''}>Working Day</option>
          <option value="off" ${mode === 'off' ? 'selected' : ''}>Every Week Off</option>
          <option value="1_3" ${mode === '1_3' ? 'selected' : ''}>1st &amp; 3rd Off</option>
          <option value="2_4" ${mode === '2_4' ? 'selected' : ''}>2nd &amp; 4th Off</option>
        </select>
      `;
      rulesGrid.appendChild(row);
    });

    // Day Tabs
    const dayTabs = document.getElementById('dayTabs');
    dayTabs.innerHTML = '';
    WEEK_ORDER.forEach((day) => {
      const mode = state.weekSchedule[day] || 'working';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `day-tab${day === activeDay ? ' active' : ''}${mode !== 'working' ? ' has-off' : ''}`;
      btn.dataset.dayTab = day;
      btn.textContent = day;
      btn.title = `${DAY_FULL_NAMES[day]}: ${WEEK_MODE_LABELS[mode]}`;
      dayTabs.appendChild(btn);
    });

    const activeMode = state.weekSchedule[activeDay] || 'working';
    const modeBadge = document.getElementById('timetableDayModeBadge');
    modeBadge.textContent = WEEK_MODE_LABELS[activeMode];
    modeBadge.className = `status-pill ${activeMode === 'working' ? 'safe' : 'lock'}`;

    // Subject select
    const slotSelect = document.getElementById('slotSubjectSelect');
    const prev = slotSelect.value;
    if (state.subjects.length === 0) {
      slotSelect.innerHTML = '<option value="">Add a subject first</option>';
    } else {
      slotSelect.innerHTML = state.subjects
        .map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`)
        .join('');
      if (prev && state.subjects.some((s) => s.id === prev)) slotSelect.value = prev;
    }

    // Slots list
    const slotsList = document.getElementById('timetableSlotsList');
    slotsList.innerHTML = '';
    const daySlots = (state.timetable[activeDay] || []).slice().sort((a, b) => a.start.localeCompare(b.start));

    if (daySlots.length === 0) {
      slotsList.innerHTML = `<div class="empty-inline">No classes scheduled for ${DAY_FULL_NAMES[activeDay]}.</div>`;
      return;
    }

    const logDow = getWeekDayKey(selectedLogDate);

    daySlots.forEach((slot) => {
      const subj = state.subjects.find((s) => s.id === slot.subjectId);
      const subjName = subj ? subj.name : 'Removed Subject';
      const done = state.logs.find((l) => l.slotId === slot.id && l.date === selectedLogDate);
      const isRightDay = logDow === activeDay;
      const canMark = Boolean(subj) && isRightDay && !lockInfo.locked && !done;

      let hint = '';
      if (done) {
        hint = `Marked ${done.type} on ${done.date}.`;
      } else if (lockInfo.locked) {
        hint = `Locked (${lockInfo.label}): ${lockInfo.detail}`;
      } else if (!isRightDay) {
        hint = `Log Date (${selectedLogDate}) is a ${DAY_FULL_NAMES[logDow]} — switch Log Date to a ${DAY_FULL_NAMES[activeDay]} to mark this slot.`;
      }

      const disabledAttr = canMark ? '' : 'disabled';
      const tooltipAttr = hint ? ` title="${escapeHtml(hint)}"` : '';

      const card = document.createElement('div');
      card.className = 'slot-card';
      card.innerHTML = `
        <div class="slot-card-top">
          <div class="list-row-main">
            <span class="list-title">${escapeHtml(subjName)}</span>
            <span class="list-meta mono-num">${escapeHtml(slot.start)} – ${escapeHtml(slot.end)}</span>
          </div>
          <button type="button" class="link-btn danger" data-del-slot="${slot.id}">Delete</button>
        </div>
        ${hint ? `<div class="lock-hint-inline">${escapeHtml(hint)}${done && !lockInfo.locked ? ` <button type="button" class="link-btn" data-undo-id="${done.id}">Undo</button>` : ''}</div>` : ''}
        ${subj ? `
          <div class="subject-actions">
            <button type="button" class="action-btn attend" data-tt-action="attend" data-subject-id="${subj.id}" data-slot-id="${slot.id}" ${disabledAttr}${tooltipAttr}>+1 Attended</button>
            <button type="button" class="action-btn miss" data-tt-action="miss" data-subject-id="${subj.id}" data-slot-id="${slot.id}" ${disabledAttr}${tooltipAttr}>+1 Missed</button>
            <button type="button" class="action-btn cancel" data-tt-action="cancel" data-subject-id="${subj.id}" data-slot-id="${slot.id}" ${disabledAttr}${tooltipAttr}>+1 Cancelled</button>
          </div>
        ` : ''}
      `;
      slotsList.appendChild(card);
    });
  }

  function renderHolidays() {
    document.getElementById('holidayCountPill').textContent = String(state.holidays.length);
    const list = document.getElementById('holidaysList');
    list.innerHTML = '';

    if (state.holidays.length === 0) {
      list.innerHTML = '<div class="empty-inline">No holidays or breaks added yet.</div>';
      return;
    }

    state.holidays.forEach((h) => {
      const days = countDaysInclusive(h.startDate, h.endDate);
      const range = h.startDate === h.endDate ? h.startDate : `${h.startDate} → ${h.endDate}`;
      const pausedLogs = state.logs.filter((l) => l.date >= h.startDate && l.date <= h.endDate).length;

      const row = document.createElement('div');
      row.className = 'list-row';
      row.innerHTML = `
        <div class="list-row-main">
          <span class="list-title">${escapeHtml(h.name)}</span>
          <span class="list-meta mono-num">
            ${escapeHtml(range)} · ${days} ${days === 1 ? 'day' : 'days'}${pausedLogs ? ` · ${pausedLogs} paused ${pausedLogs === 1 ? 'log' : 'logs'}` : ''}
          </span>
        </div>
        <div class="list-row-actions">
          <button type="button" class="btn btn-ghost btn-sm" data-holiday-edit="${h.id}">Edit</button>
          <button type="button" class="link-btn danger" data-holiday-del="${h.id}">Delete</button>
        </div>
      `;
      list.appendChild(row);
    });
  }

  function renderExams() {
    document.getElementById('examCountPill').textContent = String(state.exams.length);
    const list = document.getElementById('examsList');
    list.innerHTML = '';

    const sorted = state.exams.slice().sort((a, b) => a.date.localeCompare(b.date));
    if (sorted.length === 0) {
      list.innerHTML = '<div class="empty-inline">No exams scheduled yet.</div>';
      return;
    }

    sorted.forEach((ex) => {
      const diff = daysUntilISO(ex.date);
      let badgeCls = 'neutral';
      let badgeText = diff === 0 ? 'Today' : (diff === 1 ? 'Tomorrow' : (diff > 1 ? `In ${diff}d` : 'Past'));
      if (diff >= 0 && diff <= 2) badgeCls = 'edge';

      const row = document.createElement('div');
      row.className = 'list-row';
      row.innerHTML = `
        <div class="list-row-main">
          <span class="list-title">${escapeHtml(ex.subject)}</span>
          <span class="list-meta mono-num">${escapeHtml(ex.date)}${ex.start ? ` · ${escapeHtml(ex.start)} – ${escapeHtml(ex.end)}` : ''}</span>
        </div>
        <div class="list-row-actions">
          <span class="status-pill ${badgeCls} mono-num">${badgeText}</span>
          <button type="button" class="link-btn danger" data-exam-del="${ex.id}">Delete</button>
        </div>
      `;
      list.appendChild(row);
    });
  }

  function renderSettingsSubjects() {
    const list = document.getElementById('settingsSubjectsList');
    list.innerHTML = '';
    if (state.subjects.length === 0) {
      list.innerHTML = '<div class="empty-inline">No subjects added yet.</div>';
      return;
    }
    state.subjects.forEach((s) => {
      const c = getSubjectCounts(s);
      const row = document.createElement('div');
      row.className = 'list-row';
      row.innerHTML = `
        <div class="list-row-main">
          <span class="list-title">${escapeHtml(s.name)}</span>
          <span class="list-meta mono-num">${c.attended} / ${c.held} held · ${c.cancelled} cancelled</span>
        </div>
        <button type="button" class="link-btn danger" data-settings-del-subj="${s.id}">Remove</button>
      `;
      list.appendChild(row);
    });
  }

  function render() {
    const lockInfo = getDateLockInfo(selectedLogDate);
    renderProfileUI();
    renderBackupStatus();
    renderDashboard(lockInfo);
    renderTimetable(lockInfo);
    renderHolidays();
    renderExams();
    renderSettingsSubjects();
  }

  /* ------------------------- Startup & Event Wiring ------------------------- */

  function handlePhotoUpload(file, previewEl) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = 180;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        pendingPhotoData = canvas.toDataURL('image/jpeg', 0.8);
        renderAvatar(previewEl, pendingPhotoData, state.profile.name);
      };
      img.onerror = () => showToast('Could not load that image.');
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  function initBackupCheck() {
    if (state.backup.schedule === 'off') {
      state.backup.nagActive = false;
      saveState();
      renderBackupStatus();
      return;
    }

    const overdue = isBackupOverdue();
    if (state.backup.nagActive || overdue) {
      document.getElementById('promptSubjectCount').textContent = String(state.subjects.length);
      document.getElementById('promptLogCount').textContent = String(state.logs.length);
      document.getElementById('promptLastBackup').textContent = formatTimestamp(state.backup.lastBackupTimestamp);
      openModal('backupPromptModal');
    }
    renderBackupStatus();
  }

  function dismissBackupPrompt() {
    closeModal('backupPromptModal');
    if (state.backup.schedule !== 'off') {
      state.backup.nagActive = true;
      saveState();
      renderBackupStatus();
    }
  }

  function wireEvents() {
    // Navigation (Sidebar + Mobile Bottom Nav + In-view links)
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => setView(btn.dataset.nav));
    });
    document.querySelectorAll('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => setView(btn.dataset.goto));
    });
    document.getElementById('headerTargetsPill').addEventListener('click', () => setView('settings'));

    // 1-Tap Theme Toggle in Header
    document.getElementById('themeToggleBtn').addEventListener('click', () => {
      const currentResolved = document.documentElement.getAttribute('data-theme');
      const next = currentResolved === 'dark' ? 'light' : 'dark';
      applyTheme(next, true);
    });

    // Settings 3-way Theme Selector
    document.getElementById('themeModeSelector').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-theme-choice]');
      if (!btn) return;
      applyTheme(btn.dataset.themeChoice, true);
    });

    // Global Log Date Picker
    const logDateInput = document.getElementById('logDateInput');
    const today = getTodayISO();
    logDateInput.value = today;
    logDateInput.max = today;
    logDateInput.addEventListener('change', () => {
      if (!logDateInput.value) {
        selectedLogDate = getTodayISO();
        logDateInput.value = selectedLogDate;
        logDateTouched = false;
      } else {
        selectedLogDate = logDateInput.value;
        logDateTouched = true;
      }
      render();
    });

    // Default date inputs
    document.getElementById('newHolidayStart').value = today;
    document.getElementById('newHolidayEnd').value = today;
    document.getElementById('examDateInput').value = today;

    // Dashboard Subject Actions & Edit
    document.getElementById('subjectsGrid').addEventListener('click', (e) => {
      const actBtn = e.target.closest('button[data-subject-action]');
      if (actBtn) {
        logSubjectAction(actBtn.dataset.subjectId, actBtn.dataset.subjectAction);
        return;
      }
      const editBtn = e.target.closest('button[data-subject-edit]');
      if (editBtn) {
        const subj = state.subjects.find((s) => s.id === editBtn.dataset.subjectEdit);
        if (!subj) return;
        const c = getSubjectCounts(subj);
        document.getElementById('editSubjectId').value = subj.id;
        document.getElementById('editSubjectName').value = subj.name;
        document.getElementById('editSubjectAttended').value = c.attended;
        document.getElementById('editSubjectHeld').value = c.held;
        document.getElementById('editSubjectCancelled').value = c.cancelled;
        openModal('editSubjectModal');
      }
    });

    // Dashboard Today Slots Quick Mark & Undo
    document.getElementById('dashboardTodaySlots').addEventListener('click', (e) => {
      const ttBtn = e.target.closest('button[data-dash-tt]');
      if (ttBtn) {
        logSubjectAction(ttBtn.dataset.subjectId, ttBtn.dataset.dashTt, ttBtn.dataset.slotId);
        return;
      }
      const undoBtn = e.target.closest('button[data-undo-id]');
      if (undoBtn) undoLog(undoBtn.dataset.undoId);
    });

    // Add Subject Modal
    document.getElementById('openAddSubjectBtn').addEventListener('click', () => {
      document.getElementById('newSubjectName').value = '';
      document.getElementById('newSubjectAttended').value = '';
      document.getElementById('newSubjectHeld').value = '';
      openModal('addSubjectModal');
      setTimeout(() => document.getElementById('newSubjectName').focus(), 40);
    });

    document.getElementById('addSubjectForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('newSubjectName').value.trim();
      if (!name) return;
      if (state.subjects.some((x) => x.name.toLowerCase() === name.toLowerCase())) {
        showToast('A subject with that name already exists.');
        return;
      }
      const attended = nonNegInt(document.getElementById('newSubjectAttended').value);
      const held = nonNegInt(document.getElementById('newSubjectHeld').value);
      if (attended > held) {
        showToast('Initial Attended cannot exceed Initial Held.');
        return;
      }
      state.subjects.push({
        id: uid('s'),
        name: txt(name, 'Subject', 80),
        baseAttended: attended,
        baseHeld: held,
        baseCancelled: 0
      });
      closeModal('addSubjectModal');
      saveState();
      render();
      showToast(`Added "${name}"`);
    });

    // Edit Subject Modal
    document.getElementById('editSubjectForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const subj = state.subjects.find((s) => s.id === document.getElementById('editSubjectId').value);
      if (!subj) return;

      const newName = document.getElementById('editSubjectName').value.trim() || subj.name;
      if (state.subjects.some((x) => x.id !== subj.id && x.name.toLowerCase() === newName.toLowerCase())) {
        showToast('Another subject already uses that name.');
        return;
      }
      const newA = nonNegInt(document.getElementById('editSubjectAttended').value);
      const newH = nonNegInt(document.getElementById('editSubjectHeld').value);
      const newC = nonNegInt(document.getElementById('editSubjectCancelled').value);
      if (newA > newH) {
        showToast('Attended cannot exceed Held.');
        return;
      }

      // Compute current active log contribution so base adjusts cleanly
      let activeA = 0, activeH = 0, activeC = 0;
      state.logs.forEach((l) => {
        if (l.subjectId !== subj.id || isLogPaused(l)) return;
        if (l.type === 'attended') { activeA += 1; activeH += 1; }
        else if (l.type === 'missed') { activeH += 1; }
        else if (l.type === 'cancelled') { activeC += 1; }
      });

      subj.name = txt(newName, subj.name, 80);
      subj.baseAttended = newA - activeA;
      subj.baseHeld = newH - activeH;
      subj.baseCancelled = newC - activeC;
      state.logs.forEach((l) => { if (l.subjectId === subj.id) l.subjectName = subj.name; });

      closeModal('editSubjectModal');
      saveState();
      render();
      showToast('Subject updated');
    });

    document.getElementById('deleteSubjectFromEditBtn').addEventListener('click', () => {
      const id = document.getElementById('editSubjectId').value;
      const subj = state.subjects.find((s) => s.id === id);
      if (!subj || !confirm(`Delete "${subj.name}" along with its logs and timetable slots?`)) return;
      deleteSubjectById(id);
      closeModal('editSubjectModal');
    });

    function deleteSubjectById(id) {
      state.subjects = state.subjects.filter((s) => s.id !== id);
      state.logs = state.logs.filter((l) => l.subjectId !== id);
      WEEK_ORDER.forEach((d) => {
        state.timetable[d] = (state.timetable[d] || []).filter((sl) => sl.subjectId !== id);
      });
      saveState();
      render();
    }

    document.getElementById('settingsSubjectsList').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-settings-del-subj]');
      if (!btn) return;
      const id = btn.dataset.settingsDelSubj;
      const subj = state.subjects.find((s) => s.id === id);
      if (!subj || !confirm(`Remove "${subj.name}"? Its counts, logs, and timetable slots will be deleted.`)) return;
      deleteSubjectById(id);
      showToast(`Removed "${subj.name}"`);
    });

    // Activity Log Undo & Clear
    document.getElementById('activityLogList').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-undo-id]');
      if (btn) undoLog(btn.dataset.undoId);
    });

    document.getElementById('clearLogBtn').addEventListener('click', () => {
      if (!state.logs.length) return;
      if (!confirm('Clear the activity log history? Active attendance counts will be preserved.')) return;
      // Bake active log counts into base counts before clearing logs
      state.subjects.forEach((subj) => {
        const c = getSubjectCounts(subj);
        subj.baseAttended = c.attended;
        subj.baseHeld = c.held;
        subj.baseCancelled = c.cancelled;
      });
      state.logs = [];
      saveState();
      render();
      showToast('Activity log cleared (counts kept)');
    });

    // Timetable Week Rules & Day Tabs & Slots
    document.getElementById('weekRulesGrid').addEventListener('change', (e) => {
      const sel = e.target.closest('select[data-week-rule]');
      if (!sel) return;
      const day = sel.dataset.weekRule;
      if (WEEK_MODES.includes(sel.value)) {
        state.weekSchedule[day] = sel.value;
        saveState();
        render();
      }
    });

    document.getElementById('dayTabs').addEventListener('click', (e) => {
      const tab = e.target.closest('button[data-day-tab]');
      if (!tab) return;
      activeDay = tab.dataset.dayTab;
      render();
    });

    document.getElementById('addSlotForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const subjectId = document.getElementById('slotSubjectSelect').value;
      const start = document.getElementById('slotStartTime').value;
      const end = document.getElementById('slotEndTime').value;
      if (!subjectId) { showToast('Add a subject first.'); return; }
      if (!start || !end || end <= start) { showToast('End time must be after start time.'); return; }
      if (!Array.isArray(state.timetable[activeDay])) state.timetable[activeDay] = [];
      if (state.timetable[activeDay].some((sl) => start < sl.end && end > sl.start)) {
        showToast(`Overlaps an existing class on ${activeDay}.`);
        return;
      }
      state.timetable[activeDay].push({ id: uid('t'), subjectId, start, end });
      saveState();
      render();
      showToast(`Added slot on ${activeDay}`);
    });

    document.getElementById('timetableSlotsList').addEventListener('click', (e) => {
      const delBtn = e.target.closest('button[data-del-slot]');
      if (delBtn) {
        const slotId = delBtn.dataset.delSlot;
        state.timetable[activeDay] = (state.timetable[activeDay] || []).filter((sl) => sl.id !== slotId);
        saveState();
        render();
        return;
      }
      const undoBtn = e.target.closest('button[data-undo-id]');
      if (undoBtn) { undoLog(undoBtn.dataset.undoId); return; }
      const actBtn = e.target.closest('button[data-tt-action]');
      if (actBtn) {
        logSubjectAction(actBtn.dataset.subjectId, actBtn.dataset.ttAction, actBtn.dataset.slotId);
      }
    });

    // Holidays & Overlap Confirmation
    document.getElementById('addHolidayForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('newHolidayName').value.trim();
      const startDate = document.getElementById('newHolidayStart').value;
      const endDate = document.getElementById('newHolidayEnd').value || startDate;
      if (!name || !isoOk(startDate)) return;
      if (endDate < startDate) {
        showToast('End date cannot be before start date.');
        return;
      }
      document.getElementById('newHolidayName').value = '';
      requestHolidayCommit('add', { name: txt(name, 'Holiday', 80), startDate, endDate });
    });

    document.getElementById('holidaysList').addEventListener('click', (e) => {
      const delBtn = e.target.closest('button[data-holiday-del]');
      if (delBtn) {
        const id = delBtn.dataset.holidayDel;
        state.holidays = state.holidays.filter((h) => h.id !== id);
        saveState();
        render();
        showToast('Holiday deleted — dates & logs restored');
        return;
      }
      const editBtn = e.target.closest('button[data-holiday-edit]');
      if (editBtn) {
        const hol = state.holidays.find((h) => h.id === editBtn.dataset.holidayEdit);
        if (!hol) return;
        document.getElementById('editHolidayId').value = hol.id;
        document.getElementById('editHolidayName').value = hol.name;
        document.getElementById('editHolidayStart').value = hol.startDate;
        document.getElementById('editHolidayEnd').value = hol.endDate;
        openModal('editHolidayModal');
      }
    });

    document.getElementById('editHolidayForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('editHolidayId').value;
      const name = document.getElementById('editHolidayName').value.trim();
      const startDate = document.getElementById('editHolidayStart').value;
      const endDate = document.getElementById('editHolidayEnd').value || startDate;
      if (!id || !isoOk(startDate)) return;
      if (endDate < startDate) {
        showToast('End date cannot be before start date.');
        return;
      }
      requestHolidayCommit('edit', { id, name: txt(name, 'Holiday', 80), startDate, endDate });
    });

    document.getElementById('cancelOverlapBtn').addEventListener('click', () => {
      pendingHolidayCommit = null;
      closeModal('holidayOverlapModal');
    });

    document.getElementById('confirmOverlapBtn').addEventListener('click', () => {
      if (pendingHolidayCommit) {
        applyHolidayCommit(pendingHolidayCommit.mode, pendingHolidayCommit.payload);
        pendingHolidayCommit = null;
      }
      closeModal('holidayOverlapModal');
      showToast('Holiday saved — overlapping logs paused');
    });

    // Exams
    document.getElementById('addExamForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const subject = document.getElementById('examSubjectInput').value.trim();
      const date = document.getElementById('examDateInput').value;
      const start = document.getElementById('examStartInput').value;
      const end = document.getElementById('examEndInput').value;
      if (!subject || !isoOk(date)) return;
      if (start && end && end <= start) {
        showToast('Exam end time must be after start time.');
        return;
      }
      state.exams.push({ id: uid('e'), subject: txt(subject, 'Exam', 80), date, start, end });
      document.getElementById('examSubjectInput').value = '';
      saveState();
      render();
      showToast('Exam added');
    });

    document.getElementById('examsList').addEventListener('click', (e) => {
      const delBtn = e.target.closest('button[data-exam-del]');
      if (!delBtn) return;
      state.exams = state.exams.filter((ex) => ex.id !== delBtn.dataset.examDel);
      saveState();
      render();
    });

    // Split Targets (Overall & Per-Subject)
    function updateTarget(kind, rawVal, commitInput) {
      const val = clampTarget(rawVal, kind === 'overall' ? state.overallTarget : state.subjectTarget);
      if (kind === 'overall') state.overallTarget = val;
      else state.subjectTarget = val;

      const str = formatTargetNum(val);
      const disp = document.getElementById(kind === 'overall' ? 'overallTargetDisplay' : 'subjectTargetDisplay');
      const rng = document.getElementById(kind === 'overall' ? 'overallTargetRange' : 'subjectTargetRange');
      const num = document.getElementById(kind === 'overall' ? 'overallTargetInput' : 'subjectTargetInput');
      if (disp) disp.textContent = str + '%';
      if (rng) rng.value = val;
      if (commitInput && num) num.value = str;

      saveState();
      render();
    }

    document.getElementById('overallTargetRange').addEventListener('input', (e) => updateTarget('overall', e.target.value, true));
    document.getElementById('overallTargetInput').addEventListener('input', (e) => {
      if (e.target.value !== '') updateTarget('overall', e.target.value, false);
    });
    document.getElementById('overallTargetInput').addEventListener('change', (e) => updateTarget('overall', e.target.value, true));

    document.getElementById('subjectTargetRange').addEventListener('input', (e) => updateTarget('subject', e.target.value, true));
    document.getElementById('subjectTargetInput').addEventListener('input', (e) => {
      if (e.target.value !== '') updateTarget('subject', e.target.value, false);
    });
    document.getElementById('subjectTargetInput').addEventListener('change', (e) => updateTarget('subject', e.target.value, true));

    document.querySelectorAll('[data-target-presets]').forEach((group) => {
      group.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-val]');
        if (!btn) return;
        updateTarget(group.dataset.targetPresets, btn.dataset.val, true);
      });
    });

    // Profile (Quick Modal & Settings Inline Form)
    function openQuickProfileModal() {
      pendingPhotoData = state.profile.photo || '';
      document.getElementById('profileNameInput').value = state.profile.name;
      document.getElementById('profileCollegeInput').value = state.profile.college;
      document.getElementById('profileCourseInput').value = state.profile.course;
      document.getElementById('profileSemesterInput').value = state.profile.semester;
      renderAvatar(document.getElementById('profilePreviewWrap'), pendingPhotoData, state.profile.name);
      openModal('profileModal');
    }

    document.getElementById('sidebarProfileBtn').addEventListener('click', openQuickProfileModal);
    document.getElementById('mobileProfileBtn').addEventListener('click', openQuickProfileModal);

    document.getElementById('profilePhotoInput').addEventListener('change', (e) => {
      handlePhotoUpload(e.target.files && e.target.files[0], document.getElementById('profilePreviewWrap'));
      e.target.value = '';
    });
    document.getElementById('removePhotoBtn').addEventListener('click', () => {
      pendingPhotoData = '';
      renderAvatar(document.getElementById('profilePreviewWrap'), '', document.getElementById('profileNameInput').value);
    });

    document.getElementById('settingsPhotoInput').addEventListener('change', (e) => {
      handlePhotoUpload(e.target.files && e.target.files[0], document.getElementById('settingsAvatarPreview'));
      e.target.value = '';
    });
    document.getElementById('settingsRemovePhotoBtn').addEventListener('click', () => {
      pendingPhotoData = '';
      renderAvatar(document.getElementById('settingsAvatarPreview'), '', document.getElementById('settingsNameInput').value);
    });

    document.getElementById('profileForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.profile = {
        name: txt(document.getElementById('profileNameInput').value, '', 80),
        college: txt(document.getElementById('profileCollegeInput').value, '', 120),
        course: txt(document.getElementById('profileCourseInput').value, '', 120),
        semester: txt(document.getElementById('profileSemesterInput').value, '', 60),
        photo: pendingPhotoData !== null ? pendingPhotoData : state.profile.photo
      };
      closeModal('profileModal');
      saveState();
      render();
      showToast('Profile saved');
    });

    document.getElementById('settingsProfileForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.profile = {
        name: txt(document.getElementById('settingsNameInput').value, '', 80),
        college: txt(document.getElementById('settingsCollegeInput').value, '', 120),
        course: txt(document.getElementById('settingsCourseInput').value, '', 120),
        semester: txt(document.getElementById('settingsSemesterInput').value, '', 60),
        photo: pendingPhotoData !== null ? pendingPhotoData : state.profile.photo
      };
      saveState();
      render();
      showToast('Profile saved');
    });

    // Scheduled Backup Reminders & Nag Controls
    document.getElementById('backupScheduleSelect').addEventListener('change', (e) => {
      const val = e.target.value;
      if (!['weekly', 'biweekly', 'monthly', 'off'].includes(val)) return;
      state.backup.schedule = val;
      if (val === 'off' || !isBackupOverdue()) {
        state.backup.nagActive = false;
      }
      saveState();
      renderBackupStatus();
      showToast('Backup schedule updated');
    });

    document.getElementById('settingsDownloadBackupBtn').addEventListener('click', downloadBackupNow);
    document.getElementById('promptDownloadBackupBtn').addEventListener('click', downloadBackupNow);
    document.getElementById('nagDownloadBtn').addEventListener('click', downloadBackupNow);
    document.getElementById('nagSettingsBtn').addEventListener('click', () => setView('settings'));

    document.getElementById('dismissBackupPromptBtn').addEventListener('click', dismissBackupPrompt);
    document.getElementById('dismissBackupPromptX').addEventListener('click', dismissBackupPrompt);

    // Export / Import / Sync Code
    document.getElementById('exportFileBtn').addEventListener('click', () => {
      downloadBackupNow();
      showSyncStatus('Backup file downloaded!', false);
    });

    document.getElementById('importFileInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const inc = sanitizeState(JSON.parse(String(reader.result)), true);
          if (!inc) throw new Error('Invalid');
          openImportPreview(inc);
        } catch (err) {
          showSyncStatus('Could not parse that backup JSON file.', true);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.getElementById('generateSyncCodeBtn').addEventListener('click', () => {
      document.getElementById('syncCodeBox').value = generateSyncCode();
      showSyncStatus('Sync code refreshed.', false);
    });

    document.getElementById('copySyncCodeBtn').addEventListener('click', async () => {
      const box = document.getElementById('syncCodeBox');
      box.value = generateSyncCode();
      box.focus();
      box.select();
      box.setSelectionRange(0, box.value.length);
      let ok = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(box.value);
          ok = true;
        }
      } catch (err) {}
      if (!ok) {
        try { ok = document.execCommand('copy'); } catch (err) {}
      }
      showSyncStatus(ok ? 'Sync code copied to clipboard!' : 'Select and copy the sync code manually.', !ok);
    });

    document.getElementById('applySyncCodeBtn').addEventListener('click', () => {
      const code = document.getElementById('syncCodeBox').value.trim();
      if (!code) { showSyncStatus('Paste a sync code first.', true); return; }
      try {
        const inc = sanitizeState(JSON.parse(b64dec(code)), true);
        if (!inc) throw new Error('Invalid');
        if (!inc.profile.photo && state.profile.photo) {
          inc.profile.photo = state.profile.photo;
        }
        openImportPreview(inc);
      } catch (err) {
        showSyncStatus('Invalid or corrupted sync code.', true);
      }
    });

    document.getElementById('cancelImportBtn').addEventListener('click', () => {
      pendingImportState = null;
      closeModal('importPreviewModal');
      showSyncStatus('Import cancelled.', true);
    });

    document.getElementById('confirmImportBtn').addEventListener('click', () => {
      if (!pendingImportState) return;
      state = pendingImportState;
      pendingImportState = null;
      closeModal('importPreviewModal');
      saveState();
      syncSettingsInputs();
      render();
      showSyncStatus('Backup restored successfully!', false);
      showToast('Data restored successfully');
    });

    // Semester Reset Modal
    document.getElementById('openResetModalBtn').addEventListener('click', () => openModal('resetModal'));

    document.getElementById('resetCountsOnlyBtn').addEventListener('click', () => {
      state.subjects = state.subjects.map((s) => ({
        ...s,
        baseAttended: 0,
        baseHeld: 0,
        baseCancelled: 0
      }));
      state.logs = [];
      closeModal('resetModal');
      saveState();
      render();
      showToast('Counts reset to 0 (subjects kept)');
    });

    document.getElementById('resetAllBtn').addEventListener('click', () => {
      const keepBackup = state.backup;
      const keepProfile = state.profile;
      const keepTargets = { overall: state.overallTarget, subject: state.subjectTarget };
      state = createDefaultState();
      state.profile = { ...keepProfile, semester: '' };
      state.overallTarget = keepTargets.overall;
      state.subjectTarget = keepTargets.subject;
      state.backup = keepBackup;
      closeModal('resetModal');
      saveState();
      syncSettingsInputs();
      render();
      showToast('Cleared all subjects, timetable, holidays & exams');
    });

    // Modal Backdrop, Close Buttons & Keyboard Escape
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll('.modal-backdrop').forEach((modal) => {
      let downTarget = null;
      modal.addEventListener('mousedown', (e) => { downTarget = e.target; });
      modal.addEventListener('click', (e) => {
        if (e.target === modal && downTarget === modal) {
          if (modal.id === 'backupPromptModal') dismissBackupPrompt();
          else closeModal(modal.id);
        }
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const open = [...document.querySelectorAll('.modal-backdrop:not(.hidden)')];
      if (open.length) {
        const top = open[open.length - 1];
        if (top.id === 'backupPromptModal') dismissBackupPrompt();
        else closeModal(top.id);
      }
    });

    // Cross-tab & Visibility Sync
    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEY || e.key === BACKUP_TS_KEY) {
        state = loadState();
        syncSettingsInputs();
        render();
      } else if (e.key === THEME_KEY) {
        applyTheme(getSavedThemePreference(), false);
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      const t = getTodayISO();
      logDateInput.max = t;
      if (!logDateTouched) {
        selectedLogDate = t;
        logDateInput.value = t;
      }
      render();
    });

    try {
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist();
      }
    } catch (e) {}
  }

  /* ------------------------- Bootstrap ------------------------- */

  applyTheme(getSavedThemePreference(), false);
  wireEvents();
  syncSettingsInputs();
  render();
  initBackupCheck();
})();
