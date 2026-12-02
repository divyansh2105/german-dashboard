import React, { useState, useEffect, useRef, useMemo } from 'react';
import { queryGemini } from '../utils/geminiApi';
import {
  getSupportedAudioMimeType,
  transcribeWithGroqWhisper,
  computeSpeechStats,
  formatRecordingDuration
} from '../utils/groqWhisper';
import {
  INTERVIEW_INFORMAL_CATEGORIES,
  INTERVIEW_INFORMAL_QUESTIONS
} from '../data/interviewInformalData';

const PRACTICED_STORAGE_KEY = 'b1_interview_informal_done';
const ROUNDS_STORAGE_KEY = 'b1_interview_informal_rounds';
const ANSWER_SEC_STORAGE_KEY = 'b1_interview_answer_sec';
const ANSWER_SEC_OPTIONS = [60, 90, 120];
const COMPRESSION_STEPS = [120, 90, 60];
const PREP_SECONDS = 10;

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

  // Blind listening + hints + STAR hooks
  const [blindMode, setBlindMode] = useState(false);
  const [blindTextRevealed, setBlindTextRevealed] = useState(false);
  const [showHints, setShowHints] = useState(() => completedRounds === 0);
  const [showStarHooks, setShowStarHooks] = useState(false);
  const [showQuestionList, setShowQuestionList] = useState(false);

  // Multi-turn scrollable interview thread
  const [conversationTurns, setConversationTurns] = useState([]);
  const [userAnswer, setUserAnswer] = useState('');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isGeneratingFollowUp, setIsGeneratingFollowUp] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  // Pressure timer state: 'idle' | 'prep' | 'answering'
  const [answerDurationSec, setAnswerDurationSec] = useState(() => {
    try {
      const saved = parseInt(localStorage.getItem(ANSWER_SEC_STORAGE_KEY) || '60', 10);
      return ANSWER_SEC_OPTIONS.includes(saved) ? saved : 60;
    } catch {
      return 60;
    }
  });
  const answerDurationSecRef = useRef(answerDurationSec);
  const [timerPhase, setTimerPhase] = useState('idle');
  const [timerSec, setTimerSec] = useState(0);

  // Optional 120s -> 90s -> 60s Compression Drill state
  const [compressionOpen, setCompressionOpen] = useState(false);
  const [compressionStep, setCompressionStep] = useState(0);
  const [compressionPhase, setCompressionPhase] = useState('ready'); // 'ready' | 'recording' | 'transcribing' | 'between' | 'done'
  const [compressionSecLeft, setCompressionSecLeft] = useState(120);
  const [compressionTakes, setCompressionTakes] = useState([]);
  const [compressionReview, setCompressionReview] = useState(null);
  const [isEvaluatingCompression, setIsEvaluatingCompression] = useState(false);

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
  const pressureIntervalRef = useRef(null);
  const recordingStartTimeRef = useRef(0);
  const whisperBaseTextRef = useRef('');
  const userAnswerRef = useRef('');
  const threadEndRef = useRef(null);

  const compressionIntervalRef = useRef(null);
  const compressionRecorderRef = useRef(null);
  const compressionStreamRef = useRef(null);
  const compressionChunksRef = useRef([]);
  const compressionRecogRef = useRef(null);
  const compressionStartTimeRef = useRef(0);
  const compressionTranscriptRef = useRef('');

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

  useEffect(() => {
    answerDurationSecRef.current = answerDurationSec;
    try {
      localStorage.setItem(ANSWER_SEC_STORAGE_KEY, String(answerDurationSec));
    } catch {}
  }, [answerDurationSec]);

  useEffect(() => {
    if (conversationTurns.length > 0 && threadEndRef.current) {
      threadEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [conversationTurns.length]);

  const clearPendingRecordings = () => {
    setRecordings(prev => {
      prev.forEach(r => {
        if (r?.audioUrl) {
          try { URL.revokeObjectURL(r.audioUrl); } catch {}
        }
      });
      return [];
    });
  };

  const clearThreadAudioUrls = (turns) => {
    turns.forEach(t => {
      if (Array.isArray(t.audioUrls)) {
        t.audioUrls.forEach(url => {
          try { URL.revokeObjectURL(url); } catch {}
        });
      }
    });
  };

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
  };

  useEffect(() => {
    return () => {
      if (whisperTimerRef.current) clearInterval(whisperTimerRef.current);
      if (pressureIntervalRef.current) clearInterval(pressureIntervalRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(t => t.stop());
      }
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch {}
      }
      clearCompressionRuntime();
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

  // Active question = latest interviewer follow-up if one exists, otherwise root question
  const latestInterviewerTurn = [...conversationTurns].reverse().find(t => t.role === 'interviewer');
  const activeQuestionDe = latestInterviewerTurn?.questionDe || currentQuestion?.questionDe || '';
  const activeQuestionEn = latestInterviewerTurn?.questionEn || currentQuestion?.questionEn || '';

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
  };

  const resetAttempt = () => {
    clearPressureTimer();
    resetCompressionDrill();
    setUserAnswer('');
    setErrorMsg(null);
    setBlindTextRevealed(false);
    clearPendingRecordings();
    setConversationTurns(prev => {
      clearThreadAudioUrls(prev);
      return [];
    });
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
      return false;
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
      return true;
    } catch (err) {
      setErrorMsg(`Microphone access denied or unavailable: ${err.message}`);
      return false;
    }
  };

  const stopWhisperRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const startBrowserSpeech = () => {
    const SpeechRecognition = typeof window !== 'undefined'
      ? (window.SpeechRecognition || window.webkitSpeechRecognition)
      : null;

    if (!SpeechRecognition) {
      setErrorMsg('Speech recognition is not supported in this browser. Try Chrome or switch to Whisper.');
      return false;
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
    return true;
  };

  const stopAnyRecording = () => {
    if (isWhisperRecording) stopWhisperRecording();
    if (isListening && recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      setIsListening(false);
    }
  };

  const toggleVoiceInput = () => {
    if (sttEngine === 'whisper') {
      if (isWhisperRecording) stopWhisperRecording();
      else startWhisperRecording();
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }
    startBrowserSpeech();
  };

  // Pressure Simulation: Hear Question -> 10s Prep -> 60s Auto-Record -> Auto-Stop
  const beginAnswerCountdown = async () => {
    if (pressureIntervalRef.current) {
      clearInterval(pressureIntervalRef.current);
      pressureIntervalRef.current = null;
    }
    const started = sttEngine === 'whisper'
      ? await startWhisperRecording()
      : startBrowserSpeech();
    if (!started) {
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
        stopAnyRecording();
      }
    }, 1000);
  };

  const startPressureSimulation = () => {
    clearPressureTimer();
    stopAnyRecording();
    speakGerman(activeQuestionDe);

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

    clearPressureTimer();
    stopAnyRecording();
    setErrorMsg(null);
    setIsEvaluating(true);

    const turnStats = computeSpeechStats({ text: trimmed, recordings });
    const turnAudioUrls = recordings.map(r => r.audioUrl).filter(Boolean);

    const historySummary = conversationTurns.length > 0
      ? conversationTurns.map(t =>
        t.role === 'interviewer'
          ? `Interviewer Follow-Up: "${t.questionDe}"`
          : `Candidate Answer: "${t.answerText}"`
      ).join('\n')
      : '';

    const systemInstruction = `You are a friendly, realistic German senior engineering manager conducting an informal German software engineering interview in Germany.
Evaluate the candidate's spoken German answer to the active interview question.
Focus on:
1. Naturalness, conversational tone, and appropriate register (polite "Sie" or relaxed professional tone matching the prompt).
2. Grammar accuracy at B1/B2 level (especially Konjunktiv II like würde/wäre/hätte/könnte, B2 connectors like einerseits...andererseits, obwohl, während, and subordinate verb-final word order).
3. Clarity and conciseness when explaining tech or answering situational questions.
Return ONLY valid JSON matching the requested schema.`;

    const promptText = `Interview Category: ${currentCategoryMeta?.label || currentQuestion.categoryId}
Initial Question (German): "${currentQuestion.questionDe}"
${historySummary ? `\nPrevious Turns:\n${historySummary}\n` : ''}
Active Question Being Answered (German): "${activeQuestionDe}"
Active Question Meaning (English): "${activeQuestionEn}"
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
  "upgradedNativeAnswer": "<A natural, relaxed, B2-level 3-5 sentence German answer the candidate could actually say in a real interview (not overly stiff)>"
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

      setConversationTurns(prev => [
        ...prev,
        {
          id: `cand_${Date.now()}`,
          role: 'candidate',
          questionDe: activeQuestionDe,
          answerText: trimmed,
          speechStats: turnStats,
          audioUrls: turnAudioUrls,
          evaluation: result
        }
      ]);

      // Move ownership of audioUrls to the thread turn without revoking them
      setRecordings([]);
      setUserAnswer('');

      if (currentQuestion?.id && !practicedIds.includes(currentQuestion.id)) {
        const nextPracticed = [...practicedIds, currentQuestion.id];
        if (nextPracticed.length >= INTERVIEW_INFORMAL_QUESTIONS.length) {
          const nextRound = completedRounds + 1;
          setCompletedRounds(nextRound);
          setPracticedIds([]);
          setShowHints(false);
          setRoundBanner(`🎉 All ${INTERVIEW_INFORMAL_QUESTIONS.length} questions completed (Round ${nextRound})! Starter chunks are now hidden by default for Round ${nextRound + 1}.`);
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

  const handleAskFollowUp = async () => {
    if (!apiKey || !apiKey.trim()) {
      setErrorMsg('Please set your Gemini API Key first.');
      return;
    }
    if (conversationTurns.length === 0) return;

    setErrorMsg(null);
    setIsGeneratingFollowUp(true);

    const transcriptText = conversationTurns.map(t =>
      t.role === 'interviewer'
        ? `Interviewer: "${t.questionDe}"`
        : `Candidate: "${t.answerText}"`
    ).join('\n');

    const systemInstruction = `You are a realistic, friendly German senior engineering manager / tech lead interviewing a software engineer in Germany.
Based on what the candidate just said, react naturally in 1 short German sentence and ask ONE sharp, realistic follow-up question in German (polite "Sie", conversational, probing deeper into trade-offs, edge cases, concrete examples, or next steps—just like a real interviewer).
Return ONLY valid JSON.`;

    const promptText = `Topic Category: ${currentCategoryMeta?.label || currentQuestion.categoryId}
Initial Question: "${currentQuestion.questionDe}"

Conversation so far:
${transcriptText}

Return JSON with this exact structure:
{
  "reactionDe": "<1 brief natural German interviewer reaction acknowledging what the candidate just said, e.g. 'Interessanter Punkt mit dem Cache.'>",
  "questionDe": "<1 realistic German follow-up question probing deeper>",
  "questionEn": "<English translation of the follow-up question>"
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

      let followUp = parsedJson;
      if (!followUp && rawText) {
        try {
          followUp = JSON.parse(rawText);
        } catch {
          throw new Error('Could not parse interviewer follow-up.');
        }
      }

      if (!followUp?.questionDe) {
        throw new Error('Interviewer did not return a follow-up question.');
      }

      setConversationTurns(prev => [
        ...prev,
        {
          id: `int_${Date.now()}`,
          role: 'interviewer',
          reactionDe: followUp.reactionDe || '',
          questionDe: followUp.questionDe,
          questionEn: followUp.questionEn || ''
        }
      ]);

      if (blindMode) {
        speakGerman(`${followUp.reactionDe ? followUp.reactionDe + ' ' : ''}${followUp.questionDe}`);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Could not generate follow-up question.');
    } finally {
      setIsGeneratingFollowUp(false);
    }
  };

  // Optional 120s -> 90s -> 60s Compression Drill handlers
  const handleOpenCompression = () => {
    clearPressureTimer();
    stopAnyRecording();
    resetCompressionDrill();
    // "Notes Away": hide hints, STAR hooks, and English translation
    setShowHints(false);
    setShowStarHooks(false);
    setShowEnglish(false);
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
    setErrorMsg(null);
    setCompressionStep(stepIdx);
    setCompressionSecLeft(targetSec);
    compressionTranscriptRef.current = '';

    const finalizeTake = (transcriptText, recObj) => {
      const stats = computeSpeechStats({
        text: transcriptText,
        recordings: recObj ? [recObj] : []
      });
      setCompressionTakes(prev => [
        ...prev,
        {
          takeNumber: stepIdx + 1,
          targetSec,
          transcript: transcriptText,
          stats,
          audioUrl: recObj?.audioUrl || null
        }
      ]);
      if (stepIdx >= COMPRESSION_STEPS.length - 1) {
        setCompressionPhase('done');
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
        setErrorMsg('Please set your Groq API Key first (🔑 Groq button above) to use Whisper.');
        if (onOpenGroqKeyModal) onOpenGroqKeyModal();
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        compressionStreamRef.current = stream;
        const { mimeType } = getSupportedAudioMimeType();
        const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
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
            finalizeTake((transcript || '').trim(), { durationSec, segments, words, audioAnalysis, audioUrl });
          } catch (err) {
            setErrorMsg(`Whisper error: ${err.message}`);
            setCompressionPhase(stepIdx === 0 ? 'ready' : 'between');
          }
        };

        recorder.start(250);
        setCompressionPhase('recording');
        startCountdown();
      } catch (err) {
        setErrorMsg(`Microphone access denied or unavailable: ${err.message}`);
      }
      return;
    }

    const SpeechRecognition = typeof window !== 'undefined'
      ? (window.SpeechRecognition || window.webkitSpeechRecognition)
      : null;
    if (!SpeechRecognition) {
      setErrorMsg('Speech recognition is not supported in this browser. Try Chrome or switch to Whisper.');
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
      setErrorMsg(`Mic error: ${e.error}`);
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
      setErrorMsg('Please set your Gemini API Key first.');
      return;
    }
    if (compressionTakes.length < 2) return;

    setErrorMsg(null);
    setIsEvaluatingCompression(true);

    const takesText = compressionTakes.map(t =>
      `Take ${t.takeNumber} (Target ${t.targetSec}s | Actual ${formatRecordingDuration(t.stats?.totalDurationSec || 0)} | ${t.stats?.wpm || 0} WPM | Net ${t.stats?.netWpm || 0} WPM | Active ${t.stats?.speakingRatioPct ?? 100}%):\n"${t.transcript || '(empty)'}"`
    ).join('\n\n');

    const promptText = `Question: "${currentQuestion.questionDe}"

The candidate performed a 120s -> 90s -> 60s Compression Drill (telling the same story in tighter time windows):

${takesText}

Compare how the candidate's German fluency, conciseness, and technical message evolved across the takes.
Return ONLY valid JSON:
{
  "messageRetention": "<Did they keep the core technical point and STAR metrics when compressing to 60s?>",
  "fluencyProgress": "<How pace, pauses, or automatic phrasing improved across takes>",
  "remainingBottlenecks": ["<1-2 specific German phrasing bottlenecks that still slowed them down>"],
  "upgraded60sVersion": "<A crisp, natural 60-second German version (~110-130 words) preserving the key technical details>"
}`;

    try {
      const { parsedJson, text: rawText } = await queryGemini({
        apiKey,
        preferredModel: selectedModel,
        availableModels,
        prompt: promptText,
        systemInstruction: 'You are a German engineering interview coach evaluating a 120s->90s->60s fluency compression drill. Return ONLY valid JSON.',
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
      setErrorMsg(err.message || 'Could not evaluate compression drill.');
    } finally {
      setIsEvaluatingCompression(false);
    }
  };

  const lastTurn = conversationTurns[conversationTurns.length - 1];
  const isWaitingForCandidateReply = !lastTurn || lastTurn.role === 'interviewer';
  const isTextHiddenByBlind = blindMode && !blindTextRevealed;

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
              50 realistic SWE interview questions with multi-turn interviewer follow-ups
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', fontWeight: '700', padding: '4px 10px', borderRadius: '999px', background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.35)', color: '#6ee7b7' }}>
              ✅ {practicedIds.length} / {INTERVIEW_INFORMAL_QUESTIONS.length}{completedRounds > 0 ? ` · Round ${completedRounds + 1}` : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                setBlindMode(prev => !prev);
                setBlindTextRevealed(false);
              }}
              style={{
                padding: '6px 11px',
                borderRadius: '8px',
                background: blindMode ? 'rgba(245, 158, 11, 0.22)' : 'rgba(255,255,255,0.06)',
                border: blindMode ? '1px solid rgba(245, 158, 11, 0.55)' : '1px solid var(--border-color)',
                color: blindMode ? '#fcd34d' : 'var(--text-secondary)',
                fontSize: '12px',
                fontWeight: '700',
                cursor: 'pointer'
              }}
              title="Audio-first Blind Listening mode: hides question text until you click Reveal"
            >
              {blindMode ? '🙈 Blind Mode: ON' : '👁️ Blind Mode: OFF'}
            </button>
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
              📋 {showQuestionList ? 'Hide List' : `All (${filteredQuestions.length})`}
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
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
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

          {/* Root Interviewer Question */}
          <div style={{ padding: '16px', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.65)', border: '1px solid rgba(255,255,255,0.1)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 280px' }}>
                {isTextHiddenByBlind ? (
                  <div style={{ padding: '12px 14px', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.1)', border: '1px dashed rgba(245, 158, 11, 0.45)', color: '#fde68a', fontSize: '14px', fontWeight: '600', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span>🎧 Blind Listening Active — Hear the question & react out loud!</span>
                    <button
                      type="button"
                      onClick={() => setBlindTextRevealed(true)}
                      style={{ padding: '4px 10px', borderRadius: '7px', background: 'rgba(245, 158, 11, 0.25)', border: '1px solid rgba(245, 158, 11, 0.5)', color: '#fff', fontSize: '11.5px', fontWeight: '700', cursor: 'pointer' }}
                    >
                      👁️ Reveal Text
                    </button>
                  </div>
                ) : (
                  <div style={{ fontSize: '17px', fontWeight: '700', lineHeight: 1.5, color: '#fff' }}>
                    „{currentQuestion.questionDe}“
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => speakGerman(activeQuestionDe)}
                  style={{ padding: '7px 12px', borderRadius: '9px', background: 'rgba(59, 130, 246, 0.2)', border: '1px solid rgba(59, 130, 246, 0.45)', color: '#93c5fd', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                  title="Listen to the interviewer ask the current question"
                >
                  🔊 Hear Question
                </button>
                {timerPhase === 'idle' ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={startPressureSimulation}
                      style={{ padding: '7px 12px', borderRadius: '9px', background: 'rgba(239, 68, 68, 0.16)', border: '1px solid rgba(239, 68, 68, 0.45)', color: '#fca5a5', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                      title={`Auto-play question, 10s prep countdown, then auto-record for ${answerDurationSec}s`}
                    >
                      ⏱️ Simulate (10s + {answerDurationSec}s)
                    </button>
                    {ANSWER_SEC_OPTIONS.map(sec => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setAnswerDurationSec(sec)}
                        style={{
                          padding: '6px 8px',
                          borderRadius: '8px',
                          fontSize: '11px',
                          fontWeight: answerDurationSec === sec ? '800' : '600',
                          background: answerDurationSec === sec ? 'rgba(239, 68, 68, 0.25)' : 'rgba(255,255,255,0.05)',
                          border: answerDurationSec === sec ? '1px solid rgba(239, 68, 68, 0.55)' : '1px solid rgba(255,255,255,0.1)',
                          color: answerDurationSec === sec ? '#fff' : 'var(--text-secondary)',
                          cursor: 'pointer'
                        }}
                        title={`Set answer timer to ${sec} seconds`}
                      >
                        {sec}s
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => compressionOpen ? resetCompressionDrill() : handleOpenCompression()}
                      style={{
                        padding: '7px 11px',
                        borderRadius: '9px',
                        background: compressionOpen ? 'rgba(249, 115, 22, 0.28)' : 'rgba(249, 115, 22, 0.14)',
                        border: compressionOpen ? '1px solid rgba(249, 115, 22, 0.6)' : '1px solid rgba(249, 115, 22, 0.4)',
                        color: '#fdba74',
                        fontSize: '12px',
                        fontWeight: '700',
                        cursor: 'pointer'
                      }}
                      title="Optional 120s → 90s → 60s Compression Drill (notes away!)"
                    >
                      🔥 Compression (120→90→60s)
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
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
                      onClick={() => { clearPressureTimer(); stopAnyRecording(); }}
                      style={{ padding: '6px 9px', borderRadius: '8px', background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border-color)', color: 'var(--text-muted)', fontSize: '11.5px', cursor: 'pointer' }}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>

            {!isTextHiddenByBlind && (
              <>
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
                  {Array.isArray(currentQuestion.starHooks) && currentQuestion.starHooks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowStarHooks(prev => !prev)}
                      style={{ padding: '4px 10px', borderRadius: '7px', background: showStarHooks ? 'rgba(6, 182, 212, 0.2)' : 'rgba(255,255,255,0.05)', border: showStarHooks ? '1px solid rgba(6, 182, 212, 0.45)' : '1px solid rgba(255,255,255,0.1)', color: showStarHooks ? '#67e8f9' : 'var(--text-secondary)', fontSize: '11.5px', cursor: 'pointer' }}
                    >
                      {showStarHooks ? '🙈 Hide STAR Hooks' : `⭐ STAR Hooks (${currentQuestion.starHooks.length})`}
                    </button>
                  )}
                </div>

                {showEnglish && (
                  <div style={{ fontSize: '13px', color: 'var(--text-secondary)', paddingTop: '4px' }}>
                    {currentQuestion.questionEn}
                  </div>
                )}

                {showStarHooks && Array.isArray(currentQuestion.starHooks) && currentQuestion.starHooks.length > 0 && (
                  <div style={{ padding: '9px 12px', borderRadius: '9px', background: 'rgba(6, 182, 212, 0.08)', border: '1px solid rgba(6, 182, 212, 0.3)', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <div style={{ fontSize: '11.5px', fontWeight: '700', color: '#67e8f9' }}>⭐ Your STAR Memory Hooks:</div>
                    {currentQuestion.starHooks.map((hook, i) => (
                      <div key={i} style={{ fontSize: '12px', color: '#cffafe' }}>• {hook}</div>
                    ))}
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
              </>
            )}
          </div>

          {/* Optional 120s -> 90s -> 60s Compression Drill Panel */}
          {compressionOpen && (
            <div style={{ padding: '16px', borderRadius: '12px', background: 'rgba(249, 115, 22, 0.08)', border: '1px solid rgba(249, 115, 22, 0.35)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: '800', color: '#fdba74' }}>
                    🔥 120s → 90s → 60s Compression Drill <span style={{ fontSize: '11.5px', fontWeight: '500', color: 'var(--text-secondary)' }}>(Optional · Notes Away)</span>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    Tell the same story 3 times back-to-back in tighter windows to build automatic muscle memory.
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

              {/* 3-Step Progress Pills */}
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

              {/* Active Take Controls */}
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

              {/* Progression Cards */}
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
                      </div>
                    ))}
                  </div>

                  {compressionTakes.length >= 2 && (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={handleEvaluateCompression}
                        disabled={isEvaluatingCompression}
                        style={{ padding: '8px 14px', borderRadius: '9px', background: 'linear-gradient(135deg, #f97316, #8b5cf6)', border: 'none', color: '#fff', fontSize: '12.5px', fontWeight: '700', cursor: 'pointer', opacity: isEvaluatingCompression ? 0.6 : 1 }}
                      >
                        {isEvaluatingCompression ? '⏳ Comparing Takes...' : '✨ Compare Takes with Gemini'}
                      </button>
                      {compressionTakes[compressionTakes.length - 1]?.transcript && (
                        <button
                          type="button"
                          onClick={() => {
                            const latestTranscript = compressionTakes[compressionTakes.length - 1].transcript;
                            setUserAnswer(latestTranscript);
                          }}
                          style={{ padding: '8px 12px', borderRadius: '9px', background: 'rgba(59, 130, 246, 0.2)', border: '1px solid rgba(59, 130, 246, 0.45)', color: '#93c5fd', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                        >
                          Use Latest Take as Answer ➔
                        </button>
                      )}
                    </div>
                  )}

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
                            <strong style={{ color: '#93c5fd' }}>🗣️ Crisp 60s Benchmark Version:</strong>
                            <button
                              type="button"
                              onClick={() => speakGerman(compressionReview.upgraded60sVersion)}
                              style={{ padding: '2px 8px', borderRadius: '6px', background: 'rgba(59, 130, 246, 0.25)', border: 'none', color: '#fff', fontSize: '11px', cursor: 'pointer' }}
                            >
                              🔊 Listen
                            </button>
                          </div>
                          <div style={{ color: '#fff', lineHeight: 1.45 }}>{compressionReview.upgraded60sVersion}</div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Scrollable Multi-Turn Interview Conversation Thread */}
          {conversationTurns.length > 0 && (
            <div style={{
              maxHeight: '520px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              padding: '12px',
              borderRadius: '12px',
              background: 'rgba(0, 0, 0, 0.25)',
              border: '1px solid rgba(255,255,255,0.08)'
            }}>
              {conversationTurns.map((turn, idx) => {
                if (turn.role === 'interviewer') {
                  return (
                    <div key={turn.id} style={{ padding: '14px', borderRadius: '12px', background: 'rgba(139, 92, 246, 0.12)', border: '1px solid rgba(139, 92, 246, 0.35)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '11.5px', fontWeight: '800', color: '#ddd6fe', textTransform: 'uppercase' }}>
                          🎤 Interviewer Follow-Up
                        </span>
                        <button
                          type="button"
                          onClick={() => speakGerman(`${turn.reactionDe ? turn.reactionDe + ' ' : ''}${turn.questionDe}`)}
                          style={{ padding: '4px 10px', borderRadius: '7px', background: 'rgba(139, 92, 246, 0.25)', border: '1px solid rgba(139, 92, 246, 0.45)', color: '#fff', fontSize: '11.5px', fontWeight: '700', cursor: 'pointer' }}
                        >
                          🔊 Hear Follow-Up
                        </button>
                      </div>
                      {turn.reactionDe && (
                        <div style={{ fontSize: '13px', color: '#cbd5e1', fontStyle: 'italic' }}>
                          {turn.reactionDe}
                        </div>
                      )}
                      <div style={{ fontSize: '15.5px', fontWeight: '700', color: '#fff', lineHeight: 1.45 }}>
                        „{turn.questionDe}“
                      </div>
                      {turn.questionEn && showEnglish && (
                        <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                          {turn.questionEn}
                        </div>
                      )}
                    </div>
                  );
                }

                const evalRes = turn.evaluation;
                const stats = turn.speechStats;
                return (
                  <div key={turn.id} style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '14px', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255,255,255,0.1)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: '700', color: '#93c5fd', textTransform: 'uppercase' }}>
                        🗣️ Your Answer #{Math.floor(idx / 2) + 1}
                      </span>
                      {evalRes && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {evalRes.naturalnessLabel && (
                            <span style={{ fontSize: '11px', fontWeight: '700', padding: '3px 8px', borderRadius: '999px', background: 'rgba(59, 130, 246, 0.2)', color: '#93c5fd' }}>
                              {evalRes.naturalnessLabel}
                            </span>
                          )}
                          <span style={{ fontSize: '13px', fontWeight: '800', color: '#6ee7b7' }}>
                            {evalRes.score}/10
                          </span>
                        </div>
                      )}
                    </div>

                    <div style={{ fontSize: '13.5px', color: '#fff', lineHeight: 1.5, padding: '8px 10px', borderRadius: '8px', background: 'rgba(255,255,255,0.04)' }}>
                      {turn.answerText}
                    </div>

                    {Array.isArray(turn.audioUrls) && turn.audioUrls.length > 0 && (
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {turn.audioUrls.map((url, aIdx) => (
                          <audio key={aIdx} controls src={url} style={{ height: '30px' }} />
                        ))}
                      </div>
                    )}

                    {stats && (
                      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '11.5px', color: 'var(--text-secondary)' }}>
                        {stats.hasAudio && (
                          <>
                            <span>🎙️ Total: <strong>{formatRecordingDuration(stats.totalDurationSec)}</strong></span>
                            <span>⚡ <strong>{stats.wpm}</strong> WPM ({stats.netWpm} net)</span>
                            <span>⏸️ <strong>{stats.speakingRatioPct}%</strong> speaking · {stats.pauseSec}s pauses</span>
                            {stats.clarityPct !== null && (
                              <span>🎙️ Clarity: <strong>{stats.clarityPct}%</strong></span>
                            )}
                          </>
                        )}
                        <span>📝 <strong>{stats.wordCount}</strong> words · {stats.connectorsFound?.length || 0} B1/B2</span>
                      </div>
                    )}

                    {evalRes && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '4px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                        {Array.isArray(evalRes.strengths) && evalRes.strengths.length > 0 && (
                          <div style={{ fontSize: '12.5px', color: '#a7f3d0' }}>
                            <strong>✅ Worked well:</strong> {evalRes.strengths.join(' ')}
                          </div>
                        )}
                        {Array.isArray(evalRes.improvements) && evalRes.improvements.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {evalRes.improvements.map((imp, i) => (
                              <div key={i} style={{ padding: '6px 9px', borderRadius: '7px', background: 'rgba(0,0,0,0.28)', fontSize: '12px', lineHeight: 1.4 }}>
                                <span style={{ color: '#fca5a5' }}>{imp.issue}</span> → <span style={{ color: '#6ee7b7', fontWeight: '600' }}>„{imp.better}“</span>
                                {imp.why && <span style={{ color: 'var(--text-muted)' }}> ({imp.why})</span>}
                              </div>
                            ))}
                          </div>
                        )}
                        {evalRes.upgradedNativeAnswer && (
                          <div style={{ padding: '9px 11px', borderRadius: '8px', background: 'rgba(59, 130, 246, 0.12)', border: '1px solid rgba(59, 130, 246, 0.28)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                              <span style={{ fontSize: '11.5px', fontWeight: '700', color: '#93c5fd' }}>🗣️ Native-Sounding Version:</span>
                              <button
                                type="button"
                                onClick={() => speakGerman(evalRes.upgradedNativeAnswer)}
                                style={{ padding: '2px 8px', borderRadius: '6px', background: 'rgba(59, 130, 246, 0.25)', border: 'none', color: '#fff', fontSize: '11px', cursor: 'pointer' }}
                              >
                                🔊 Listen
                              </button>
                            </div>
                            <div style={{ fontSize: '13px', color: '#fff', lineHeight: 1.45 }}>
                              {evalRes.upgradedNativeAnswer}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={threadEndRef} />
            </div>
          )}

          {/* Ask Interviewer Follow-Up Action Bar (after candidate answers) */}
          {lastTurn && lastTurn.role === 'candidate' && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '12px 14px', borderRadius: '12px', background: 'rgba(139, 92, 246, 0.1)', border: '1px solid rgba(139, 92, 246, 0.35)' }}>
              <span style={{ fontSize: '13px', color: '#e2e8f0' }}>
                Want to keep the interview going? Have the interviewer push back or probe deeper:
              </span>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleAskFollowUp}
                  disabled={isGeneratingFollowUp}
                  style={{ padding: '8px 16px', borderRadius: '9px', background: 'linear-gradient(135deg, #8b5cf6, #3b82f6)', border: 'none', color: '#fff', fontSize: '12.5px', fontWeight: '700', cursor: 'pointer', opacity: isGeneratingFollowUp ? 0.6 : 1 }}
                >
                  {isGeneratingFollowUp ? '⏳ Interviewer Thinking...' : '🎤 Ask Interviewer Follow-Up'}
                </button>
                <button
                  type="button"
                  onClick={resetAttempt}
                  style={{ padding: '8px 12px', borderRadius: '9px', background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border-color)', color: 'var(--text-secondary)', fontSize: '12px', cursor: 'pointer' }}
                >
                  ↺ Reset Thread
                </button>
              </div>
            </div>
          )}

          {/* Spoken / Typed Answer Area (shown when awaiting candidate reply, or always accessible) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                {latestInterviewerTurn ? 'Your Reply to Follow-Up (German)' : 'Your Spoken Answer (German)'}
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
                    onClick={() => { setUserAnswer(''); clearPendingRecordings(); }}
                    style={{ padding: '7px 10px', borderRadius: '9px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-color)', color: 'var(--text-muted)', fontSize: '12px', cursor: 'pointer' }}
                  >
                    Clear Draft
                  </button>
                )}
              </div>
            </div>

            <textarea
              value={userAnswer}
              onChange={(e) => setUserAnswer(e.target.value)}
              rows={3}
              placeholder={latestInterviewerTurn
                ? 'Antworten Sie hier auf die Nachfrage des Interviewers...'
                : 'Antworten Sie hier spontan auf Deutsch (oder drücken Sie oben auf Record)...'}
              style={{
                width: '100%',
                padding: '12px 14px',
                borderRadius: '12px',
                background: 'rgba(0, 0, 0, 0.35)',
                border: isWaitingForCandidateReply ? '1px solid rgba(59, 130, 246, 0.4)' : '1px solid var(--border-color)',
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
                {isEvaluating
                  ? '⏳ Evaluating Answer...'
                  : latestInterviewerTurn
                    ? '✨ Evaluate Follow-Up Reply'
                    : '✨ Evaluate Interview Answer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
