import { maybeAutoSaveSingleRecording } from './audioRecordingStore';

export const SPEAKING_STATS_STORAGE_KEY = 'b1_speaking_stats_history';
export const SPEAKING_STATS_UPDATED_EVENT = 'b1-speaking-stats-updated';
const MAX_ENTRIES = 1000;

function getLocalDateStr(ts) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function loadSpeakingStatsHistory() {
  try {
    const raw = localStorage.getItem(SPEAKING_STATS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(item => !isExcludedSpeakingStat(item)) : [];
  } catch {
    return [];
  }
}

export function saveSpeakingStatsHistory(list) {
  try {
    const trimmed = Array.isArray(list) ? list.slice(0, MAX_ENTRIES) : [];
    localStorage.setItem(SPEAKING_STATS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch (e) {
    console.warn('Could not save speaking stats history:', e);
  }
}

export function recordSpeakingStat({
  exerciseType = 'speaking',
  label = '',
  stats,
  takeNumber = null,
  targetSec = null,
  audioBlob = null
}) {
  if (!stats) return null;
  if (!stats.hasAudio && (stats.wordCount || 0) < 3) return null;

  const timestamp = Date.now();
  const pauseRatePct = stats.hasAudio && typeof stats.speakingRatioPct === 'number'
    ? Math.max(0, Math.min(100, 100 - stats.speakingRatioPct))
    : null;

  const connectorsFound = Array.isArray(stats.connectorsFound) ? stats.connectorsFound : [];
  const cleanLabel = String(label || '').trim().slice(0, 100);
  const parsedTake = [1, 2, 3].includes(Number(takeNumber)) ? Number(takeNumber) : null;
  const parsedTargetSec = typeof targetSec === 'number' && targetSec > 0 ? targetSec : null;

  const entry = {
    id: `spk_${timestamp}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp,
    date: getLocalDateStr(timestamp),
    exerciseType,
    label: cleanLabel,
    ...(parsedTake ? { takeNumber: parsedTake } : {}),
    ...(parsedTargetSec ? { targetSec: parsedTargetSec } : {}),
    hasAudio: Boolean(stats.hasAudio),
    totalDurationSec: stats.hasAudio ? (stats.totalDurationSec ?? null) : null,
    activeSpeakingSec: stats.hasAudio ? (stats.activeSpeakingSec ?? null) : null,
    wpm: stats.hasAudio ? (stats.wpm ?? null) : null,
    netWpm: stats.hasAudio ? (stats.netWpm ?? null) : null,
    secPerWord: stats.hasAudio ? (stats.secPerWord ?? null) : null,
    pauseSec: stats.hasAudio ? (stats.pauseSec ?? null) : null,
    pauseRatePct,
    speakingRatioPct: stats.hasAudio ? (stats.speakingRatioPct ?? null) : null,
    longestPauseSec: stats.hasAudio ? (stats.longestPauseSec ?? null) : null,
    longPauseCount: stats.hasAudio ? (stats.longPauseCount ?? 0) : null,
    clarityPct: stats.hasAudio && typeof stats.clarityPct === 'number' ? stats.clarityPct : null,
    wordCount: stats.wordCount ?? 0,
    uniqueWordCount: stats.uniqueWordCount ?? 0,
    vocabRichnessPct: stats.vocabRichnessPct ?? 0,
    sentenceCount: stats.sentenceCount ?? 0,
    avgWordsPerSentence: stats.avgWordsPerSentence ?? 0,
    fillerCount: stats.fillerCount ?? 0,
    connectorsCount: connectorsFound.length,
    connectorsFound
  };

  const prev = loadSpeakingStatsHistory();
  const nextList = [entry, ...prev].slice(0, MAX_ENTRIES);
  saveSpeakingStatsHistory(nextList);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SPEAKING_STATS_UPDATED_EVENT, {
      detail: { list: nextList, entry }
    }));
  }

  if (audioBlob && exerciseType !== 'compression') {
    maybeAutoSaveSingleRecording({ entry, audioBlob, prevHistory: prev }).catch(() => {});
  }

  return entry;
}

export function getCompressionIteration(entry) {
  if (!entry || entry.exerciseType !== 'compression') return null;
  if ([1, 2, 3].includes(Number(entry.takeNumber))) {
    return Number(entry.takeNumber);
  }
  const label = String(entry.label || '');
  if (/take\s*#?\s*1|\(120s\)/i.test(label)) return 1;
  if (/take\s*#?\s*2|\(90s\)/i.test(label)) return 2;
  if (/take\s*#?\s*3|\(60s\)/i.test(label)) return 3;
  return null;
}

export function isExcludedSpeakingStat(entry) {
  if (!entry || entry.exerciseType !== 'compression') return false;
  if (entry.date !== '2026-12-09' || !entry.timestamp) return false;
  const d = new Date(entry.timestamp);
  return d.getHours() === 14 && d.getMinutes() === 15 && getCompressionIteration(entry) === 1;
}

function escapeCsvCell(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function speakingHistoryToCsv(list) {
  const headers = [
    'date', 'timestamp', 'exerciseType', 'label', 'hasAudio',
    'totalDurationSec', 'activeSpeakingSec', 'wpm', 'netWpm', 'secPerWord',
    'pauseRatePct', 'speakingRatioPct', 'pauseSec', 'longestPauseSec', 'longPauseCount',
    'clarityPct', 'wordCount', 'uniqueWordCount', 'vocabRichnessPct',
    'sentenceCount', 'avgWordsPerSentence', 'fillerCount', 'connectorsCount', 'connectors'
  ];

  const rows = (Array.isArray(list) ? list : []).map(item => [
    item.date,
    new Date(item.timestamp).toISOString(),
    item.exerciseType,
    item.label,
    item.hasAudio,
    item.totalDurationSec,
    item.activeSpeakingSec,
    item.wpm,
    item.netWpm,
    item.secPerWord,
    item.pauseRatePct,
    item.speakingRatioPct,
    item.pauseSec,
    item.longestPauseSec,
    item.longPauseCount,
    item.clarityPct,
    item.wordCount,
    item.uniqueWordCount,
    item.vocabRichnessPct,
    item.sentenceCount,
    item.avgWordsPerSentence,
    item.fillerCount,
    item.connectorsCount,
    Array.isArray(item.connectorsFound) ? item.connectorsFound.join('; ') : ''
  ].map(escapeCsvCell).join(','));

  return [headers.join(','), ...rows].join('\n');
}
