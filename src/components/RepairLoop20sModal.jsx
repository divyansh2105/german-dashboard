import React, { useState, useEffect, useRef, useMemo } from 'react';
import { queryGemini } from '../utils/geminiApi';
import {
  getSupportedAudioMimeType,
  createVoiceMediaRecorder,
  transcribeWithGroqWhisper,
  computeSpeechStats,
  formatRecordingDuration
} from '../utils/groqWhisper';

const SESSION_STORAGE_KEY = 'b1_repair_loop_20s_session';

const CATEGORY_STYLES = {
  calque: {
    label: 'False Friend / Calque',
    color: '#fb7185',
    bg: 'rgba(251, 113, 133, 0.16)',
    border: 'rgba(251, 113, 133, 0.45)'
  },
  word_order: {
    label: 'Word Order / Verb Slot',
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.16)',
    border: 'rgba(251, 191, 36, 0.45)'
  },
  agreement: {
    label: 'Agreement / Case',
    color: '#60a5fa',
    bg: 'rgba(96, 165, 250, 0.16)',
    border: 'rgba(96, 165, 250, 0.45)'
  },
  negation: {
    label: 'Negation',
    color: '#c084fc',
    bg: 'rgba(192, 132, 252, 0.16)',
    border: 'rgba(192, 132, 252, 0.45)'
  },
  asr_artifact: {
    label: 'ASR / Pronunciation Note',
    color: '#94a3b8',
    bg: 'rgba(148, 163, 184, 0.16)',
    border: 'rgba(148, 163, 184, 0.45)'
  }
};

function loadSavedSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.prompts) || parsed.prompts.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveSession(session) {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {}
}

