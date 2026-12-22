import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import WordList from './components/WordList';
import Flashcards from './components/Flashcards';
import AnkiiSpeaking from './components/AnkiiSpeaking';
import LiveTranslation from './components/LiveTranslation';
import ClozePractice from './components/ClozePractice';
import ReorderPractice from './components/ReorderPractice';
import SentenceCreator from './components/SentenceCreator';
import DictationPractice from './components/DictationPractice';
import MyList from './components/MyList';
import Stats from './components/Stats';
import SpeakingPractice from './components/SpeakingPractice';
import GrammarPractice from './components/GrammarPractice';
import TranslationPractice from './components/TranslationPractice';
import VerbTenses from './components/VerbTenses';
import Logging from './components/Logging';
import ScheduleCalendarModal, {
  DAILY_EVENTS,
  CATEGORY_META,
  formatTime as formatScheduleTime
} from './components/ScheduleCalendarModal';
import './index.css';
import { tryAutoSyncToDirectory } from './utils/backupStorage';
import {
  loadWordEdits,
  saveWordEdits,
  getWordEditKey,
  applyWordEditsToList,
  applyWordEditsToVocabData
} from './utils/wordEdits';
import {
  loadCustomWords,
  saveCustomWords,
  normalizeCustomWord,
  mergeCustomWordsIntoVocabData,
  mergeCustomWordsIntoList,
  loadDeletedTechTerms,
  saveDeletedTechTerms
} from './utils/customWords';
import { TECH_TERMS_DATA } from './data/techTermsData';
import {
  loadSpeakingStatsHistory,
  saveSpeakingStatsHistory,
  SPEAKING_STATS_UPDATED_EVENT
} from './utils/speakingStatsHistory';
import {
  loadPracticeLogs,
  savePracticeLogs,
  normalizeDayLog
} from './utils/practiceLogs';

