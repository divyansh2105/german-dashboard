import React, { useState, useEffect, useRef } from 'react';
import { queryGemini } from '../utils/geminiApi';
import {
  getSupportedAudioMimeType,
  createVoiceMediaRecorder,
  transcribeWithGroqWhisper,
  computeSpeechStats,
  formatRecordingDuration
} from '../utils/groqWhisper';
import { recordSpeakingStat, loadSpeakingStatsHistory } from '../utils/speakingStatsHistory';
import { maybeAutoSaveCompressionDrill } from '../utils/audioRecordingStore';

const ANSWER_SEC_STORAGE_KEY = 'b1_interview_answer_sec';
const LIVE_WPM_STORAGE_KEY = 'b1_live_wpm_enabled';
const ANSWER_SEC_OPTIONS = [60, 90, 120];
const COMPRESSION_STEPS = [120, 90, 60];
const PREP_SECONDS = 10;

export function useSpeakingTimerTools({
  apiKey,
  selectedModel,
  availableModels,
  setFallbackNotice,
  groqApiKey,
  sttEngine = 'browser',
  onOpenGroqKeyModal,
  speakGermanText,
  promptContext = '',
  autoSpeakText = '',
  isRecording = false,
  mediaStream = null,
  liveTranscript = '',
  onStartRecording,
  onStopRecording,
  onUseLatestTake,
  onBeforeOpenCompression,
  resetKey
}) {
  const [liveWpmEnabled, setLiveWpmEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem(LIVE_WPM_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [liveWpm, setLiveWpm] = useState(0);
  const [compressionStream, setCompressionStream] = useState(null);
  const liveTranscriptRef = useRef(liveTranscript);
  liveTranscriptRef.current = liveTranscript;
  const [answerDurationSec, setAnswerDurationSec] = useState(() => {
    try {
      const saved = parseInt(localStorage.getItem(ANSWER_SEC_STORAGE_KEY) || '60', 10);
      return ANSWER_SEC_OPTIONS.includes(saved) ? saved : 60;
    } catch {
      return 60;
    }
  });
  const answerDurationSecRef = useRef(answerDurationSec);
  const [timerPhase, setTimerPhase] = useState('idle'); // 'idle' | 'prep' | 'answering'
  const [timerSec, setTimerSec] = useState(0);

  const [compressionOpen, setCompressionOpen] = useState(false);
  const [compressionStep, setCompressionStep] = useState(0);
  const [compressionPhase, setCompressionPhase] = useState('ready'); // 'ready' | 'recording' | 'transcribing' | 'between' | 'done'
  const [compressionSecLeft, setCompressionSecLeft] = useState(120);
  const [compressionTakes, setCompressionTakes] = useState([]);
  const [compressionReview, setCompressionReview] = useState(null);
  const [isEvaluatingCompression, setIsEvaluatingCompression] = useState(false);
  const [toolError, setToolError] = useState(null);

  const pressureIntervalRef = useRef(null);
  const compressionIntervalRef = useRef(null);
  const compressionRecorderRef = useRef(null);
  const compressionStreamRef = useRef(null);
  const compressionChunksRef = useRef([]);
  const compressionRecogRef = useRef(null);
  const compressionStartTimeRef = useRef(0);
  const compressionTranscriptRef = useRef('');
  const compressionTakesRef = useRef([]);
  const drillHistorySnapshotRef = useRef([]);

  const onStartRef = useRef(onStartRecording);
  const onStopRef = useRef(onStopRecording);
  onStartRef.current = onStartRecording;
  onStopRef.current = onStopRecording;

  useEffect(() => {
    answerDurationSecRef.current = answerDurationSec;
    try {
      localStorage.setItem(ANSWER_SEC_STORAGE_KEY, String(answerDurationSec));
    } catch {}
  }, [answerDurationSec]);

  const clearPressureTimer = () => {
    if (pressureIntervalRef.current) {
      clearInterval(pressureIntervalRef.current);
      pressureIntervalRef.current = null;
    }
    setTimerPhase('idle');
    setTimerSec(0);
  };

  const clearCompressionRuntime = () => {
    if (compressionIntervalRef.current) {
      clearInterval(compressionIntervalRef.current);
      compressionIntervalRef.current = null;
    }
    if (compressionRecogRef.current) {
      try { compressionRecogRef.current.stop(); } catch {}
      compressionRecogRef.current = null;
    }
    if (compressionRecorderRef.current && compressionRecorderRef.current.state !== 'inactive') {
      try { compressionRecorderRef.current.stop(); } catch {}
    }
    if (compressionStreamRef.current) {
      compressionStreamRef.current.getTracks().forEach(t => t.stop());
      compressionStreamRef.current = null;
    }
    setCompressionStream(null);
  };

  const resetCompressionDrill = () => {
    clearCompressionRuntime();
    setCompressionTakes(prev => {
      prev.forEach(t => {
        if (t?.audioUrl) {
          try { URL.revokeObjectURL(t.audioUrl); } catch {}
        }
      });
      return [];
    });
    setCompressionOpen(false);
    setCompressionStep(0);
    setCompressionPhase('ready');
    setCompressionSecLeft(COMPRESSION_STEPS[0]);
    setCompressionReview(null);
    setIsEvaluatingCompression(false);
    setToolError(null);
  };

  useEffect(() => {
    clearPressureTimer();
    resetCompressionDrill();
  }, [resetKey]);

  useEffect(() => {
    try {
      localStorage.setItem(LIVE_WPM_STORAGE_KEY, String(liveWpmEnabled));
    } catch {}
  }, [liveWpmEnabled]);

  const effectiveStream = mediaStream || compressionStream;
  const effectiveRecording = Boolean(isRecording || compressionPhase === 'recording');

  useEffect(() => {
    if (!liveWpmEnabled || !effectiveRecording) {
      setLiveWpm(0);
      return;
    }

    const startedAt = Date.now();
    const countWords = (txt) => (txt || '').trim().split(/\s+/).filter(Boolean).length;

    if (effectiveStream && typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtx();
      const source = audioCtx.createMediaStreamSource(effectiveStream);
      const filter = audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1000;
      filter.Q.value = 0.7;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(filter);
      filter.connect(analyser);
      const dataArray = new Float32Array(analyser.fftSize);

      let noiseFloor = 0.005;
      let peakRms = 0.025;
      let fastEnv = 0;
      let slowEnv = 0;
      let inVoice = false;
      let sawDip = false;
      let localPeak = 0;
      let localDip = 0;
      let lastSyllableAt = 0;
      let smoothedWpm = 0;
      let syllableCount = 0;

      const sampleInterval = setInterval(() => {
        analyser.getFloatTimeDomainData(dataArray);
        let sumSq = 0;
        for (let i = 0; i < dataArray.length; i += 1) {
          sumSq += dataArray[i] * dataArray[i];
        }
        const rms = Math.sqrt(sumSq / dataArray.length);
        const now = Date.now();

        fastEnv = fastEnv * 0.45 + rms * 0.55;
        slowEnv = slowEnv * 0.90 + rms * 0.10;

        if (rms < noiseFloor * 1.6) {
          noiseFloor = noiseFloor * 0.97 + rms * 0.03;
        } else {
          noiseFloor = noiseFloor * 0.997 + rms * 0.003;
        }
        if (rms > peakRms) {
          peakRms = peakRms * 0.85 + rms * 0.15;
        } else {
          peakRms = peakRms * 0.995 + rms * 0.005;
        }

        const voiceThresh = Math.max(0.007, noiseFloor * 1.9, peakRms * 0.18);
        const silenceThresh = voiceThresh * 0.65;

        if (fastEnv >= voiceThresh) {
          if (!inVoice) {
            inVoice = true;
            sawDip = false;
            localPeak = fastEnv;
            localDip = fastEnv;
            if (now - lastSyllableAt >= 135) {
              lastSyllableAt = now;
              syllableCount += 1;
            }
          } else if (!sawDip) {
            if (fastEnv > localPeak) {
              localPeak = fastEnv;
            } else if (fastEnv < localPeak * 0.72) {
              sawDip = true;
              localDip = fastEnv;
            }
          } else {
            if (fastEnv < localDip) {
              localDip = fastEnv;
            } else if (fastEnv >= localDip * 1.22 && fastEnv >= slowEnv * 0.85 && now - lastSyllableAt >= 135) {
              lastSyllableAt = now;
              syllableCount += 1;
              localPeak = fastEnv;
              sawDip = false;
            }
          }
        } else if (fastEnv < silenceThresh) {
          inVoice = false;
          sawDip = false;
          localPeak = 0;
          localDip = 0;
        }
      }, 20);

      const calcInterval = setInterval(() => {
        const now = Date.now();
        const elapsedSec = (now - startedAt) / 1000;
        if (elapsedSec < 1.5) return;
        const estWords = syllableCount / 1.55;
        const rawWpm = (estWords / elapsedSec) * 60;
        smoothedWpm = smoothedWpm === 0 ? rawWpm : smoothedWpm * 0.6 + rawWpm * 0.4;
        setLiveWpm(Math.max(0, Math.min(240, Math.round(smoothedWpm))));
      }, 250);

      return () => {
        clearInterval(sampleInterval);
        clearInterval(calcInterval);
        try { source.disconnect(); } catch {}
        try { filter.disconnect(); } catch {}
        audioCtx.close().catch(() => {});
      };
    }

    // Fallback for Browser SpeechRecognition when no MediaStream is attached
    const baseWords = countWords(liveTranscriptRef.current);
    const fallbackInterval = setInterval(() => {
      const elapsedSec = (Date.now() - startedAt) / 1000;
      if (elapsedSec < 1.5) return;
      const deltaWords = Math.max(0, countWords(liveTranscriptRef.current) - baseWords);
      setLiveWpm(Math.round((deltaWords / elapsedSec) * 60));
    }, 300);

    return () => clearInterval(fallbackInterval);
  }, [liveWpmEnabled, effectiveRecording, effectiveStream]);

  useEffect(() => {
    return () => {
      if (pressureIntervalRef.current) clearInterval(pressureIntervalRef.current);
      clearCompressionRuntime();
    };
  }, []);

  const beginAnswerCountdown = async () => {
    if (pressureIntervalRef.current) {
      clearInterval(pressureIntervalRef.current);
      pressureIntervalRef.current = null;
    }
    const started = onStartRef.current ? await onStartRef.current() : false;
    if (started === false) {
      clearPressureTimer();
      return;
    }

    const totalAnswerSec = answerDurationSecRef.current || 60;
    setTimerPhase('answering');
    setTimerSec(totalAnswerSec);
    let rem = totalAnswerSec;
    pressureIntervalRef.current = setInterval(() => {
      rem -= 1;
      setTimerSec(rem);
      if (rem <= 0) {
        clearPressureTimer();
        if (onStopRef.current) onStopRef.current();
      }
    }, 1000);
  };

  const startPressureSimulation = () => {
    clearPressureTimer();
    setToolError(null);
    if (onStopRef.current) onStopRef.current();
    if (autoSpeakText && speakGermanText) {
      speakGermanText(autoSpeakText);
    }

    setTimerPhase('prep');
    setTimerSec(PREP_SECONDS);
    let rem = PREP_SECONDS;
    pressureIntervalRef.current = setInterval(() => {
      rem -= 1;
      setTimerSec(rem);
      if (rem <= 0) {
        beginAnswerCountdown();
      }
    }, 1000);
  };

  const cancelSimulation = () => {
    clearPressureTimer();
    if (onStopRef.current) onStopRef.current();
  };

  const handleOpenCompression = () => {
    clearPressureTimer();
    if (onStopRef.current) onStopRef.current();
    resetCompressionDrill();
    if (onBeforeOpenCompression) onBeforeOpenCompression();
    setCompressionOpen(true);
    setCompressionStep(0);
    setCompressionPhase('ready');
    setCompressionSecLeft(COMPRESSION_STEPS[0]);
  };

  const finishCompressionTakeEarly = () => {
    if (compressionIntervalRef.current) {
      clearInterval(compressionIntervalRef.current);
      compressionIntervalRef.current = null;
    }
    if (compressionRecorderRef.current && compressionRecorderRef.current.state !== 'inactive') {
      compressionRecorderRef.current.stop();
    } else if (compressionRecogRef.current) {
      try { compressionRecogRef.current.stop(); } catch {}
    }
  };

  const startCompressionTake = async (stepIdx) => {
    const targetSec = COMPRESSION_STEPS[stepIdx] || 60;
    if (stepIdx === 0) {
      compressionTakesRef.current = [];
      drillHistorySnapshotRef.current = loadSpeakingStatsHistory();
    }
    setToolError(null);
    setCompressionStep(stepIdx);
    setCompressionSecLeft(targetSec);
    compressionTranscriptRef.current = '';

    const finalizeTake = (transcriptText, recObj) => {
      const stats = computeSpeechStats({
        text: transcriptText,
        recordings: recObj ? [recObj] : []
      });
      const statEntry = recordSpeakingStat({
        exerciseType: 'compression',
        label: `4/3/2 Take #${stepIdx + 1} (${targetSec}s)`,
        stats,
        takeNumber: stepIdx + 1,
        targetSec
      });
      const nextTakeObj = {
        takeNumber: stepIdx + 1,
        targetSec,
        transcript: transcriptText,
        stats,
        statEntry,
        recording: recObj || null,
        audioUrl: recObj?.audioUrl || null
      };
      const updatedTakes = [...compressionTakesRef.current, nextTakeObj];
      compressionTakesRef.current = updatedTakes;
      setCompressionTakes(updatedTakes);

      if (stepIdx >= COMPRESSION_STEPS.length - 1) {
        setCompressionPhase('done');
        maybeAutoSaveCompressionDrill({
          takes: updatedTakes,
          historyBeforeDrill: drillHistorySnapshotRef.current
        }).catch(() => {});
      } else {
        setCompressionStep(stepIdx + 1);
        setCompressionSecLeft(COMPRESSION_STEPS[stepIdx + 1]);
        setCompressionPhase('between');
      }
    };

    const startCountdown = () => {
      let rem = targetSec;
      compressionIntervalRef.current = setInterval(() => {
        rem -= 1;
        setCompressionSecLeft(rem);
        if (rem <= 0) {
          finishCompressionTakeEarly();
        }
      }, 1000);
    };

    if (sttEngine === 'whisper') {
      if (!groqApiKey || !groqApiKey.trim()) {
        setToolError('Please set your Groq API Key first (🔑 Groq button above) to use Whisper.');
        if (onOpenGroqKeyModal) onOpenGroqKeyModal();
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        compressionStreamRef.current = stream;
        setCompressionStream(stream);
        const { mimeType } = getSupportedAudioMimeType();
        const recorder = createVoiceMediaRecorder(stream, mimeType);
        compressionRecorderRef.current = recorder;
        compressionChunksRef.current = [];
        compressionStartTimeRef.current = Date.now();

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) compressionChunksRef.current.push(e.data);
        };

        recorder.onstop = async () => {
          if (compressionIntervalRef.current) {
            clearInterval(compressionIntervalRef.current);
            compressionIntervalRef.current = null;
          }
          if (compressionStreamRef.current) {
            compressionStreamRef.current.getTracks().forEach(t => t.stop());
            compressionStreamRef.current = null;
          }
          setCompressionStream(null);
          const blobType = recorder.mimeType || mimeType || 'audio/webm';
          const audioBlob = new Blob(compressionChunksRef.current, { type: blobType });
          compressionChunksRef.current = [];
          if (audioBlob.size === 0) {
            setCompressionPhase(stepIdx === 0 ? 'ready' : 'between');
            return;
          }

          const elapsedSec = Math.max(0.5, (Date.now() - compressionStartTimeRef.current) / 1000);
          setCompressionPhase('transcribing');
          try {
            const { text: transcript, duration, segments, words, audioAnalysis } = await transcribeWithGroqWhisper({
              audioBlob,
              apiKey: groqApiKey,
              language: 'de'
            });
            const durationSec = typeof duration === 'number' && duration > 0 ? duration : elapsedSec;
            const audioUrl = URL.createObjectURL(audioBlob);
            finalizeTake((transcript || '').trim(), { durationSec, segments, words, audioAnalysis, audioUrl, audioBlob });
          } catch (err) {
            setToolError(`Whisper error: ${err.message}`);
            setCompressionPhase(stepIdx === 0 ? 'ready' : 'between');
          }
        };

        recorder.start(250);
        setCompressionPhase('recording');
        startCountdown();
      } catch (err) {
        setToolError(`Microphone access denied or unavailable: ${err.message}`);
      }
      return;
    }

    const SpeechRecognition = typeof window !== 'undefined'
      ? (window.SpeechRecognition || window.webkitSpeechRecognition)
      : null;
    if (!SpeechRecognition) {
      setToolError('Speech recognition is not supported in this browser. Try Chrome or switch to Whisper.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'de-DE';
    recognition.interimResults = true;
    recognition.continuous = true;
    compressionStartTimeRef.current = Date.now();

    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i][0].transcript;
      }
      compressionTranscriptRef.current = transcript.trim();
    };
    recognition.onerror = (e) => {
      setToolError(`Mic error: ${e.error}`);
    };
    recognition.onend = () => {
      if (compressionIntervalRef.current) {
        clearInterval(compressionIntervalRef.current);
        compressionIntervalRef.current = null;
      }
      const elapsedSec = Math.max(0.5, (Date.now() - compressionStartTimeRef.current) / 1000);
      finalizeTake(compressionTranscriptRef.current, { durationSec: elapsedSec });
    };

    compressionRecogRef.current = recognition;
    recognition.start();
    setCompressionPhase('recording');
    startCountdown();
  };

  const handleEvaluateCompression = async () => {
    if (!apiKey || !apiKey.trim()) {
      setToolError('Please set your Gemini API Key first.');
      return;
    }
    if (compressionTakes.length < 2) return;

    setToolError(null);
    setIsEvaluatingCompression(true);

    const takesText = compressionTakes.map(t =>
      `Take ${t.takeNumber} (Target ${t.targetSec}s | Actual ${formatRecordingDuration(t.stats?.totalDurationSec || 0)} | ${t.stats?.wpm || 0} WPM | Net ${t.stats?.netWpm || 0} WPM | Active ${t.stats?.speakingRatioPct ?? 100}%):\n"${t.transcript || '(empty)'}"`
    ).join('\n\n');

    const promptText = `${promptContext ? `Prompt / Context:\n"${promptContext}"\n\n` : ''}The candidate performed a 120s -> 90s -> 60s Compression Drill (telling the same message in tighter time windows):

${takesText}

Compare how the candidate's German fluency, conciseness, and core message evolved across the takes.
IMPORTANT LEVEL & STYLE CEILING for "upgraded60sVersion":
- Keep it strictly at SOLID B1 to MID-B2 spoken German (~85-105 words, realistic for 60 seconds of spontaneous speaking), preserving the candidate's own ideas and wording wherever natural.
- CONVERSATIONAL SPOKEN STYLE (NOT WRITTEN PROSE): Write it like someone actually talking out loud in a relaxed chat/interview over Zoom or coffee—never like a written essay, email, or cover letter. Use natural spoken rhythm, short direct sentences, spoken transitions ("Also", "Ehrlich gesagt", "Und dann", "Deshalb", "Kurz gesagt"), light everyday particles ("einfach", "eigentlich", "schon", "mal", "halt"), and direct spoken verbs ("gesprochen" instead of "ausgetauscht", "gefallen" instead of "angesprochen", "passt gut" instead of "deckt sich").
- Use conversational Perfekt and simple B1/B2 connectors (weil, dass, deshalb, außerdem, aber, wenn, obwohl) with at most 1 subordinate clause per sentence.
- DO NOT write C1 / formal HR / written-style German: avoid polished cover-letter or C1 phrases like "besonders angesprochen", "Anforderungsprofil", "deckt sich mit", "vollkommen bestätigt", "sich fachlich und persönlich einbringen", "darüber hinaus", "maßgeblich", heavy nominalizations, or complex Genitiv chains.

Return ONLY valid JSON:
{
  "messageRetention": "<Did they keep the core message and details when compressing to 60s?>",
  "fluencyProgress": "<How pace, pauses, or automatic phrasing improved across takes>",
  "remainingBottlenecks": ["<1-2 specific German phrasing bottlenecks that still slowed them down>"],
  "upgraded60sVersion": "<A crisp, natural solid-B1 to mid-B2 spoken 60-second German version (~85-105 words) preserving the key details>"
}`;

    try {
      const { parsedJson, text: rawText } = await queryGemini({
        apiKey,
        preferredModel: selectedModel,
        availableModels,
        prompt: promptText,
        systemInstruction: 'You are a German speaking & interview coach evaluating a 120s->90s->60s fluency compression drill. Any upgraded German version you write MUST stay strictly at solid B1 to mid-B2 spoken level (simple everyday verbs, conversational Perfekt, no C1/HR/written prose). Return ONLY valid JSON.',
        jsonMode: true,
        onFallback: ({ failedModel, nextModel }) => {
          if (setFallbackNotice) setFallbackNotice(`Model ${failedModel} overloaded. Trying ${nextModel}...`);
        }
      });

      let review = parsedJson;
      if (!review && rawText) {
        review = JSON.parse(rawText);
      }
      setCompressionReview(review);
    } catch (err) {
      setToolError(err.message || 'Could not evaluate compression drill.');
    } finally {
      setIsEvaluatingCompression(false);
    }
  };

  const handleUseLatestTake = () => {
    const latest = compressionTakes[compressionTakes.length - 1];
    if (!latest || !onUseLatestTake) return;
    onUseLatestTake(latest);
  };

  return {
    answerDurationSec,
    setAnswerDurationSec,
    timerPhase,
    timerSec,
    startPressureSimulation,
    beginAnswerCountdown,
    cancelSimulation,
    clearPressureTimer,
    compressionOpen,
    compressionStep,
    compressionPhase,
    compressionSecLeft,
    compressionTakes,
    compressionReview,
    isEvaluatingCompression,
    toolError,
    setToolError,
    handleOpenCompression,
    startCompressionTake,
    finishCompressionTakeEarly,
    resetCompressionDrill,
    handleEvaluateCompression,
    handleUseLatestTake,
    liveWpmEnabled,
    setLiveWpmEnabled,
    liveWpm,
    isLiveWpmActive: effectiveRecording
  };
}

