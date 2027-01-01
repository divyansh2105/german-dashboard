import React, { useState, useEffect, useRef, useMemo } from 'react';
import { queryGemini } from '../utils/geminiApi';
import {
  getSupportedAudioMimeType,
  createVoiceMediaRecorder,
  transcribeWithGroqWhisper,
  computeSpeechStats
} from '../utils/groqWhisper';
import {
  INTERVIEW_INFORMAL_CATEGORIES,
  INTERVIEW_INFORMAL_QUESTIONS
} from '../data/interviewInformalData';
import {
  useSpeakingTimerTools,
  TimerToolButtons,
  CompressionDrillPanel
} from './SpeakingTimerTools';
import { recordSpeakingStat } from '../utils/speakingStatsHistory';

const PRACTICED_STORAGE_KEY = 'b1_interview_informal_done';
const ROUNDS_STORAGE_KEY = 'b1_interview_informal_rounds';
const LAST_QUESTION_STORAGE_KEY = 'b1_interview_informal_last_question';

function getQuestionsForCategory(catId) {
  if (catId === 'all') return INTERVIEW_INFORMAL_QUESTIONS;
  return INTERVIEW_INFORMAL_QUESTIONS.filter(q => q.categoryId === catId);
}

function resolveCategoryIndex(catId, lastMap, practiced) {
  const list = getQuestionsForCategory(catId);
  if (list.length === 0) return 0;

  const savedId = lastMap?.[catId];
  const savedIdx = savedId ? list.findIndex(q => q.id === savedId) : -1;

  if (savedIdx >= 0) {
    if (!practiced.includes(list[savedIdx].id)) {
      return savedIdx;
    }
    for (let offset = 1; offset < list.length; offset += 1) {
      const idx = (savedIdx + offset) % list.length;
      if (!practiced.includes(list[idx].id)) {
        return idx;
      }
    }
    return savedIdx;
  }

  const firstUnpracticedIdx = list.findIndex(q => !practiced.includes(q.id));
  return firstUnpracticedIdx >= 0 ? firstUnpracticedIdx : 0;
}