function App() {
  const isIOS = useMemo(() => {
    return /iPhone|iPad|iPod/i.test(navigator.userAgent) || 
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
      (/Apple/i.test(navigator.vendor) && navigator.maxTouchPoints > 0);
  }, []);

  const isMobileOrTablet = useMemo(() => {
    return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || 
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
      (/Apple/i.test(navigator.vendor) && navigator.maxTouchPoints > 0);
  }, []);

  const [rawVocabData, setRawVocabData] = useState({ nouns: [], verbs: [], adjectives: [], connectors: [], reflexive: [] });
  const [showCalendar, setShowCalendar] = useState(false);
  const [scheduleAlarmEnabled, setScheduleAlarmEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem('b1_schedule_alarm_enabled');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [activeScheduleAlarm, setActiveScheduleAlarm] = useState(null);
  const firedScheduleAlarmsRef = useRef(new Set());
  const alarmAudioCtxRef = useRef(null);

  const playScheduleChime = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!alarmAudioCtxRef.current || alarmAudioCtxRef.current.state === 'closed') {
        alarmAudioCtxRef.current = new AudioCtx();
      }
      const ctx = alarmAudioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99]; // C5, E5, G5
      [0, 0.75].forEach(repeatOffset => {
        notes.forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + repeatOffset + i * 0.14);
          gain.gain.setValueAtTime(0.0001, now + repeatOffset + i * 0.14);
          gain.gain.exponentialRampToValueAtTime(0.18, now + repeatOffset + i * 0.14 + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + repeatOffset + i * 0.14 + 0.45);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + repeatOffset + i * 0.14);
          osc.stop(now + repeatOffset + i * 0.14 + 0.48);
        });
      });
    } catch (e) {
      console.warn('Could not play schedule alarm chime:', e);
    }
  }, []);

  const handleToggleScheduleAlarm = useCallback(() => {
    setScheduleAlarmEnabled(prev => {
      const next = !prev;
      try { localStorage.setItem('b1_schedule_alarm_enabled', String(next)); } catch {}
      if (next) {
        // Unlock audio context on user gesture & request optional Notification permission
        try {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx && (!alarmAudioCtxRef.current || alarmAudioCtxRef.current.state === 'closed')) {
            alarmAudioCtxRef.current = new AudioCtx();
          }
          if (alarmAudioCtxRef.current && alarmAudioCtxRef.current.state === 'suspended') {
            alarmAudioCtxRef.current.resume().catch(() => {});
          }
        } catch {}
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
          Notification.requestPermission().catch(() => {});
        }
      } else {
        setActiveScheduleAlarm(null);
      }
      return next;
    });
  }, []);

  // Check every 15s for the start of any scheduled event
  useEffect(() => {
    if (!scheduleAlarmEnabled) return;

    const checkSchedule = () => {
      const d = new Date();
      const dateKey = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
      const nowMin = d.getHours() * 60 + d.getMinutes();

      DAILY_EVENTS.forEach(ev => {
        const startMinOfDay = ev.startMin % (24 * 60);
        if (nowMin === startMinOfDay) {
          const fireKey = `${dateKey}:${ev.id}`;
          if (!firedScheduleAlarmsRef.current.has(fireKey)) {
            firedScheduleAlarmsRef.current.add(fireKey);
            setActiveScheduleAlarm(ev);
            playScheduleChime();
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              try {
                const meta = CATEGORY_META[ev.category];
                new Notification(`${meta ? meta.icon + ' ' : ''}Starting Now: ${ev.title}`, {
                  body: `${formatScheduleTime(ev.startMin)} – ${formatScheduleTime(ev.endMin)}`
                });
              } catch {}
            }
          }
        }
      });
    };

    checkSchedule();
    const id = setInterval(checkSchedule, 15000);
    return () => clearInterval(id);
  }, [scheduleAlarmEnabled, playScheduleChime]);
  const [customWords, setCustomWords] = useState(() => loadCustomWords());
  const customWordsRef = useRef(customWords);
  useEffect(() => {
    customWordsRef.current = customWords;
  }, [customWords]);
  const [deletedTechTerms, setDeletedTechTerms] = useState(() => loadDeletedTechTerms());
  const deletedTechTermsRef = useRef(deletedTechTerms);
  useEffect(() => {
    deletedTechTermsRef.current = deletedTechTerms;
  }, [deletedTechTerms]);
  const [speakingHistory, setSpeakingHistory] = useState(() => loadSpeakingStatsHistory());
  const speakingHistoryRef = useRef(speakingHistory);
  useEffect(() => {
    speakingHistoryRef.current = speakingHistory;
  }, [speakingHistory]);
  const [practiceLogs, setPracticeLogs] = useState(() => loadPracticeLogs());
  const practiceLogsRef = useRef(practiceLogs);
  useEffect(() => {
    practiceLogsRef.current = practiceLogs;
  }, [practiceLogs]);
  const [wordEdits, setWordEdits] = useState(() => loadWordEdits());
  const wordEditsRef = useRef(wordEdits);
  useEffect(() => {
    wordEditsRef.current = wordEdits;
  }, [wordEdits]);
  const vocabData = useMemo(
    () => applyWordEditsToVocabData(mergeCustomWordsIntoVocabData(rawVocabData, customWords), wordEdits),
    [rawVocabData, customWords, wordEdits]
  );
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('explorer');
  const [reviews, setReviews] = useState([]);

  // Others dropdown state and coords
  const [othersOpen, setOthersOpen] = useState(false);
  const othersBtnRef = useRef(null);
  const [dropdownCoords, setDropdownCoords] = useState({ top: 0, right: 0 });

  const isOthersActive = useMemo(() => {
    return ['practice', 'cloze', 'reorder', 'creator', 'dictation', 'stats'].includes(activeTab);
  }, [activeTab]);

  const toggleOthers = () => {
    if (!othersOpen && othersBtnRef.current) {
      const rect = othersBtnRef.current.getBoundingClientRect();
      setDropdownCoords({
        top: rect.bottom + 8,
        right: Math.max(12, window.innerWidth - rect.right)
      });
    }
    setOthersOpen(prev => !prev);
  };

  useEffect(() => {
    if (!othersOpen) return;
    const handleClickOutside = (e) => {
      if (othersBtnRef.current && !othersBtnRef.current.contains(e.target) && !e.target.closest('.others-dropdown-menu')) {
        setOthersOpen(false);
      }
    };
    const handleScroll = () => setOthersOpen(false);
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('touchstart', handleClickOutside);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('touchstart', handleClickOutside);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [othersOpen]);

  // Ref to prevent background pulls/syncs from triggering a duplicate cloud upload
  const skipNextUploadRef = useRef(false);
  // Ref to track component mount state and prevent stale local uploads on mount
  const isMountedRef = useRef(false);

  // Server-backed Login credentials
  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    return localStorage.getItem('b1_logged_in') === 'true' || localStorage.getItem('b1_anonymous_mode') === 'true';
  });
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    setLoginError('');

    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setIsLoggedIn(true);
        localStorage.setItem('b1_logged_in', 'true');
        setLoginError('');
      } else {
        setLoginError(data.error || 'Invalid username or password.');
      }
    } catch (err) {
      setLoginError('Unable to reach authentication server. Please try again.');
    } finally {
      setIsLoggingIn(false);
    }
  };
  const [fontScale, setFontScale] = useState(() => {
    const saved = localStorage.getItem('b1_font_scale');
    return saved ? parseFloat(saved) : 1.0;
  });
  const [selectedVoiceName, setSelectedVoiceName] = useState(() => {
    const isIOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isIOS) {
      localStorage.removeItem('b1_selected_voice');
      return '';
    }
    const saved = localStorage.getItem('b1_selected_voice');
    if (saved === 'Anna' || saved === 'anna') {
      localStorage.removeItem('b1_selected_voice');
      return '';
    }
    return saved || '';
  });
  const [voices, setVoices] = useState([]);
  const [speechRate, setSpeechRate] = useState(() => {
    const saved = localStorage.getItem('b1_speech_rate');
    return saved ? parseFloat(saved) : 1.0;
  });
  const [speechPitch, setSpeechPitch] = useState(() => {
    const saved = localStorage.getItem('b1_speech_pitch');
    return saved ? parseFloat(saved) : 1.0;
  });
  const [showSpeechSettings, setShowSpeechSettings] = useState(false);
  const [isAnonymous, setIsAnonymous] = useState(() => localStorage.getItem('b1_anonymous_mode') === 'true');

  useEffect(() => {
    localStorage.setItem('b1_anonymous_mode', isAnonymous ? 'true' : 'false');
  }, [isAnonymous]);

  const handleDisableAnonymous = () => {
    setIsAnonymous(false);
    if (localStorage.getItem('b1_logged_in') !== 'true') {
      setIsLoggedIn(false);
    }
  };
  const [myList, setMyList] = useState(() => {
    try {
      const saved = localStorage.getItem('b1_my_list');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      const backup = localStorage.getItem('b1_my_list_backup');
      if (backup) {
        const parsedBackup = JSON.parse(backup);
        if (Array.isArray(parsedBackup) && parsedBackup.length > 0) return parsedBackup;
      }
    } catch (e) {
      console.error("Failed to load local myList:", e);
    }
    return [];
  });

  const [syncCode, setSyncCode] = useState(() => localStorage.getItem('b1_sync_code') || '');
  const [syncStatus, setSyncStatus] = useState('idle'); // 'idle' | 'syncing' | 'success' | 'error'
  const [syncError, setSyncError] = useState('');

  const syncWithCloud = async (codeVal, forceList) => {
    if (!codeVal || codeVal.trim().length < 3) return;
    setSyncStatus('syncing');
    try {
      const cleanCode = codeVal.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const res = await fetch(`/api/sync?code=${cleanCode}&t=${Date.now()}`, {
        cache: 'no-store'
      });
      if (!res.ok) throw new Error(await res.text());
      const cloudList = await res.json();

      // Resolve current local items reliably (from forceList, state, or localStorage backup)
      let localItems = Array.isArray(forceList) && forceList.length > 0 
        ? forceList 
        : (Array.isArray(myList) && myList.length > 0 ? myList : []);
      
      if (localItems.length === 0) {
        try {
          const stored = localStorage.getItem('b1_my_list');
          if (stored) {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed) && parsed.length > 0) localItems = parsed;
          }
          if (localItems.length === 0) {
            const backupStored = localStorage.getItem('b1_my_list_backup');
            if (backupStored) {
              const parsedBackup = JSON.parse(backupStored);
              if (Array.isArray(parsedBackup) && parsedBackup.length > 0) localItems = parsedBackup;
            }
          }
        } catch (e) {}
      }

      const validCloudList = Array.isArray(cloudList) ? cloudList : [];

      // CRITICAL SAFEGUARD:
      // If cloud returned empty [] but local storage already has items, NEVER wipe local storage!
      // Instead, initialize the cloud database with the local items.
      let finalConfiguredList = [];

      if (validCloudList.length === 0 && localItems.length > 0) {
        finalConfiguredList = localItems;
        try {
          await fetch(`/api/sync?code=${cleanCode}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(finalConfiguredList),
            cache: 'no-store'
          });
        } catch (postErr) {
          console.warn("Could not seed cloud with local items:", postErr);
        }
      } else {
        // Two-way merge: combine both cloud and local items so no word is ever lost
        const mergedMap = new Map();
        validCloudList.forEach(item => {
          if (item && item.word) mergedMap.set(item.word.toLowerCase(), item);
        });
        localItems.forEach(item => {
          if (item && item.word) {
            if (!mergedMap.has(item.word.toLowerCase())) {
              mergedMap.set(item.word.toLowerCase(), item);
            }
          }
        });
        finalConfiguredList = Array.from(mergedMap.values());

        // If local items added new entries to cloudList, update cloud with merged list
        if (finalConfiguredList.length > validCloudList.length || forceList) {
          try {
            await fetch(`/api/sync?code=${cleanCode}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(finalConfiguredList),
              cache: 'no-store'
            });
          } catch (postErr) {
            console.warn("Could not sync merged items back to cloud:", postErr);
          }
        }
      }

      // Set ref to skip next upload trigger since this change came from a cloud pull
      skipNextUploadRef.current = true;
      setMyList(finalConfiguredList);
      localStorage.setItem('b1_my_list', JSON.stringify(finalConfiguredList));
      if (finalConfiguredList.length > 0) {
        localStorage.setItem('b1_my_list_backup', JSON.stringify(finalConfiguredList));
      }

      setSyncStatus('success');
      setSyncError('');
    } catch (err) {
      console.error("Cloud Sync Error:", err);
      setSyncStatus('error');
      setSyncError(err.message || 'Sync failed');
    }
  };

  // Persistent deleted words for Ankii Speaking (synced across devices via Upstash KV)
  const [deletedWords, setDeletedWords] = useState(() => {
    try {
      const saved = localStorage.getItem('b1_anki_speaking_deleted_words');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const deletedWordsRef = useRef(deletedWords);
  useEffect(() => {
    deletedWordsRef.current = deletedWords;
  }, [deletedWords]);

  // Second deleted list (words archived from Deleted Word Review — kept excluded, never reviewed)
  const [archivedDeletedWords, setArchivedDeletedWords] = useState(() => {
    try {
      const saved = localStorage.getItem('b1_anki_speaking_archived_deleted_words');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const archivedDeletedWordsRef = useRef(archivedDeletedWords);
  useEffect(() => {
    archivedDeletedWordsRef.current = archivedDeletedWords;
  }, [archivedDeletedWords]);

  const syncArchivedDeletedWithCloud = async (codeVal, forceList) => {
    const cleanCode = (codeVal || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!cleanCode || cleanCode.length < 3) return;
    try {
      if (Array.isArray(forceList)) {
        localStorage.setItem('b1_anki_speaking_archived_deleted_words', JSON.stringify(forceList));
        await fetch(`/api/sync?code=${cleanCode}&type=ankii_archived_deleted`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(forceList)
        });
        return;
      }

      const res = await fetch(`/api/sync?code=${cleanCode}&type=ankii_archived_deleted&t=${Date.now()}`, { cache: 'no-store' });
      const cloudArr = res.ok ? await res.json() : [];
      const localArr = Array.isArray(archivedDeletedWordsRef.current) ? archivedDeletedWordsRef.current : [];
      const mergedMap = new Map();
      if (Array.isArray(cloudArr)) {
        cloudArr.forEach(w => { if (typeof w === 'string' && w.trim()) mergedMap.set(w.toLowerCase(), w); });
      }
      let cloudNeedsUpdate = false;
      localArr.forEach(w => {
        if (typeof w === 'string' && w.trim() && !mergedMap.has(w.toLowerCase())) {
          mergedMap.set(w.toLowerCase(), w);
          cloudNeedsUpdate = true;
        }
      });
      const merged = Array.from(mergedMap.values());
      setArchivedDeletedWords(merged);
      localStorage.setItem('b1_anki_speaking_archived_deleted_words', JSON.stringify(merged));
      if (cloudNeedsUpdate) {
        await fetch(`/api/sync?code=${cleanCode}&type=ankii_archived_deleted`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(merged)
        });
      }
    } catch (err) {
      console.warn('Cloud archived deleted sync error:', err);
    }
  };

  const skipNextDeletedUploadRef = useRef(false);
  const isDeletedMountedRef = useRef(false);

  const syncDeletedWithCloud = async (codeVal, forceList) => {
    if (!codeVal || codeVal.trim().length < 3) return { success: false, error: 'Sync code must be at least 3 characters.' };
    try {
      const cleanCode = codeVal.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const res = await fetch(`/api/sync?code=${cleanCode}&type=ankii_deleted&t=${Date.now()}`, {
        cache: 'no-store'
      });
      if (!res.ok) {
        return { success: false, error: `Cloud fetch failed: ${res.status}` };
      }
      const cloudList = await res.json();
      const validCloudList = Array.isArray(cloudList) ? cloudList : [];

      // Collect local candidates from all available sources: forceList, in-memory ref, and localStorage
      const localCandidates = [];
      if (Array.isArray(forceList)) localCandidates.push(...forceList);
      if (Array.isArray(deletedWordsRef.current)) localCandidates.push(...deletedWordsRef.current);
      try {
        const stored = localStorage.getItem('b1_anki_speaking_deleted_words');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) localCandidates.push(...parsed);
        }
        const backupStored = localStorage.getItem('b1_anki_speaking_deleted_words_backup');
        if (backupStored) {
          const parsedBackup = JSON.parse(backupStored);
          if (Array.isArray(parsedBackup)) localCandidates.push(...parsedBackup);
        }
      } catch (e) {}

      // Two-way merge: combine both cloud and local deleted words so no deletion is lost across devices
      const mergedMap = new Map();
      const addWord = (w) => {
        const str = typeof w === 'string' ? w : (w && typeof w.word === 'string' ? w.word : null);
        if (str && str.trim()) mergedMap.set(str.trim().toLowerCase(), str.trim());
      };
      validCloudList.forEach(addWord);
      localCandidates.forEach(addWord);
      const finalConfiguredList = Array.from(mergedMap.values());

      if (finalConfiguredList.length > 0) {
        skipNextDeletedUploadRef.current = true;
        setDeletedWords(finalConfiguredList);
        localStorage.setItem('b1_anki_speaking_deleted_words', JSON.stringify(finalConfiguredList));
        localStorage.setItem('b1_anki_speaking_deleted_words_backup', JSON.stringify(finalConfiguredList));
        tryAutoSyncToDirectory('deleted_words_backup.json', finalConfiguredList);

        const cloudSet = new Set(validCloudList.map(w => typeof w === 'string' ? w.toLowerCase() : (w?.word?.toLowerCase() || '')));
        const hasNewItemsForCloud = finalConfiguredList.some(w => !cloudSet.has(w.toLowerCase()));

        if (hasNewItemsForCloud || finalConfiguredList.length > validCloudList.length || forceList) {
          try {
            await fetch(`/api/sync?code=${cleanCode}&type=ankii_deleted`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(finalConfiguredList),
              cache: 'no-store'
            });
          } catch (postErr) {
            console.warn("Could not sync deleted words back to cloud:", postErr);
          }
        }
      }
      return { success: true, count: finalConfiguredList.length, cloudCount: validCloudList.length };
    } catch (err) {
      console.warn("Cloud deleted words sync error:", err);
      return { success: false, error: err.message };
    }
  };

  // Persistent deleted verbs for Verb Tenses (synced separately via type=verb_tenses_deleted)
  const [deletedVerbs, setDeletedVerbs] = useState(() => {
    try {
      const saved = localStorage.getItem('b1_verb_tenses_deleted_words');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const deletedVerbsRef = useRef(deletedVerbs);
  useEffect(() => {
    deletedVerbsRef.current = deletedVerbs;
  }, [deletedVerbs]);

  const skipNextDeletedVerbsUploadRef = useRef(false);
  const isDeletedVerbsMountedRef = useRef(false);

  const syncDeletedVerbsWithCloud = async (codeVal, forceList) => {
    if (!codeVal || codeVal.trim().length < 3) return { success: false, error: 'Sync code must be at least 3 characters.' };
    try {
      const cleanCode = codeVal.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const res = await fetch(`/api/sync?code=${cleanCode}&type=verb_tenses_deleted&t=${Date.now()}`, {
        cache: 'no-store'
      });
      if (!res.ok) {
        return { success: false, error: `Cloud fetch failed: ${res.status}` };
      }
      const cloudList = await res.json();
      const validCloudList = Array.isArray(cloudList) ? cloudList : [];

      const localCandidates = [];
      if (Array.isArray(forceList)) localCandidates.push(...forceList);
      if (Array.isArray(deletedVerbsRef.current)) localCandidates.push(...deletedVerbsRef.current);
      try {
        const stored = localStorage.getItem('b1_verb_tenses_deleted_words');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) localCandidates.push(...parsed);
        }
        const backupStored = localStorage.getItem('b1_verb_tenses_deleted_words_backup');
        if (backupStored) {
          const parsedBackup = JSON.parse(backupStored);
          if (Array.isArray(parsedBackup)) localCandidates.push(...parsedBackup);
        }
      } catch (e) {}

      const mergedMap = new Map();
      const addWord = (w) => {
        const str = typeof w === 'string' ? w : (w && typeof w.word === 'string' ? w.word : null);
        if (str && str.trim()) mergedMap.set(str.trim().toLowerCase(), str.trim());
      };
      validCloudList.forEach(addWord);
      localCandidates.forEach(addWord);
      const finalConfiguredList = Array.from(mergedMap.values());

      if (finalConfiguredList.length > 0) {
        skipNextDeletedVerbsUploadRef.current = true;
        setDeletedVerbs(finalConfiguredList);
        localStorage.setItem('b1_verb_tenses_deleted_words', JSON.stringify(finalConfiguredList));
        localStorage.setItem('b1_verb_tenses_deleted_words_backup', JSON.stringify(finalConfiguredList));
        tryAutoSyncToDirectory('deleted_verbs_backup.json', finalConfiguredList);

        const cloudSet = new Set(validCloudList.map(w => typeof w === 'string' ? w.toLowerCase() : (w?.word?.toLowerCase() || '')));
        const hasNewItemsForCloud = finalConfiguredList.some(w => !cloudSet.has(w.toLowerCase()));

        if (hasNewItemsForCloud || finalConfiguredList.length > validCloudList.length || forceList) {
          try {
            await fetch(`/api/sync?code=${cleanCode}&type=verb_tenses_deleted`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(finalConfiguredList),
              cache: 'no-store'
            });
          } catch (postErr) {
            console.warn("Could not sync deleted verbs back to cloud:", postErr);
          }
        }
      }
      return { success: true, count: finalConfiguredList.length, cloudCount: validCloudList.length };
    } catch (err) {
      console.warn("Cloud deleted verbs sync error:", err);
      return { success: false, error: err.message };
    }
  };

  // Persistent Review List position for Ankii Speaking (synced across devices via Upstash KV)
  const [reviewPosition, setReviewPosition] = useState(() => {
    try {
      const hasInit151 = localStorage.getItem('b1_anki_review_init_151_applied') === 'true';
      if (!hasInit151) {
        localStorage.setItem('b1_anki_review_init_151_applied', 'true');
        localStorage.setItem('b1_anki_review_last_index', '150');
        localStorage.setItem('b1_anki_review_last_updated', String(Date.now()));
        return { index: 150, word: '', updatedAt: Date.now() };
      }
      const savedIdx = localStorage.getItem('b1_anki_review_last_index');
      const savedWord = localStorage.getItem('b1_anki_review_last_word') || '';
      const savedUp = localStorage.getItem('b1_anki_review_last_updated');
      if (savedIdx !== null) {
        const parsed = parseInt(savedIdx, 10);
        return {
          index: isNaN(parsed) ? 150 : parsed,
          word: savedWord,
          updatedAt: savedUp ? parseInt(savedUp, 10) : 0
        };
      }
    } catch (e) {}
    return { index: 150, word: '', updatedAt: 0 };
  });

  const reviewPositionRef = useRef(reviewPosition);
  useEffect(() => {
    reviewPositionRef.current = reviewPosition;
  }, [reviewPosition]);

  const syncReviewPositionWithCloud = async (codeVal, forceIndex, forceWord) => {
    if (!codeVal || codeVal.trim().length < 3) return { success: false, error: 'Sync code must be at least 3 characters.' };
    try {
      const cleanCode = codeVal.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const res = await fetch(`/api/sync?code=${cleanCode}&type=ankii_review_pos&t=${Date.now()}`, {
        cache: 'no-store'
      });
      if (!res.ok) {
        return { success: false, error: `Cloud fetch failed: ${res.status}` };
      }
      const cloudData = await res.json();
      let cloudRecord = null;
      if (Array.isArray(cloudData) && cloudData.length > 0) {
        cloudRecord = cloudData[0];
      }

      let currentLocalIdx = 150;
      let currentLocalWord = '';
      let currentLocalUp = 0;
      try {
        const sIdx = localStorage.getItem('b1_anki_review_last_index');
        const sWord = localStorage.getItem('b1_anki_review_last_word');
        const sUp = localStorage.getItem('b1_anki_review_last_updated');
        if (sIdx !== null) {
          const p = parseInt(sIdx, 10);
          if (!isNaN(p)) currentLocalIdx = p;
        }
        if (sWord) currentLocalWord = sWord;
        if (sUp) {
          const up = parseInt(sUp, 10);
          if (!isNaN(up)) currentLocalUp = up;
        }
      } catch (e) {}

      if (typeof forceIndex === 'number' && forceIndex >= 0) {
        currentLocalIdx = forceIndex;
        if (forceWord) currentLocalWord = forceWord;
        currentLocalUp = Date.now();
        localStorage.setItem('b1_anki_review_last_index', String(currentLocalIdx));
        localStorage.setItem('b1_anki_review_last_updated', String(currentLocalUp));
        if (currentLocalWord) localStorage.setItem('b1_anki_review_last_word', currentLocalWord);
      }

      const hasInit151 = localStorage.getItem('b1_anki_review_init_151_applied') === 'true';

      let finalIndex = currentLocalIdx;
      let finalWord = currentLocalWord;
      let finalUpdatedAt = currentLocalUp;

      if (!hasInit151 && (!cloudRecord || cloudRecord.index === 0 || !cloudRecord.index)) {
        finalIndex = 150;
        finalUpdatedAt = Date.now();
        localStorage.setItem('b1_anki_review_init_151_applied', 'true');
        localStorage.setItem('b1_anki_review_last_index', '150');
        localStorage.setItem('b1_anki_review_last_updated', String(finalUpdatedAt));
      } else if (cloudRecord && typeof cloudRecord.index === 'number') {
        const cloudUp = cloudRecord.updatedAt || 0;
        if (cloudUp > currentLocalUp && forceIndex === undefined) {
          finalIndex = cloudRecord.index;
          finalWord = cloudRecord.word || '';
          finalUpdatedAt = cloudUp;
          localStorage.setItem('b1_anki_review_last_index', String(finalIndex));
          localStorage.setItem('b1_anki_review_last_updated', String(finalUpdatedAt));
          if (finalWord) localStorage.setItem('b1_anki_review_last_word', finalWord);
        } else if (currentLocalUp > cloudUp || forceIndex !== undefined) {
          finalIndex = currentLocalIdx;
        }
      }

      setReviewPosition({ index: finalIndex, word: finalWord, updatedAt: finalUpdatedAt });

      const shouldPush = !cloudRecord || finalUpdatedAt > (cloudRecord.updatedAt || 0) || forceIndex !== undefined || !hasInit151;
      if (shouldPush) {
        try {
          await fetch(`/api/sync?code=${cleanCode}&type=ankii_review_pos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify([{ index: finalIndex, word: finalWord, updatedAt: finalUpdatedAt }]),
            cache: 'no-store'
          });
        } catch (postErr) {
          console.warn("Could not sync review position back to cloud:", postErr);
        }
      }

      return { success: true, index: finalIndex };
    } catch (err) {
      console.warn("Cloud review position sync error:", err);
      return { success: false, error: err.message };
    }
  };

  const reviewPosSyncTimeoutRef = useRef(null);
  const handleUpdateReviewPosition = useCallback((newIndex, wordStr) => {
    setReviewPosition({ index: newIndex, word: wordStr || '', updatedAt: Date.now() });
    if (reviewPosSyncTimeoutRef.current) clearTimeout(reviewPosSyncTimeoutRef.current);
    reviewPosSyncTimeoutRef.current = setTimeout(() => {
      if (syncCode && syncCode.trim().length >= 3) {
        syncReviewPositionWithCloud(syncCode, newIndex, wordStr);
      }
    }, 1500);
  }, [syncCode]);

  // Persistent Review List position for My List (synced across devices via Upstash KV)
  const [myListReviewPosition, setMyListReviewPosition] = useState(() => {
    try {
      const savedIdx = localStorage.getItem('b1_mylist_review_last_index');
      const savedWord = localStorage.getItem('b1_mylist_review_last_word') || '';
      const savedUp = localStorage.getItem('b1_mylist_review_last_updated');
      if (savedIdx !== null) {
        const parsed = parseInt(savedIdx, 10);
        return {
          index: isNaN(parsed) ? 0 : parsed,
          word: savedWord,
          updatedAt: savedUp ? parseInt(savedUp, 10) : 0
        };
      }
    } catch (e) {}
    return { index: 0, word: '', updatedAt: 0 };
  });

  const myListReviewPositionRef = useRef(myListReviewPosition);
  useEffect(() => {
    myListReviewPositionRef.current = myListReviewPosition;
  }, [myListReviewPosition]);

  const syncMyListReviewPositionWithCloud = async (codeVal, forceIndex, forceWord) => {
    if (!codeVal || codeVal.trim().length < 3) return { success: false, error: 'Sync code must be at least 3 characters.' };
    try {
      const cleanCode = codeVal.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const res = await fetch(`/api/sync?code=${cleanCode}&type=mylist_review_pos&t=${Date.now()}`, {
        cache: 'no-store'
      });
      if (!res.ok) {
        return { success: false, error: `Cloud fetch failed: ${res.status}` };
      }
      const cloudData = await res.json();
      let cloudRecord = null;
      if (Array.isArray(cloudData) && cloudData.length > 0) {
        cloudRecord = cloudData[0];
      }

      let currentLocalIdx = 0;
      let currentLocalWord = '';
      let currentLocalUp = 0;
      try {
        const sIdx = localStorage.getItem('b1_mylist_review_last_index');
        const sWord = localStorage.getItem('b1_mylist_review_last_word');
        const sUp = localStorage.getItem('b1_mylist_review_last_updated');
        if (sIdx !== null) {
          const p = parseInt(sIdx, 10);
          if (!isNaN(p)) currentLocalIdx = p;
        }
        if (sWord) currentLocalWord = sWord;
        if (sUp) {
          const up = parseInt(sUp, 10);
          if (!isNaN(up)) currentLocalUp = up;
        }
      } catch (e) {}

      if (typeof forceIndex === 'number' && forceIndex >= 0) {
        currentLocalIdx = forceIndex;
        if (forceWord !== undefined) currentLocalWord = forceWord || '';
        currentLocalUp = Date.now();
        localStorage.setItem('b1_mylist_review_last_index', String(currentLocalIdx));
        localStorage.setItem('b1_mylist_review_last_updated', String(currentLocalUp));
        localStorage.setItem('b1_mylist_review_last_word', currentLocalWord);
      }

      let finalIndex = currentLocalIdx;
      let finalWord = currentLocalWord;
      let finalUpdatedAt = currentLocalUp;

      if (cloudRecord && typeof cloudRecord.index === 'number') {
        const cloudUp = cloudRecord.updatedAt || 0;
        if (cloudUp > currentLocalUp && forceIndex === undefined) {
          finalIndex = cloudRecord.index;
          finalWord = cloudRecord.word || '';
          finalUpdatedAt = cloudUp;
          localStorage.setItem('b1_mylist_review_last_index', String(finalIndex));
          localStorage.setItem('b1_mylist_review_last_updated', String(finalUpdatedAt));
          localStorage.setItem('b1_mylist_review_last_word', finalWord);
        } else if (currentLocalUp > cloudUp || forceIndex !== undefined) {
          finalIndex = currentLocalIdx;
        }
      }

      setMyListReviewPosition({ index: finalIndex, word: finalWord, updatedAt: finalUpdatedAt });

      const shouldPush = !cloudRecord || finalUpdatedAt > (cloudRecord.updatedAt || 0) || forceIndex !== undefined;
      if (shouldPush) {
        try {
          await fetch(`/api/sync?code=${cleanCode}&type=mylist_review_pos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify([{ index: finalIndex, word: finalWord, updatedAt: finalUpdatedAt }]),
            cache: 'no-store'
          });
        } catch (postErr) {
          console.warn("Could not sync My List review position back to cloud:", postErr);
        }
      }

      return { success: true, index: finalIndex };
    } catch (err) {
      console.warn("Cloud My List review position sync error:", err);
      return { success: false, error: err.message };
    }
  };

  const myListReviewPosSyncTimeoutRef = useRef(null);
  const handleUpdateMyListReviewPosition = useCallback((newIndex, wordStr) => {
    setMyListReviewPosition({ index: newIndex, word: wordStr || '', updatedAt: Date.now() });
    if (myListReviewPosSyncTimeoutRef.current) clearTimeout(myListReviewPosSyncTimeoutRef.current);
    myListReviewPosSyncTimeoutRef.current = setTimeout(() => {
      if (syncCode && syncCode.trim().length >= 3) {
        syncMyListReviewPositionWithCloud(syncCode, newIndex, wordStr);
      }
    }, 1500);
  }, [syncCode]);

  const syncWordEditsWithCloud = async (codeVal, forceEdits) => {
    const cleanCode = (codeVal || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!cleanCode || cleanCode.length < 3) return;
    try {
      const res = await fetch(`/api/sync?code=${cleanCode}&type=word_edits&t=${Date.now()}`, { cache: 'no-store' });
      const cloudArr = res.ok ? await res.json() : [];
      const localObj = forceEdits || wordEditsRef.current || {};
      const mergedObj = { ...localObj };
      let cloudNeedsUpdate = false;

      if (Array.isArray(cloudArr)) {
        cloudArr.forEach(entry => {
          if (!entry || !entry.key) return;
          const localEntry = mergedObj[entry.key];
          if (!localEntry || (entry.updatedAt || 0) > (localEntry.updatedAt || 0)) {
            mergedObj[entry.key] = {
              word: entry.word,
              meaning: entry.meaning,
              updatedAt: entry.updatedAt || Date.now()
            };
          }
        });
        const cloudKeys = new Map(cloudArr.filter(e => e?.key).map(e => [e.key, e.updatedAt || 0]));
        Object.entries(mergedObj).forEach(([k, v]) => {
          if (!cloudKeys.has(k) || (v.updatedAt || 0) > (cloudKeys.get(k) || 0)) {
            cloudNeedsUpdate = true;
          }
        });
      } else if (Object.keys(mergedObj).length > 0) {
        cloudNeedsUpdate = true;
      }

      setWordEdits(mergedObj);
      saveWordEdits(mergedObj);

      if (cloudNeedsUpdate || forceEdits) {
        const payload = Object.entries(mergedObj).map(([key, val]) => ({
          key,
          word: val.word,
          meaning: val.meaning,
          updatedAt: val.updatedAt || Date.now()
        }));
        await fetch(`/api/sync?code=${cleanCode}&type=word_edits`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }
    } catch (err) {
      console.warn('Cloud word edits sync error:', err);
    }
  };

  const syncCustomWordsWithCloud = async (codeVal, forceList) => {
    const cleanCode = (codeVal || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!cleanCode || cleanCode.length < 3) return;
    try {
      if (Array.isArray(forceList)) {
        setCustomWords(forceList);
        saveCustomWords(forceList);
        await fetch(`/api/sync?code=${cleanCode}&type=custom_words`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(forceList)
        });
        return;
      }

      const res = await fetch(`/api/sync?code=${cleanCode}&type=custom_words&t=${Date.now()}`, { cache: 'no-store' });
      const cloudArr = res.ok ? await res.json() : [];
      const localArr = Array.isArray(customWordsRef.current) ? customWordsRef.current : [];
      const mergedMap = new Map();
      const getItemKey = (item) => item.id || `${item.category || 'nouns'}:${String(item.word || '').toLowerCase().trim()}`;

      if (Array.isArray(cloudArr)) {
        cloudArr.forEach(entry => {
          const norm = normalizeCustomWord(entry);
          if (!norm) return;
          const k = getItemKey(norm);
          const existing = mergedMap.get(k);
          if (!existing || (norm.createdAt || 0) > (existing.createdAt || 0)) {
            mergedMap.set(k, norm);
          }
        });
      }

      let cloudNeedsUpdate = false;
      localArr.forEach(entry => {
        const norm = normalizeCustomWord(entry);
        if (!norm) return;
        const k = getItemKey(norm);
        const existing = mergedMap.get(k);
        if (!existing || (norm.createdAt || 0) > (existing.createdAt || 0)) {
          mergedMap.set(k, norm);
          cloudNeedsUpdate = true;
        }
      });

      const mergedList = Array.from(mergedMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setCustomWords(mergedList);
      saveCustomWords(mergedList);

      if (cloudNeedsUpdate) {
        await fetch(`/api/sync?code=${cleanCode}&type=custom_words`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(mergedList)
        });
      }
    } catch (err) {
      console.warn('Cloud custom words sync error:', err);
    }
  };

  const syncDeletedTechTermsWithCloud = async (codeVal, forceList) => {
    const cleanCode = (codeVal || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!cleanCode || cleanCode.length < 3) return;
    try {
      if (Array.isArray(forceList)) {
        setDeletedTechTerms(forceList);
        saveDeletedTechTerms(forceList);
        await fetch(`/api/sync?code=${cleanCode}&type=deleted_tech_terms`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(forceList)
        });
        return;
      }

      const res = await fetch(`/api/sync?code=${cleanCode}&type=deleted_tech_terms&t=${Date.now()}`, { cache: 'no-store' });
      const cloudArr = res.ok ? await res.json() : [];
      const localArr = Array.isArray(deletedTechTermsRef.current) ? deletedTechTermsRef.current : [];
      const cloudSet = new Set(Array.isArray(cloudArr) ? cloudArr.filter(v => typeof v === 'string' && v.trim()) : []);
      const unionSet = new Set(cloudSet);
      let cloudNeedsUpdate = false;
      localArr.forEach(k => {
        if (typeof k === 'string' && k.trim() && !cloudSet.has(k)) {
          unionSet.add(k);
          cloudNeedsUpdate = true;
        }
      });

      const mergedList = Array.from(unionSet);
      setDeletedTechTerms(mergedList);
      saveDeletedTechTerms(mergedList);

      if (cloudNeedsUpdate) {
        await fetch(`/api/sync?code=${cleanCode}&type=deleted_tech_terms`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(mergedList)
        });
      }
    } catch (err) {
      console.warn('Cloud deleted tech terms sync error:', err);
    }
  };

  const syncSpeakingStatsWithCloud = async (codeVal, forceList) => {
    const cleanCode = (codeVal || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!cleanCode || cleanCode.length < 3) return;
    try {
      if (Array.isArray(forceList)) {
        const trimmed = forceList.slice(0, 1000);
        setSpeakingHistory(trimmed);
        saveSpeakingStatsHistory(trimmed);
        await fetch(`/api/sync?code=${cleanCode}&type=speaking_stats`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(trimmed)
        });
        return;
      }

      const res = await fetch(`/api/sync?code=${cleanCode}&type=speaking_stats&t=${Date.now()}`, { cache: 'no-store' });
      const cloudArr = res.ok ? await res.json() : [];
      const localArr = Array.isArray(speakingHistoryRef.current) ? speakingHistoryRef.current : [];
      const mergedMap = new Map();

      if (Array.isArray(cloudArr)) {
        cloudArr.forEach(entry => {
          if (entry && entry.id) mergedMap.set(entry.id, entry);
        });
      }

      let cloudNeedsUpdate = false;
      localArr.forEach(entry => {
        if (entry && entry.id && !mergedMap.has(entry.id)) {
          mergedMap.set(entry.id, entry);
          cloudNeedsUpdate = true;
        }
      });

      const mergedList = Array.from(mergedMap.values())
        .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
        .slice(0, 1000);
      setSpeakingHistory(mergedList);
      saveSpeakingStatsHistory(mergedList);

      if (cloudNeedsUpdate) {
        await fetch(`/api/sync?code=${cleanCode}&type=speaking_stats`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(mergedList)
        });
      }
    } catch (err) {
      console.warn('Cloud speaking stats sync error:', err);
    }
  };

  const syncPracticeLogsWithCloud = async (codeVal, forceMap) => {
    const cleanCode = (codeVal || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!cleanCode || cleanCode.length < 3) return;
    try {
      if (forceMap && typeof forceMap === 'object') {
        setPracticeLogs(forceMap);
        savePracticeLogs(forceMap);
        const payload = Object.values(forceMap);
        await fetch(`/api/sync?code=${cleanCode}&type=practice_logs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        return;
      }

      const res = await fetch(`/api/sync?code=${cleanCode}&type=practice_logs&t=${Date.now()}`, { cache: 'no-store' });
      const cloudArr = res.ok ? await res.json() : [];
      const localMap = practiceLogsRef.current || {};
      const mergedMap = { ...localMap };

      if (Array.isArray(cloudArr)) {
        cloudArr.forEach(entry => {
          if (!entry || !entry.date) return;
          const norm = normalizeDayLog(entry.date, entry);
          const existing = mergedMap[entry.date];
          if (!existing || (norm.updatedAt || 0) > (existing.updatedAt || 0)) {
            mergedMap[entry.date] = norm;
          }
        });
      }

      const cloudUpdatedMap = new Map(
        Array.isArray(cloudArr)
          ? cloudArr.filter(e => e?.date).map(e => [e.date, e.updatedAt || 0])
          : []
      );
      let cloudNeedsUpdate = false;
      Object.entries(mergedMap).forEach(([dk, val]) => {
        if (!cloudUpdatedMap.has(dk) || (val.updatedAt || 0) > (cloudUpdatedMap.get(dk) || 0)) {
          cloudNeedsUpdate = true;
        }
      });

      setPracticeLogs(mergedMap);
      savePracticeLogs(mergedMap);

      if (cloudNeedsUpdate) {
        await fetch(`/api/sync?code=${cleanCode}&type=practice_logs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.values(mergedMap))
        });
      }
    } catch (err) {
      console.warn('Cloud practice logs sync error:', err);
    }
  };

  useEffect(() => {
    const handleSpeakingStatsUpdated = (e) => {
      const nextList = Array.isArray(e?.detail?.list) ? e.detail.list : loadSpeakingStatsHistory();
      setSpeakingHistory(nextList);
      if (syncCode && syncCode.trim().length >= 3) {
        syncSpeakingStatsWithCloud(syncCode, nextList);
      }
    };
    window.addEventListener(SPEAKING_STATS_UPDATED_EVENT, handleSpeakingStatsUpdated);
    return () => window.removeEventListener(SPEAKING_STATS_UPDATED_EVENT, handleSpeakingStatsUpdated);
  }, [syncCode]);

  // Initial cloud sync on load
  useEffect(() => {
    if (syncCode) {
      syncWithCloud(syncCode);
      syncDeletedWithCloud(syncCode);
      syncArchivedDeletedWithCloud(syncCode);
      syncDeletedVerbsWithCloud(syncCode);
      syncReviewPositionWithCloud(syncCode);
      syncMyListReviewPositionWithCloud(syncCode);
      syncWordEditsWithCloud(syncCode);
      syncCustomWordsWithCloud(syncCode);
      syncDeletedTechTermsWithCloud(syncCode);
      syncSpeakingStatsWithCloud(syncCode);
      syncPracticeLogsWithCloud(syncCode);
    }

    // Try loading local backup from project directory if deletedWords is empty on mount
    fetch('/api/backup-deleted')
      .then(res => res.ok ? res.json() : [])
      .then(data => {
        if (Array.isArray(data) && data.length > 0) {
          skipNextDeletedUploadRef.current = true;
          setDeletedWords(prev => {
            if (prev.length === 0) return data;
            const mergedMap = new Map();
            prev.forEach(w => { if (typeof w === 'string') mergedMap.set(w.toLowerCase(), w); });
            data.forEach(w => { if (typeof w === 'string') mergedMap.set(w.toLowerCase(), w); });
            return Array.from(mergedMap.values());
          });
        }
      })
      .catch(() => {});

    // Try loading local backup from project directory if deletedVerbs is empty on mount
    fetch('/api/backup-deleted-verbs')
      .then(res => res.ok ? res.json() : [])
      .then(data => {
        if (Array.isArray(data) && data.length > 0) {
          skipNextDeletedVerbsUploadRef.current = true;
          setDeletedVerbs(prev => {
            if (prev.length === 0) return data;
            const mergedMap = new Map();
            prev.forEach(w => { if (typeof w === 'string') mergedMap.set(w.toLowerCase(), w); });
            data.forEach(w => { if (typeof w === 'string') mergedMap.set(w.toLowerCase(), w); });
            return Array.from(mergedMap.values());
          });
        }
      })
      .catch(() => {});

    // Try loading local backup for myList from project directory if myList is empty on mount
    fetch('/api/backup-mylist')
      .then(res => res.ok ? res.json() : [])
      .then(data => {
        if (Array.isArray(data) && data.length > 0) {
          setMyList(prev => (prev.length === 0 ? data : prev));
        }
      })
      .catch(() => {});
  }, []);

  // Auto-sync when tab gains focus or becomes visible (e.g. switching between phone & desktop)
  useEffect(() => {
    if (!syncCode || syncCode.trim().length < 3) return;

    const handleWindowFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        syncWithCloud(syncCode);
        syncDeletedWithCloud(syncCode);
        syncDeletedVerbsWithCloud(syncCode);
        syncReviewPositionWithCloud(syncCode);
        syncMyListReviewPositionWithCloud(syncCode);
      }
    };

    window.addEventListener('focus', handleWindowFocusOrVisible);
    document.addEventListener('visibilitychange', handleWindowFocusOrVisible);

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncWithCloud(syncCode);
        syncDeletedWithCloud(syncCode);
        syncDeletedVerbsWithCloud(syncCode);
        syncReviewPositionWithCloud(syncCode);
        syncMyListReviewPositionWithCloud(syncCode);
      }
    }, 45000);

    return () => {
      window.removeEventListener('focus', handleWindowFocusOrVisible);
      document.removeEventListener('visibilitychange', handleWindowFocusOrVisible);
      clearInterval(interval);
    };
  }, [syncCode]);

  // Auto-sync when switching active tab to Ankii Speaking, Verb Tenses, or My List
  useEffect(() => {
    if (activeTab === 'ankii-speaking' && syncCode && syncCode.trim().length >= 3) {
      syncDeletedWithCloud(syncCode);
      syncArchivedDeletedWithCloud(syncCode);
      syncReviewPositionWithCloud(syncCode);
    } else if (activeTab === 'verb-tenses' && syncCode && syncCode.trim().length >= 3) {
      syncDeletedVerbsWithCloud(syncCode);
    } else if (activeTab === 'mylist' && syncCode && syncCode.trim().length >= 3) {
      syncWithCloud(syncCode);
      syncMyListReviewPositionWithCloud(syncCode);
    }
  }, [activeTab, syncCode]);

  // Save deleted words locally, update real-time file copy in project directory, and auto-upload to cloud if syncCode is set
  useEffect(() => {
    localStorage.setItem('b1_anki_speaking_deleted_words', JSON.stringify(deletedWords));
    if (deletedWords.length > 0) {
      localStorage.setItem('b1_anki_speaking_deleted_words_backup', JSON.stringify(deletedWords));
    }

    // Real-time copy kept in project directory (deleted_words_backup.json)
    fetch('/api/backup-deleted', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(deletedWords)
    }).catch(() => {});
    tryAutoSyncToDirectory('deleted_words_backup.json', deletedWords);

    if (!isDeletedMountedRef.current) {
      isDeletedMountedRef.current = true;
      return;
    }

    if (skipNextDeletedUploadRef.current) {
      skipNextDeletedUploadRef.current = false;
      return;
    }

    if (syncCode && syncCode.trim().length >= 3) {
      const cleanCode = syncCode.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      fetch(`/api/sync?code=${cleanCode}&type=ankii_deleted`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(deletedWords),
        cache: 'no-store'
      }).catch(err => console.warn("Failed to auto-upload deleted words:", err));
    }
  }, [deletedWords, syncCode]);

  // All Tech Terms (built-in + custom, with word edits applied) for cross-syncing deletions
  const allTechTermsList = useMemo(() => {
    return applyWordEditsToList(
      mergeCustomWordsIntoList(TECH_TERMS_DATA, customWords, 'tech'),
      wordEdits
    );
  }, [customWords, wordEdits]);

  const findMatchingTechTermKeys = useCallback((word) => {
    if (!word) return [];
    const lower = String(word).toLowerCase().trim();
    const keys = [];
    allTechTermsList.forEach(item => {
      const w = String(item.word || '').toLowerCase().trim();
      const orig = String(item._originalWord || '').toLowerCase().trim();
      if (w === lower || (orig && orig === lower)) {
        const key = getWordEditKey(item);
        if (key && !keys.includes(key)) keys.push(key);
      }
    });
    return keys;
  }, [allTechTermsList]);

  // Retrospectively (and continuously) ensure any Tech Term deleted in Ankii Speaking
  // (in either the 1st Deleted List or 2nd Archived Deleted List) is also removed from Tech Words WordList.
  useEffect(() => {
    if (allTechTermsList.length === 0) return;
    const deletedSet = new Set();
    (deletedWords || []).forEach(w => {
      const s = typeof w === 'string' ? w : (w?.word || '');
      if (s) deletedSet.add(s.toLowerCase().trim());
    });
    (archivedDeletedWords || []).forEach(w => {
      const s = typeof w === 'string' ? w : (w?.word || '');
      if (s) deletedSet.add(s.toLowerCase().trim());
    });
    if (deletedSet.size === 0) return;

    const current = deletedTechTermsRef.current || [];
    const currentSet = new Set(current);
    const toAdd = [];

    allTechTermsList.forEach(item => {
      const w = String(item.word || '').toLowerCase().trim();
      const orig = String(item._originalWord || '').toLowerCase().trim();
      if (deletedSet.has(w) || (orig && deletedSet.has(orig))) {
        const key = getWordEditKey(item);
        if (key && !currentSet.has(key)) {
          currentSet.add(key);
          toAdd.push(key);
        }
      }
    });

    if (toAdd.length > 0) {
      const nextList = [...current, ...toAdd];
      setDeletedTechTerms(nextList);
      saveDeletedTechTerms(nextList);
      if (syncCode && syncCode.trim().length >= 3) {
        syncDeletedTechTermsWithCloud(syncCode, nextList);
      }
    }
  }, [deletedWords, archivedDeletedWords, allTechTermsList, syncCode]);

  const handleDeleteAnkiiWord = (word) => {
    if (!word) return;
    setDeletedWords(prev => {
      if (prev.some(w => w.toLowerCase() === word.toLowerCase())) return prev;
      return [...prev, word];
    });
    const matchedKeys = findMatchingTechTermKeys(word);
    if (matchedKeys.length > 0) {
      const current = deletedTechTermsRef.current || [];
      const currentSet = new Set(current);
      const toAdd = matchedKeys.filter(k => !currentSet.has(k));
      if (toAdd.length > 0) {
        const nextList = [...current, ...toAdd];
        setDeletedTechTerms(nextList);
        saveDeletedTechTerms(nextList);
        if (syncCode && syncCode.trim().length >= 3) {
          syncDeletedTechTermsWithCloud(syncCode, nextList);
        }
      }
    }
  };

  const handleRestoreAnkiiWord = (word) => {
    if (!word) return;
    setDeletedWords(prev => prev.filter(w => w.toLowerCase() !== word.toLowerCase()));
    const matchedKeys = findMatchingTechTermKeys(word);
    if (matchedKeys.length > 0) {
      const matchedSet = new Set(matchedKeys);
      const current = deletedTechTermsRef.current || [];
      const nextList = current.filter(k => !matchedSet.has(k));
      if (nextList.length !== current.length) {
        setDeletedTechTerms(nextList);
        saveDeletedTechTerms(nextList);
        if (syncCode && syncCode.trim().length >= 3) {
          syncDeletedTechTermsWithCloud(syncCode, nextList);
        }
      }
    }
  };

  const handleArchiveAnkiiDeletedWord = (word) => {
    if (!word) return;
    const lower = word.toLowerCase();
    const currentArchived = archivedDeletedWordsRef.current || [];
    if (!currentArchived.some(w => w.toLowerCase() === lower)) {
      const nextArchived = [...currentArchived, word];
      setArchivedDeletedWords(nextArchived);
      localStorage.setItem('b1_anki_speaking_archived_deleted_words', JSON.stringify(nextArchived));
      if (syncCode && syncCode.trim().length >= 3) {
        syncArchivedDeletedWithCloud(syncCode, nextArchived);
      }
    }
    setDeletedWords(prev => prev.filter(w => w.toLowerCase() !== lower));
  };

  const handleRestoreArchivedAnkiiWord = (word) => {
    if (!word) return;
    const lower = word.toLowerCase();
    const nextArchived = (archivedDeletedWordsRef.current || []).filter(w => w.toLowerCase() !== lower);
    setArchivedDeletedWords(nextArchived);
    localStorage.setItem('b1_anki_speaking_archived_deleted_words', JSON.stringify(nextArchived));
    if (syncCode && syncCode.trim().length >= 3) {
      syncArchivedDeletedWithCloud(syncCode, nextArchived);
    }
  };

  const handleImportDeletedWords = (importedList) => {
    if (!Array.isArray(importedList)) return;
    setDeletedWords(prev => {
      const mergedMap = new Map();
      prev.forEach(w => { if (typeof w === 'string') mergedMap.set(w.toLowerCase(), w); });
      importedList.forEach(w => { if (typeof w === 'string') mergedMap.set(w.toLowerCase(), w); });
      return Array.from(mergedMap.values());
    });
  };

  const handleRestoreAllAnkiiDeleted = () => {
    setDeletedWords([]);
    localStorage.removeItem('b1_anki_speaking_deleted_words');
    fetch('/api/backup-deleted', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([])
    }).catch(() => {});
    if (syncCode && syncCode.trim().length >= 3) {
      const cleanCode = syncCode.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      fetch(`/api/sync?code=${cleanCode}&type=ankii_deleted`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([]),
        cache: 'no-store'
      }).catch(() => {});
    }
  };

  // Persistent deleted verbs for Verb Tenses
  useEffect(() => {
    localStorage.setItem('b1_verb_tenses_deleted_words', JSON.stringify(deletedVerbs));
    if (deletedVerbs.length > 0) {
      localStorage.setItem('b1_verb_tenses_deleted_words_backup', JSON.stringify(deletedVerbs));
    }

    // Real-time copy kept in project directory (deleted_verbs_backup.json)
    fetch('/api/backup-deleted-verbs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(deletedVerbs)
    }).catch(() => {});
    tryAutoSyncToDirectory('deleted_verbs_backup.json', deletedVerbs);

    if (!isDeletedVerbsMountedRef.current) {
      isDeletedVerbsMountedRef.current = true;
      return;
    }

    if (skipNextDeletedVerbsUploadRef.current) {
      skipNextDeletedVerbsUploadRef.current = false;
      return;
    }

    if (syncCode && syncCode.trim().length >= 3) {
      const cleanCode = syncCode.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      fetch(`/api/sync?code=${cleanCode}&type=verb_tenses_deleted`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(deletedVerbs),
        cache: 'no-store'
      }).catch(err => console.warn("Failed to auto-upload deleted verbs:", err));
    }
  }, [deletedVerbs, syncCode]);

  const handleDeleteVerb = (word) => {
    if (!word) return;
    setDeletedVerbs(prev => {
      if (prev.some(w => w.toLowerCase() === word.toLowerCase())) return prev;
      return [...prev, word];
    });
  };

  const handleRestoreVerb = (word) => {
    if (!word) return;
    setDeletedVerbs(prev => prev.filter(w => w.toLowerCase() !== word.toLowerCase()));
  };

  const handleImportDeletedVerbs = (importedList) => {
    if (!Array.isArray(importedList)) return;
    setDeletedVerbs(prev => {
      const mergedMap = new Map();
      prev.forEach(w => { if (typeof w === 'string') mergedMap.set(w.toLowerCase(), w); });
      importedList.forEach(w => { if (typeof w === 'string') mergedMap.set(w.toLowerCase(), w); });
      return Array.from(mergedMap.values());
    });
  };

  const handleRestoreAllDeletedVerbs = () => {
    setDeletedVerbs([]);
    localStorage.removeItem('b1_verb_tenses_deleted_words');
    fetch('/api/backup-deleted-verbs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([])
    }).catch(() => {});
    if (syncCode && syncCode.trim().length >= 3) {
      const cleanCode = syncCode.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      fetch(`/api/sync?code=${cleanCode}&type=verb_tenses_deleted`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([]),
        cache: 'no-store'
      }).catch(() => {});
    }
  };

  // Save list to local storage and sync to cloud if code is set
  useEffect(() => {
    localStorage.setItem('b1_my_list', JSON.stringify(myList));
    if (Array.isArray(myList) && myList.length > 0) {
      localStorage.setItem('b1_my_list_backup', JSON.stringify(myList));
    }

    // Real-time copy kept in project directory (my_list_backup.json)
    fetch('/api/backup-mylist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(myList)
    }).catch(() => {});
    tryAutoSyncToDirectory('my_list_backup.json', myList);

    // Ignore the very first run on component mount to prevent stale local cache from overwriting fresh cloud data
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      return;
    }

    // Skip uploading if this update was triggered by a cloud pull
    if (skipNextUploadRef.current) {
      skipNextUploadRef.current = false;
      return;
    }

    if (syncCode) {
      const cleanCode = syncCode.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const uploadList = async () => {
        setSyncStatus('syncing');
        try {
          const res = await fetch(`/api/sync?code=${cleanCode}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(myList),
            cache: 'no-store'
          });
          if (!res.ok) throw new Error(await res.text());
          setSyncStatus('success');
          setSyncError('');
        } catch (err) {
          console.error("Failed to auto-upload to cloud:", err);
          setSyncStatus('error');
          setSyncError(err.message || 'Auto-upload failed');
        }
      };
      uploadList();
    }
  }, [myList, syncCode]);

  const handleToggleMyList = (wordItem, forceAdd = false) => {
    if (isAnonymous) {
      alert("Bookmarking (My List) features are disabled in Anonymous Mode.");
      return;
    }
    const existsIndex = myList.findIndex(item => item.word.toLowerCase() === wordItem.word.toLowerCase());
    if (existsIndex !== -1 && !forceAdd) {
      setMyList(myList.filter((_, idx) => idx !== existsIndex));
    } else if (existsIndex !== -1 && forceAdd) {
      const updated = [...myList];
      updated[existsIndex] = {
        ...updated[existsIndex],
        ...wordItem
      };
      setMyList(updated);
    } else {
      setMyList([...myList, {
        word: wordItem.word,
        meaning: wordItem.meaning,
        category: wordItem.category || 'nouns',
        conjugation: wordItem.conjugation || '',
        examples: wordItem.examples || [],
        isCustom: wordItem.isCustom || false
      }]);
    }
  };

  const handleEditWord = useCallback((originalItem, { word, meaning }) => {
    const newWord = (word || '').trim();
    const newMeaning = (meaning || '').trim();
    if (!newWord || !originalItem) return;

    const origKey = getWordEditKey(originalItem);
    if (!origKey) return;

    const nextEdits = {
      ...(wordEditsRef.current || {}),
      [origKey]: {
        word: newWord,
        meaning: newMeaning,
        updatedAt: Date.now()
      }
    };
    setWordEdits(nextEdits);
    saveWordEdits(nextEdits);
    if (syncCode && syncCode.trim().length >= 3) {
      syncWordEditsWithCloud(syncCode, nextEdits);
    }

    const oldWordLower = (originalItem.word || '').toLowerCase().trim();
    setMyList(prev => {
      let changed = false;
      const updated = prev.map(item => {
        const itemKey = getWordEditKey(item);
        const itemWordLower = (item.word || '').toLowerCase().trim();
        if (itemKey === origKey || itemWordLower === oldWordLower) {
          changed = true;
          return {
            ...item,
            _originalWord: item._originalWord || item.word,
            word: newWord,
            meaning: newMeaning,
            _isEdited: true
          };
        }
        return item;
      });
      return changed ? updated : prev;
    });
  }, [syncCode]);

  const handleResetWordEdit = useCallback((originalItem) => {
    const origKey = getWordEditKey(originalItem);
    if (!origKey) return;
    const nextEdits = { ...(wordEditsRef.current || {}) };
    if (!nextEdits[origKey]) return;
    delete nextEdits[origKey];
    setWordEdits(nextEdits);
    saveWordEdits(nextEdits);
    if (syncCode && syncCode.trim().length >= 3) {
      syncWordEditsWithCloud(syncCode, nextEdits);
    }
  }, [syncCode]);

  const handleAddCustomWord = useCallback((rawItem) => {
    const normalized = normalizeCustomWord(rawItem);
    if (!normalized) return null;
    const nextList = [normalized, ...(customWordsRef.current || [])];
    setCustomWords(nextList);
    saveCustomWords(nextList);
    if (syncCode && syncCode.trim().length >= 3) {
      syncCustomWordsWithCloud(syncCode, nextList);
    }
    return normalized;
  }, [syncCode]);

  const handleDeleteCustomWord = useCallback((id) => {
    if (!id) return;
    const nextList = (customWordsRef.current || []).filter(item => item.id !== id);
    setCustomWords(nextList);
    saveCustomWords(nextList);
    if (syncCode && syncCode.trim().length >= 3) {
      syncCustomWordsWithCloud(syncCode, nextList);
    }
  }, [syncCode]);

  const handleDeleteTechTerm = useCallback((item) => {
    if (!item) return;
    if (item.isCustom && item.id) {
      handleDeleteCustomWord(item.id);
      return;
    }
    const key = getWordEditKey(item);
    if (!key) return;
    const current = deletedTechTermsRef.current || [];
    if (current.includes(key)) return;
    const nextList = [...current, key];
    setDeletedTechTerms(nextList);
    saveDeletedTechTerms(nextList);
    if (syncCode && syncCode.trim().length >= 3) {
      syncDeletedTechTermsWithCloud(syncCode, nextList);
    }
  }, [syncCode, handleDeleteCustomWord]);

  const handleRestoreTechTerm = useCallback((wordKey) => {
    if (!wordKey) return;
    const nextList = (deletedTechTermsRef.current || []).filter(k => k !== wordKey);
    setDeletedTechTerms(nextList);
    saveDeletedTechTerms(nextList);
    if (syncCode && syncCode.trim().length >= 3) {
      syncDeletedTechTermsWithCloud(syncCode, nextList);
    }
  }, [syncCode]);

  const handleDeleteSpeakingSession = useCallback((id) => {
    if (!id) return;
    const nextList = (speakingHistoryRef.current || []).filter(item => item.id !== id);
    setSpeakingHistory(nextList);
    saveSpeakingStatsHistory(nextList);
    if (syncCode && syncCode.trim().length >= 3) {
      syncSpeakingStatsWithCloud(syncCode, nextList);
    }
  }, [syncCode]);

  const handleClearSpeakingHistory = useCallback(() => {
    setSpeakingHistory([]);
    saveSpeakingStatsHistory([]);
    if (syncCode && syncCode.trim().length >= 3) {
      syncSpeakingStatsWithCloud(syncCode, []);
    }
  }, [syncCode]);

  const handleRefreshSpeakingStats = useCallback(async () => {
    setSpeakingHistory(loadSpeakingStatsHistory());
    if (syncCode && syncCode.trim().length >= 3) {
      await syncSpeakingStatsWithCloud(syncCode);
    }
  }, [syncCode]);

  const handleUpdateDayLog = useCallback((dateKey, patch) => {
    if (!dateKey || !patch) return;
    const currentMap = practiceLogsRef.current || {};
    const existing = normalizeDayLog(dateKey, currentMap[dateKey]);
    const updated = normalizeDayLog(dateKey, {
      ...existing,
      ...patch,
      updatedAt: Date.now()
    });
    const nextMap = {
      ...currentMap,
      [dateKey]: updated
    };
    setPracticeLogs(nextMap);
    savePracticeLogs(nextMap);
    if (syncCode && syncCode.trim().length >= 3) {
      syncPracticeLogsWithCloud(syncCode, nextMap);
    }
  }, [syncCode]);

  const handleImportMyList = (importedList) => {
    setMyList(prevList => {
      const mergedMap = new Map();
      prevList.forEach(item => mergedMap.set(item.word.toLowerCase(), item));
      importedList.forEach(item => {
        if (item && item.word) {
          mergedMap.set(item.word.toLowerCase(), {
            word: item.word,
            meaning: item.meaning || '',
            category: item.category || 'nouns',
            conjugation: item.conjugation || '',
            examples: item.examples || [],
            isCustom: item.isCustom || false
          });
        }
      });
      return Array.from(mergedMap.values());
    });
  };

  // Double-click selection popover states
  const [doubleClickedText, setDoubleClickedText] = useState('');
  const [doubleClickPosition, setDoubleClickPosition] = useState({ x: 0, y: 0 });
  const [quickMeaning, setQuickMeaning] = useState('');
  const [quickCategory, setQuickCategory] = useState('nouns');

  // Reset fields on new double click selection
  useEffect(() => {
    if (doubleClickedText) {
      setQuickMeaning('');
      setQuickCategory('nouns');
    }
  }, [doubleClickedText]);

  const longPressTimerRef = useRef(null);
  const touchStartPosRef = useRef({ x: 0, y: 0 });
  const isLongPressTriggeredRef = useRef(false);
  const lastSelectionTimeRef = useRef(0);

  // Helper to extract word under touch point (for mobile long-press)
  const getWordAtPoint = (x, y) => {
    let range = null;
    if (document.caretRangeFromPoint) {
      range = document.caretRangeFromPoint(x, y);
    } else if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(x, y);
      if (pos && pos.offsetNode) {
        range = document.createRange();
        range.setStart(pos.offsetNode, pos.offset);
        range.collapse(true);
      }
    }
    if (!range || !range.startContainer) return null;

    let node = range.startContainer;
    let offset = range.startOffset;

    if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.childNodes && node.childNodes[offset]) {
        node = node.childNodes[offset];
        offset = 0;
      }
    }

    if (node.nodeType !== Node.TEXT_NODE) return null;
    const text = node.textContent;
    if (!text) return null;

    const isWordChar = (c) => /[a-zA-ZäöüÄÖÜß\-]/.test(c);
    let start = offset;
    let end = offset;

    if (start > 0 && !isWordChar(text[start]) && isWordChar(text[start - 1])) {
      start--;
      end--;
    }

    while (start > 0 && isWordChar(text[start - 1])) {
      start--;
    }
    while (end < text.length && isWordChar(text[end])) {
      end++;
    }

    const word = text.slice(start, end).trim();
    if (!word || word.length < 2) return null;

    return { word, node, start, end };
  };

  // Mobile Touch Listener (long press & double-tap selection on iOS / Android)
  useEffect(() => {
    if (isAnonymous) return;

    const handleTouchStart = (e) => {
      const touch = e.touches[0];
      if (!touch) return;

      const targetTag = e.target.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') {
        return;
      }
      if (activeTab === 'ankii-speaking' || activeTab === 'verb-tenses' || e.target.closest('.ankii-speaking-card') || e.target.closest('.ankii-speaking-container')) {
        return;
      }
      if (e.target.closest('button') || e.target.closest('.sound-btn') || e.target.closest('#double-click-popover')) {
        return;
      }

      touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };
      isLongPressTriggeredRef.current = false;

      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }

      longPressTimerRef.current = setTimeout(() => {
        const found = getWordAtPoint(touchStartPosRef.current.x, touchStartPosRef.current.y);
        if (found && found.word) {
          isLongPressTriggeredRef.current = true;
          lastSelectionTimeRef.current = Date.now();

          // Visually select the word
          try {
            const sel = window.getSelection();
            const r = document.createRange();
            r.setStart(found.node, found.start);
            r.setEnd(found.node, found.end);
            sel.removeAllRanges();
            sel.addRange(r);
          } catch (err) {}

          if (navigator.vibrate) {
            try { navigator.vibrate(40); } catch (vErr) {}
          }

          setDoubleClickedText(found.word);
          setDoubleClickPosition({
            x: touchStartPosRef.current.x,
            y: touchStartPosRef.current.y
          });
        }
      }, 450);
    };

    const handleTouchMove = (e) => {
      if (!longPressTimerRef.current) return;
      const touch = e.touches[0];
      if (!touch) return;
      const dx = Math.abs(touch.clientX - touchStartPosRef.current.x);
      const dy = Math.abs(touch.clientY - touchStartPosRef.current.y);
      if (dx > 10 || dy > 10) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };

    const handleTouchEnd = (e) => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }

      if (isLongPressTriggeredRef.current) {
        if (e.cancelable) {
          e.preventDefault();
        }
        setTimeout(() => {
          isLongPressTriggeredRef.current = false;
        }, 500);
        return;
      }

      const targetTag = e.target.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') {
        return;
      }
      if (activeTab === 'ankii-speaking' || activeTab === 'verb-tenses' || e.target.closest('.ankii-speaking-card') || e.target.closest('.ankii-speaking-container')) {
        return;
      }
      if (e.target.closest('#double-click-popover') || e.target.closest('#popover-backdrop')) {
        return;
      }

      // Check if iOS selected text via native tap/selection
      setTimeout(() => {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) return;
        const text = selection.toString().trim();
        if (text && text.length > 1 && !/\d/.test(text) && text.split(/\s+/).length <= 3) {
          const range = selection.getRangeAt(0);
          const rect = range.getBoundingClientRect();
          lastSelectionTimeRef.current = Date.now();
          setDoubleClickedText(text);
          setDoubleClickPosition({
            x: rect.left + rect.width / 2,
            y: rect.bottom
          });
        }
      }, 100);
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: false });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }
    };
  }, [isAnonymous, activeTab]);

  // Global listener for double clicks to select words (desktop)
  useEffect(() => {
    const handleDblClick = (e) => {
      if (isAnonymous) return;

      // Ignore double-clicks inside input, select, textarea elements or in Ankii Speaking mode
      const targetTag = e.target.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') {
        return;
      }
      if (activeTab === 'ankii-speaking' || activeTab === 'verb-tenses' || e.target.closest('.ankii-speaking-card') || e.target.closest('.ankii-speaking-container')) {
        return;
      }
      if (e.target.closest('#double-click-popover')) {
        return;
      }

      // Defer reading selection to let Safari/WebKit update selection state asynchronously
      setTimeout(() => {
        const selection = window.getSelection();
        const text = selection ? selection.toString().trim() : '';
        // Allow only valid short word/phrases (1-3 words, no numbers, length > 1)
        if (text && text.length > 1 && !/\d/.test(text) && text.split(/\s+/).length <= 3) {
          lastSelectionTimeRef.current = Date.now();
          setDoubleClickedText(text);
          let x = e.clientX;
          let y = e.clientY;
          if (selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            const rect = range.getBoundingClientRect();
            if (rect.width > 0) {
              x = rect.left + rect.width / 2;
              y = rect.bottom;
            }
          }
          setDoubleClickPosition({ x, y });
        }
      }, 0);
    };
    window.addEventListener('dblclick', handleDblClick);
    return () => window.removeEventListener('dblclick', handleDblClick);
  }, [isAnonymous, activeTab]);

  // Global click outside listener to close the popup (desktop)
  useEffect(() => {
    const handleClickOutside = (e) => {
      // On mobile / tablet, the backdrop overlay handles clicks outside
      if (isMobileOrTablet) return;

      if (Date.now() - lastSelectionTimeRef.current < 600) {
        return;
      }
      const popover = document.getElementById('double-click-popover');
      if (popover && !popover.contains(e.target)) {
        setDoubleClickedText('');
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isMobileOrTablet]);

  // Look up if double clicked / selected word matches any official B1 vocabulary item
  const matchedWordInfo = useMemo(() => {
    if (!doubleClickedText) return null;
    const cleanQuery = doubleClickedText.toLowerCase().replace(/[^a-zäöüß]/g, '').trim();
    if (!cleanQuery) return null;

    const categories = ['nouns', 'verbs', 'adjectives', 'connectors', 'reflexive'];

    // Pass 1: Direct exact match
    for (let cat of categories) {
      const match = (vocabData[cat] || []).find(item => {
        const cleanWord = item.word.toLowerCase()
          .replace(/^(der\/die\/das|der|die|das|ein|eine|sich)\s+/i, '')
          .replace(/\(.*\)/g, '')
          .replace(/,.*$/, '')
          .trim();
        return cleanWord === cleanQuery || item.word.toLowerCase() === cleanQuery;
      });
      if (match) {
        return { ...match, category: cat };
      }
    }

    // Pass 2: Check conjugations or multi-word item parts
    for (let cat of categories) {
      const match = (vocabData[cat] || []).find(item => {
        if (item.conjugation) {
          const conjParts = item.conjugation.toLowerCase().replace(/[^a-zäöüß\s]/g, ' ').split(/\s+/);
          if (conjParts.includes(cleanQuery)) return true;
        }
        const cleanWord = item.word.toLowerCase()
          .replace(/^(der\/die\/das|der|die|das|ein|eine|sich)\s+/i, '')
          .replace(/\(.*\)/g, '')
          .replace(/,.*$/, '')
          .trim();
        return cleanWord.split(/\s+/).includes(cleanQuery);
      });
      if (match) {
        return { ...match, category: cat };
      }
    }

    return null;
  }, [doubleClickedText, vocabData]);

  // Save custom word from popover
  const handleQuickSave = (e) => {
    e.preventDefault();
    if (!doubleClickedText.trim() || !quickMeaning.trim()) return;

    const customItem = {
      word: doubleClickedText.trim(),
      meaning: quickMeaning.trim(),
      category: quickCategory,
      conjugation: '',
      examples: [],
      isCustom: true
    };

    handleToggleMyList(customItem, true);

    setDoubleClickedText('');
    setQuickMeaning('');
    setQuickCategory('nouns');
  };

  useEffect(() => {
    localStorage.setItem('b1_font_scale', fontScale.toString());
  }, [fontScale]);

  useEffect(() => {
    const loadVoices = () => {
      if ('speechSynthesis' in window) {
        const allVoices = window.speechSynthesis.getVoices();
        const matchedVoices = allVoices.filter(v => {
          const lang = v.lang.toLowerCase();
          return lang.startsWith('de') || lang.includes('de-') || lang.includes('de_') || lang.includes('ger') || lang.includes('deu') ||
                 lang.startsWith('en') || lang.includes('en-') || lang.includes('en_') || lang.includes('eng');
        });
        if (matchedVoices.length > 0) {
          setVoices(prev => {
            const isSame = prev.length === matchedVoices.length && prev.every((v, i) => v.name === matchedVoices[i].name);
            return isSame ? prev : matchedVoices;
          });

          const isIOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent);
          const savedVoice = localStorage.getItem('b1_selected_voice');
          const hasSavedVoice = matchedVoices.some(v => v.name === savedVoice);

          if (isIOS) {
            localStorage.removeItem('b1_selected_voice');
            setSelectedVoiceName('');
          } else if (!savedVoice || !hasSavedVoice) {
            const preferred = matchedVoices.find(v => {
              const nameLower = v.name.toLowerCase();
              const langLower = v.lang.toLowerCase();
              const isGerman = langLower.startsWith('de') || langLower.includes('de-') || langLower.includes('de_') || langLower.includes('ger') || langLower.includes('deu');
              return isGerman && (nameLower.includes('google') || nameLower.includes('siri') || nameLower.includes('neural')) && !nameLower.includes('samsung');
            }) || matchedVoices.find(v => {
              const langLower = v.lang.toLowerCase();
              const isGerman = langLower.startsWith('de') || langLower.includes('de-') || langLower.includes('de_') || langLower.includes('ger') || langLower.includes('deu');
              return isGerman && !v.name.toLowerCase().includes('samsung');
            }) || matchedVoices[0];
            if (preferred) {
              setSelectedVoiceName(prev => prev === preferred.name ? prev : preferred.name);
              localStorage.setItem('b1_selected_voice', preferred.name);
            }
          }
        }
      }
    };
    loadVoices();

    let intervalId;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = loadVoices;

      let attempts = 0;
      intervalId = setInterval(() => {
        loadVoices();
        attempts++;
        if (attempts > 40) {
          clearInterval(intervalId);
        }
      }, 250);
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    const isIOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isIOS) {
      localStorage.removeItem('b1_selected_voice');
    } else if (selectedVoiceName) {
      localStorage.setItem('b1_selected_voice', selectedVoiceName);
    }
  }, [selectedVoiceName]);

  useEffect(() => {
    localStorage.setItem('b1_speech_rate', speechRate.toString());
  }, [speechRate]);

  useEffect(() => {
    localStorage.setItem('b1_speech_pitch', speechPitch.toString());
  }, [speechPitch]);

  // Expose global speech helper
  useEffect(() => {
    window.speakGerman = (text, onEnd) => {
      if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        if (onEnd) onEnd();
        return;
      }
      try {
        window.speechSynthesis.cancel(); // Stop current speech instantly
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }

        const allVoices = window.speechSynthesis.getVoices();
        const matchedVoices = allVoices.filter(v => {
          const lang = v.lang.toLowerCase();
          return lang.startsWith('de') || lang.includes('de-') || lang.includes('de_') || lang.includes('ger') || lang.includes('deu') ||
                 lang.startsWith('en') || lang.includes('en-') || lang.includes('en_') || lang.includes('eng');
        });
        if (matchedVoices.length > 0 && voices.length === 0) {
          setVoices(matchedVoices);
        }

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'de-DE';

        const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
        const isAndroid = /Android/i.test(navigator.userAgent);

        if (isIOS) {
          // On iPhone, NEVER assign utterance.voice!
          // Leaving utterance.voice unassigned lets WebKit play Apple's natural neural Siri voice
          // (exactly matching Ankii Speaking).
          utterance.rate = 0.92;
        } else if (selectedVoiceName) {
          const voice = allVoices.find(v => v.name === selectedVoiceName);
          if (voice) {
            utterance.voice = voice;
            utterance.lang = voice.lang || 'de-DE';
          }
        } else if (isAndroid) {
          // Android Google TTS requires explicit voice binding for rate adjustments to take effect
          const defaultGermanVoice = allVoices.find(v => {
            const lang = v.lang.toLowerCase();
            return lang.startsWith('de') || lang.includes('de-') || lang.includes('de_');
          });
          if (defaultGermanVoice) {
            utterance.voice = defaultGermanVoice;
          }
        }

        // Set rate and pitch only on desktop platforms, letting mobile platforms use system default preferences
        const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
        if (!isMobile) {
          utterance.rate = speechRate;
          utterance.pitch = speechPitch;
        }

        if (typeof window !== 'undefined') {
          window.__globalActiveUtterances = window.__globalActiveUtterances || new Set();
          window.__globalActiveUtterances.add(utterance);
        }
        const cleanupUtterance = () => {
          if (typeof window !== 'undefined' && window.__globalActiveUtterances) {
            window.__globalActiveUtterances.delete(utterance);
          }
          if (onEnd) onEnd();
        };
        utterance.onend = cleanupUtterance;
        utterance.onerror = cleanupUtterance;

        window.speechSynthesis.speak(utterance);
      } catch (err) {
        console.warn('speakGerman error:', err);
        if (onEnd) onEnd();
      }
    };
  }, [selectedVoiceName, speechRate, speechPitch, voices]);

  // Fetch vocabulary JSON dataset
  useEffect(() => {
    fetch('/b1_vocab_data.json?t=' + Date.now())
      .then(res => res.json())
      .then(data => {
        setRawVocabData(data);
        setLoading(false);
      })
      .catch(err => {
        console.error("Failed to load vocabulary data:", err);
        setLoading(false);
      });
  }, []);

  // Load reviews from localStorage on initialization
  useEffect(() => {
    const savedReviews = localStorage.getItem('b1_dashboard_reviews');
    if (savedReviews) {
      try {
        setReviews(JSON.parse(savedReviews));
      } catch (e) {
        console.error("Failed to parse reviews from localStorage:", e);
      }
    }
  }, []);

  // Handle reviewing a word (updates state + persists in localStorage)
  const handleReviewWord = (word, category, rating) => {
    if (category === 'dictation-sentence') return; // Exclude sentence dictations from stats logs

    const newReview = {
      word,
      category,
      rating,
      timestamp: Date.now()
    };
    const updatedReviews = [...reviews, newReview];
    setReviews(updatedReviews);
    localStorage.setItem('b1_dashboard_reviews', JSON.stringify(updatedReviews));
  };

  // Reset all study stats
  const handleResetStats = () => {
    setReviews([]);
    localStorage.removeItem('b1_dashboard_reviews');
  };

  // Compute progress stats dynamically based on logs
  const computedStats = useMemo(() => {
    const uniqueReviewedWords = new Set();
    const lastRatingMap = {};

    // Sort chronologically so we get the latest rating
    const sortedReviews = [...reviews].sort((a, b) => a.timestamp - b.timestamp);
    sortedReviews.forEach(r => {
      uniqueReviewedWords.add(r.word);
      lastRatingMap[r.word] = r.rating;
    });

    const totalReviewed = uniqueReviewedWords.size;
    const masteryCount = Object.values(lastRatingMap).filter(rating => rating === 'easy').length;

    const categoryTotals = {
      nouns: vocabData.nouns?.length || 0,
      verbs: vocabData.verbs?.length || 0,
      adjectives: vocabData.adjectives?.length || 0,
      connectors: vocabData.connectors?.length || 0,
      reflexive: vocabData.reflexive?.length || 0
    };

    const categoryReviewed = { nouns: 0, verbs: 0, adjectives: 0, connectors: 0, reflexive: 0 };

    const uniqueWordCategory = {};
    sortedReviews.forEach(r => {
      uniqueWordCategory[r.word] = r.category;
    });

    Object.entries(uniqueWordCategory).forEach(([word, category]) => {
      if (categoryReviewed[category] !== undefined) {
        categoryReviewed[category]++;
      }
    });

    const categoryProgress = {
      nouns: { reviewed: categoryReviewed.nouns, total: categoryTotals.nouns },
      verbs: { reviewed: categoryReviewed.verbs, total: categoryTotals.verbs },
      adjectives: { reviewed: categoryReviewed.adjectives, total: categoryTotals.adjectives },
      connectors: { reviewed: categoryReviewed.connectors, total: categoryTotals.connectors },
      reflexive: { reviewed: categoryReviewed.reflexive, total: categoryTotals.reflexive }
    };

    // Calculate streak
    let streak = 0;
    if (reviews.length > 0) {
      const uniqueDates = Array.from(new Set(
        reviews.map(r => new Date(r.timestamp).toDateString())
      )).map(d => new Date(d));

      uniqueDates.sort((a, b) => b.getTime() - a.getTime()); // Descending order

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);

      if (uniqueDates.length > 0) {
        const latestReviewDate = uniqueDates[0];
        latestReviewDate.setHours(0, 0, 0, 0);

        if (latestReviewDate.getTime() === today.getTime() || latestReviewDate.getTime() === yesterday.getTime()) {
          streak = 1;
          for (let i = 0; i < uniqueDates.length - 1; i++) {
            const current = new Date(uniqueDates[i]);
            current.setHours(0, 0, 0, 0);

            const prev = new Date(uniqueDates[i + 1]);
            prev.setHours(0, 0, 0, 0);

            const diffTime = Math.abs(current.getTime() - prev.getTime());
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

            if (diffDays === 1) {
              streak++;
            } else if (diffDays > 1) {
              break;
            }
          }
        }
      }
    }

    return {
      totalReviewed,
      masteryCount,
      categoryProgress,
      streak
    };
  }, [reviews, vocabData]);



  if (loading) {
    return (
      <div style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        height: '100vh',
        backgroundColor: '#090a0f',
        color: '#f3f4f6',
        fontSize: '20px',
        fontWeight: '600',
        fontFamily: 'sans-serif'
      }}>
        Initializing Deutsch B1 Dashboard...
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        background: '#090a0f',
        position: 'relative',
        padding: '20px',
        fontFamily: 'system-ui, -apple-system, sans-serif'
      }}>
        <div className="glass-card animate-fade-in" style={{
          maxWidth: '400px',
          width: '100%',
          padding: '32px',
          border: '1px solid rgba(139, 92, 246, 0.25)',
          textAlign: 'center'
        }}>
          <div className="logo-badge" style={{ display: 'inline-block', marginBottom: '16px' }}>DE B1</div>
          <h2 style={{ fontSize: '22px', fontWeight: '800', marginBottom: '8px', color: '#fff' }}>Deutsch</h2>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '24px' }}>Please log in to access your German B1 Dashboard</p>

          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '16px', textAlign: 'left' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: '600' }}>Username:</label>
              <input
                type="text"
                className="search-input"
                style={{ padding: '12px' }}
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="Enter username..."
                required
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: '600' }}>Password:</label>
              <input
                type="password"
                className="search-input"
                style={{ padding: '12px' }}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter password..."
                required
              />
            </div>

            {loginError && <p style={{ color: '#ef4444', fontSize: '12px', margin: 0 }}>⚠️ {loginError}</p>}

            <button
              type="submit"
              disabled={isLoggingIn}
              className="nav-button active"
              style={{
                padding: '12px',
                borderRadius: '12px',
                justifyContent: 'center',
                fontSize: '14px',
                marginTop: '8px',
                background: 'linear-gradient(135deg, var(--color-conn), var(--color-verb))',
                cursor: isLoggingIn ? 'not-allowed' : 'pointer',
                opacity: isLoggingIn ? 0.7 : 1
              }}
            >
              {isLoggingIn ? 'Logging in...' : 'Login ➔'}
            </button>
          </form>

          <div style={{ margin: '20px 0 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <span style={{ height: '1px', flexGrow: 1, background: 'rgba(255,255,255,0.08)' }}></span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>or</span>
            <span style={{ height: '1px', flexGrow: 1, background: 'rgba(255,255,255,0.08)' }}></span>
          </div>

          <button
            type="button"
            className="sound-btn"
            onClick={() => {
              setIsAnonymous(true);
              setIsLoggedIn(true);
            }}
            style={{
              width: '100%',
              padding: '12px',
              borderRadius: '12px',
              justifyContent: 'center',
              fontSize: '13px',
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              fontWeight: '700',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px'
            }}
          >
            🕶️ Continue in Anonymous Mode
          </button>
        </div>
      </div>
    );
  }


  return (
    <>
    <div className="app-container" style={!isMobileOrTablet && fontScale !== 1 ? { zoom: fontScale } : {}}>
      <header className="app-header">
        <div className="logo-section" style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <div className="logo-badge">DE</div>
          </div>

          {/* Logout button */}
          <button
            type="button"
            className="sound-btn"
            style={{
              width: '28px',
              height: '28px',
              fontSize: '12px',
              background: 'rgba(239, 68, 68, 0.1)',
              color: '#ef4444',
              border: '1px solid rgba(239, 68, 68, 0.2)',
              borderRadius: '8px',
              padding: 0,
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              cursor: 'pointer'
            }}
            onClick={() => {
              if (window.confirm("Are you sure you want to log out?")) {
                setIsLoggedIn(false);
                setIsAnonymous(false);
                localStorage.removeItem('b1_logged_in');
                localStorage.removeItem('b1_anonymous_mode');
              }
            }}
            title="Logout"
          >
            🚪
          </button>

          {/* Font Size controls */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            background: 'rgba(255, 255, 255, 0.03)',
            padding: '4px 10px',
            borderRadius: '12px',
            border: '1px solid var(--border-color)'
          }}>
            <button
              type="button"
              className="sound-btn"
              style={{ width: '26px', height: '26px', fontSize: '12px', background: 'rgba(255,255,255,0.05)', padding: 0, justifyContent: 'center', alignItems: 'center' }}
              onClick={() => setFontScale(prev => Math.max(0.7, prev - 0.1))}
              title="Decrease text size"
            >
              A-
            </button>
            <span style={{ fontSize: '12px', fontWeight: '700', minWidth: '34px', textAlign: 'center', color: 'var(--text-secondary)' }}>
              {Math.round(fontScale * 100)}%
            </span>
            <button
              type="button"
              className="sound-btn"
              style={{ width: '26px', height: '26px', fontSize: '12px', background: 'rgba(255,255,255,0.05)', padding: 0, justifyContent: 'center', alignItems: 'center' }}
              onClick={() => setFontScale(prev => Math.min(1.5, prev + 0.1))}
              title="Increase text size"
            >
              A+
            </button>
          </div>
          </div>

          {/* Settings Toolbar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', position: 'relative', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="sound-btn"
              onClick={() => setShowCalendar(true)}
              style={{
                background: 'rgba(59, 130, 246, 0.16)',
                border: '1px solid rgba(59, 130, 246, 0.45)',
                color: '#93c5fd',
                fontSize: '12.5px',
                padding: '4px 12px',
                height: '36px',
                borderRadius: '12px',
                fontWeight: '700',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer'
              }}
              title="Open Daily Schedule Calendar"
            >
              📅 Calendar{scheduleAlarmEnabled ? ' 🔔' : ''}
            </button>

            <button
              type="button"
              className="sound-btn"
              onClick={() => {
                const targetState = !isAnonymous;
                setIsAnonymous(targetState);
                if (!targetState && localStorage.getItem('b1_logged_in') !== 'true') {
                  setIsLoggedIn(false);
                }
              }}
              style={{
                background: isAnonymous ? 'rgba(239, 68, 68, 0.15)' : 'rgba(255, 255, 255, 0.05)',
                border: isAnonymous ? '1px solid #ef4444' : '1px solid var(--border-color)',
                color: isAnonymous ? '#ef4444' : 'var(--text-secondary)',
                fontSize: '12.5px',
                padding: '4px 10px',
                height: '36px',
                borderRadius: '12px',
                fontWeight: '700',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
              title="Toggle Anonymous Mode (Disables Gemini and My List features)"
            >
              {isAnonymous ? '🕶️ Anonymous: ON' : '👤 Standard'}
            </button>

            {('speechSynthesis' in window) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', position: 'relative' }}>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'rgba(255, 255, 255, 0.03)',
                  padding: '4px 10px',
                  borderRadius: '12px',
                  border: '1px solid var(--border-color)',
                  height: '36px'
                }}>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Voice:</span>
                  <select
                    value={selectedVoiceName}
                    onChange={(e) => setSelectedVoiceName(e.target.value)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      fontSize: '12px',
                      fontWeight: '700',
                      outline: 'none',
                      cursor: 'pointer',
                      maxWidth: '135px'
                    }}
                  >
                    <option value="" style={{ background: '#090a0f', color: '#10b981' }}>
                      {typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent) ? '✨ Natural System Voice' : 'Default System Voice'}
                    </option>
                    {voices.map(v => (
                      <option key={v.name} value={v.name} style={{ background: '#090a0f', color: '#fff' }}>
                        {v.lang.toLowerCase().startsWith('de') ? '🇩🇪 ' : '🇬🇧 '}
                        {v.name.replace('Microsoft', '').replace('Google', 'Google 🌐').replace('Apple', 'Apple 🍎').trim()}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Settings Toggle button */}
                <button
                  type="button"
                  className="sound-btn"
                  style={{
                    width: '36px',
                    height: '36px',
                    fontSize: '18px',
                    background: showSpeechSettings ? 'rgba(255,255,255,0.1)' : 'transparent',
                    padding: 0,
                    justifyContent: 'center',
                    alignItems: 'center'
                  }}
                  onClick={() => setShowSpeechSettings(!showSpeechSettings)}
                  title="Speech Settings (Speed & Pitch)"
                >
                  ⚙️
                </button>

                {/* Speech settings popover dropdown */}
                {showSpeechSettings && (
                  <div
                    className="glass-card"
                    style={{
                      position: 'absolute',
                      top: '44px',
                      right: '0',
                      zIndex: 1000,
                      width: '260px',
                      padding: '16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '14px',
                      boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
                      border: '1px solid var(--border-color)',
                      backdropFilter: 'blur(20px)',
                      textAlign: 'left'
                    }}
                  >
                    <h4 style={{ margin: 0, fontSize: '13px', color: 'var(--text-primary)', borderBottom: '1px dashed var(--border-color)', paddingBottom: '6px', fontWeight: '700' }}>
                      🔊 Speech Parameters
                    </h4>

                    {/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ? (
                      <div style={{
                        fontSize: '11px',
                        color: 'var(--text-secondary)',
                        background: 'rgba(255, 255, 255, 0.03)',
                        padding: '10px',
                        borderRadius: '8px',
                        lineHeight: '1.4',
                        border: '1px dashed rgba(255, 255, 255, 0.06)',
                        marginTop: '8px'
                      }}>
                        📱 <strong>Mobile Device:</strong> Speech speed and pitch parameters are managed directly by your phone's system settings. Please customize them under your device's <em>Settings &gt; Accessibility &gt; Text-to-speech</em> menu.
                      </div>
                    ) : (
                      <>
                        {/* Speed/Rate Slider */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-secondary)' }}>
                            <span>Speed (Rate):</span>
                            <span style={{ fontWeight: '700', color: 'var(--color-noun)' }}>{speechRate}x</span>
                          </div>
                          <input
                            type="range"
                            min="0.5"
                            max="1.5"
                            step="0.1"
                            value={speechRate}
                            onChange={(e) => setSpeechRate(parseFloat(e.target.value))}
                            style={{ accentColor: 'var(--color-noun)', cursor: 'pointer', width: '100%' }}
                          />
                        </div>

                        {/* Pitch Slider */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-secondary)' }}>
                            <span>Pitch:</span>
                            <span style={{ fontWeight: '700', color: 'var(--color-verb)' }}>{speechPitch}x</span>
                          </div>
                          <input
                            type="range"
                            min="0.5"
                            max="1.5"
                            step="0.1"
                            value={speechPitch}
                            onChange={(e) => setSpeechPitch(parseFloat(e.target.value))}
                            style={{ accentColor: 'var(--color-verb)', cursor: 'pointer', width: '100%' }}
                          />
                        </div>

                        <button
                          type="button"
                          className="nav-button"
                          style={{ fontSize: '11px', padding: '6px 12px', borderRadius: '8px', alignSelf: 'flex-end', minWidth: 'auto', background: 'rgba(255,255,255,0.05)' }}
                          onClick={() => { setSpeechRate(1.0); setSpeechPitch(1.0); }}
                        >
                          Reset Defaults
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

        <nav className="app-nav">
          <button
            className={`nav-button ${activeTab === 'explorer' ? 'active' : ''}`}
            onClick={() => setActiveTab('explorer')}
          >
            📖 Word List
          </button>
          <button
            className={`nav-button ${activeTab === 'ankii-speaking' ? 'active' : ''}`}
            onClick={() => setActiveTab('ankii-speaking')}
          >
            🗣️ Ankii Speaking
          </button>
          <button
            className={`nav-button ${activeTab === 'verb-tenses' ? 'active' : ''}`}
            onClick={() => setActiveTab('verb-tenses')}
          >
            ⏱️ Verb Tenses
          </button>
          <button
            className={`nav-button ${activeTab === 'live-translation' ? 'active' : ''}`}
            onClick={() => setActiveTab('live-translation')}
          >
            🎙️ Live Translation
          </button>
          <button
            className={`nav-button ${activeTab === 'logging' ? 'active' : ''}`}
            onClick={() => setActiveTab('logging')}
          >
            📊 Logging
          </button>
          <button
            className={`nav-button ${activeTab === 'speaking' ? 'active' : ''}`}
            onClick={() => setActiveTab('speaking')}
          >
            🗣️ Speaking
          </button>
          <button
            className={`nav-button ${activeTab === 'translations' ? 'active' : ''}`}
            onClick={() => setActiveTab('translations')}
          >
            🌐 Translations
          </button>
          <button
            className={`nav-button ${activeTab === 'grammar' ? 'active' : ''}`}
            onClick={() => setActiveTab('grammar')}
          >
            📚 Grammar
          </button>
          <button
            className={`nav-button ${activeTab === 'mylist' ? 'active' : ''}`}
            onClick={() => setActiveTab('mylist')}
          >
            ⭐ My List
          </button>

          {/* Rightmost "Others" Dropdown */}
          <div className="others-dropdown-wrapper" style={{ position: 'relative', display: 'inline-flex' }}>
            <button
              ref={othersBtnRef}
              type="button"
              className={`nav-button ${isOthersActive ? 'active' : ''}`}
              onClick={toggleOthers}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              title="More Practice Tools"
            >
              <span>⋯ Others</span>
              <span style={{ fontSize: '10px', transform: othersOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease' }}>▾</span>
            </button>
          </div>
        </nav>
      </header>

      {/* Floating Others Dropdown Menu */}
      {othersOpen && (
        <div
          className="glass-card others-dropdown-menu animate-fade-in"
          style={{
            position: 'fixed',
            top: `${dropdownCoords.top}px`,
            right: `${dropdownCoords.right}px`,
            zIndex: 10000,
            minWidth: '190px',
            padding: '8px',
            borderRadius: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            boxShadow: '0 12px 36px rgba(0,0,0,0.65), 0 0 1px 1px rgba(255,255,255,0.1)',
            backdropFilter: 'blur(24px)',
            WebkitBackdropFilter: 'blur(24px)',
            background: 'rgba(15, 23, 42, 0.95)',
            border: '1px solid rgba(255, 255, 255, 0.14)'
          }}
        >
          <button
            type="button"
            className={`others-menu-item ${activeTab === 'practice' ? 'active' : ''}`}
            onClick={() => { setActiveTab('practice'); setOthersOpen(false); }}
          >
            <span style={{ fontSize: '15px' }}>🗂️</span>
            <span>Ankii</span>
          </button>
          <button
            type="button"
            className={`others-menu-item ${activeTab === 'cloze' ? 'active' : ''}`}
            onClick={() => { setActiveTab('cloze'); setOthersOpen(false); }}
          >
            <span style={{ fontSize: '15px' }}>📝</span>
            <span>Fill in blanks</span>
          </button>
          <button
            type="button"
            className={`others-menu-item ${activeTab === 'reorder' ? 'active' : ''}`}
            onClick={() => { setActiveTab('reorder'); setOthersOpen(false); }}
          >
            <span style={{ fontSize: '15px' }}>🧩</span>
            <span>Reorder</span>
          </button>
          <button
            type="button"
            className={`others-menu-item ${activeTab === 'creator' ? 'active' : ''}`}
            onClick={() => { setActiveTab('creator'); setOthersOpen(false); }}
          >
            <span style={{ fontSize: '15px' }}>✍️</span>
            <span>Creator</span>
          </button>
          <button
            type="button"
            className={`others-menu-item ${activeTab === 'dictation' ? 'active' : ''}`}
            onClick={() => { setActiveTab('dictation'); setOthersOpen(false); }}
          >
            <span style={{ fontSize: '15px' }}>🎧</span>
            <span>Listening</span>
          </button>
          <button
            type="button"
            className={`others-menu-item ${activeTab === 'stats' ? 'active' : ''}`}
            onClick={() => { setActiveTab('stats'); setOthersOpen(false); }}
          >
            <span style={{ fontSize: '15px' }}>📈</span>
            <span>Stats</span>
          </button>
        </div>
      )}

      <main style={{ flexGrow: 1 }}>
        {activeTab === 'explorer' && (
          <WordList
            vocabData={vocabData}
            myList={myList}
            onToggleMyList={handleToggleMyList}
            isAnonymous={isAnonymous}
            wordEdits={wordEdits}
            onEditWord={handleEditWord}
            onResetWordEdit={handleResetWordEdit}
            customWords={customWords}
            onAddCustomWord={handleAddCustomWord}
            onDeleteCustomWord={handleDeleteCustomWord}
            deletedTechTerms={deletedTechTerms}
            onDeleteTechTerm={handleDeleteTechTerm}
            onRestoreTechTerm={handleRestoreTechTerm}
          />
        )}
        {activeTab === 'practice' && <Flashcards vocabData={vocabData} onReview={handleReviewWord} />}
        {activeTab === 'ankii-speaking' && (
          <AnkiiSpeaking
            vocabData={vocabData}
            myList={myList}
            onToggleMyList={handleToggleMyList}
            deletedWords={deletedWords}
            archivedDeletedWords={archivedDeletedWords}
            onDeleteWord={handleDeleteAnkiiWord}
            onRestoreWord={handleRestoreAnkiiWord}
            onArchiveDeletedWord={handleArchiveAnkiiDeletedWord}
            onRestoreArchivedWord={handleRestoreArchivedAnkiiWord}
            onRestoreAllDeleted={handleRestoreAllAnkiiDeleted}
            onImportDeletedWords={handleImportDeletedWords}
            syncCode={syncCode}
            setSyncCode={(code) => {
              const clean = (code || '').trim();
              setSyncCode(clean);
              if (clean) {
                localStorage.setItem('b1_sync_code', clean);
                syncWithCloud(clean);
                syncDeletedWithCloud(clean);
                syncArchivedDeletedWithCloud(clean);
                syncReviewPositionWithCloud(clean);
                syncCustomWordsWithCloud(clean);
                syncDeletedTechTermsWithCloud(clean);
                syncSpeakingStatsWithCloud(clean);
                syncPracticeLogsWithCloud(clean);
              } else {
                localStorage.removeItem('b1_sync_code');
              }
            }}
            onSyncDeletedNow={async (code) => {
              const codeToUse = (code || syncCode || '').trim();
              if (!codeToUse || codeToUse.length < 3) return { success: false, error: 'Code too short' };
              const [delRes] = await Promise.all([
                syncDeletedWithCloud(codeToUse),
                syncArchivedDeletedWithCloud(codeToUse),
                syncWithCloud(codeToUse),
                syncReviewPositionWithCloud(codeToUse),
                syncCustomWordsWithCloud(codeToUse),
                syncDeletedTechTermsWithCloud(codeToUse),
                syncSpeakingStatsWithCloud(codeToUse),
                syncPracticeLogsWithCloud(codeToUse)
              ]);
              return delRes;
            }}
            onReview={handleReviewWord}
            isAnonymous={isAnonymous}
            reviewPosition={reviewPosition}
            onUpdateReviewPosition={handleUpdateReviewPosition}
            wordEdits={wordEdits}
            customWords={customWords}
            deletedTechTerms={deletedTechTerms}
          />
        )}
        {activeTab === 'verb-tenses' && (
          <VerbTenses
            vocabData={vocabData}
            myList={myList}
            onToggleMyList={handleToggleMyList}
            deletedWords={deletedVerbs}
            onDeleteWord={handleDeleteVerb}
            onRestoreWord={handleRestoreVerb}
            onRestoreAllDeleted={handleRestoreAllDeletedVerbs}
            onImportDeletedWords={handleImportDeletedVerbs}
            backupFileName="deleted_verbs_backup.json"
            syncCode={syncCode}
            setSyncCode={(code) => {
              const clean = (code || '').trim();
              setSyncCode(clean);
              if (clean) {
                localStorage.setItem('b1_sync_code', clean);
                syncWithCloud(clean);
                syncDeletedVerbsWithCloud(clean);
              } else {
                localStorage.removeItem('b1_sync_code');
              }
            }}
            onSyncDeletedNow={async (code) => {
              const codeToUse = (code || syncCode || '').trim();
              if (!codeToUse || codeToUse.length < 3) return { success: false, error: 'Code too short' };
              const [delRes] = await Promise.all([
                syncDeletedVerbsWithCloud(codeToUse),
                syncWithCloud(codeToUse)
              ]);
              return delRes;
            }}
            onReview={handleReviewWord}
            isAnonymous={isAnonymous}
          />
        )}
        {activeTab === 'live-translation' && (
          <LiveTranslation
            vocabData={vocabData}
            myList={myList}
            onToggleMyList={handleToggleMyList}
            isAnonymous={isAnonymous}
          />
        )}
        {activeTab === 'cloze' && <ClozePractice vocabData={vocabData} onReview={handleReviewWord} />}
        {activeTab === 'reorder' && <ReorderPractice vocabData={vocabData} onReview={handleReviewWord} />}
        {activeTab === 'creator' && <SentenceCreator vocabData={vocabData} onReview={handleReviewWord} />}
        {activeTab === 'logging' && (
          <Logging
            practiceLogs={practiceLogs}
            onUpdateDayLog={handleUpdateDayLog}
            speakingHistory={speakingHistory}
            onRefreshSpeakingStats={handleRefreshSpeakingStats}
          />
        )}
        {activeTab === 'dictation' && <DictationPractice vocabData={vocabData} onReview={handleReviewWord} />}
        {activeTab === 'speaking' && (
          isAnonymous ? (
            <div className="flashcard-layout animate-fade-in" style={{ maxWidth: '550px', padding: '20px', margin: '40px auto' }}>
              <div className="glass-card" style={{ padding: '40px 24px', textAlign: 'center', width: '100%' }}>
                <span style={{ fontSize: '48px' }}>🕶️</span>
                <h3 style={{ fontSize: '18px', fontWeight: '800', marginTop: '16px', color: '#fff' }}>Speaking Mode is Locked</h3>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', maxWidth: '320px', margin: '12px auto 20px', lineHeight: '1.5' }}>
                  Interactive voice and dialog practice powered by Gemini AI is disabled in Anonymous Mode.
                </p>
                <button onClick={handleDisableAnonymous} className="feedback-btn good" style={{ width: 'auto', padding: '10px 20px', display: 'inline-flex', alignSelf: 'center' }}>
                  Turn Off Anonymous Mode 👤
                </button>
              </div>
            </div>
          ) : (
            <SpeakingPractice />
          )
        )}
        {activeTab === 'translations' && (
          isAnonymous ? (
            <div className="flashcard-layout animate-fade-in" style={{ maxWidth: '550px', padding: '20px', margin: '40px auto' }}>
              <div className="glass-card" style={{ padding: '40px 24px', textAlign: 'center', width: '100%' }}>
                <span style={{ fontSize: '48px' }}>🕶️</span>
                <h3 style={{ fontSize: '18px', fontWeight: '800', marginTop: '16px', color: '#fff' }}>Translations Mode is Locked</h3>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', maxWidth: '320px', margin: '12px auto 20px', lineHeight: '1.5' }}>
                  Sentence translation exercises and AI evaluation powered by Gemini are disabled in Anonymous Mode.
                </p>
                <button onClick={handleDisableAnonymous} className="feedback-btn good" style={{ width: 'auto', padding: '10px 20px', display: 'inline-flex', alignSelf: 'center' }}>
                  Turn Off Anonymous Mode 👤
                </button>
              </div>
            </div>
          ) : (
            <TranslationPractice />
          )
        )}
        {activeTab === 'grammar' && (
          isAnonymous ? (
            <div className="flashcard-layout animate-fade-in" style={{ maxWidth: '550px', padding: '20px', margin: '40px auto' }}>
              <div className="glass-card" style={{ padding: '40px 24px', textAlign: 'center', width: '100%' }}>
                <span style={{ fontSize: '48px' }}>🕶️</span>
                <h3 style={{ fontSize: '18px', fontWeight: '800', marginTop: '16px', color: '#fff' }}>Grammar Mode is Locked</h3>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', maxWidth: '320px', margin: '12px auto 20px', lineHeight: '1.5' }}>
                  Preposition fill-in-the-blank practice powered by Gemini AI is disabled in Anonymous Mode.
                </p>
                <button onClick={handleDisableAnonymous} className="feedback-btn good" style={{ width: 'auto', padding: '10px 20px', display: 'inline-flex', alignSelf: 'center' }}>
                  Turn Off Anonymous Mode 👤
                </button>
              </div>
            </div>
          ) : (
            <GrammarPractice />
          )
        )}
        {activeTab === 'mylist' && (
          isAnonymous ? (
            <div className="flashcard-layout animate-fade-in" style={{ maxWidth: '550px', padding: '20px', margin: '40px auto' }}>
              <div className="glass-card" style={{ padding: '40px 24px', textAlign: 'center', width: '100%' }}>
                <span style={{ fontSize: '48px' }}>🕶️</span>
                <h3 style={{ fontSize: '18px', fontWeight: '800', marginTop: '16px', color: '#fff' }}>My List is Locked</h3>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', maxWidth: '320px', margin: '12px auto 20px', lineHeight: '1.5' }}>
                  Bookmarking, word list management, and cloud sync features are disabled in Anonymous Mode.
                </p>
                <button onClick={handleDisableAnonymous} className="feedback-btn good" style={{ width: 'auto', padding: '10px 20px', display: 'inline-flex', alignSelf: 'center' }}>
                  Turn Off Anonymous Mode 👤
                </button>
              </div>
            </div>
          ) : (
            <MyList
              myList={myList}
              onToggleMyList={handleToggleMyList}
              onEditWord={handleEditWord}
              onImportMyList={handleImportMyList}
              syncCode={syncCode}
              setSyncCode={(code) => {
                setSyncCode(code);
                localStorage.setItem('b1_sync_code', code);
                syncDeletedWithCloud(code);
                syncMyListReviewPositionWithCloud(code);
              }}
              syncStatus={syncStatus}
              syncError={syncError}
              onSyncNow={(code, list) => {
                syncWithCloud(code, list);
                syncDeletedWithCloud(code);
                syncMyListReviewPositionWithCloud(code);
              }}
              reviewPosition={myListReviewPosition}
              onUpdateReviewPosition={handleUpdateMyListReviewPosition}
            />
          )
        )}
        {activeTab === 'stats' && (
          <Stats
            stats={computedStats}
            reviews={reviews}
            onResetStats={handleResetStats}
            speakingHistory={speakingHistory}
            onDeleteSpeakingSession={handleDeleteSpeakingSession}
            onClearSpeakingHistory={handleClearSpeakingHistory}
            onRefreshSpeakingStats={handleRefreshSpeakingStats}
          />
        )}
      </main>

      {/* Double click / Long press quick-add popover */}
      {doubleClickedText && activeTab !== 'ankii-speaking' && activeTab !== 'verb-tenses' && (
        <>
          {/* Mobile backdrop */}
          {isMobileOrTablet && (
            <div
              id="popover-backdrop"
              onClick={() => setDoubleClickedText('')}
              onTouchEnd={(e) => {
                e.stopPropagation();
                setDoubleClickedText('');
              }}
              style={{
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: 'rgba(0, 0, 0, 0.65)',
                backdropFilter: 'blur(4px)',
                WebkitBackdropFilter: 'blur(4px)',
                zIndex: 9998
              }}
            />
          )}

          <div
            id="double-click-popover"
            className="glass-card"
            style={isMobileOrTablet ? {
              position: 'fixed',
              bottom: '20px',
              left: '16px',
              right: '16px',
              zIndex: 9999,
              maxWidth: '440px',
              margin: '0 auto',
              padding: '20px',
              boxShadow: '0 16px 40px rgba(0, 0, 0, 0.85), 0 0 0 1px rgba(139, 92, 246, 0.4)',
              borderRadius: '20px',
              backdropFilter: 'blur(25px)',
              WebkitBackdropFilter: 'blur(25px)',
              background: 'rgba(15, 17, 26, 0.96)',
              textAlign: 'left',
              color: 'var(--text-primary)'
            } : {
              position: 'absolute',
              top: `${doubleClickPosition.y + window.scrollY + 10}px`,
              left: `${Math.min(window.innerWidth - 300, Math.max(10, doubleClickPosition.x + window.scrollX - 130))}px`,
              zIndex: 9999,
              width: '280px',
              padding: '16px',
              boxShadow: '0 10px 30px rgba(0,0,0,0.6)',
              border: '2px solid var(--border-color)',
              backdropFilter: 'blur(25px)',
              WebkitBackdropFilter: 'blur(25px)',
              textAlign: 'left',
              color: 'var(--text-primary)'
            }}
          >
            {matchedWordInfo ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    📖 B1 Dictionary Match
                  </span>
                  <button
                    type="button"
                    onClick={() => setDoubleClickedText('')}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '18px', cursor: 'pointer', padding: '0 4px', lineHeight: 1 }}
                    title="Close"
                  >
                    ✕
                  </button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: '18px', fontWeight: '800', color: '#fff' }}>
                    {matchedWordInfo.word}
                  </div>
                  <button
                    type="button"
                    className="sound-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.speakGerman) window.speakGerman(matchedWordInfo.word.replace(/,.*$/, ''));
                    }}
                    title="Listen Pronunciation"
                    style={{ fontSize: '16px', width: '32px', height: '32px' }}
                  >
                    🔊
                  </button>
                </div>

                <div style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
                  {matchedWordInfo.meaning}
                </div>

                {matchedWordInfo.conjugation && (
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                    {matchedWordInfo.conjugation}
                  </div>
                )}

                <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                  <button
                    type="button"
                    className="feedback-btn good"
                    style={{ flexGrow: 1, padding: '12px', fontSize: '13px', borderRadius: '12px', maxWidth: 'none', minHeight: 'auto', fontWeight: '700' }}
                    onClick={() => {
                      handleToggleMyList(matchedWordInfo);
                      setDoubleClickedText('');
                    }}
                  >
                    {myList.some(item => item.word.toLowerCase() === matchedWordInfo.word.toLowerCase())
                      ? '★ Remove from My List'
                      : '★ Add to My List'}
                  </button>
                  <button
                    type="button"
                    className="nav-button"
                    style={{ padding: '12px 18px', fontSize: '13px', borderRadius: '12px', minWidth: 'auto', background: 'rgba(255,255,255,0.06)' }}
                    onClick={() => setDoubleClickedText('')}
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleQuickSave} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    ✨ Add Custom Word to My List
                  </span>
                  <button
                    type="button"
                    onClick={() => setDoubleClickedText('')}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '18px', cursor: 'pointer', padding: '0 4px', lineHeight: 1 }}
                    title="Close"
                  >
                    ✕
                  </button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: '18px', fontWeight: '800', color: '#fff' }}>
                    🇩🇪 {doubleClickedText}
                  </div>
                  <button
                    type="button"
                    className="sound-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.speakGerman) window.speakGerman(doubleClickedText);
                    }}
                    title="Listen"
                    style={{ fontSize: '16px', width: '32px', height: '32px' }}
                  >
                    🔊
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <input
                    type="text"
                    className="search-input"
                    style={{ padding: '10px 12px', fontSize: '16px', borderRadius: '10px', width: '100%' }}
                    placeholder="English meaning..."
                    value={quickMeaning}
                    onChange={(e) => setQuickMeaning(e.target.value)}
                    required
                    autoFocus
                    autoComplete="off"
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <select
                    className="search-input"
                    style={{ padding: '10px 12px', fontSize: '16px', borderRadius: '10px', width: '100%', height: '42px', color: '#fff', background: '#090a0f' }}
                    value={quickCategory}
                    onChange={(e) => setQuickCategory(e.target.value)}
                  >
                    <option value="nouns">Noun</option>
                    <option value="verbs">Verb</option>
                    <option value="reflexive">Reflexive Verb</option>
                    <option value="adjectives">Adjective / Adverb</option>
                    <option value="connectors">Connector</option>
                  </select>
                </div>

                <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                  <button
                    type="submit"
                    className="feedback-btn good"
                    style={{ flexGrow: 1, padding: '12px', fontSize: '13px', borderRadius: '12px', maxWidth: 'none', minHeight: 'auto', fontWeight: '700' }}
                    disabled={!quickMeaning.trim()}
                  >
                    ➕ Add Word
                  </button>
                  <button
                    type="button"
                    className="nav-button"
                    style={{ padding: '12px 18px', fontSize: '13px', borderRadius: '12px', minWidth: 'auto', background: 'rgba(255,255,255,0.06)' }}
                    onClick={() => setDoubleClickedText('')}
                  >
                    Close
                  </button>
                </div>
              </form>
            )}
          </div>
        </>
      )}
    </div>
    <ScheduleCalendarModal
      isOpen={showCalendar}
      onClose={() => setShowCalendar(false)}
      alarmEnabled={scheduleAlarmEnabled}
      onToggleAlarm={handleToggleScheduleAlarm}
      onTestAlarm={() => {
        playScheduleChime();
        setActiveScheduleAlarm({
          id: 'test-alarm',
          title: 'Test Alarm — Next Event Starting',
          startMin: 10 * 60,
          endMin: 11 * 60,
          category: 'active'
        });
      }}
    />
    {activeScheduleAlarm && (() => {
      const meta = CATEGORY_META[activeScheduleAlarm.category] || CATEGORY_META.active;
      return (
        <div
          style={{
            position: 'fixed',
            top: '18px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 11000,
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '12px 16px',
            borderRadius: '14px',
            background: '#0f172a',
            border: `2px solid ${meta.color}`,
            boxShadow: `0 12px 36px rgba(0,0,0,0.6), 0 0 20px ${meta.bg}`,
            color: '#f8fafc',
            maxWidth: '92vw',
            flexWrap: 'wrap'
          }}
        >
          <span style={{ fontSize: '20px' }}>{meta.icon}</span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '11px', fontWeight: '800', color: meta.color, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              🔔 Starting Now
            </div>
            <div style={{ fontSize: '14px', fontWeight: '800' }}>
              {activeScheduleAlarm.title}
            </div>
            {activeScheduleAlarm.id !== 'test-alarm' && (
              <div style={{ fontSize: '11.5px', color: '#cbd5e1' }}>
                {formatScheduleTime(activeScheduleAlarm.startMin)} – {formatScheduleTime(activeScheduleAlarm.endMin)}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: '6px', marginLeft: '6px' }}>
            {!showCalendar && (
              <button
                type="button"
                onClick={() => {
                  setShowCalendar(true);
                  setActiveScheduleAlarm(null);
                }}
                style={{
                  padding: '6px 10px',
                  borderRadius: '8px',
                  border: '1px solid rgba(59, 130, 246, 0.5)',
                  background: 'rgba(59, 130, 246, 0.2)',
                  color: '#93c5fd',
                  fontSize: '12px',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
              >
                📅 Calendar
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveScheduleAlarm(null)}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: 'rgba(255,255,255,0.08)',
                color: '#fff',
                fontSize: '12px',
                fontWeight: '700',
                cursor: 'pointer'
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      );
    })()}
    </>
  );
}

export default App;
