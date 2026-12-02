import React, { useState, useEffect, useRef, useMemo } from 'react';
import { queryGemini } from '../utils/geminiApi';
import {
  getSupportedAudioMimeType,
  transcribeWithGroqWhisper,
  computeSpeechStats
} from '../utils/groqWhisper';
import {
  INTERVIEW_INFORMAL_CATEGORIES,
  INTERVIEW_INFORMAL_QUESTIONS
} from '../data/interviewInformalData';

const PRACTICED_STORAGE_KEY = 'b1_interview_informal_done';
const ROUNDS_STORAGE_KEY = 'b1_interview_informal_rounds';

export default function InterviewInformalTalk({
  apiKey,
  selectedModel,
  availableModels,
  fallbackNotice,
  setFallbackNotice,
  speakGermanText,
  groqApiKey,
  sttEngine = 'browser',
  onOpenGroqKeyModal
}) {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [questionIndex, setQuestionIndex] = useState(0);
  const [showEnglish, setShowEnglish] = useState(false);
  const [showHints, setShowHints] = useState(true);
  const [showQuestionList, setShowQuestionList] = useState(false);

  const [userAnswer, setUserAnswer] = useState('');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluationResult, setEvaluationResult] = useState(null);
  const [speechStats, setSpeechStats] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const [practicedIds, setPracticedIds] = useState(() => {
    try {
      const saved = localStorage.getItem(PRACTICED_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [completedRounds, setCompletedRounds] = useState(() => {
    try {
      const saved = parseInt(localStorage.getItem(ROUNDS_STORAGE_KEY) || '0', 10);
      return isNaN(saved) ? 0 : saved;
    } catch {
      return 0;
    }
  });
  const [roundBanner, setRoundBanner] = useState(null);

  // Voice recording states (Browser SpeechRecognition + Groq Whisper)
  const [isListening, setIsListening] = useState(false);
  const [isWhisperRecording, setIsWhisperRecording] = useState(false);
  const [isWhisperTranscribing, setIsWhisperTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordings, setRecordings] = useState([]);

  const recognitionRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const whisperTimerRef = useRef(null);
  const recordingStartTimeRef = useRef(0);
  const whisperBaseTextRef = useRef('');
  const userAnswerRef = useRef('');

  useEffect(() => {
    userAnswerRef.current = userAnswer;
  }, [userAnswer]);

  useEffect(() => {
    try {
      localStorage.setItem(PRACTICED_STORAGE_KEY, JSON.stringify(practicedIds));
    } catch {}
  }, [practicedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(ROUNDS_STORAGE_KEY, String(completedRounds));
    } catch {}
  }, [completedRounds]);

  const clearRecordings = () => {
    setRecordings(prev => {
      prev.forEach(r => {
        if (r?.audioUrl) {
          try { URL.revokeObjectURL(r.audioUrl); } catch {}
        }
      });
      return [];
    });
  };

  useEffect(() => {
    return () => {
      if (whisperTimerRef.current) clearInterval(whisperTimerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(t => t.stop());
      }
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch {}
      }
    };
  }, []);

  const filteredQuestions = useMemo(() => {
    if (selectedCategory === 'all') return INTERVIEW_INFORMAL_QUESTIONS;
    return INTERVIEW_INFORMAL_QUESTIONS.filter(q => q.categoryId === selectedCategory);
  }, [selectedCategory]);

  const safeIndex = filteredQuestions.length > 0
    ? Math.min(questionIndex, filteredQuestions.length - 1)
    : 0;
  const currentQuestion = filteredQuestions[safeIndex] || INTERVIEW_INFORMAL_QUESTIONS[0];
  const currentCategoryMeta = INTERVIEW_INFORMAL_CATEGORIES.find(
    c => c.id === currentQuestion?.categoryId
  );

  const resetAttempt = () => {
    setUserAnswer('');
    setEvaluationResult(null);
    setSpeechStats(null);
    setErrorMsg(null);
    clearRecordings();
    if (isListening && recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
    }
    if (isWhisperRecording && mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop(); } catch {}
    }
  };

  const handleSelectQuestion = (idx) => {
    resetAttempt();
    setQuestionIndex(idx);
    setShowQuestionList(false);
  };

  const handleCategoryChange = (catId) => {
    resetAttempt();
    setSelectedCategory(catId);
    setQuestionIndex(0);
  };

  const handleRandomQuestion = () => {
    if (filteredQuestions.length <= 1) return;
    const unpracticed = filteredQuestions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q, idx }) => idx !== safeIndex && !practicedIds.includes(q.id));

    if (unpracticed.length > 0) {
      const pick = unpracticed[Math.floor(Math.random() * unpracticed.length)];
      handleSelectQuestion(pick.idx);
      return;
    }

    let nextIdx = safeIndex;
    while (nextIdx === safeIndex) {
      nextIdx = Math.floor(Math.random() * filteredQuestions.length);
    }
    handleSelectQuestion(nextIdx);
  };

  const speakGerman = (text) => {
    if (!text) return;
    if (speakGermanText) {
      speakGermanText(text);
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'de-DE';
      utterance.rate = 0.94;
      window.speechSynthesis.speak(utterance);
    }
  };

  const startWhisperRecording = async () => {
    if (!groqApiKey || !groqApiKey.trim()) {
      setErrorMsg('Please set your Groq API Key first (🔑 Groq button above) to use Whisper.');
      if (onOpenGroqKeyModal) onOpenGroqKeyModal();
      return;
    }
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const { mimeType } = getSupportedAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      whisperBaseTextRef.current = userAnswerRef.current.trim();
      recordingStartTimeRef.current = Date.now();
      setRecordingSeconds(0);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        if (whisperTimerRef.current) {
          clearInterval(whisperTimerRef.current);
          whisperTimerRef.current = null;
        }
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach(t => t.stop());
          mediaStreamRef.current = null;
        }
        setIsWhisperRecording(false);

        const blobType = recorder.mimeType || mimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: blobType });
        audioChunksRef.current = [];
        if (audioBlob.size === 0) return;

        const elapsedSec = Math.max(0.5, (Date.now() - recordingStartTimeRef.current) / 1000);
        setIsWhisperTranscribing(true);
        try {
          const { text: transcript, duration, segments, words, audioAnalysis } = await transcribeWithGroqWhisper({
            audioBlob,
            apiKey: groqApiKey,
            language: 'de'
          });
          if (transcript) {
            const base = whisperBaseTextRef.current;
            setUserAnswer(base ? `${base} ${transcript}` : transcript);
          }
          const durationSec = typeof duration === 'number' && duration > 0 ? duration : elapsedSec;
          const audioUrl = URL.createObjectURL(audioBlob);
          setRecordings(prev => [...prev, { durationSec, segments, words, audioAnalysis, audioUrl }]);
        } catch (err) {
          setErrorMsg(`Whisper error: ${err.message}`);
        } finally {
          setIsWhisperTranscribing(false);
        }
      };

      recorder.start(250);
      setIsWhisperRecording(true);
      whisperTimerRef.current = setInterval(() => {
        setRecordingSeconds(prev => prev + 1);
      }, 1000);
    } catch (err) {
      setErrorMsg(`Microphone access denied or unavailable: ${err.message}`);
    }
  };

  const stopWhisperRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const toggleVoiceInput = () => {
    if (sttEngine === 'whisper') {
      if (isWhisperRecording) stopWhisperRecording();
      else startWhisperRecording();
      return;
    }

    const SpeechRecognition = typeof window !== 'undefined'
      ? (window.SpeechRecognition || window.webkitSpeechRecognition)
      : null;

    if (!SpeechRecognition) {
      setErrorMsg('Speech recognition is not supported in this browser. Try Chrome or switch to Whisper.');
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    setErrorMsg(null);
    const recognition = new SpeechRecognition();
    recognition.lang = 'de-DE';
    recognition.interimResults = true;
    recognition.continuous = true;

    const baseText = userAnswerRef.current.trim();
    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i][0].transcript;
      }
      setUserAnswer(baseText ? `${baseText} ${transcript.trim()}` : transcript.trim());
    };
    recognition.onerror = (e) => {
      setErrorMsg(`Mic error: ${e.error}`);
      setIsListening(false);
    };
    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  };

  const handleEvaluateAnswer = async () => {
    const trimmed = userAnswer.trim();
    if (!trimmed) {
      setErrorMsg('Please speak or type your answer in German first.');
      return;
    }
    if (!apiKey || !apiKey.trim()) {
      setErrorMsg('Please set your Gemini API Key (⚙️ Key button above) to evaluate answers.');
      return;
    }

    setErrorMsg(null);
    setIsEvaluating(true);
    setSpeechStats(computeSpeechStats({ text: trimmed, recordings }));

    const systemInstruction = `You are a friendly, realistic German senior engineering manager conducting an informal German software engineering interview in Germany.
Evaluate the candidate's spoken German answer to an informal interview question.
Focus on:
1. Naturalness, conversational tone, and appropriate register (polite "Sie" or relaxed professional tone matching the prompt).
2. Grammar accuracy at B1/B2 level (especially Konjunktiv II like würde/wäre/hätte/könnte, B2 connectors like einerseits...andererseits, obwohl, während, and subordinate verb-final word order).
3. Clarity and conciseness when explaining tech or answering situational questions.
Return ONLY valid JSON matching the requested schema.`;

    const promptText = `Interview Category: ${currentCategoryMeta?.label || currentQuestion.categoryId}
Interviewer Question (German): "${currentQuestion.questionDe}"
Question Meaning (English): "${currentQuestion.questionEn}"
Target Focus: ${currentQuestion.focusHint}

Candidate's Spoken/Typed Answer (German):
"${trimmed}"

Return JSON with this exact structure:
{
  "score": <integer 1-10>,
  "naturalnessLabel": "<e.g. 'Natural & Confident', 'Clear B1/B2 Flow', 'Needs Smoother Connectors', 'Too Scripted / Literal'>",
  "strengths": ["<1-2 concise English bullet points on what worked well>"],
  "improvements": [
    {
      "issue": "<what sounded unnatural or grammatically off>",
      "better": "<natural German phrase they could say instead>",
      "why": "<brief 1-line explanation>"
    }
  ],
  "upgradedNativeAnswer": "<A natural, relaxed, B2-level 3-5 sentence German answer the candidate could actually say in a real interview (not overly stiff)>",
  "followUpQuestion": "<1 realistic German follow-up question the interviewer would naturally ask next>"
}`;

    try {
      const { parsedJson, text: rawText } = await queryGemini({
        apiKey,
        preferredModel: selectedModel,
        availableModels,
        prompt: promptText,
        systemInstruction,
        jsonMode: true,
        onFallback: ({ failedModel, nextModel }) => {
          if (setFallbackNotice) {
            setFallbackNotice(`Model ${failedModel} overloaded. Trying ${nextModel}...`);
          }
        }
      });

      let result = parsedJson;
      if (!result && rawText) {
        try {
          result = JSON.parse(rawText);
        } catch {
          throw new Error('Could not parse Gemini evaluation response.');
        }
      }
      setEvaluationResult(result);

      if (currentQuestion?.id && !practicedIds.includes(currentQuestion.id)) {
        const nextPracticed = [...practicedIds, currentQuestion.id];
        if (nextPracticed.length >= INTERVIEW_INFORMAL_QUESTIONS.length) {
          const nextRound = completedRounds + 1;
          setCompletedRounds(nextRound);
          setPracticedIds([]);
          setRoundBanner(`🎉 All ${INTERVIEW_INFORMAL_QUESTIONS.length} questions completed (Round ${nextRound})! Progress reset — starting a fresh round.`);
        } else {
          setPracticedIds(nextPracticed);
        }
      }
    } catch (err) {
      setErrorMsg(err.message || 'Evaluation failed.');
    } finally {
      setIsEvaluating(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {fallbackNotice && (
        <div style={{ padding: '8px 12px', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.15)', border: '1px solid rgba(245, 158, 11, 0.35)', color: '#fcd34d', fontSize: '12px' }}>
          {fallbackNotice}
        </div>
      )}

      {/* Top Controls & Category Filter */}
      <div className="glass-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: '#fff', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>💼</span> Interview Informal Talk
            </h3>
            <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
              50 realistic German SWE interview questions across 5 conversational categories
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', fontWeight: '700', padding: '4px 10px', borderRadius: '999px', background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.35)', color: '#6ee7b7' }}>
              ✅ {practicedIds.length} / {INTERVIEW_INFORMAL_QUESTIONS.length} practiced{completedRounds > 0 ? ` · Round ${completedRounds + 1}` : ''}
            </span>
            <button
              type="button"
              onClick={handleRandomQuestion}
              style={{ padding: '6px 12px', borderRadius: '8px', background: 'rgba(139, 92, 246, 0.2)', border: '1px solid rgba(139, 92, 246, 0.45)', color: '#ddd6fe', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
            >
              🎲 Random
            </button>
            <button
              type="button"
              onClick={() => setShowQuestionList(prev => !prev)}
              style={{ padding: '6px 12px', borderRadius: '8px', background: showQuestionList ? 'rgba(59, 130, 246, 0.25)' : 'rgba(255,255,255,0.06)', border: showQuestionList ? '1px solid rgba(59, 130, 246, 0.5)' : '1px solid var(--border-color)', color: '#fff', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
            >
              📋 {showQuestionList ? 'Hide List' : `All Questions (${filteredQuestions.length})`}
            </button>
          </div>
        </div>

        {/* Category Pills */}
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => handleCategoryChange('all')}
            style={{
              padding: '6px 11px',
              borderRadius: '18px',
              fontSize: '11.5px',
              fontWeight: selectedCategory === 'all' ? '700' : '500',
              background: selectedCategory === 'all' ? 'rgba(59, 130, 246, 0.25)' : 'rgba(255,255,255,0.05)',
              border: selectedCategory === 'all' ? '1px solid var(--color-verb)' : '1px solid rgba(255,255,255,0.1)',
              color: selectedCategory === 'all' ? '#fff' : 'var(--text-secondary)',
              cursor: 'pointer'
            }}
          >
            🌐 All ({INTERVIEW_INFORMAL_QUESTIONS.length})
          </button>
          {INTERVIEW_INFORMAL_CATEGORIES.map(cat => {
            const count = INTERVIEW_INFORMAL_QUESTIONS.filter(q => q.categoryId === cat.id).length;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategoryChange(cat.id)}
                style={{
                  padding: '6px 11px',
                  borderRadius: '18px',
                  fontSize: '11.5px',
                  fontWeight: isSelected ? '700' : '500',
                  background: isSelected ? 'rgba(59, 130, 246, 0.25)' : 'rgba(255,255,255,0.05)',
                  border: isSelected ? '1px solid var(--color-verb)' : '1px solid rgba(255,255,255,0.1)',
                  color: isSelected ? '#fff' : 'var(--text-secondary)',
                  cursor: 'pointer'
                }}
              >
                {cat.icon} {cat.shortLabel} ({count})
              </button>
            );
          })}
        </div>

        {/* Expandable Question Browser */}
        {showQuestionList && (
          <div style={{ maxHeight: '260px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', paddingTop: '6px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
            {filteredQuestions.map((q, idx) => {
              const isCurrent = idx === safeIndex;
              const isDone = practicedIds.includes(q.id);
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => handleSelectQuestion(idx)}
                  style={{
                    textAlign: 'left',
                    padding: '8px 12px',
                    borderRadius: '9px',
                    background: isCurrent ? 'rgba(59, 130, 246, 0.22)' : 'rgba(255,255,255,0.03)',
                    border: isCurrent ? '1px solid rgba(59, 130, 246, 0.55)' : '1px solid rgba(255,255,255,0.07)',
                    color: '#fff',
                    fontSize: '12.5px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}
                >
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', minWidth: '24px' }}>#{idx + 1}</span>
                  <span style={{ flex: 1 }}>{q.questionDe}</span>
                  {isDone && <span title="Practiced">✅</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Round Completion Banner */}
      {roundBanner && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', padding: '10px 14px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.16)', border: '1px solid rgba(16, 185, 129, 0.45)', color: '#6ee7b7', fontSize: '13px', fontWeight: '600' }}>
          <span>{roundBanner}</span>
          <button
            type="button"
            onClick={() => setRoundBanner(null)}
            style={{ background: 'none', border: 'none', color: '#6ee7b7', cursor: 'pointer', fontSize: '14px' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Active Interview Question Card */}
      {currentQuestion && (
        <div className="glass-card" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '16px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11.5px', fontWeight: '700', padding: '4px 10px', borderRadius: '999px', background: 'rgba(56, 189, 248, 0.14)', border: '1px solid rgba(56, 189, 248, 0.35)', color: '#7dd3fc' }}>
                {currentCategoryMeta?.icon} {currentCategoryMeta?.label}
              </span>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600' }}>
                Question {safeIndex + 1} of {filteredQuestions.length}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                onClick={() => handleSelectQuestion(Math.max(0, safeIndex - 1))}
                disabled={safeIndex === 0}
                className="nav-button"
                style={{ padding: '5px 10px', fontSize: '12px', opacity: safeIndex === 0 ? 0.4 : 1 }}
              >
                ← Prev
              </button>
              <button
                type="button"
                onClick={() => handleSelectQuestion((safeIndex + 1) % filteredQuestions.length)}
                className="nav-button"
                style={{ padding: '5px 10px', fontSize: '12px' }}
                title={safeIndex >= filteredQuestions.length - 1 ? 'Wrap back to question #1' : 'Next question'}
              >
                {safeIndex >= filteredQuestions.length - 1 ? '🔁 Start Over (#1)' : 'Next →'}
              </button>
            </div>
          </div>

          {currentCategoryMeta?.goal && (
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
              🎯 Goal: {currentCategoryMeta.goal}
            </div>
          )}

          {/* Interviewer Question */}
          <div style={{ padding: '16px', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.65)', border: '1px solid rgba(255,255,255,0.1)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
              <div style={{ fontSize: '17px', fontWeight: '700', lineHeight: 1.5, color: '#fff' }}>
                „{currentQuestion.questionDe}“
              </div>
              <button
                type="button"
                onClick={() => speakGerman(currentQuestion.questionDe)}
                style={{ flexShrink: 0, padding: '7px 12px', borderRadius: '9px', background: 'rgba(59, 130, 246, 0.2)', border: '1px solid rgba(59, 130, 246, 0.45)', color: '#93c5fd', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                title="Listen to the interviewer ask this question"
              >
                🔊 Hear Question
              </button>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setShowEnglish(prev => !prev)}
                style={{ padding: '4px 10px', borderRadius: '7px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'var(--text-secondary)', fontSize: '11.5px', cursor: 'pointer' }}
              >
                {showEnglish ? '🙈 Hide English' : '🇬🇧 Show English'}
              </button>
              <button
                type="button"
                onClick={() => setShowHints(prev => !prev)}
                style={{ padding: '4px 10px', borderRadius: '7px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'var(--text-secondary)', fontSize: '11.5px', cursor: 'pointer' }}
              >
                {showHints ? '🙈 Hide Starter Chunks' : '💡 Show Starter Chunks'}
              </button>
            </div>

            {showEnglish && (
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)', paddingTop: '4px' }}>
                {currentQuestion.questionEn}
              </div>
            )}

            {showHints && (
              <div style={{ padding: '10px 12px', borderRadius: '9px', background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ fontSize: '12px', color: '#fcd34d' }}>
                  <strong>💡 Tip:</strong> {currentQuestion.focusHint}
                </div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {currentQuestion.starterChunks.map((chunk, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => speakGerman(chunk.replace(/…/g, ''))}
                      style={{ padding: '3px 9px', borderRadius: '7px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: '#fde68a', fontSize: '11.5px', cursor: 'pointer' }}
                      title="Click to hear chunk"
                    >
                      🔊 {chunk}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Spoken / Typed Answer Area */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Your Spoken Answer (German)
              </span>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  disabled={isWhisperTranscribing}
                  style={{
                    padding: '7px 14px',
                    borderRadius: '9px',
                    background: (isListening || isWhisperRecording) ? 'rgba(239, 68, 68, 0.25)' : 'rgba(16, 185, 129, 0.2)',
                    border: (isListening || isWhisperRecording) ? '1px solid rgba(239, 68, 68, 0.55)' : '1px solid rgba(16, 185, 129, 0.45)',
                    color: (isListening || isWhisperRecording) ? '#fca5a5' : '#6ee7b7',
                    fontSize: '12px',
                    fontWeight: '700',
                    cursor: 'pointer'
                  }}
                >
                  {isWhisperTranscribing
                    ? '⏳ Transcribing...'
                    : isWhisperRecording
                      ? `⏹ Stop Whisper (${recordingSeconds}s)`
                      : isListening
                        ? '⏹ Stop Mic'
                        : sttEngine === 'whisper'
                          ? '🎙️ Record (Whisper)'
                          : '🎤 Speak (Browser)'}
                </button>
                {userAnswer && (
                  <button
                    type="button"
                    onClick={resetAttempt}
                    style={{ padding: '7px 10px', borderRadius: '9px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-color)', color: 'var(--text-muted)', fontSize: '12px', cursor: 'pointer' }}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <textarea
              value={userAnswer}
              onChange={(e) => setUserAnswer(e.target.value)}
              rows={4}
              placeholder="Antworten Sie hier spontan auf Deutsch (oder drücken Sie oben auf Record)..."
              style={{
                width: '100%',
                padding: '12px 14px',
                borderRadius: '12px',
                background: 'rgba(0, 0, 0, 0.35)',
                border: '1px solid var(--border-color)',
                color: '#fff',
                fontSize: '14px',
                lineHeight: 1.5,
                resize: 'vertical'
              }}
            />

            {recordings.length > 0 && (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                {recordings.map((rec, i) => (
                  <audio key={i} controls src={rec.audioUrl} style={{ height: '32px' }} />
                ))}
              </div>
            )}

            {errorMsg && (
              <div style={{ padding: '10px 12px', borderRadius: '9px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#fca5a5', fontSize: '12.5px' }}>
                {errorMsg}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={handleEvaluateAnswer}
                disabled={isEvaluating || isWhisperTranscribing || !userAnswer.trim()}
                className="feedback-btn good"
                style={{ width: 'auto', padding: '10px 20px', fontSize: '13px', opacity: (!userAnswer.trim() || isEvaluating) ? 0.6 : 1 }}
              >
                {isEvaluating ? '⏳ Evaluating Answer...' : '✨ Evaluate Interview Answer'}
              </button>
            </div>
          </div>

          {/* Speech Stats */}
          {speechStats && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '10px', padding: '12px', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.5)', border: '1px solid rgba(255,255,255,0.08)' }}>
              {speechStats.hasAudio && (
                <>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Pace (Net)</div>
                    <div style={{ fontSize: '15px', fontWeight: '700', color: '#fff' }}>{speechStats.wpm} WPM ({speechStats.netWpm} net)</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Speaking vs. Pauses</div>
                    <div style={{ fontSize: '15px', fontWeight: '700', color: '#fff' }}>{speechStats.speakingRatioPct}% · {speechStats.pauseSec}s pauses</div>
                  </div>
                  {speechStats.clarityPct !== null && (
                    <div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Whisper Clarity</div>
                      <div style={{ fontSize: '15px', fontWeight: '700', color: '#fff' }}>{speechStats.clarityPct}% ({speechStats.clarityLabel})</div>
                    </div>
                  )}
                </>
              )}
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Words / Connectors</div>
                <div style={{ fontSize: '15px', fontWeight: '700', color: '#fff' }}>{speechStats.wordCount} words · {speechStats.connectorsFound?.length || 0} B1/B2</div>
              </div>
            </div>
          )}

          {/* Gemini Interview Evaluation */}
          {evaluationResult && (
            <div style={{ padding: '18px', borderRadius: '14px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.3)', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ fontSize: '16px', fontWeight: '800', color: '#fff' }}>
                  Interview Score: <span style={{ color: '#6ee7b7' }}>{evaluationResult.score}/10</span>
                </div>
                {evaluationResult.naturalnessLabel && (
                  <span style={{ fontSize: '12px', fontWeight: '700', padding: '4px 10px', borderRadius: '999px', background: 'rgba(59, 130, 246, 0.2)', color: '#93c5fd' }}>
                    {evaluationResult.naturalnessLabel}
                  </span>
                )}
              </div>

              {Array.isArray(evaluationResult.strengths) && evaluationResult.strengths.length > 0 && (
                <div>
                  <div style={{ fontSize: '12px', fontWeight: '700', color: '#6ee7b7', marginBottom: '4px' }}>✅ What worked well:</div>
                  <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    {evaluationResult.strengths.map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                </div>
              )}

              {Array.isArray(evaluationResult.improvements) && evaluationResult.improvements.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ fontSize: '12px', fontWeight: '700', color: '#fcd34d' }}>🔧 Natural Upgrades:</div>
                  {evaluationResult.improvements.map((imp, i) => (
                    <div key={i} style={{ padding: '8px 10px', borderRadius: '8px', background: 'rgba(0,0,0,0.25)', fontSize: '12.5px', lineHeight: 1.45 }}>
                      <div style={{ color: '#fca5a5' }}>• {imp.issue}</div>
                      <div style={{ color: '#6ee7b7', fontWeight: '600' }}>→ „{imp.better}“</div>
                      {imp.why && <div style={{ color: 'var(--text-muted)', fontSize: '11.5px' }}>{imp.why}</div>}
                    </div>
                  ))}
                </div>
              )}

              {evaluationResult.upgradedNativeAnswer && (
                <div style={{ padding: '12px', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.12)', border: '1px solid rgba(59, 130, 246, 0.3)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '12px', fontWeight: '700', color: '#93c5fd' }}>🗣️ Natural Native-Sounding Version:</span>
                    <button
                      type="button"
                      onClick={() => speakGerman(evaluationResult.upgradedNativeAnswer)}
                      style={{ padding: '3px 9px', borderRadius: '6px', background: 'rgba(59, 130, 246, 0.25)', border: 'none', color: '#fff', fontSize: '11.5px', cursor: 'pointer' }}
                    >
                      🔊 Listen
                    </button>
                  </div>
                  <div style={{ fontSize: '13.5px', color: '#fff', lineHeight: 1.55 }}>
                    {evaluationResult.upgradedNativeAnswer}
                  </div>
                </div>
              )}

              {evaluationResult.followUpQuestion && (
                <div style={{ fontSize: '13px', color: '#e2e8f0', paddingTop: '4px' }}>
                  <strong>🎤 Likely Follow-Up:</strong> „{evaluationResult.followUpQuestion}“
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