function LiveWpmPill({ liveWpmEnabled, setLiveWpmEnabled, liveWpm, isLiveWpmActive }) {
  const getWpmColor = () => {
    if (!liveWpmEnabled) return { bg: 'rgba(255,255,255,0.04)', border: 'rgba(255,255,255,0.1)', text: 'var(--text-muted)' };
    if (!isLiveWpmActive) return { bg: 'rgba(16, 185, 129, 0.12)', border: 'rgba(16, 185, 129, 0.35)', text: '#6ee7b7' };
    if (liveWpm < 70) return { bg: 'rgba(245, 158, 11, 0.2)', border: '1px solid rgba(245, 158, 11, 0.5)', text: '#fcd34d' };
    if (liveWpm <= 125) return { bg: 'rgba(16, 185, 129, 0.22)', border: '1px solid rgba(16, 185, 129, 0.5)', text: '#6ee7b7' };
    return { bg: 'rgba(56, 189, 248, 0.22)', border: '1px solid rgba(56, 189, 248, 0.5)', text: '#7dd3fc' };
  };
  const colors = getWpmColor();
  const label = !liveWpmEnabled
    ? '⚡ WPM: OFF'
    : isLiveWpmActive
      ? (liveWpm > 0 ? `⚡ ~${liveWpm} WPM` : '⚡ Listening...')
      : '⚡ WPM: ON';

  return (
    <button
      type="button"
      onClick={() => setLiveWpmEnabled(prev => !prev)}
      style={{
        padding: '6px 10px',
        borderRadius: '9px',
        background: colors.bg,
        border: colors.border.startsWith('1px') ? colors.border : `1px solid ${colors.border}`,
        color: colors.text,
        fontSize: '11.5px',
        fontWeight: '700',
        fontVariantNumeric: 'tabular-nums',
        cursor: 'pointer'
      }}
      title={liveWpmEnabled ? 'Live WPM estimate enabled (click to turn off)' : 'Live WPM estimate disabled (click to turn on)'}
    >
      {label}
    </button>
  );
}

