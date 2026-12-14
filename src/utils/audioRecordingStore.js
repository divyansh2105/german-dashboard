const DB_NAME = 'b1_speaking_recordings_db';
const DB_VERSION = 1;
const STORE_NAME = 'recordings';
export const SAVED_RECORDINGS_UPDATED_EVENT = 'b1-saved-recordings-updated';

function openRecordingsDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'sessionId' });
        store.createIndex('timestamp', 'timestamp', { unique: false });
        store.createIndex('drillGroupId', 'drillGroupId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open recordings IndexedDB.'));
  });
}

function notifyUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SAVED_RECORDINGS_UPDATED_EVENT));
  }
}

export function formatBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

export async function saveRecordingBlob(record) {
  if (!record || !record.sessionId || !(record.blob instanceof Blob)) return null;
  const db = await openRecordingsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const payload = {
      sessionId: String(record.sessionId),
      drillGroupId: record.drillGroupId || null,
      timestamp: record.timestamp || Date.now(),
      date: record.date || '',
      exerciseType: record.exerciseType || 'speaking',
      takeNumber: record.takeNumber || null,
      targetSec: record.targetSec || null,
      label: record.label || '',
      wpm: typeof record.wpm === 'number' ? record.wpm : null,
      netWpm: typeof record.netWpm === 'number' ? record.netWpm : null,
      pauseRatePct: typeof record.pauseRatePct === 'number' ? record.pauseRatePct : null,
      clarityPct: typeof record.clarityPct === 'number' ? record.clarityPct : null,
      totalDurationSec: typeof record.totalDurationSec === 'number' ? record.totalDurationSec : null,
      reason: record.reason || 'milestone',
      reasonDetail: record.reasonDetail || '',
      mimeType: record.mimeType || record.blob.type || 'audio/webm',
      sizeBytes: record.blob.size || 0,
      blob: record.blob
    };
    store.put(payload);
    tx.oncomplete = () => {
      db.close();
      notifyUpdated();
      resolve(payload);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save recording.'));
    };
  });
}

export async function listSavedRecordingMeta() {
  try {
    const db = await openRecordingsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        db.close();
        const rows = Array.isArray(req.result) ? req.result : [];
        const meta = rows
          .map(({ blob, ...rest }) => ({
            ...rest,
            sizeBytes: rest.sizeBytes || blob?.size || 0
          }))
          .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        resolve(meta);
      };
      req.onerror = () => {
        db.close();
        reject(req.error || new Error('Failed to list recordings.'));
      };
    });
  } catch {
    return [];
  }
}

export async function getRecordingBlob(sessionId) {
  if (!sessionId) return null;
  const db = await openRecordingsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(String(sessionId));
    req.onsuccess = () => {
      db.close();
      resolve(req.result?.blob || null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to read recording blob.'));
    };
  });
}

export async function deleteSavedRecording(sessionId) {
  if (!sessionId) return;
  const db = await openRecordingsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(String(sessionId));
    tx.oncomplete = () => {
      db.close();
      notifyUpdated();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to delete recording.'));
    };
  });
}

export async function deleteSavedDrillGroup(drillGroupId) {
  if (!drillGroupId) return;
  const db = await openRecordingsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = Array.isArray(req.result) ? req.result : [];
      rows.forEach(r => {
        if (r?.drillGroupId === drillGroupId) {
          store.delete(r.sessionId);
        }
      });
    };
    tx.oncomplete = () => {
      db.close();
      notifyUpdated();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to delete drill group.'));
    };
  });
}

export async function clearAllSavedRecordings() {
  const db = await openRecordingsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => {
      db.close();
      notifyUpdated();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to clear recordings.'));
    };
  });
}