export default function RepairLoop20sModal({
  isOpen,
  onClose,
  initialSourceText = '',
  sourceLabel = 'Speaking',
  apiKey,
  selectedModel,
  availableModels = [],
  speakGermanText,
  groqApiKey,
  onOpenGroqKeyModal
}) {
  const [sourceText, setSourceText] = useState(initialSourceText || '');
  const [targetCefr, setTargetCefr] = useState('B2');
  const [domain, setDomain] = useState('tech-interview');
  const [session, setSession] = useState(null);
  const [savedSession, setSavedSession] = useState(null);

  // Per-prompt interactive state
  const [showTargetFrame, setShowTargetFrame] = useState(false);
  const [answerText, setAnswerText] = useState('');
  const [isDecomposing, setIsDecomposing] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // 20s Countdown timer
  const [timerSec, setTimerSec] = useState(20);
  const [timerRunning, setTimerRunning] = useState(false);
  const timerRef = useRef(null);

  // Audio recording (Whisper)
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [lastRecordings, setLastRecordings] = useState([]);
  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const recStartRef = useRef(0);
  const recTimerRef = useRef(null);

  // Stitch-Back state
  const [stitchDuration, setStitchDuration] = useState(60);
  const [stitchTimerSec, setStitchTimerSec] = useState(60);
  const [stitchTimerRunning, setStitchTimerRunning] = useState(false);
  const [stitchTranscript, setStitchTranscript] = useState('');
  const [stitchStats, setStitchStats] = useState(null);

  // Sync incoming source text when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const saved = loadSavedSession();
    setSavedSession(saved && saved.status !== 'completed' ? saved : null);
    setSourceText(initialSourceText || '');
    setSession(null);
    setErrorMsg('');
    setShowTargetFrame(false);
    setAnswerText('');
    setLastRecordings([]);
    setTimerSec(20);
    setTimerRunning(false);
    setStitchTimerRunning(false);
    setStitchTranscript('');
    setStitchStats(null);
  }, [isOpen, initialSourceText]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // 20s Prompt Countdown Timer
  useEffect(() => {
    if (!timerRunning) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    timerRef.current = setInterval(() => {
      setTimerSec(prev => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [timerRunning]);

  // Stitch-Back Countdown Timer
  useEffect(() => {
    if (!stitchTimerRunning) return;
    const id = setInterval(() => {
      setStitchTimerSec(prev => {
        if (prev <= 1) {
          clearInterval(id);
          setStitchTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [stitchTimerRunning]);

  const stopRecordingCleanup = () => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch {}
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
    } catch {}
    setIsRecording(false);
  };

  const handleClose = () => {
    stopRecordingCleanup();
    setTimerRunning(false);
    setStitchTimerRunning(false);
    onClose();
  };

  const updateAndPersistSession = (next) => {
    setSession(next);
    saveSession(next);
  };

  const currentPrompt = useMemo(() => {
    if (!session || session.status === 'stitch_back' || session.status === 'completed') return null;
    return session.prompts[session.current_index] || null;
  }, [session]);

  // 1. Decompose source text into EXACTLY 4 short (~20s) German prompts
  const handleDecompose = async () => {
    const cleanSource = sourceText.trim();
    if (!cleanSource) {
      setErrorMsg('Please paste or start from a speaking response first.');
      return;
    }
    setErrorMsg('');
    setIsDecomposing(true);
    try {
      const prompt = `You are a pragmatic German speaking & ${domain === 'tech-interview' ? 'software engineering interview' : 'conversation'} coach.
Convert the learner's response below into EXACTLY 4 focused ~20-second spoken German practice prompts.

Rules:
- Language: German (natural, spoken, conversational — NOT stiff essay/C1 prose).
- Target CEFR: ${targetCefr}.
- Domain: ${domain}.
- Generate EXACTLY 4 prompts covering these angles in order:
  1. Problem / Context
  2. Approach / Trade-offs
  3. Validation / Testing
  4. Impact / Follow-up
  (If the input is everyday/non-tech, adapt the 4 angles naturally to Context, Main Action, Challenge/Detail, Result/Next Step.)
- Each "target_frame" must be 12–16 words of clean, spoken German the learner can actually say aloud.
- Each "focus_tags" array must have 1–2 short tags (e.g. ["verb_slot", "connector"], ["perfekt"], ["calque"]).
- Keep any technical proper nouns (e.g. Redlock, PostgreSQL, Redis, React, AWS) intact.

Learner response:
"""${cleanSource}"""

Return ONLY valid JSON matching this exact shape:
{
  "prompts": [
    {
      "id": "p1",
      "angle": "Problem / Context",
      "question": "Short spoken German question?",
      "target_frame": "12 to 16 word clean spoken German frame.",
      "focus_tags": ["tag1", "tag2"]
    }
  ]
}`;

      const { parsedJson, text: rawText } = await queryGemini({
        apiKey,
        preferredModel: selectedModel,
        availableModels,
        jsonMode: true,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json'
        }
      });

      let data = parsedJson;
      if (!data && rawText) {
        try {
          const clean = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
          data = JSON.parse(clean);
        } catch {}
      }

      const rawPrompts = Array.isArray(data?.prompts) ? data.prompts.slice(0, 4) : [];
      if (rawPrompts.length === 0) {
        throw new Error('Could not generate prompts. Please try again.');
      }

      const normalizedPrompts = rawPrompts.map((p, idx) => ({
        id: p.id || `p${idx + 1}`,
        angle: p.angle || `Part ${idx + 1}`,
        question: String(p.question || '').trim(),
        target_frame: String(p.target_frame || '').trim(),
        focus_tags: Array.isArray(p.focus_tags) ? p.focus_tags.slice(0, 2) : [],
        status: 'prompt_ready', // prompt_ready | repair_repeat | completed
        answer_text: '',
        speech_stats: null,
        repair: null,
        repeats_done: 0
      }));

      const newSession = {
        id: `repair_${Date.now()}`,
        source_text: cleanSource,
        source_label: sourceLabel,
        language: 'de',
        target_cefr: targetCefr,
        domain,
        prompts: normalizedPrompts,
        current_index: 0,
        status: 'active', // active | stitch_back | completed
        created_at: new Date().toISOString()
      };

      updateAndPersistSession(newSession);
      setSavedSession(null);
      setShowTargetFrame(false);
      setAnswerText('');
      setLastRecordings([]);
      setTimerSec(20);
      setTimerRunning(false);
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to generate 4 prompts.');
    } finally {
      setIsDecomposing(false);
    }
  };

  // Start / Stop Whisper Recording (used for both 20s prompt and Stitch-Back)
  const toggleRecording = async (mode = 'prompt') => {
    if (isRecording) {
      if (mode === 'prompt') setTimerRunning(false);
      if (mode === 'stitch') setStitchTimerRunning(false);
      if (recTimerRef.current) {
        clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {}
      setIsRecording(false);
      return;
    }

    if (!groqApiKey || groqApiKey.trim().length < 10) {
      setErrorMsg('Groq Whisper key required for audio recording. You can also type your answer directly below.');
      if (onOpenGroqKeyModal) onOpenGroqKeyModal();
      return;
    }

    setErrorMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const { mimeType } = getSupportedAudioMimeType();
      const recorder = createVoiceMediaRecorder(stream, mimeType);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      recStartRef.current = Date.now();
      setRecordingSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const durationSec = Math.max(0.5, (Date.now() - recStartRef.current) / 1000);
        try {
          stream.getTracks().forEach(t => t.stop());
          streamRef.current = null;
        } catch {}

        const audioBlob = new Blob(chunksRef.current, { type: mimeType || 'audio/webm' });
        if (audioBlob.size < 300) return;

        setIsTranscribing(true);
        try {
          const result = await transcribeWithGroqWhisper({
            audioBlob,
            apiKey: groqApiKey,
            language: 'de'
          });
          const transcript = (result?.text || '').trim();
          const recEntry = {
            durationSec: result?.duration || durationSec,
            segments: result?.segments || [],
            words: result?.words || [],
            audioAnalysis: result?.audioAnalysis || null
          };

          if (mode === 'stitch') {
            setStitchTranscript(transcript);
            setStitchStats(computeSpeechStats({ text: transcript, recordings: [recEntry] }));
          } else {
            setAnswerText(prev => (prev ? `${prev} ${transcript}` : transcript));
            setLastRecordings([recEntry]);
          }
        } catch (err) {
          setErrorMsg(err?.message || 'Whisper transcription failed.');
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecording(true);

      if (mode === 'prompt') {
        setTimerSec(20);
        setTimerRunning(true);
      } else {
        setStitchTimerSec(stitchDuration);
        setStitchTimerRunning(true);
      }

      recTimerRef.current = setInterval(() => {
        setRecordingSec(Math.round((Date.now() - recStartRef.current) / 1000));
      }, 500);
    } catch (err) {
      const isPerm = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      setErrorMsg(
        isPerm
          ? 'Microphone permission denied. Please allow microphone access in your browser settings.'
          : `Could not start recording: ${err?.message || 'Unknown audio error'}`
      );
    }
  };

  // 2. Submit answer -> Strictly ONE highest-leverage repair fix
  const handleAnalyzeAnswer = async () => {
    if (!currentPrompt) return;
    const cleanAns = answerText.trim();
    if (!cleanAns) {
      setErrorMsg('Record or type a short German answer first.');
      return;
    }

    setErrorMsg('');
    setIsAnalyzing(true);
    setTimerRunning(false);

    const stats = computeSpeechStats({ text: cleanAns, recordings: lastRecordings });

    try {
      const prompt = `You are a strict, minimalist German speaking coach for a ${targetCefr} learner (${domain}).
Analyze the learner's ~20-second answer (note: it may come from Whisper Speech-to-Text).

Prompt asked: "${currentPrompt.question}"
Target frame (reference): "${currentPrompt.target_frame}"
Learner answer: """${cleanAns}"""

CRITICAL RULES:
1. Return **STRICTLY ONE** highest-leverage mistake to fix — do NOT dump multiple rules or grammar essays!
2. Prioritize strictly in this order:
   1) calque (false friend / direct English translation)
   2) word_order (connector word order / verb slot / V2 / verb-end)
   3) agreement (case / gender / conjugation / Perfekt participle)
   4) negation (nicht / kein placement)
   5) asr_artifact (only if the answer is otherwise solid and there's a likely STT mishearing)
3. ASR TOLERANCE: Separate likely Whisper typos from real grammar errors. Never penalize proper nouns or tech terms (e.g. Redlock, PostgreSQL, Redis, Kubernetes, AWS, React, TypeScript).
4. "correction_sentence": Write ONE natural, spoken, conversational ${targetCefr} German sentence fixing that mistake (easy to say out loud 3 times).
5. "explanation_short": Maximum 1 short sentence in English explaining WHY.
6. "required_repeats": always 3.

Return ONLY valid JSON:
{
  "category": "calque | word_order | agreement | negation | asr_artifact",
  "excerpt": "short exact snippet from learner answer",
  "correction_sentence": "One clean spoken German sentence to repeat 3x.",
  "explanation_short": "One short sentence why.",
  "required_repeats": 3
}`;

      const { parsedJson, text: rawText } = await queryGemini({
        apiKey,
        preferredModel: selectedModel,
        availableModels,
        jsonMode: true,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: 'application/json'
        }
      });

      let parsed = parsedJson;
      if (!parsed && rawText) {
        try {
          const clean = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
          parsed = JSON.parse(clean);
        } catch {}
      }

      const validCats = new Set(['calque', 'word_order', 'agreement', 'negation', 'asr_artifact']);
      const cat = validCats.has(parsed?.category) ? parsed.category : 'word_order';
      const repair = {
        category: cat,
        excerpt: String(parsed?.excerpt || '').trim(),
        correction_sentence: String(parsed?.correction_sentence || currentPrompt.target_frame).trim(),
        explanation_short: String(parsed?.explanation_short || 'Say this clean phrasing out loud 3 times.').trim(),
        required_repeats: 3
      };

      const nextPrompts = session.prompts.map((p, idx) =>
        idx === session.current_index
          ? {
              ...p,
              status: 'repair_repeat',
              answer_text: cleanAns,
              speech_stats: stats,
              repair,
              repeats_done: 0
            }
          : p
      );

      updateAndPersistSession({ ...session, prompts: nextPrompts });
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to analyze answer.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  // 3. Increment x1 / x2 / x3 repeat counter
  const handleMarkRepeat = (count) => {
    if (!currentPrompt) return;
    const nextPrompts = session.prompts.map((p, idx) =>
      idx === session.current_index
        ? { ...p, repeats_done: count }
        : p
    );
    updateAndPersistSession({ ...session, prompts: nextPrompts });
  };

  // 4. Advance to next prompt (or Stitch-Back after #4)
  const handleAdvanceNext = () => {
    if (!session || !currentPrompt) return;
    const nextPrompts = session.prompts.map((p, idx) =>
      idx === session.current_index
        ? { ...p, status: 'completed', repeats_done: Math.max(p.repeats_done || 0, 3) }
        : p
    );
    const nextIdx = session.current_index + 1;
    if (nextIdx >= nextPrompts.length) {
      updateAndPersistSession({
        ...session,
        prompts: nextPrompts,
        status: 'stitch_back'
      });
    } else {
      updateAndPersistSession({
        ...session,
        prompts: nextPrompts,
        current_index: nextIdx
      });
      setShowTargetFrame(false);
      setAnswerText('');
      setLastRecordings([]);
      setTimerSec(20);
      setTimerRunning(false);
    }
    setErrorMsg('');
  };

  const handleFinishSession = () => {
    if (!session) return;
    const completed = { ...session, status: 'completed' };
    saveSession(null);
    setSession(completed);
    setSavedSession(null);
  };

  const handleResumeSaved = () => {
    if (!savedSession) return;
    setSession(savedSession);
    const cur = savedSession.prompts[savedSession.current_index];
    setAnswerText(cur?.answer_text || '');
    setShowTargetFrame(false);
    setTimerSec(20);
    setTimerRunning(false);
    setErrorMsg('');
  };

  // Telemetry summary
  const telemetry = useMemo(() => {
    if (!session) return null;
    const withStats = session.prompts.filter(p => p.speech_stats);
    const audioStats = withStats.filter(p => p.speech_stats.hasAudio);
    const avgWpm = audioStats.length
      ? Math.round(audioStats.reduce((s, p) => s + (p.speech_stats.wpm || 0), 0) / audioStats.length)
      : null;
    const avgPauseMs = audioStats.length
      ? Math.round(audioStats.reduce((s, p) => s + (p.speech_stats.pauseSec || 0) * 1000, 0) / audioStats.length)
      : null;
    const repairsCompleted = session.prompts.filter(p => p.repair && p.status === 'completed').length;
    const catCounts = {};
    session.prompts.forEach(p => {
      if (p.repair?.category) {
        catCounts[p.repair.category] = (catCounts[p.repair.category] || 0) + 1;
      }
    });
    const topCategory = Object.entries(catCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    return { avgWpm, avgPauseMs, repairsCompleted, topCategory };
  }, [session]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10500,
        background: 'rgba(6, 10, 20, 0.94)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        flexDirection: 'column',
        color: '#f8fafc',
        overflow: 'hidden'
      }}
      role="dialog"
      aria-modal="true"
      aria-label="20s Production and Repair Loop"
    >
      {/* Top Bar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        padding: '12px 18px',
        background: '#0f172a',
        borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
        flexShrink: 0,
        flexWrap: 'wrap'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{ fontSize: '20px' }}>🔁</span>
          <div>
            <div style={{ fontSize: '15px', fontWeight: '800', color: '#fff' }}>
              20s Production / Repair Loop
            </div>
            <div style={{ fontSize: '11px', color: '#94a3b8' }}>
              Output → 1 Highest-Leverage Fix → 3x Out-Loud Repair
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {session && (
            <button
              type="button"
              onClick={() => {
                stopRecordingCleanup();
                setSession(null);
                setErrorMsg('');
              }}
              style={{
                padding: '6px 10px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.3)',
                background: 'rgba(255,255,255,0.05)',
                color: '#cbd5e1',
                fontSize: '12px',
                fontWeight: '700',
                cursor: 'pointer'
              }}
            >
              ↺ New Source
            </button>
          )}
          <button
            type="button"
            onClick={handleClose}
            style={{
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid rgba(239, 68, 68, 0.45)',
              background: 'rgba(239, 68, 68, 0.14)',
              color: '#fca5a5',
              fontSize: '12px',
              fontWeight: '700',
              cursor: 'pointer'
            }}
          >
            ✕ Close
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '20px 16px 40px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center'
      }}>
        <div style={{ width: '100%', maxWidth: '760px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {errorMsg && (
            <div style={{
              padding: '10px 14px',
              borderRadius: '10px',
              background: 'rgba(239, 68, 68, 0.16)',
              border: '1px solid rgba(239, 68, 68, 0.45)',
              color: '#fecaca',
              fontSize: '12.5px',
              fontWeight: '600'
            }}>
              ⚠️ {errorMsg}
            </div>
          )}

          {/* VIEW 1: DECOMPOSE */}
          {!session && (
            <div style={{
              background: '#0f172a',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              borderRadius: '16px',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px'
            }}>
              {savedSession && (
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  flexWrap: 'wrap',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: 'rgba(59, 130, 246, 0.14)',
                  border: '1px solid rgba(59, 130, 246, 0.4)'
                }}>
                  <div style={{ fontSize: '12.5px', color: '#bfdbfe' }}>
                    <strong>Saved drill found:</strong> Prompt {Math.min(savedSession.current_index + 1, savedSession.prompts.length)} of {savedSession.prompts.length} ({savedSession.target_cefr})
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={handleResumeSaved}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '8px',
                        border: 'none',
                        background: '#2563eb',
                        color: '#fff',
                        fontSize: '12px',
                        fontWeight: '700',
                        cursor: 'pointer'
                      }}
                    >
                      ↩ Resume
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        saveSession(null);
                        setSavedSession(null);
                      }}
                      style={{
                        padding: '5px 8px',
                        borderRadius: '8px',
                        border: '1px solid rgba(148, 163, 184, 0.3)',
                        background: 'transparent',
                        color: '#cbd5e1',
                        fontSize: '11.5px',
                        cursor: 'pointer'
                      }}
                    >
                      Discard
                    </button>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <label style={{ fontSize: '13px', fontWeight: '800', color: '#e2e8f0' }}>
                  Source Answer ({sourceLabel})
                </label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <select
                    value={targetCefr}
                    onChange={(e) => setTargetCefr(e.target.value)}
                    style={{
                      background: 'rgba(255,255,255,0.06)',
                      color: '#fff',
                      border: '1px solid rgba(148, 163, 184, 0.3)',
                      borderRadius: '8px',
                      padding: '4px 8px',
                      fontSize: '12px',
                      fontWeight: '700'
                    }}
                  >
                    <option value="B1">Goal: B1</option>
                    <option value="B2">Goal: B2</option>
                  </select>
                  <select
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    style={{
                      background: 'rgba(255,255,255,0.06)',
                      color: '#fff',
                      border: '1px solid rgba(148, 163, 184, 0.3)',
                      borderRadius: '8px',
                      padding: '4px 8px',
                      fontSize: '12px',
                      fontWeight: '700'
                    }}
                  >
                    <option value="tech-interview">Tech Interview</option>
                    <option value="everyday">Everyday / Conversation</option>
                  </select>
                </div>
              </div>

              <textarea
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                placeholder="Paste a long spoken/written German answer (e.g. a 2-minute STAR story)..."
                rows={6}
                style={{
                  width: '100%',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 163, 184, 0.25)',
                  background: 'rgba(0,0,0,0.35)',
                  color: '#f8fafc',
                  padding: '12px',
                  fontSize: '14px',
                  lineHeight: 1.5,
                  resize: 'vertical',
                  boxSizing: 'border-box'
                }}
              />

              <button
                type="button"
                onClick={handleDecompose}
                disabled={isDecomposing || !sourceText.trim()}
                style={{
                  padding: '12px 18px',
                  borderRadius: '12px',
                  border: 'none',
                  background: isDecomposing
                    ? 'rgba(59, 130, 246, 0.45)'
                    : 'linear-gradient(135deg, #2563eb, #10b981)',
                  color: '#fff',
                  fontSize: '14px',
                  fontWeight: '800',
                  cursor: isDecomposing || !sourceText.trim() ? 'not-allowed' : 'pointer'
                }}
              >
                {isDecomposing ? '⏳ Breaking into 4 × 20s prompts...' : '⚡ Generate 4 Prompts (20s Drill)'}
              </button>
            </div>
          )}

          {/* VIEW 2: ACTIVE DRILL (Prompts 1–4) */}
          {session && session.status === 'active' && currentPrompt && (
            <>
              {/* 4-Step Progress Strip */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                {session.prompts.map((p, idx) => {
                  const isCurrent = idx === session.current_index;
                  const isDone = p.status === 'completed';
                  return (
                    <div
                      key={p.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: '10px',
                        border: isCurrent
                          ? '1.5px solid #3b82f6'
                          : isDone
                            ? '1px solid rgba(16, 185, 129, 0.45)'
                            : '1px solid rgba(148, 163, 184, 0.18)',
                        background: isCurrent
                          ? 'rgba(59, 130, 246, 0.16)'
                          : isDone
                            ? 'rgba(16, 185, 129, 0.12)'
                            : 'rgba(255,255,255,0.03)',
                        fontSize: '11px',
                        fontWeight: '700',
                        color: isDone ? '#6ee7b7' : isCurrent ? '#bfdbfe' : '#94a3b8'
                      }}
                    >
                      {isDone ? '✅' : isCurrent ? '▶' : '○'} {idx + 1}. {p.angle}
                    </div>
                  );
                })}
              </div>

              {/* Prompt Card */}
              <div style={{
                background: '#0f172a',
                border: '1px solid rgba(148, 163, 184, 0.22)',
                borderRadius: '16px',
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1, minWidth: '220px' }}>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <span style={{ fontSize: '11px', fontWeight: '800', color: '#60a5fa', textTransform: 'uppercase' }}>
                        Prompt {session.current_index + 1} of {session.prompts.length} · {currentPrompt.angle}
                      </span>
                      {currentPrompt.focus_tags.map(tag => (
                        <span
                          key={tag}
                          style={{
                            fontSize: '10px',
                            padding: '2px 7px',
                            borderRadius: '999px',
                            background: 'rgba(168, 85, 247, 0.16)',
                            border: '1px solid rgba(168, 85, 247, 0.35)',
                            color: '#d8b4fe',
                            fontWeight: '700'
                          }}
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                    <div style={{ fontSize: '19px', fontWeight: '800', color: '#fff', lineHeight: 1.35, display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                      <span>{currentPrompt.question}</span>
                      {speakGermanText && (
                        <button
                          type="button"
                          className="sound-btn"
                          onClick={() => speakGermanText(currentPrompt.question)}
                          title="Hear prompt"
                          style={{ flexShrink: 0, width: '30px', height: '30px', fontSize: '13px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          🔊
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 20s Timer Badge */}
                  <button
                    type="button"
                    onClick={() => {
                      if (timerRunning) setTimerRunning(false);
                      else {
                        if (timerSec === 0) setTimerSec(20);
                        setTimerRunning(true);
                      }
                    }}
                    style={{
                      minWidth: '88px',
                      padding: '8px 12px',
                      borderRadius: '12px',
                      border: `1.5px solid ${timerSec <= 5 ? '#ef4444' : timerRunning ? '#10b981' : 'rgba(148, 163, 184, 0.35)'}`,
                      background: timerSec <= 5 ? 'rgba(239, 68, 68, 0.16)' : timerRunning ? 'rgba(16, 185, 129, 0.16)' : 'rgba(255,255,255,0.05)',
                      color: timerSec <= 5 ? '#fca5a5' : timerRunning ? '#6ee7b7' : '#e2e8f0',
                      fontSize: '20px',
                      fontWeight: '800',
                      fontVariantNumeric: 'tabular-nums',
                      cursor: 'pointer',
                      textAlign: 'center'
                    }}
                    title="Click to start/pause 20s timer"
                  >
                    {timerSec}s
                    <div style={{ fontSize: '9.5px', fontWeight: '700', opacity: 0.85 }}>
                      {timerRunning ? 'PAUSE' : '20S TIMER'}
                    </div>
                  </button>
                </div>

                {/* Collapsed Target Frame Rescue Hint */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowTargetFrame(v => !v)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '8px',
                      border: '1px solid rgba(148, 163, 184, 0.25)',
                      background: 'rgba(255,255,255,0.04)',
                      color: '#cbd5e1',
                      fontSize: '12px',
                      fontWeight: '600',
                      cursor: 'pointer'
                    }}
                  >
                    {showTargetFrame ? '🙈 Hide Target Frame' : '💡 Show Target Frame (Rescue Hint)'}
                  </button>
                  {showTargetFrame && (
                    <div style={{
                      marginTop: '8px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: 'rgba(59, 130, 246, 0.1)',
                      border: '1px solid rgba(59, 130, 246, 0.3)',
                      color: '#dbeafe',
                      fontSize: '13.5px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px'
                    }}>
                      <span>{currentPrompt.target_frame}</span>
                      {speakGermanText && (
                        <button
                          type="button"
                          className="sound-btn"
                          onClick={() => speakGermanText(currentPrompt.target_frame)}
                          style={{ width: '28px', height: '28px', padding: 0, fontSize: '12px', flexShrink: 0 }}
                        >
                          🔊
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* STATE: PROMPT_READY / RECORDING */}
                {currentPrompt.status === 'prompt_ready' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <textarea
                      value={answerText}
                      onChange={(e) => setAnswerText(e.target.value)}
                      placeholder="Record with Whisper or type your ~20s German answer here..."
                      rows={3}
                      style={{
                        width: '100%',
                        borderRadius: '10px',
                        border: '1px solid rgba(148, 163, 184, 0.25)',
                        background: 'rgba(0,0,0,0.35)',
                        color: '#fff',
                        padding: '10px 12px',
                        fontSize: '14px',
                        lineHeight: 1.45,
                        boxSizing: 'border-box'
                      }}
                    />

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => toggleRecording('prompt')}
                        disabled={isTranscribing}
                        style={{
                          padding: '10px 14px',
                          borderRadius: '10px',
                          border: `1px solid ${isRecording ? '#ef4444' : 'rgba(239, 68, 68, 0.45)'}`,
                          background: isRecording ? '#dc2626' : 'rgba(239, 68, 68, 0.16)',
                          color: '#fff',
                          fontSize: '13px',
                          fontWeight: '700',
                          cursor: isTranscribing ? 'not-allowed' : 'pointer'
                        }}
                      >
                        {isTranscribing
                          ? '⏳ Transcribing...'
                          : isRecording
                            ? `⏹️ Stop (${recordingSec}s)`
                            : '🎙️ Record 20s (Whisper)'}
                      </button>

                      <button
                        type="button"
                        onClick={handleAnalyzeAnswer}
                        disabled={isAnalyzing || isRecording || isTranscribing || !answerText.trim()}
                        style={{
                          padding: '10px 16px',
                          borderRadius: '10px',
                          border: 'none',
                          background: isAnalyzing || !answerText.trim()
                            ? 'rgba(16, 185, 129, 0.35)'
                            : 'linear-gradient(135deg, #10b981, #059669)',
                          color: '#fff',
                          fontSize: '13px',
                          fontWeight: '800',
                          cursor: isAnalyzing || !answerText.trim() ? 'not-allowed' : 'pointer'
                        }}
                      >
                        {isAnalyzing ? '⏳ Finding 1 top fix...' : '🔍 Get 1 Fix'}
                      </button>
                    </div>
                  </div>
                )}

                {/* STATE: REPAIR_REPEAT (Strictly 1 Fix + 3x Out-Loud Counter) */}
                {currentPrompt.status === 'repair_repeat' && currentPrompt.repair && (() => {
                  const meta = CATEGORY_STYLES[currentPrompt.repair.category] || CATEGORY_STYLES.word_order;
                  const repeatsDone = currentPrompt.repeats_done || 0;
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {/* User answer + quick pacing stats */}
                      <div style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: 'rgba(255,255,255,0.04)',
                        fontSize: '13px',
                        color: '#cbd5e1'
                      }}>
                        <div style={{ fontSize: '10.5px', color: '#94a3b8', fontWeight: '700', marginBottom: '3px' }}>
                          YOUR ANSWER
                        </div>
                        {currentPrompt.answer_text}
                        {currentPrompt.speech_stats?.hasAudio && (
                          <div style={{ marginTop: '6px', fontSize: '11px', color: '#93c5fd', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                            <span>⚡ {currentPrompt.speech_stats.wpm} WPM</span>
                            <span>⏱️ {formatRecordingDuration(currentPrompt.speech_stats.totalDurationSec)}</span>
                            <span>⏸️ {currentPrompt.speech_stats.pauseSec}s pauses</span>
                          </div>
                        )}
                      </div>

                      {/* SINGLE FIX CARD */}
                      <div style={{
                        padding: '16px',
                        borderRadius: '12px',
                        background: meta.bg,
                        border: `1.5px solid ${meta.border}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                          <span style={{ fontSize: '11px', fontWeight: '800', color: meta.color, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            1 Fix · {meta.label}
                          </span>
                          {currentPrompt.repair.excerpt && (
                            <span style={{ fontSize: '11.5px', color: '#e2e8f0', opacity: 0.85, fontStyle: 'italic' }}>
                              “{currentPrompt.repair.excerpt}”
                            </span>
                          )}
                        </div>

                        <div style={{
                          fontSize: '18px',
                          fontWeight: '800',
                          color: '#fff',
                          lineHeight: 1.4,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '10px'
                        }}>
                          <span>{currentPrompt.repair.correction_sentence}</span>
                          {speakGermanText && (
                            <button
                              type="button"
                              className="sound-btn"
                              onClick={() => speakGermanText(currentPrompt.repair.correction_sentence)}
                              title="Hear repaired sentence"
                              style={{ width: '34px', height: '34px', padding: 0, fontSize: '15px', flexShrink: 0 }}
                            >
                              🔊
                            </button>
                          )}
                        </div>

                        <div style={{ fontSize: '13px', color: '#f1f5f9', opacity: 0.92 }}>
                          {currentPrompt.repair.explanation_short}
                        </div>
                      </div>

                      {/* 3x Out-Loud Repair Counter */}
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        flexWrap: 'wrap',
                        padding: '12px 14px',
                        borderRadius: '12px',
                        background: 'rgba(15, 23, 42, 0.9)',
                        border: '1px solid rgba(148, 163, 184, 0.25)'
                      }}>
                        <div style={{ fontSize: '12.5px', fontWeight: '700', color: '#e2e8f0' }}>
                          Say it out loud 3× ({repeatsDone}/3):
                        </div>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          {[1, 2, 3].map(n => {
                            const done = repeatsDone >= n;
                            return (
                              <button
                                key={n}
                                type="button"
                                onClick={() => handleMarkRepeat(done && repeatsDone === n ? n - 1 : n)}
                                style={{
                                  width: '44px',
                                  height: '38px',
                                  borderRadius: '10px',
                                  border: `1.5px solid ${done ? '#10b981' : 'rgba(148, 163, 184, 0.35)'}`,
                                  background: done ? 'rgba(16, 185, 129, 0.28)' : 'rgba(255,255,255,0.05)',
                                  color: done ? '#6ee7b7' : '#cbd5e1',
                                  fontSize: '14px',
                                  fontWeight: '800',
                                  cursor: 'pointer'
                                }}
                              >
                                {done ? '✓' : ''}x{n}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => {
                            const nextPrompts = session.prompts.map((p, idx) =>
                              idx === session.current_index
                                ? { ...p, status: 'prompt_ready' }
                                : p
                            );
                            updateAndPersistSession({ ...session, prompts: nextPrompts });
                            setTimerSec(20);
                          }}
                          style={{
                            padding: '9px 14px',
                            borderRadius: '10px',
                            border: '1px solid rgba(148, 163, 184, 0.3)',
                            background: 'rgba(255,255,255,0.05)',
                            color: '#cbd5e1',
                            fontSize: '12.5px',
                            fontWeight: '700',
                            cursor: 'pointer'
                          }}
                        >
                          ↺ Re-record Answer
                        </button>

                        <button
                          type="button"
                          onClick={handleAdvanceNext}
                          disabled={repeatsDone < 3}
                          style={{
                            padding: '10px 18px',
                            borderRadius: '10px',
                            border: 'none',
                            background: repeatsDone >= 3
                              ? 'linear-gradient(135deg, #2563eb, #10b981)'
                              : 'rgba(148, 163, 184, 0.25)',
                            color: repeatsDone >= 3 ? '#fff' : '#94a3b8',
                            fontSize: '13.5px',
                            fontWeight: '800',
                            cursor: repeatsDone >= 3 ? 'pointer' : 'not-allowed'
                          }}
                        >
                          {session.current_index + 1 >= session.prompts.length
                            ? '🎉 Go to 60–90s Stitch-Back →'
                            : 'Next Prompt →'}
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </>
          )}

          {/* VIEW 3: OPTIONAL 60-90s STITCH-BACK */}
          {session && (session.status === 'stitch_back' || session.status === 'completed') && (
            <div style={{
              background: '#0f172a',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              borderRadius: '16px',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px'
            }}>
              <div>
                <div style={{ fontSize: '18px', fontWeight: '800', color: '#6ee7b7' }}>
                  🎯 All 4 Prompts Repaired! Optional 60–90s Stitch-Back
                </div>
                <div style={{ fontSize: '12.5px', color: '#cbd5e1', marginTop: '4px' }}>
                  Combine all 4 repaired chunks into one continuous spoken answer.
                </div>
              </div>

              {/* Telemetry Summary */}
              {telemetry && (
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <span style={{ padding: '5px 10px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.16)', color: '#6ee7b7', fontSize: '12px', fontWeight: '700' }}>
                    ✅ {telemetry.repairsCompleted}/4 repairs completed
                  </span>
                  {telemetry.avgWpm !== null && (
                    <span style={{ padding: '5px 10px', borderRadius: '8px', background: 'rgba(59, 130, 246, 0.16)', color: '#93c5fd', fontSize: '12px', fontWeight: '700' }}>
                      ⚡ Avg {telemetry.avgWpm} WPM
                    </span>
                  )}
                  {telemetry.avgPauseMs !== null && (
                    <span style={{ padding: '5px 10px', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.16)', color: '#fcd34d', fontSize: '12px', fontWeight: '700' }}>
                      ⏸️ Avg {(telemetry.avgPauseMs / 1000).toFixed(1)}s pauses
                    </span>
                  )}
                  {telemetry.topCategory && (
                    <span style={{ padding: '5px 10px', borderRadius: '8px', background: 'rgba(168, 85, 247, 0.16)', color: '#d8b4fe', fontSize: '12px', fontWeight: '700' }}>
                      🏷️ Top fix: {CATEGORY_STYLES[telemetry.topCategory]?.label || telemetry.topCategory}
                    </span>
                  )}
                </div>
              )}

              {/* 4 Repaired Sentences */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {session.prompts.map((p, idx) => (
                  <div
                    key={p.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: 'rgba(255,255,255,0.04)',
                      borderLeft: '3px solid #10b981',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px'
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '10.5px', fontWeight: '700', color: '#94a3b8' }}>
                        {idx + 1}. {p.angle}
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: '700', color: '#fff', marginTop: '2px' }}>
                        {p.repair?.correction_sentence || p.target_frame}
                      </div>
                    </div>
                    {speakGermanText && (
                      <button
                        type="button"
                        className="sound-btn"
                        onClick={() => speakGermanText(p.repair?.correction_sentence || p.target_frame)}
                        style={{ width: '28px', height: '28px', padding: 0, fontSize: '12px', flexShrink: 0 }}
                      >
                        🔊
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* 60s / 90s Timer + Record */}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                {[60, 90].map(sec => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      setStitchDuration(sec);
                      setStitchTimerSec(sec);
                      setStitchTimerRunning(false);
                    }}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: `1px solid ${stitchDuration === sec ? '#3b82f6' : 'rgba(148, 163, 184, 0.25)'}`,
                      background: stitchDuration === sec ? 'rgba(59, 130, 246, 0.2)' : 'transparent',
                      color: stitchDuration === sec ? '#93c5fd' : '#94a3b8',
                      fontSize: '12px',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                  >
                    {sec}s
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => toggleRecording('stitch')}
                  disabled={isTranscribing}
                  style={{
                    padding: '9px 16px',
                    borderRadius: '10px',
                    border: 'none',
                    background: isRecording ? '#dc2626' : '#10b981',
                    color: '#fff',
                    fontSize: '13px',
                    fontWeight: '800',
                    cursor: 'pointer'
                  }}
                >
                  {isTranscribing
                    ? '⏳ Transcribing...'
                    : isRecording
                      ? `⏹️ Stop (${stitchTimerSec}s left)`
                      : `🎙️ Record ${stitchDuration}s Stitch-Back`}
                </button>
                <button
                  type="button"
                  onClick={handleFinishSession}
                  style={{
                    padding: '9px 16px',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 163, 184, 0.35)',
                    background: 'rgba(255,255,255,0.06)',
                    color: '#fff',
                    fontSize: '13px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    marginLeft: 'auto'
                  }}
                >
                  ✓ Finish &amp; Save
                </button>
              </div>

              {stitchTranscript && (
                <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(0,0,0,0.3)', fontSize: '13px', color: '#e2e8f0' }}>
                  <div style={{ fontSize: '10.5px', fontWeight: '700', color: '#6ee7b7', marginBottom: '4px' }}>
                    STITCH-BACK TRANSCRIPT
                  </div>
                  {stitchTranscript}
                  {stitchStats?.hasAudio && (
                    <div style={{ marginTop: '6px', fontSize: '11.5px', color: '#93c5fd', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                      <span>⚡ {stitchStats.wpm} WPM ({stitchStats.netWpm} net)</span>
                      <span>⏱️ {formatRecordingDuration(stitchStats.totalDurationSec)}</span>
                      <span>⏸️ {stitchStats.pauseSec}s pauses</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