export function TimerToolButtons({ tools, onStartRepairLoop, repairSourceText = '', repairLabel = 'Speaking' }) {
  const {
    answerDurationSec,
    setAnswerDurationSec,
    timerPhase,
    timerSec,
    startPressureSimulation,
    beginAnswerCountdown,
    cancelSimulation,
    compressionOpen,
    handleOpenCompression,
    resetCompressionDrill,
    liveWpmEnabled,
    setLiveWpmEnabled,
    liveWpm,
    isLiveWpmActive
  } = tools;

  if (timerPhase !== 'idle') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
        <LiveWpmPill
          liveWpmEnabled={liveWpmEnabled}
          setLiveWpmEnabled={setLiveWpmEnabled}
          liveWpm={liveWpm}
          isLiveWpmActive={isLiveWpmActive}
        />
        <span style={{
          padding: '6px 11px',
          borderRadius: '9px',
          fontSize: '12px',
          fontWeight: '800',
          fontVariantNumeric: 'tabular-nums',
          background: timerPhase === 'prep' ? 'rgba(245, 158, 11, 0.22)' : (timerSec <= 10 ? 'rgba(239, 68, 68, 0.28)' : 'rgba(16, 185, 129, 0.22)'),
          border: timerPhase === 'prep' ? '1px solid rgba(245, 158, 11, 0.5)' : (timerSec <= 10 ? '1px solid rgba(239, 68, 68, 0.55)' : '1px solid rgba(16, 185, 129, 0.5)'),
          color: timerPhase === 'prep' ? '#fcd34d' : (timerSec <= 10 ? '#fca5a5' : '#6ee7b7')
        }}>
          {timerPhase === 'prep' ? `🧠 Prep: ${timerSec}s` : `🎙️ Answer: ${timerSec}s`}
        </span>
        {timerPhase === 'prep' && (
          <button
            type="button"
            onClick={beginAnswerCountdown}
            style={{ padding: '6px 10px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.22)', border: '1px solid rgba(16, 185, 129, 0.45)', color: '#6ee7b7', fontSize: '11.5px', fontWeight: '700', cursor: 'pointer' }}
          >
            Record Now ➔
          </button>
        )}
        <button
          type="button"
          onClick={cancelSimulation}
          style={{ padding: '6px 9px', borderRadius: '8px', background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border-color)', color: 'var(--text-muted)', fontSize: '11.5px', cursor: 'pointer' }}
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
      <LiveWpmPill
        liveWpmEnabled={liveWpmEnabled}
        setLiveWpmEnabled={setLiveWpmEnabled}
        liveWpm={liveWpm}
        isLiveWpmActive={isLiveWpmActive}
      />
      <button
        type="button"
        onClick={startPressureSimulation}
        style={{ padding: '6px 10px', borderRadius: '9px', background: 'rgba(239, 68, 68, 0.16)', border: '1px solid rgba(239, 68, 68, 0.45)', color: '#fca5a5', fontSize: '11.5px', fontWeight: '700', cursor: 'pointer' }}
        title={`10s prep countdown, then auto-record for ${answerDurationSec}s`}
      >
        ⏱️ Simulate ({answerDurationSec}s)
      </button>
      {ANSWER_SEC_OPTIONS.map(sec => (
        <button
          key={sec}
          type="button"
          onClick={() => setAnswerDurationSec(sec)}
          style={{
            padding: '5px 7px',
            borderRadius: '8px',
            fontSize: '11px',
            fontWeight: answerDurationSec === sec ? '800' : '600',
            background: answerDurationSec === sec ? 'rgba(239, 68, 68, 0.25)' : 'rgba(255,255,255,0.05)',
            border: answerDurationSec === sec ? '1px solid rgba(239, 68, 68, 0.55)' : '1px solid rgba(255,255,255,0.1)',
            color: answerDurationSec === sec ? '#fff' : 'var(--text-secondary)',
            cursor: 'pointer'
          }}
          title={`Set simulate timer to ${sec} seconds`}
        >
          {sec}s
        </button>
      ))}
      <button
        type="button"
        onClick={() => (compressionOpen ? resetCompressionDrill() : handleOpenCompression())}
        style={{
          padding: '6px 10px',
          borderRadius: '9px',
          background: compressionOpen ? 'rgba(249, 115, 22, 0.28)' : 'rgba(249, 115, 22, 0.14)',
          border: compressionOpen ? '1px solid rgba(249, 115, 22, 0.6)' : '1px solid rgba(249, 115, 22, 0.4)',
          color: '#fdba74',
          fontSize: '11.5px',
          fontWeight: '700',
          cursor: 'pointer'
        }}
        title="Optional 120s → 90s → 60s Compression Drill (notes away!)"
      >
        🔥 120→90→60s
      </button>
      {onStartRepairLoop && (
        <button
          type="button"
          onClick={() => onStartRepairLoop((repairSourceText || '').trim(), repairLabel)}
          style={{
            padding: '6px 10px',
            borderRadius: '9px',
            background: 'rgba(59, 130, 246, 0.16)',
            border: '1px solid rgba(59, 130, 246, 0.45)',
            color: '#93c5fd',
            fontSize: '11.5px',
            fontWeight: '700',
            cursor: 'pointer'
          }}
          title="Open 20s Production / Repair Loop (4 × 20s prompts, 1 fix, 3× repeat)"
        >
          🔁 20s Loop
        </button>
      )}
    </div>
  );
}