function getIterNum(entry) {
  if (!entry || entry.exerciseType !== 'compression') return null;
  if ([1, 2, 3].includes(Number(entry.takeNumber))) return Number(entry.takeNumber);
  const label = String(entry.label || '');
  if (/take\s*#?\s*1|\(120s\)/i.test(label)) return 1;
  if (/take\s*#?\s*2|\(90s\)/i.test(label)) return 2;
  if (/take\s*#?\s*3|\(60s\)/i.test(label)) return 3;
  return null;
}

export async function maybeAutoSaveSingleRecording({ entry, audioBlob, prevHistory = [] }) {
  if (!entry || !entry.hasAudio || entry.exerciseType === 'compression') return null;
  if (!(audioBlob instanceof Blob) || audioBlob.size === 0) return null;

  const priorNonCompAudio = (Array.isArray(prevHistory) ? prevHistory : [])
    .filter(s => s && s.hasAudio && s.exerciseType !== 'compression' && typeof s.wpm === 'number');

  const totalCount = priorNonCompAudio.length + 1;
  let reason = null;
  let reasonDetail = '';

  if (totalCount % 10 === 0) {
    reason = 'milestone';
    reasonDetail = `Every 10th recording (#${totalCount})`;
  } else if (priorNonCompAudio.length >= 3 && typeof entry.wpm === 'number') {
    const avgWpm = priorNonCompAudio.reduce((sum, s) => sum + s.wpm, 0) / priorNonCompAudio.length;
    if (entry.wpm >= avgWpm * 1.25 && entry.wpm - avgWpm >= 10) {
      reason = 'fast';
      reasonDetail = `+${Math.round(entry.wpm - avgWpm)} WPM vs avg (${Math.round(avgWpm)})`;
    } else if (entry.wpm <= avgWpm * 0.75 && avgWpm - entry.wpm >= 10) {
      reason = 'slow';
      reasonDetail = `-${Math.round(avgWpm - entry.wpm)} WPM vs avg (${Math.round(avgWpm)})`;
    }
  }

  if (!reason) return null;

  return saveRecordingBlob({
    sessionId: entry.id,
    drillGroupId: null,
    timestamp: entry.timestamp,
    date: entry.date,
    exerciseType: entry.exerciseType,
    takeNumber: null,
    targetSec: null,
    label: entry.label,
    wpm: entry.wpm,
    netWpm: entry.netWpm,
    pauseRatePct: entry.pauseRatePct,
    clarityPct: entry.clarityPct,
    totalDurationSec: entry.totalDurationSec,
    reason,
    reasonDetail,
    mimeType: audioBlob.type,
    blob: audioBlob
  });
}

export async function maybeAutoSaveCompressionDrill({ takes = [], historyBeforeDrill = [] }) {
  if (!Array.isArray(takes) || takes.length === 0) return null;

  const priorCompAudio = (Array.isArray(historyBeforeDrill) ? historyBeforeDrill : [])
    .filter(s => s && s.hasAudio && s.exerciseType === 'compression' && typeof s.wpm === 'number');

  const prevCompletedDrills = priorCompAudio.filter(s => getIterNum(s) === 3).length;
  const drillNum = prevCompletedDrills + 1;

  let reason = null;
  let reasonDetail = '';

  if (drillNum % 10 === 0) {
    reason = 'milestone';
    reasonDetail = `Every 10th 4/3/2 drill (#${drillNum})`;
  } else {
    for (const t of takes) {
      const entry = t?.statEntry;
      if (!entry || typeof entry.wpm !== 'number') continue;
      const iter = t.takeNumber;
      const priorIter = priorCompAudio.filter(s => getIterNum(s) === iter);
      if (priorIter.length < 3) continue;
      const avgWpm = priorIter.reduce((sum, s) => sum + s.wpm, 0) / priorIter.length;
      if (entry.wpm >= avgWpm * 1.25 && entry.wpm - avgWpm >= 10) {
        reason = 'fast';
        reasonDetail = `${t.targetSec}s take: +${Math.round(entry.wpm - avgWpm)} WPM vs avg (${Math.round(avgWpm)})`;
        break;
      }
      if (entry.wpm <= avgWpm * 0.75 && avgWpm - entry.wpm >= 10) {
        reason = 'slow';
        reasonDetail = `${t.targetSec}s take: -${Math.round(avgWpm - entry.wpm)} WPM vs avg (${Math.round(avgWpm)})`;
        break;
      }
    }
  }

  if (!reason) return null;

  const drillGroupId = `drill_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const saved = [];
  for (const t of takes) {
    const entry = t?.statEntry;
    const blob = t?.recording?.audioBlob;
    if (!entry || !(blob instanceof Blob) || blob.size === 0) continue;
    const res = await saveRecordingBlob({
      sessionId: entry.id,
      drillGroupId,
      timestamp: entry.timestamp,
      date: entry.date,
      exerciseType: 'compression',
      takeNumber: t.takeNumber,
      targetSec: t.targetSec,
      label: entry.label,
      wpm: entry.wpm,
      netWpm: entry.netWpm,
      pauseRatePct: entry.pauseRatePct,
      clarityPct: entry.clarityPct,
      totalDurationSec: entry.totalDurationSec,
      reason,
      reasonDetail,
      mimeType: blob.type,
      blob
    });
    if (res) saved.push(res);
  }
  return saved.length > 0 ? saved : null;
}
