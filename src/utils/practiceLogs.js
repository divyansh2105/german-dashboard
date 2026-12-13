export const PRACTICE_LOGS_STORAGE_KEY = 'b1_practice_logs';

export const LOG_METRICS = [
  {
    key: 'activeListening',
    label: 'Active Listening',
    icon: '🎧',
    color: '#38bdf8',
    dailyTargetMin: 120,
    weeklyTargetMin: 720
  },
  {
    key: 'passiveListening',
    label: 'Passive Listening',
    icon: '📻',
    color: '#818cf8',
    dailyTargetMin: 60,
    weeklyTargetMin: 360
  },
  {
    key: 'speaking',
    label: 'Speaking',
    icon: '🗣️',
    color: '#22c55e',
    dailyTargetMin: 120,
    weeklyTargetMin: 720
  },
  {
    key: 'starQues',
    label: 'STAR Ques',
    icon: '⭐',
    color: '#f59e0b',
    dailyTargetMin: 120,
    weeklyTargetMin: 720
  },
  {
    key: 'speakingFriends',
    label: 'Speaking with Friends',
    icon: '👥',
    color: '#ec4899',
    dailyTargetMin: null,
    weeklyTargetMin: 120
  },
  {
    key: 'other',
    label: 'Other (Vocabulary, Grammar)',
    icon: '📚',
    color: '#94a3b8',
    dailyTargetMin: null,
    weeklyTargetMin: null
  }
];

export function formatLocalDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayDateKey() {
  return formatLocalDateKey(new Date());
}

export function parseDateKey(dateKey) {
  const parts = String(dateKey || '').split('-').map(n => parseInt(n, 10));
  if (parts.length !== 3 || parts.some(Number.isNaN)) return new Date();
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export function shiftDateKey(dateKey, deltaDays) {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return formatLocalDateKey(d);
}

export function getWeekDateKeys(dateKey) {
  const d = parseDateKey(dateKey);
  const day = d.getDay(); // 0=Sun, 1=Mon, ...
  const diffToMon = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMon);

  const keys = [];
  for (let i = 0; i < 7; i += 1) {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    keys.push(formatLocalDateKey(cur));
  }
  return {
    start: keys[0],
    end: keys[6],
    keys
  };
}

export function formatMinutesAsHours(min) {
  const total = Math.max(0, Math.round(Number(min) || 0));
  if (total === 0) return '0m';
  if (total < 60) return `${total}m`;
  const hrs = total / 60;
  if (Number.isInteger(hrs)) return `${hrs}h`;
  return `${Number(hrs.toFixed(2))}h`;
}

export function normalizeDayLog(dateKey, raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const clampMin = (v) => {
    const num = Number(v);
    if (!Number.isFinite(num) || num < 0) return 0;
    return Math.min(24 * 60, Math.round(num));
  };
  return {
    date: dateKey,
    activeListening: clampMin(obj.activeListening),
    passiveListening: clampMin(obj.passiveListening),
    speaking: clampMin(obj.speaking),
    starQues: clampMin(obj.starQues),
    speakingFriends: clampMin(obj.speakingFriends),
    other: clampMin(obj.other),
    note: typeof obj.note === 'string' ? obj.note : '',
    updatedAt: typeof obj.updatedAt === 'number' && obj.updatedAt > 0 ? obj.updatedAt : 0
  };
}

export function loadPracticeLogs() {
  try {
    const raw = localStorage.getItem(PRACTICE_LOGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const cleaned = {};
    Object.keys(parsed).forEach(k => {
      cleaned[k] = normalizeDayLog(k, parsed[k]);
    });
    return cleaned;
  } catch {
    return {};
  }
}

export function savePracticeLogs(logsMap) {
  try {
    const obj = logsMap && typeof logsMap === 'object' && !Array.isArray(logsMap) ? logsMap : {};
    localStorage.setItem(PRACTICE_LOGS_STORAGE_KEY, JSON.stringify(obj));
  } catch (e) {
    console.warn('Could not save practice logs:', e);
  }
}