export function CompressionDrillPanel({ tools, speakGermanText, onStartRepairLoop }) {
  const {
    compressionOpen,
    compressionStep,
    compressionPhase,
    compressionSecLeft,
    compressionTakes,
    compressionReview,
    isEvaluatingCompression,
    toolError,
    setToolError,
    startCompressionTake,
    finishCompressionTakeEarly,
    resetCompressionDrill,
    handleEvaluateCompression,
    handleUseLatestTake
  } = tools;

  if (!compressionOpen) return null;

  return (
    <div style={{ padding: '16px', borderRadius: '12px', background: 'rgba(249, 115, 22, 0.08)', border: '1px solid rgba(249, 115, 22, 0.35)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <div style={{ fontSize: '14px', fontWeight: '800', color: '#fdba74' }}>
            🔥 120s → 90s → 60s Compression Drill <span style={{ fontSize: '11.5px', fontWeight: '500', color: 'var(--text-secondary)' }}>(Optional · Notes Away)</span>
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
            Speak the same answer 3 times back-to-back in tighter windows to build automatic muscle memory.
          </div>
        </div>
        <button
          type="button"
          onClick={resetCompressionDrill}
          style={{ padding: '5px 10px', borderRadius: '8px', background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border-color)', color: 'var(--text-secondary)', fontSize: '11.5px', cursor: 'pointer' }}
        >
          ✕ Exit Drill
        </button>
      </div>

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {COMPRESSION_STEPS.map((sec, idx) => {
          const isDone = compressionTakes.some(t => t.takeNumber === idx + 1);
          const isCurrent = compressionPhase !== 'done' && compressionStep === idx;
          return (
            <div
              key={sec}
              style={{
                padding: '5px 12px',
                borderRadius: '999px',
                fontSize: '12px',
                fontWeight: '700',
                background: isDone ? 'rgba(16, 185, 129, 0.2)' : (isCurrent ? 'rgba(249, 115, 22, 0.25)' : 'rgba(255,255,255,0.05)'),
                border: isDone ? '1px solid rgba(16, 185, 129, 0.45)' : (isCurrent ? '1px solid rgba(249, 115, 22, 0.55)' : '1px solid rgba(255,255,255,0.1)'),
                color: isDone ? '#6ee7b7' : (isCurrent ? '#fed7aa' : 'var(--text-muted)')
              }}
            >
              {isDone ? '✅' : `${idx + 1}.`} Take {idx + 1} ({sec}s)
            </div>
          );
        })}
      </div>

      {compressionPhase !== 'done' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {(compressionPhase === 'ready' || compressionPhase === 'between') && (
            <button
              type="button"
              onClick={() => startCompressionTake(compressionStep)}
              style={{ padding: '9px 16px', borderRadius: '9px', background: 'linear-gradient(135deg, #f97316, #ef4444)', border: 'none', color: '#fff', fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}
            >
              🎙️ Start Take {compressionStep + 1} ({COMPRESSION_STEPS[compressionStep]}s)
            </button>
          )}
          {compressionPhase === 'recording' && (
            <>
              <span style={{ padding: '7px 12px', borderRadius: '9px', background: 'rgba(239, 68, 68, 0.25)', border: '1px solid rgba(239, 68, 68, 0.55)', color: '#fca5a5', fontSize: '13px', fontWeight: '800', fontVariantNumeric: 'tabular-nums' }}>
                🎙️ Take {compressionStep + 1}: {compressionSecLeft}s left
              </span>
              <button
                type="button"
                onClick={finishCompressionTakeEarly}
                style={{ padding: '8px 14px', borderRadius: '9px', background: 'rgba(16, 185, 129, 0.22)', border: '1px solid rgba(16, 185, 129, 0.5)', color: '#6ee7b7', fontSize: '12.5px', fontWeight: '700', cursor: 'pointer' }}
              >
                ⏹ Finish Take Early
              </button>
            </>
          )}
          {compressionPhase === 'transcribing' && (
            <span style={{ fontSize: '13px', color: '#fde68a', fontWeight: '700' }}>
              ⏳ Transcribing &amp; analyzing audio...
            </span>
          )}
        </div>
      )}

      {toolError && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#fca5a5', fontSize: '12px' }}>
          <span>{toolError}</span>
          <button type="button" onClick={() => setToolError(null)} style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer' }}>✕</button>
        </div>
      )}

      {compressionTakes.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {compressionTakes.length >= 2 && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', fontSize: '12px' }}>
              {(() => {
                const first = compressionTakes[0];
                const latest = compressionTakes[compressionTakes.length - 1];
                const wpmDelta = (latest.stats?.wpm || 0) - (first.stats?.wpm || 0);
                const activeDelta = (latest.stats?.speakingRatioPct ?? 100) - (first.stats?.speakingRatioPct ?? 100);
                return (
                  <>
                    <span style={{ padding: '3px 9px', borderRadius: '999px', background: 'rgba(16, 185, 129, 0.16)', color: '#6ee7b7', fontWeight: '700' }}>
                      📈 Pace Δ: {wpmDelta >= 0 ? `+${wpmDelta}` : wpmDelta} WPM
                    </span>
                    <span style={{ padding: '3px 9px', borderRadius: '999px', background: 'rgba(59, 130, 246, 0.16)', color: '#93c5fd', fontWeight: '700' }}>
                      ⏱️ Active Speaking Δ: {activeDelta >= 0 ? `+${activeDelta}%` : `${activeDelta}%`}
                    </span>
                  </>
                );
              })()}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '8px' }}>
            {compressionTakes.map(t => (
              <div key={t.takeNumber} style={{ padding: '10px', borderRadius: '9px', background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12px' }}>
                <div style={{ fontWeight: '800', color: '#fdba74' }}>
                  Take {t.takeNumber} ({t.targetSec}s target)
                </div>
                <div style={{ color: '#fff' }}>
                  🎙️ {formatRecordingDuration(t.stats?.totalDurationSec || 0)} · ⚡ {t.stats?.wpm || 0} WPM ({t.stats?.netWpm || 0} net)
                </div>
                <div style={{ color: 'var(--text-secondary)' }}>
                  {t.stats?.hasAudio ? `${t.stats.speakingRatioPct}% active · ${t.stats.pauseSec}s pauses · ` : ''}{t.stats?.wordCount || 0}w · {t.stats?.fillerCount || 0} fillers
                </div>
                {t.audioUrl && (
                  <audio controls src={t.audioUrl} style={{ height: '28px', width: '100%' }} />
                )}
                {onStartRepairLoop && t.transcript && t.transcript.trim() && (
                  <button
                    type="button"
                    onClick={() => onStartRepairLoop(t.transcript.trim(), `4/3/2 Take ${t.takeNumber} (${t.targetSec}s)`)}
                    style={{
                      alignSelf: 'flex-start',
                      marginTop: '2px',
                      padding: '4px 9px',
                      borderRadius: '7px',
                      border: '1px solid rgba(59, 130, 246, 0.45)',
                      background: 'rgba(59, 130, 246, 0.16)',
                      color: '#93c5fd',
                      fontSize: '11px',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                    title="Break this take into 4 × 20s repair prompts"
                  >
                    🔁 Drill in 20s Loop
                  </button>
                )}
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {compressionTakes.length >= 2 && (
              <button
                type="button"
                onClick={handleEvaluateCompression}
                disabled={isEvaluatingCompression}
                style={{ padding: '8px 14px', borderRadius: '9px', background: 'linear-gradient(135deg, #f97316, #8b5cf6)', border: 'none', color: '#fff', fontSize: '12.5px', fontWeight: '700', cursor: 'pointer', opacity: isEvaluatingCompression ? 0.6 : 1 }}
              >
                {isEvaluatingCompression ? '⏳ Comparing Takes...' : '✨ Compare Takes with Gemini'}
              </button>
            )}
            {compressionTakes[compressionTakes.length - 1]?.transcript && (
              <>
                <button
                  type="button"
                  onClick={handleUseLatestTake}
                  style={{ padding: '8px 12px', borderRadius: '9px', background: 'rgba(59, 130, 246, 0.2)', border: '1px solid rgba(59, 130, 246, 0.45)', color: '#93c5fd', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                >
                  Use Latest Take as Answer ➔
                </button>
                {onStartRepairLoop && (
                  <button
                    type="button"
                    onClick={() => onStartRepairLoop(compressionTakes[compressionTakes.length - 1].transcript.trim(), '4/3/2 Latest Take')}
                    style={{ padding: '8px 12px', borderRadius: '9px', background: 'rgba(16, 185, 129, 0.16)', border: '1px solid rgba(16, 185, 129, 0.45)', color: '#6ee7b7', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                  >
                    🔁 Drill Latest in 20s Loop
                  </button>
                )}
              </>
            )}
          </div>

          {compressionReview && (
            <div style={{ padding: '12px', borderRadius: '10px', background: 'rgba(15, 23, 42, 0.75)', border: '1px solid rgba(249, 115, 22, 0.35)', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12.5px' }}>
              <div><strong style={{ color: '#6ee7b7' }}>🎯 Message Retention:</strong> <span style={{ color: '#e2e8f0' }}>{compressionReview.messageRetention}</span></div>
              <div><strong style={{ color: '#93c5fd' }}>⚡ Fluency Progress:</strong> <span style={{ color: '#e2e8f0' }}>{compressionReview.fluencyProgress}</span></div>
              {Array.isArray(compressionReview.remainingBottlenecks) && compressionReview.remainingBottlenecks.length > 0 && (
                <div>
                  <strong style={{ color: '#fcd34d' }}>🔧 Remaining Bottlenecks:</strong>
                  <ul style={{ margin: '3px 0 0', paddingLeft: '18px', color: '#e2e8f0' }}>
                    {compressionReview.remainingBottlenecks.map((b, i) => <li key={i}>{b}</li>)}
                  </ul>
                </div>
              )}
              {compressionReview.upgraded60sVersion && (
                <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'rgba(59, 130, 246, 0.12)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <strong style={{ color: '#93c5fd' }}>🗣️ Crisp 60s B1/B2-Sounding Version:</strong>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      {onStartRepairLoop && (
                        <button
                          type="button"
                          onClick={() => onStartRepairLoop(compressionReview.upgraded60sVersion, '4/3/2 B1/B2 Version')}
                          style={{ padding: '2px 8px', borderRadius: '6px', background: 'rgba(59, 130, 246, 0.2)', border: '1px solid rgba(59, 130, 246, 0.45)', color: '#93c5fd', fontSize: '11px', fontWeight: '700', cursor: 'pointer' }}
                        >
                          🔁 Drill in 20s Loop
                        </button>
                      )}
                      {speakGermanText && (
                        <button
                          type="button"
                          onClick={() => speakGermanText(compressionReview.upgraded60sVersion)}
                          style={{ padding: '2px 8px', borderRadius: '6px', background: 'rgba(59, 130, 246, 0.25)', border: 'none', color: '#fff', fontSize: '11px', cursor: 'pointer' }}
                        >
                          🔊 Listen
                        </button>
                      )}
                    </div>
                  </div>
                  <div style={{ color: '#fff', lineHeight: 1.45 }}>{compressionReview.upgraded60sVersion}</div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