export default function InterviewInformalTalk({
  apiKey,
  selectedModel,
  availableModels,
  fallbackNotice,
  setFallbackNotice,
  speakGermanText,
  groqApiKey,
  sttEngine = 'browser',
  onOpenGroqKeyModal,
  onStartRepairLoop
}) {
  const [practicedIds, setPracticedIds] = useState(() => {
    try {
      const saved = localStorage.getItem(PRACTICED_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [lastQuestionByCategory, setLastQuestionByCategory] = useState(() => {
    try {
      const saved = localStorage.getItem(LAST_QUESTION_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : null;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  });
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [questionIndex, setQuestionIndex] = useState(() =>
    resolveCategoryIndex('all', lastQuestionByCategory, practicedIds)
  );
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

  // Voice recording states (Browser SpeechRecognition + Groq Whisper)
  const [isListening, setIsListening] = useState(false);
  const [isWhisperRecording, setIsWhisperRecording] = useState(false);
  const [isWhisperTranscribing, setIsWhisperTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordings, setRecordings] = useState([]);
  const [activeStream, setActiveStream] = useState(null);

  const recognitionRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const whisperTimerRef = useRef(null);
  const recordingStartTimeRef = useRef(0);
  const whisperBaseTextRef = useRef('');
  const userAnswerRef = useRef('');
  const threadEndRef = useRef(null);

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
    try {
      localStorage.setItem(LAST_QUESTION_STORAGE_KEY, JSON.stringify(lastQuestionByCategory));
    } catch {}
  }, [lastQuestionByCategory]);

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
    return getQuestionsForCategory(selectedCategory);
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
      setActiveStream(stream);
      const { mimeType } = getSupportedAudioMimeType();
      const recorder = createVoiceMediaRecorder(stream, mimeType);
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
        setActiveStream(null);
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
          setRecordings(prev => [...prev, { durationSec, segments, words, audioAnalysis, audioUrl, audioBlob }]);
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

  const timerTools = useSpeakingTimerTools({
    apiKey,
    selectedModel,
    availableModels,
    setFallbackNotice,
    groqApiKey,
    sttEngine,
    onOpenGroqKeyModal,
    speakGermanText: speakGerman,
    promptContext: activeQuestionDe,
    autoSpeakText: activeQuestionDe,
    isRecording: isWhisperRecording || isListening,
    mediaStream: activeStream,
    liveTranscript: userAnswer,
    resetKey: currentQuestion?.id,
    onBeforeOpenCompression: () => {
      setShowHints(false);
      setShowStarHooks(false);
    },
    onStartRecording: () => (sttEngine === 'whisper' ? startWhisperRecording() : startBrowserSpeech()),
    onStopRecording: stopAnyRecording,
    onUseLatestTake: (latest) => {
      if (latest?.transcript) {
        setUserAnswer(latest.transcript);
      }
      if (latest?.recording) {
        setRecordings([latest.recording]);
      }
    }
  });

  const resetAttempt = () => {
    timerTools.clearPressureTimer();
    timerTools.resetCompressionDrill();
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
    const targetQ = filteredQuestions[idx];
    if (targetQ?.id) {
      setLastQuestionByCategory(prev => ({
        ...prev,
        [selectedCategory]: targetQ.id
      }));
    }
    setShowQuestionList(false);
  };

  const handleCategoryChange = (catId) => {
    resetAttempt();
    setSelectedCategory(catId);
    setQuestionIndex(resolveCategoryIndex(catId, lastQuestionByCategory, practicedIds));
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

    timerTools.clearPressureTimer();
    stopAnyRecording();
    setErrorMsg(null);
    setIsEvaluating(true);

    const turnStats = computeSpeechStats({ text: trimmed, recordings });
    recordSpeakingStat({
      exerciseType: 'interview',
      label: `${currentCategoryMeta?.shortLabel || currentQuestion?.categoryId || 'Interview'}${latestInterviewerTurn ? ' (Follow-Up)' : ''}`,
      stats: turnStats,
      audioBlob: recordings[recordings.length - 1]?.audioBlob || null
    });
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
IMPORTANT STT CONTEXT: The candidate's answer was captured via Speech-to-Text (STT) and may contain minor transcription errors (such as missing/wrong punctuation, capitalization glitches, phonetic homophones, or English tech terms misheard as German words). Keep this in mind: do NOT penalize obvious STT/punctuation artifacts, infer intended technical terms from context, and focus your feedback on genuine spoken grammar, word order, register, and clarity.
Focus on:
1. Naturalness, conversational tone, and appropriate register (polite "Sie" or relaxed professional tone matching the prompt).
2. Grammar accuracy at solid B1 to mid-B2 level (especially Konjunktiv II like würde/wäre/hätte/könnte, common connectors like weil, dass, deshalb, obwohl, während, and subordinate verb-final word order).
3. Clarity and conciseness when explaining tech or answering situational questions.
4. LEVEL & CONVERSATIONAL SPOKEN STYLE for "upgradedNativeAnswer": Keep it strictly at SOLID B1 to MID-B2 spoken German—like a real candidate talking naturally in a relaxed interview over Zoom or coffee, NEVER like a written essay, email, or cover letter. Use short direct sentences, spoken transitions ("Also", "Ehrlich gesagt", "Und dann", "Deshalb"), light everyday particles ("einfach", "eigentlich", "schon", "mal"), direct spoken verbs ("gesprochen" instead of "ausgetauscht", "gefallen" instead of "angesprochen", "passt gut" instead of "deckt sich"), conversational Perfekt, and max 1 subordinate clause per sentence. Do NOT use C1 / formal HR / written prose (e.g., avoid "besonders angesprochen", "Anforderungsprofil", "deckt sich mit", "vollkommen bestätigt", "fachlich und persönlich einbringen", heavy nominalizations, or complex Genitiv chains).
Return ONLY valid JSON matching the requested schema.`;

    const promptText = `Interview Category: ${currentCategoryMeta?.label || currentQuestion.categoryId}
Initial Question (German): "${currentQuestion.questionDe}"
${historySummary ? `\nPrevious Turns:\n${historySummary}\n` : ''}
Active Question Being Answered (German): "${activeQuestionDe}"
Active Question Meaning (English): "${activeQuestionEn}"
Target Focus: ${currentQuestion.focusHint}

Candidate's Spoken Answer (captured via Speech-to-Text, may include minor STT errors):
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
  "upgradedNativeAnswer": "<A clear, natural, achievable solid-B1 to mid-B2 3-5 sentence spoken German answer building on the candidate's own words (everyday verbs, common connectors, conversational Perfekt—strictly NO C1/formal HR prose or heavy nominalizations)>"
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

      setRecordings([]);
      setUserAnswer('');

      if (currentQuestion?.id && !practicedIds.includes(currentQuestion.id)) {
        const nextPracticed = [...practicedIds, currentQuestion.id];
        if (nextPracticed.length >= INTERVIEW_INFORMAL_QUESTIONS.length) {
          const nextRound = completedRounds + 1;
          setCompletedRounds(nextRound);
          setPracticedIds([]);
          setLastQuestionByCategory({});
          setShowHints(false);
          setRoundBanner(`🎉 All ${INTERVIEW_INFORMAL_QUESTIONS.length} questions completed (Round ${nextRound})! Starter chunks are now hidden by default for Round ${nextRound + 1}.`);
        } else {
          setPracticedIds(nextPracticed);
          setLastQuestionByCategory(prev => ({
            ...prev,
            [selectedCategory]: currentQuestion.id,
            [currentQuestion.categoryId]: currentQuestion.id
          }));
        }
      } else if (currentQuestion?.id) {
        setLastQuestionByCategory(prev => ({
          ...prev,
          [selectedCategory]: currentQuestion.id,
          [currentQuestion.categoryId]: currentQuestion.id
        }));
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
Note: The candidate's turns come from Speech-to-Text (STT) and may contain minor transcription or punctuation errors—interpret intended technical terms naturally from context without nitpicking STT glitches.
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
              105 realistic SWE &amp; tech interview questions with multi-turn follow-ups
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
                onClick={() => {
                  if (filteredQuestions.length <= 1) return;
                  const unpracticedIndices = filteredQuestions
                    .map((q, idx) => (idx !== safeIndex && !practicedIds.includes(q.id) ? idx : -1))
                    .filter(idx => idx >= 0);
                  const pool = unpracticedIndices.length > 0
                    ? unpracticedIndices
                    : filteredQuestions.map((_, idx) => idx).filter(idx => idx !== safeIndex);
                  const nextIdx = pool[Math.floor(Math.random() * pool.length)];
                  handleSelectQuestion(nextIdx);
                }}
                disabled={filteredQuestions.length <= 1}
                className="nav-button"
                style={{
                  padding: '5px 10px',
                  fontSize: '12px',
                  opacity: filteredQuestions.length <= 1 ? 0.4 : 1,
                  background: 'rgba(139, 92, 246, 0.16)',
                  border: '1px solid rgba(139, 92, 246, 0.45)',
                  color: '#ddd6fe'
                }}
                title="Pick a random question from the selected category"
              >
                🎲 Random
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
              <div style={{ flex: 1 }}>
                {isTextHiddenByBlind ? (
                  <div style={{ padding: '12px 14px', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.1)', border: '1px dashed rgba(245, 158, 11, 0.45)', color: '#fde68a', fontSize: '14px', fontWeight: '600', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span>🎧 Blind Listening Active — Click the speaker icon &amp; react out loud!</span>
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

              <button
                type="button"
                className="sound-btn"
                onClick={() => speakGerman(currentQuestion.questionDe)}
                title="Listen to Question"
                style={{ fontSize: '18px', width: '34px', height: '34px', flexShrink: 0 }}
              >
                🔊
              </button>
            </div>

            {!isTextHiddenByBlind && (
              <>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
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
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '11.5px', fontWeight: '800', color: '#ddd6fe', textTransform: 'uppercase' }}>
                          🎤 Interviewer Follow-Up
                        </span>
                        <button
                          type="button"
                          className="sound-btn"
                          onClick={() => speakGerman(`${turn.reactionDe ? turn.reactionDe + ' ' : ''}${turn.questionDe}`)}
                          title="Listen to Follow-Up"
                          style={{ fontSize: '17px', width: '30px', height: '30px' }}
                        >
                          🔊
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
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        {onStartRepairLoop && turn.answerText && (
                          <button
                            type="button"
                            onClick={() => onStartRepairLoop(turn.answerText, 'Interview Informal Talk')}
                            style={{
                              padding: '3px 9px',
                              borderRadius: '8px',
                              border: '1px solid rgba(59, 130, 246, 0.45)',
                              background: 'rgba(59, 130, 246, 0.16)',
                              color: '#93c5fd',
                              fontSize: '11px',
                              fontWeight: '700',
                              cursor: 'pointer'
                            }}
                            title="Break this response into 4 × 20s repair prompts"
                          >
                            🔁 Drill in 20s Loop
                          </button>
                        )}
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
                              <span style={{ fontSize: '11.5px', fontWeight: '700', color: '#93c5fd' }}>🗣️ B1/B2-Sounding Version:</span>
                              <button
                                type="button"
                                className="sound-btn"
                                onClick={() => speakGerman(evalRes.upgradedNativeAnswer)}
                                title="Listen"
                                style={{ fontSize: '15px', width: '26px', height: '26px' }}
                              >
                                🔊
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

          {/* Optional Compression Drill Panel */}
          <CompressionDrillPanel
            tools={timerTools}
            speakGermanText={speakGerman}
            onStartRepairLoop={onStartRepairLoop}
          />

          {/* Spoken / Typed Answer Area */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                {latestInterviewerTurn ? 'Your Reply to Follow-Up (German)' : 'Your Spoken Answer (German)'}
              </span>
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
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
                <TimerToolButtons
                  tools={timerTools}
                  onStartRepairLoop={onStartRepairLoop}
                  repairSourceText={userAnswer}
                  repairLabel={latestInterviewerTurn ? 'Interview Follow-Up' : 'Interview Informal Talk'}
                />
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
