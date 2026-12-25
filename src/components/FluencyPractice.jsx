import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { queryGemini } from '../utils/geminiApi';
import {
  getSupportedAudioMimeType,
  createVoiceMediaRecorder,
  transcribeWithGroqWhisper,
  computeSpeechStats,
  formatRecordingDuration
} from '../utils/groqWhisper';
import {
  useSpeakingTimerTools,
  TimerToolButtons,
  CompressionDrillPanel
} from './SpeakingTimerTools';
import { recordSpeakingStat } from '../utils/speakingStatsHistory';

const PRESET_SITUATIONS = [
  {
    id: 'late',
    icon: '🚗',
    label: 'Running Late',
    description: 'Explaining to a friend or boss why I am late because my train was delayed and traffic was stuck.'
  },
  {
    id: 'weekend',
    icon: '📅',
    label: 'Weekend Plans',
    description: 'Inviting a friend to a spontaneous weekend lake trip if the weather stays nice, planning who brings snacks.'
  },
  {
    id: 'mixup',
    icon: '💼',
    label: 'Work Mix-up',
    description: 'Resolving an email misunderstanding with a colleague about project deadlines and proposing a quick call.'
  },
  {
    id: 'landlord',
    icon: '🏠',
    label: 'Landlord Request',
    description: 'Informing the landlord that the heating has stopped working and asking when a technician could come.'
  },
  {
    id: 'return',
    icon: '🛒',
    label: 'Store Return',
    description: 'Explaining to a store clerk that a jacket bought yesterday has a broken zipper and asking for an exchange.'
  },
  {
    id: 'random',
    icon: '🎲',
    label: 'Surprise Me',
    description: 'A spontaneous, realistic B1 everyday conversation scenario in Germany.'
  }
];

const MORE_B1_TOPICS = [
  { id: 'b1_doctor', icon: '🩺', label: 'Rescheduling a doctor appointment' },
  { id: 'b1_neighbors', icon: '🔊', label: 'Complaining about noisy neighbors' },
  { id: 'b1_sick', icon: '🤒', label: 'Calling in sick today' },
  { id: 'b1_birthday', icon: '🎂', label: 'Planning a birthday surprise' },
  { id: 'b1_train', icon: '🚆', label: 'Missing a connecting train' },
  { id: 'b1_car', icon: '🔑', label: "Borrowing a friend's car" },
  { id: 'b1_gym', icon: '🏋️', label: 'Canceling a gym membership' },
  { id: 'b1_wallet', icon: '👛', label: 'Reporting a lost wallet' },
  { id: 'b1_vacation', icon: '🏖️', label: 'Asking for vacation days' },
  { id: 'b1_wg', icon: '🛋️', label: 'Organizing a shared flat' },
  { id: 'b1_dinner', icon: '🍝', label: 'Cooking dinner for guests' },
  { id: 'b1_wifi', icon: '📶', label: 'Fixing broken home internet' },
  { id: 'b1_hotel', icon: '🏨', label: 'Booking a weekend hotel' },
  { id: 'b1_homeoffice', icon: '💻', label: 'Discussing home office rules' },
  { id: 'b1_online_return', icon: '📦', label: 'Returning an online order' },
  { id: 'b1_movie', icon: '🎬', label: 'Choosing a movie tonight' },
  { id: 'b1_interview', icon: '👔', label: 'Preparing for job interview' },
  { id: 'b1_chores', icon: '🧹', label: 'Sharing household chores fairly' },
  { id: 'b1_delivery', icon: '📬', label: 'Dealing with package delivery' },
  { id: 'b1_restaurant', icon: '🍽️', label: 'Recommending a good restaurant' },
  { id: 'b1_cancel', icon: '📆', label: 'Explaining a sudden cancellation' },
  { id: 'b1_sportsclub', icon: '⚽', label: 'Joining a local sportsclub' },
  { id: 'b1_bike', icon: '🚲', label: 'Buying a secondhand bike' },
  { id: 'b1_pharmacy', icon: '💊', label: 'Handling a pharmacy visit' },
  { id: 'b1_travel_delay', icon: '✈️', label: 'Talking about travel delays' },
  { id: 'b1_favor', icon: '🪴', label: 'Asking a neighbor favors' },
  { id: 'b1_transit', icon: '🚌', label: 'Comparing public transport options' },
  { id: 'b1_billing', icon: '🧾', label: 'Solving a billing mistake' },
  { id: 'b1_course', icon: '📚', label: 'Starting a language course' },
  { id: 'b1_summer', icon: '☀️', label: 'Planning a summer holiday' },
  { id: 'b1_screentime', icon: '📱', label: 'Discussing smartphone screen time' },
  { id: 'b1_moving', icon: '🚚', label: 'Moving to new apartment' },
  { id: 'b1_pet', icon: '🐶', label: 'Adopting a family pet' },
  { id: 'b1_farewell', icon: '🥂', label: "Attending a colleague's farewell" },
  { id: 'b1_budget', icon: '💶', label: 'Managing a tight budget' },
  { id: 'b1_volunteer', icon: '🤝', label: 'Volunteering in the neighborhood' },
  { id: 'b1_flight', icon: '🛫', label: 'Changing a flight booking' },
  { id: 'b1_cold', icon: '🤧', label: 'Recovering from a cold' },
  { id: 'b1_car_bike', icon: '🚦', label: 'Debating car vs bicycle' },
  { id: 'b1_cabin', icon: '🏔️', label: 'Renting a holiday cabin' },
  { id: 'b1_hobby', icon: '🎨', label: 'Learning a new hobby' },
  { id: 'b1_raise', icon: '📈', label: 'Asking for salary raise' },
  { id: 'b1_museum', icon: '🏛️', label: 'Visiting a city museum' },
  { id: 'b1_plastic', icon: '♻️', label: 'Reducing daily plastic waste' },
  { id: 'b1_lost_phone', icon: '🔍', label: 'Finding a lost phone' },
  { id: 'b1_car_repair', icon: '🔧', label: 'Scheduling a car repair' },
  { id: 'b1_visitors', icon: '🧳', label: 'Hosting out-of-town visitors' },
  { id: 'b1_mobile_plan', icon: '📡', label: 'Switching mobile phone plans' },
  { id: 'b1_stress', icon: '😮‍💨', label: 'Talking about work stress' },
  { id: 'b1_friends', icon: '☕', label: 'Making new city friends' }
];

export const FLUENCY_GRAMMAR_AREAS = [
  {
    id: 'perfekt',
    label: 'Perfekt',
    shortClue: 'conversational spoken past tense',
    rule: 'haben/sein + Partizip II'
  },
  {
    id: 'nebensaetze',
    label: 'Nebensätze',
    shortClue: 'weil, obwohl, dass, wenn, da',
    rule: 'subordinate clauses with verb at end'
  },
  {
    id: 'infinitiv_zu',
    label: 'Infinitiv mit zu',
    shortClue: 'versuchen ... zu, hoffen ... zu, Zeit haben ... zu',
    rule: 'infinitival clause with zu'
  },
  {
    id: 'konjunktiv2',
    label: 'Konjunktiv II',
    shortClue: 'hätte, wäre, könnte, würde gern',
    rule: 'polite requests & hypotheticals'
  },
  {
    id: 'relative_clauses',
    label: 'Relative clauses',
    shortClue: 'der, die, das, in dem, mit dem, worüber',
    rule: 'Relativsätze with relative pronoun and verb placed at the very end'
  },
  {
    id: 'subordinate_clauses',
    label: 'Subordinate clauses',
    shortClue: 'nachdem, bevor, während, als, falls, sodass, damit, ob',
    rule: 'advanced temporal/conditional/concessive clauses with verb at end'
  }
];

const FALLBACK_SCENARIO = {
  scenarioTitle: "Running Late for a Meeting",
  scenarioContext: "You are texting your colleague explaining why you haven't arrived at the office yet.",
  englishParagraph: "I am really sorry that I am running so late today. The morning train that I usually take was canceled because there was a technical problem on the tracks. I tried to catch a bus instead, but the traffic was completely stuck before we could reach the station. If I had known about the delay earlier, I would have taken my bicycle. I hope to be at the office in about twenty minutes.",
  sentences: [
    "I am really sorry that I am running so late today.",
    "The morning train that I usually take was canceled because there was a technical problem on the tracks.",
    "I tried to catch a bus instead, but the traffic was completely stuck before we could reach the station.",
    "If I had known about the delay earlier, I would have taken my bicycle.",
    "I hope to be at the office in about twenty minutes."
  ],
  targetGrammarPoints: [
    { name: "Nebensätze (dass, weil)", description: "Verb moved to the very end of the subordinate clause" },
    { name: "Relative clauses (Relativsätze)", description: "Relative pronoun (den ich normalerweise nehme) with verb placed at the very end" },
    { name: "Subordinate clauses (bevor)", description: "Advanced temporal clause with verb at end" },
    { name: "Perfekt / Passiv", description: "Spoken past tense / past action (wurde abgesagt, bin steckengeblieben)" },
    { name: "Infinitiv mit zu", description: "Infinitiv phrase with zu (versucht ... zu erwischen, hoffe ... zu sein)" },
    { name: "Konjunktiv II", description: "Hypothetical condition (Wenn ich ... gewusst hätte, hätte ich ... genommen)" }
  ],
  keyVocabulary: [
    { english: "to be running late", germanHint: "sich verspäten / spät dran sein" },
    { english: "technical problem", germanHint: "die technische Störung" },
    { english: "completely stuck", germanHint: "völlig überlastet / im Stau stehen" },
    { english: "delay", germanHint: "die Verspätung" }
  ],
  referenceGermanTranslation: "Es tut mir wirklich leid, dass ich heute so spät dran bin. Der Morgenzug, den ich normalerweise nehme, ist ausgefallen, weil es ein technisches Problem auf den Gleisen gab. Ich habe stattdessen versucht, einen Bus zu nehmen, aber der Verkehr hat komplett gestanden, bevor wir den Bahnhof erreichen konnten. Wenn ich früher von der Verspätung gewusst hätte, hätte ich mein Fahrrad genommen. Ich hoffe, in etwa zwanzig Minuten im Büro zu sein.",
  nativeColloquialGerman: "Tut mir echt leid, dass ich heute so spät bin! Mein normaler Zug, den ich sonst immer nehme, ist heute früh ausgefallen, weil's 'ne technische Störung gab. Hab dann versucht, den Bus zu kriegen, aber es ging gar nichts mehr, noch bevor wir überhaupt am Bahnhof waren. Wenn ich das vorher gewusst hätte, wär ich einfach mit'm Rad gefahren. Müsste aber in so zwanzig Minuten da sein!"
};

export default function FluencyPractice({
  apiKey,
  selectedModel,
  availableModels,
  fallbackNotice,
  setFallbackNotice,
  speakGermanText,
  groqApiKey = '',
  sttEngine = 'browser',
  onOpenGroqKeyModal,
  onStartRepairLoop
}) {
  const [currentScenario, setCurrentScenario] = useState(() => {
    const saved = localStorage.getItem('b1_fluency_current_scenario');
    return saved ? JSON.parse(saved) : FALLBACK_SCENARIO;
  });
  const [customSituation, setCustomSituation] = useState('');
  const [activePreset, setActivePreset] = useState('late');
  const [showMoreTopics, setShowMoreTopics] = useState(false);
  const [topicSearch, setTopicSearch] = useState('');

  useEffect(() => {
    if (!showMoreTopics) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowMoreTopics(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showMoreTopics]);

  const [selectedGrammarFocus, setSelectedGrammarFocus] = useState(() => {
    const saved = localStorage.getItem('b1_fluency_grammar_focus');
    return saved ? JSON.parse(saved) : [];
  });

  const [sentenceLength, setSentenceLength] = useState(() => {
    const saved = localStorage.getItem('b1_fluency_sentence_length');
    return saved ? parseInt(saved, 10) : 5;
  });

  const [sentenceComplexity, setSentenceComplexity] = useState(() => {
    const saved = localStorage.getItem('b1_fluency_sentence_complexity');
    return saved ? parseInt(saved, 10) : 5;
  });

  const getLengthDescriptor = (val) => {
    if (val <= 2) return { label: 'Very Short', count: '~5–8 words/sent', color: '#60a5fa' };
    if (val <= 4) return { label: 'Short', count: '~8–11 words/sent', color: '#38bdf8' };
    if (val <= 6) return { label: 'Medium', count: '~12–15 words/sent', color: '#34d399' };
    if (val <= 8) return { label: 'Long', count: '~16–21 words/sent', color: '#fbbf24' };
    return { label: 'Extended', count: '~22–30+ words/sent', color: '#f87171' };
  };

  const getComplexityDescriptor = (val) => {
    if (val <= 2) return { label: 'Basic Spoken', detail: 'Simple daily words & direct clauses', color: '#60a5fa' };
    if (val <= 4) return { label: 'Accessible B1', detail: 'Everyday vocabulary & direct connectors', color: '#38bdf8' };
    if (val <= 6) return { label: 'Solid B1', detail: 'Authentic spoken rhythm & common idioms', color: '#a78bfa' };
    if (val <= 8) return { label: 'Upper B1', detail: 'Rich colloquial particles & varied clauses', color: '#c084fc' };
    return { label: 'Colloquial Mastery', detail: 'Deep native idioms & expressive flow', color: '#f472b6' };
  };

  const [userTranslation, setUserTranslation] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [critiqueResult, setCritiqueResult] = useState(null);
  const [showVocabHints, setShowVocabHints] = useState(false);
  const [isEditingAfterCritique, setIsEditingAfterCritique] = useState(false);
  const [copiedAnswer, setCopiedAnswer] = useState(false);

  const handleCopyAnswer = () => {
    if (navigator?.clipboard?.writeText && userTranslation) {
      navigator.clipboard.writeText(userTranslation);
      setCopiedAnswer(true);
      setTimeout(() => setCopiedAnswer(false), 2000);
    }
  };

  const answerAnchorRef = useRef(null);
  const feedbackContainerRef = useRef(null);
  const [isFloating, setIsFloating] = useState(false);

  // Monitor scroll to float user's answer static at top of viewport when reviewing feedback
  useEffect(() => {
    if (!critiqueResult) {
      setIsFloating(false);
      return;
    }

    const checkScroll = () => {
      if (!answerAnchorRef.current) return;
      const anchorRect = answerAnchorRef.current.getBoundingClientRect();
      const feedbackRect = feedbackContainerRef.current?.getBoundingClientRect();

      // Float as static fixed header when user scrolls down past the inline position
      const hasScrolledPastAnswer = anchorRect.top < 16;
      // Remain floating while user is actively reviewing feedback
      const isStillInFeedback = feedbackRect ? feedbackRect.bottom > 140 : true;

      setIsFloating(hasScrolledPastAnswer && isStillInFeedback);
    };

    window.addEventListener('scroll', checkScroll, { passive: true });
    window.addEventListener('resize', checkScroll, { passive: true });
    checkScroll();

    return () => {
      window.removeEventListener('scroll', checkScroll);
      window.removeEventListener('resize', checkScroll);
    };
  }, [critiqueResult]);

  // Speech Recognition & Groq Whisper state
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef(null);
  const isListeningRef = useRef(false);
  const sessionBaseTextRef = useRef('');

  const [isWhisperRecording, setIsWhisperRecording] = useState(false);
  const [isWhisperTranscribing, setIsWhisperTranscribing] = useState(false);
  const [whisperSeconds, setWhisperSeconds] = useState(0);
  const [whisperError, setWhisperError] = useState('');
  const [fluencyRecordings, setFluencyRecordings] = useState([]);
  const [activeStream, setActiveStream] = useState(null);
  const [fluencyStats, setFluencyStats] = useState(null);

  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const whisperTimerRef = useRef(null);
  const whisperBaseTextRef = useRef('');
  const recordingStartTimeRef = useRef(0);
  const fluencyRecordingsRef = useRef([]);

  useEffect(() => {
    fluencyRecordingsRef.current = fluencyRecordings;
  }, [fluencyRecordings]);

  const clearFluencyRecordings = () => {
    fluencyRecordingsRef.current.forEach(rec => {
      if (rec?.audioUrl) {
        try { URL.revokeObjectURL(rec.audioUrl); } catch (e) {}
      }
    });
    fluencyRecordingsRef.current = [];
    setFluencyRecordings([]);
  };

  // Save current scenario to localStorage
  useEffect(() => {
    if (currentScenario) {
      localStorage.setItem('b1_fluency_current_scenario', JSON.stringify(currentScenario));
    }
  }, [currentScenario]);

  // Setup Web Speech Recognition for German dictation
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      const rec = new SpeechRecognition();
      rec.lang = 'de-DE';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setIsListening(true);
        isListeningRef.current = true;
      };

      rec.onresult = (event) => {
        const chunks = [];
        for (let i = 0; i < event.results.length; ++i) {
          const part = event.results[i][0]?.transcript?.trim();
          if (part) chunks.push(part);
        }
        const cleanedSession = chunks.join(' ').replace(/\s+/g, ' ').trim();
        const base = sessionBaseTextRef.current;
        setUserTranslation(base ? (base + ' ' + cleanedSession) : cleanedSession);
      };

      rec.onerror = (event) => {
        console.error('Speech recognition error in Fluency:', event.error);
        if (event.error === 'aborted') return;
      };

      rec.onend = () => {
        setIsListening(false);
        isListeningRef.current = false;
      };

      recognitionRef.current = rec;
    }

    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }
      if (whisperTimerRef.current) {
        clearInterval(whisperTimerRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop(); } catch (e) {}
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(t => t.stop());
      }
      fluencyRecordingsRef.current.forEach(rec => {
        if (rec?.audioUrl) {
          try { URL.revokeObjectURL(rec.audioUrl); } catch (e) {}
        }
      });
    };
  }, []);

  const formatDuration = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const toggleWhisperRecording = async () => {
    if (!groqApiKey) {
      if (onOpenGroqKeyModal) onOpenGroqKeyModal();
      return;
    }

    if (isWhisperTranscribing) return;

    if (isWhisperRecording) {
      if (whisperTimerRef.current) {
        clearInterval(whisperTimerRef.current);
        whisperTimerRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      return;
    }

    if (isListening && recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (e) {}
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      setWhisperError('Audio recording is not supported in this browser.');
      return;
    }

    setWhisperError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      setActiveStream(stream);

      const { mimeType } = getSupportedAudioMimeType();
      const recorder = createVoiceMediaRecorder(stream, mimeType);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      whisperBaseTextRef.current = userTranslation ? userTranslation.trim() : '';

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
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
            setUserTranslation(base ? `${base} ${transcript}` : transcript);
          }
          const durationSec = typeof duration === 'number' && duration > 0 ? duration : elapsedSec;
          const audioUrl = URL.createObjectURL(audioBlob);
          setFluencyRecordings(prev => [...prev, { durationSec, segments, words, audioAnalysis, audioUrl, audioBlob }]);
        } catch (err) {
          console.error('Groq Whisper transcription error in Fluency:', err);
          setWhisperError(`Whisper error: ${err.message}`);
        } finally {
          setIsWhisperTranscribing(false);
        }
      };

      recordingStartTimeRef.current = Date.now();
      recorder.start(250);
      setIsWhisperRecording(true);
      setWhisperSeconds(0);
      whisperTimerRef.current = setInterval(() => {
        setWhisperSeconds(prev => prev + 1);
      }, 1000);
    } catch (err) {
      console.error('Microphone access error in Fluency:', err);
      setWhisperError('Microphone access denied or unavailable.');
      setIsWhisperRecording(false);
    }
  };

  const toggleMic = () => {
    if (sttEngine === 'whisper') {
      toggleWhisperRecording();
      return;
    }

    if (!recognitionRef.current) {
      alert("Speech recognition is not supported in this browser. Try Google Chrome, Safari, or switch to Whisper.");
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
    } else {
      sessionBaseTextRef.current = userTranslation ? userTranslation.trim() : '';
      recognitionRef.current.start();
    }
  };

  // Speak English paragraph using browser TTS
  const speakEnglish = (text) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.rate = 0.95;
      window.speechSynthesis.speak(utterance);
    }
  };

  // Speak German using the passed speakGermanText or window.speechSynthesis
  const speakGerman = (text) => {
    if (speakGermanText) {
      speakGermanText(text);
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'de-DE';
      utterance.rate = 0.92;
      window.speechSynthesis.speak(utterance);
    }
  };

  const fluencyTimerTools = useSpeakingTimerTools({
    apiKey,
    selectedModel,
    availableModels,
    setFallbackNotice,
    groqApiKey,
    sttEngine,
    onOpenGroqKeyModal,
    speakGermanText: speakGerman,
    promptContext: currentScenario?.englishParagraph || '',
    isRecording: isWhisperRecording || isListening,
    mediaStream: activeStream,
    liveTranscript: userTranslation,
    resetKey: currentScenario?.scenarioTitle,
    onStartRecording: async () => {
      if (sttEngine === 'whisper') {
        if (!isWhisperRecording) await toggleWhisperRecording();
        return true;
      }
      if (!recognitionRef.current) return false;
      if (!isListening) {
        sessionBaseTextRef.current = userTranslation ? userTranslation.trim() : '';
        recognitionRef.current.start();
      }
      return true;
    },
    onStopRecording: () => {
      if (isWhisperRecording && mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop(); } catch {}
      }
      if (isListening && recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch {}
      }
    },
    onUseLatestTake: (latest) => {
      if (latest?.transcript) setUserTranslation(latest.transcript);
      if (latest?.recording) setFluencyRecordings([latest.recording]);
    }
  });

  // Generate a new 4-5 sentence conversational English paragraph
  const handleGenerateScenario = async (targetSituationOverride = null) => {
    const extraTopic = MORE_B1_TOPICS.find(t => t.id === activePreset);
    const situationToUse = targetSituationOverride !== null
      ? targetSituationOverride
      : (
          customSituation.trim()
          || PRESET_SITUATIONS.find(p => p.id === activePreset)?.description
          || (extraTopic ? `${extraTopic.label} (invent a fresh, specific B1 everyday situation)` : null)
          || 'everyday casual conversation in Germany'
        );

    setIsGenerating(true);
    setCritiqueResult(null);
    setFluencyStats(null);
    setUserTranslation('');
    clearFluencyRecordings();

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
    }
    if (isWhisperRecording && mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop(); } catch (e) {}
    }

    if (!apiKey) {
      // Pick a variation or use fallback
      setCurrentScenario(FALLBACK_SCENARIO);
      setIsGenerating(false);
      return;
    }

    const randomSeed = Math.floor(Math.random() * 1000000);

    const activeGrammarLabels = selectedGrammarFocus.length > 0
      ? FLUENCY_GRAMMAR_AREAS.filter(ga => selectedGrammarFocus.includes(ga.id)).map(ga => `${ga.label} (${ga.shortClue})`)
      : FLUENCY_GRAMMAR_AREAS.map(ga => `${ga.label} (${ga.shortClue})`);

    const lengthDesc = getLengthDescriptor(sentenceLength);
    const complexityDesc = getComplexityDescriptor(sentenceComplexity);

    const promptText = `Generate a 4-to-5 sentence conversational English paragraph suitable for B1 German practice.
Target Situation: "${situationToUse}".

CRITICAL REQUIREMENTS:
1. TONE & STYLE: It must sound like everyday natural spoken speech between people (e.g., explaining why I was late, talking about weekend plans, resolving a mix-up at work, an apartment issue, or making plans). Casual, spontaneous, and realistic!
2. SENTENCE COUNT: Exactly 4 or 5 sentences.
3. SENTENCE LENGTH (Level ${sentenceLength}/10 - ${lengthDesc.label}): Target average length of ${lengthDesc.count}. Ensure the English sentences reflect this target length.
4. SENTENCE COMPLEXITY (Level ${sentenceComplexity}/10 - ${complexityDesc.label}): ${complexityDesc.detail}. Structure the conversational dialogue to match this B1 fluency depth.
5. GRAMMAR EMBEDDING: ${selectedGrammarFocus.length > 0 
    ? `You MUST specifically embed these selected B1 grammar structures:
${activeGrammarLabels.map(l => `   - ${l}`).join('\n')}`
    : `You MUST naturally embed at least TWO of these key B1 German grammar structures:
   - Perfekt (conversational spoken past tense: haben/sein + Partizip II)
   - Nebensätze with connectors (weil, obwohl, dass, wenn, da)
   - Infinitiv mit zu (e.g., versuchen ... zu, hoffen ... zu, Lust haben ... zu, Zeit haben ... zu)
   - Konjunktiv II (polite request, suggestion, or hypothetical: könnte, hätte, wäre, würde gern)
   - Relative clauses (Relativsätze: der, die, das, in dem, mit dem, worüber - relative pronoun matching gender/case with verb at the end)
   - Subordinate clauses (advanced temporal, conditional, or consecutive clauses: nachdem, bevor, während, als, falls, sodass, damit, ob)`}
6. SPOKEN PAST TENSE DIRECTIVE (PERFEKT PREFERRED OVER PRÄTERITUM): The student will almost always be using Perfekt instead of Präteritum for past actions. When generating referenceGermanTranslation and nativeColloquialGerman, provide translations that prioritize natural spoken Perfekt (haben/sein + Partizip II). Only use Präteritum for auxiliary verbs (war, hatte), modal verbs (musste, konnte, wollte, durfte, sollte), or fixed spoken idioms (es gab). In all other cases, use conversational Perfekt so it sounds completely natural to speak.
7. DO NOT provide the German translation yet to the student.

Seed: ${randomSeed}`;

    const systemInstruction = `You are an expert German language examiner creating everyday conversational speech challenges for B1 German learners.
Note: The student will almost always use conversational Perfekt instead of narrative Präteritum. Ensure referenceGermanTranslation and nativeColloquialGerman reflect natural spoken German (using Perfekt for action verbs, reserving Präteritum only for war, hatte, modal verbs, or es gab).
Return a raw JSON object matching this schema exactly:
{
  "scenarioTitle": "Catchy short title (e.g. 'Late for the Meeting')",
  "scenarioContext": "Brief 1-sentence setting (e.g. 'You are messaging your colleague after missing your connecting train.')",
  "englishParagraph": "The complete 4-to-5 sentence conversational English paragraph.",
  "sentences": [
    "Sentence 1",
    "Sentence 2",
    "Sentence 3",
    "Sentence 4",
    "Sentence 5 (optional)"
  ],
  "targetGrammarPoints": [
    {
      "name": "Nebensätze (weil / obwohl / dass)",
      "description": "Subordinate clause connector requiring the conjugated verb placed at the very end"
    },
    {
      "name": "Perfekt",
      "description": "Spoken past tense using auxiliary (haben/sein) + Partizip II"
    }
  ],
  "keyVocabulary": [
    { "english": "flat tire", "germanHint": "der platte Reifen / einen Platten haben" },
    { "english": "to catch up", "germanHint": "sich austauschen / nachholen" }
  ],
  "referenceGermanTranslation": "Accurate, clean B1 standard German translation using conversational Perfekt",
  "nativeColloquialGerman": "A clear, natural solid-B1 to mid-B2 spoken German version of how to say this smoothly in everyday conversation (everyday verbs, conversational Perfekt, max 1 subordinate clause per sentence, avoiding C1 formal prose, heavy nominalizations, or C2-only idioms)"
}
Output raw JSON only. Do not wrap in markdown code fences.`;

    try {
      const { parsedJson, text: rawJson, usedModel, wasFallback } = await queryGemini({
        apiKey,
        preferredModel: selectedModel,
        availableModels,
        prompt: promptText,
        systemInstruction,
        jsonMode: true,
        onFallback: ({ failedModel, nextModel }) => {
          if (setFallbackNotice) {
            setFallbackNotice(`Modell ${failedModel} war überlastet. Versuche ${nextModel}...`);
          }
        }
      });

      if (wasFallback && setFallbackNotice) {
        setFallbackNotice(`⚡ Szenario über Backup-Modell (${usedModel}) generiert.`);
        setTimeout(() => setFallbackNotice(''), 6000);
      }

      const parsed = parsedJson || JSON.parse(rawJson);
      if (!parsed.englishParagraph) {
        throw new Error("Invalid scenario format returned.");
      }

      setCurrentScenario(parsed);
    } catch (err) {
      console.error("Fluency generation error:", err);
      if (setFallbackNotice) {
        setFallbackNotice(`⚠️ Fehler bei der Generierung: ${err.message}. Verwende Standard-Szenario.`);
      }
      setCurrentScenario(FALLBACK_SCENARIO);
    } finally {
      setIsGenerating(false);
    }
  };

  // Critique student's German translation
  const handleCheckTranslation = async (e) => {
    if (e) e.preventDefault();
    if (!userTranslation.trim() || isEvaluating) return;

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
    }

    const computedStats = computeSpeechStats({ text: userTranslation.trim(), recordings: fluencyRecordings });
    setFluencyStats(computedStats);
    recordSpeakingStat({
      exerciseType: 'fluency',
      label: currentScenario?.title || currentScenario?.category || 'Fluency Practice',
      stats: computedStats,
      audioBlob: fluencyRecordings[fluencyRecordings.length - 1]?.audioBlob || null
    });
    setIsEvaluating(true);

    if (!apiKey) {
      // Heuristic fallback critique
      const fallbackCritique = {
        overallScore: 85,
        rating: "good",
        summary: "Good conversational attempt! You conveyed the main points well. Compare your word order with the B1/B2-sounding version below.",
        wordOrderCritique: {
          rating: "minor_issues",
          explanation: "In subordinate clauses introduced by 'weil' or 'dass', verify that your conjugated verb is placed at the very end. In main clauses, maintain Verb in Position 2."
        },
        corrections: [
          {
            original: userTranslation.slice(0, 40) + '...',
            corrected: currentScenario.referenceGermanTranslation.slice(0, 45) + '...',
            category: "Word Order / Collocation",
            explanation: "Ensure the verb moves to the end after subordinate connectors."
          }
        ],
        nativeColloquialGerman: currentScenario.nativeColloquialGerman || currentScenario.referenceGermanTranslation,
        colloquialNuances: [
          {
            phrase: "weil's 'ne technische Störung gab",
            explanation: "In spoken German, 'weil es eine' is frequently contracted to 'weil's 'ne' for smooth conversational rhythm."
          },
          {
            phrase: "es ging gar nichts mehr",
            explanation: "A very popular spoken idiom meaning 'traffic came to a complete standstill' or 'nothing was moving anymore'."
          }
        ],
        grammarPointsChecklist: (currentScenario.targetGrammarPoints || []).map(g => ({
          point: g.name,
          achieved: true,
          feedback: `Practiced in this exercise: ${g.description}`
        }))
      };

      setCritiqueResult(fallbackCritique);
      setIsEvaluating(false);
      return;
    }

    const evalPrompt = `Here is my German response for this scenario:
"${userTranslation.trim()}"

Critique my word order (especially verb placement and connectors), correct any errors, and give me a natural, achievable B1/B2-sounding spoken German version for everyday conversation.

IMPORTANT CONVERSATIONAL DIRECTIVES:
1. CREATIVE FLEXIBILITY & ADDED INFORMATION:
   - I take flexibility in forming sentences in this Fluency practice, including rephrasing ideas naturally or adding extra context/information on my own (e.g. personal details, reasons, emotional flavor, extra sentences).
   - Please keep this in mind! Do NOT penalize me or treat my answer as wrong simply because it deviates from a literal 1:1 translation of the English prompt or includes extra details.
   - Evaluate whether my German is grammatically accurate, well-ordered, and natural to speak.
2. SPOKEN PERFEKT TENSE:
   - I will almost always be using Perfekt instead of Präteritum for past actions, so provide feedback and recommendations based on Perfekt, as long as it continues sounding natural to speak.`;

    const evalSystemInstruction = `You are an expert, encouraging German language coach and native speaker evaluating a B1 student's translation and conversational response for an everyday scenario.

English Scenario Prompt:
"${currentScenario.englishParagraph}"

Targeted B1 Grammar:
${JSON.stringify(currentScenario.targetGrammarPoints || [])}

The student has submitted this German response:
"${userTranslation.trim()}"

CRITICAL EVALUATION TASKS:
1. CREATIVE FLEXIBILITY & ADDED INFORMATION (HIGH PRIORITY):
   - The student has full conversational freedom in this fluency exercise. They often rephrase ideas flexibly or add extra information, personal context, thoughts, or story details on their own.
   - NEVER penalize, deduct points, or consider the response incorrect for adding extra information or deviating from a rigid word-for-word translation of the English prompt.
   - The English prompt serves as scenario inspiration, NOT a strict translation key. Evaluate the student's German on its own linguistic merits: grammatical accuracy, word order (verbs, connectors), case endings, and natural conversational flow.
   - If the student added extra information or creative expressions, positively acknowledge their conversational initiative in the summary.
   - In your 'nativeColloquialGerman' version, preserve and polish their added ideas and details into smooth, natural B1/B2-sounding German rather than throwing them away or reverting to the original English prompt.
2. SPOKEN PAST TENSE DIRECTIVE (PERFEKT PREFERRED OVER PRÄTERITUM):
   - The student will almost always use Perfekt (haben/sein + Partizip II) instead of Präteritum for past actions.
   - NEVER penalize, deduct points, or treat Perfekt as inferior when the student describes past actions using Perfekt (e.g., 'ich habe gearbeitet', 'wir sind gefahren', 'er hat gesagt'). Both are grammatically correct, and Perfekt is the primary natural spoken form in German!
   - In all your corrections, suggested improvements, and 'nativeColloquialGerman', ALWAYS favor and recommend Perfekt rather than converting sentences into bookish/narrative Präteritum, as long as it continues sounding natural to speak.
   - Only suggest Präteritum where native German speakers genuinely prefer it in casual speech (specifically: 'sein' -> war, 'haben' -> hatte, modal verbs -> musste/konnte/wollte/durfte/sollte, or 'es gab'). Full action verbs must remain in Perfekt.
3. CRITIQUE WORD ORDER:
   - Analyze verb placement in detail:
     * Main clauses: conjugated verb in Position 2 (V2).
     * Subordinate clauses (Nebensätze): conjugated verb placed at the very end (weil, obwohl, dass, wenn, als, nachdem, bevor, während, falls, sodass, damit, ob).
     * Relative clauses (Relativsätze): relative pronoun agreement (der/die/das/dem/den/dessen/mit dem/in der/worüber) and conjugated verb placed at the very end of the relative clause!
     * Infinitives with 'zu': 'zu' + infinitive placed at the end of the infinitive clause.
     * Konjunktiv II forms (hätte, wäre, könnte, würde gern).
     * Perfekt: auxiliary verb (haben/sein) placement + Partizip II at clause end.
     * Separable prefixes placed at the end of main clauses.
   - Analyze connectors (weil vs. denn, obwohl vs. trotzdem, dass vs. sodass, als vs. wenn) and relative pronouns (der, die, das, dem, den, dessen, mit dem, in der).
4. ERROR CORRECTION:
   - Check case inflections (Akkusativ, Dativ, Genitiv), prepositions, adjective endings, noun gender, and tense formation.
   - Only flag genuine linguistic errors in German grammar and vocabulary. Do NOT flag differences in content or added information as errors!
5. 100% NATURAL, CONVERSATIONAL SOLID B1 TO MID-B2 SPOKEN GERMAN:
   - Provide a natural, achievable solid-B1 to mid-B2 spoken German version of what the student said (incorporating their added details and personal phrasing). It must sound like someone talking out loud in a real conversation—NEVER like written prose, an email, or an essay. Use short direct sentences, spoken transitions ("Also", "Ehrlich gesagt", "Und dann", "Deshalb"), light everyday particles ("halt", "mal", "einfach", "eigentlich", "schon"), direct spoken verbs ("gesprochen" instead of "ausgetauscht", "gefallen" instead of "angesprochen"), common B1/B2 connectors (weil, dass, deshalb, obwohl, außerdem), max 1 subordinate clause per sentence, and conversational Perfekt—strictly avoiding C1 formal/written phrasing, heavy nominalizations, obscure slang, or C2-only idioms.
6. CRITICAL LANGUAGE REQUIREMENT:
   - All critique remarks, explanations, rules, and notes MUST BE WRITTEN IN ENGLISH so the student clearly grasps why their word order or grammar was incorrect.

Output ONLY a JSON object matching this schema:
{
  "overallScore": number (0 to 100),
  "rating": "excellent" | "good" | "needs_work",
  "summary": "2-3 encouraging sentences in English summarizing the attempt and overall conversational flow",
  "wordOrderCritique": {
    "rating": "perfect" | "minor_issues" | "needs_attention",
    "explanation": "Clear, detailed breakdown in English critiquing verb positions and connectors."
  },
  "corrections": [
    {
      "original": "part from student's German with mistake",
      "corrected": "corrected German phrasing",
      "category": "Word Order | Case | Preposition | Tense | Vocabulary",
      "explanation": "Explanation in English of the rule and why it was corrected"
    }
  ],
  "nativeColloquialGerman": "Natural solid-B1 to mid-B2 spoken German paragraph for everyday conversation (no C1 formal prose or heavy nominalizations)",
  "colloquialNuances": [
    {
      "phrase": "colloquial phrase or particle in German",
      "explanation": "English explanation of why native speakers say it this way in casual speech"
    }
  ],
  "grammarPointsChecklist": [
    {
      "point": "Name of grammar point (e.g. Perfekt, Nebensatz)",
      "achieved": boolean,
      "feedback": "Short feedback in English on how well the student applied it"
    }
  ]
}
Output raw JSON only.`;

    try {
      const { parsedJson, text: rawJson, usedModel, wasFallback } = await queryGemini({
        apiKey,
        preferredModel: selectedModel,
        availableModels,
        prompt: evalPrompt,
        systemInstruction: evalSystemInstruction,
        jsonMode: true,
        onFallback: ({ failedModel, nextModel }) => {
          if (setFallbackNotice) {
            setFallbackNotice(`Modell ${failedModel} war ausgelastet. Wechsle zu ${nextModel}...`);
          }
        }
      });

      if (wasFallback && setFallbackNotice) {
        setFallbackNotice(`⚡ Bewertung über Backup-Modell (${usedModel}) generiert.`);
        setTimeout(() => setFallbackNotice(''), 6000);
      }

      const critiqueData = parsedJson || JSON.parse(rawJson);
      setCritiqueResult(critiqueData);
    } catch (err) {
      console.error("Fluency evaluation error:", err);
      if (setFallbackNotice) {
        setFallbackNotice(`⚠️ Fehler bei der Bewertung: ${err.message}`);
      }
    } finally {
      setIsEvaluating(false);
    }
  };

  const renderAnswerCard = (isFixed = false) => (
    <div className={isFixed ? "fluency-floating-answer-fixed" : "fluency-floating-answer"}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{
            fontSize: '11px',
            fontWeight: '800',
            textTransform: 'uppercase',
            letterSpacing: '0.6px',
            background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.25), rgba(168, 85, 247, 0.25))',
            border: '1px solid rgba(168, 85, 247, 0.4)',
            color: '#d8b4fe',
            padding: '2px 8px',
            borderRadius: '6px',
            display: 'flex',
            alignItems: 'center',
            gap: '4px'
          }}>
            <span>✍️</span>
            <span>Dein Text</span>
          </span>
          <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            ({userTranslation.trim().split(/\s+/).filter(Boolean).length} Wörter)
          </span>
          <button
            type="button"
            onClick={() => speakGermanText(userTranslation)}
            style={{
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '6px',
              padding: '3px 9px',
              color: '#cbd5e1',
              fontSize: '11.5px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px'
            }}
            title="Deine deutsche Übersetzung vorlesen"
          >
            <span>🔊</span>
            <span>Anhören</span>
          </button>
          <button
            type="button"
            onClick={handleCopyAnswer}
            style={{
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '6px',
              padding: '3px 9px',
              color: copiedAnswer ? '#4ade80' : '#cbd5e1',
              fontSize: '11.5px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px'
            }}
            title="In die Zwischenablage kopieren"
          >
            <span>{copiedAnswer ? '✓' : '📋'}</span>
            <span>{copiedAnswer ? 'Kopiert' : 'Kopieren'}</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={() => setIsEditingAfterCritique(!isEditingAfterCritique)}
            style={{
              background: isEditingAfterCritique ? 'rgba(59, 130, 246, 0.25)' : 'rgba(255, 255, 255, 0.06)',
              border: isEditingAfterCritique ? '1px solid rgba(59, 130, 246, 0.5)' : '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '6px',
              padding: '3px 10px',
              color: isEditingAfterCritique ? '#93c5fd' : 'var(--text-secondary)',
              fontSize: '11.5px',
              fontWeight: '600',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px'
            }}
            title="Übersetzung bearbeiten & neu prüfen"
          >
            <span>✏️</span>
            <span>{isEditingAfterCritique ? 'Schließen' : 'Bearbeiten'}</span>
          </button>
        </div>
      </div>

      {/* Full preview with zero scrollbar, or inline editor */}
      {!isEditingAfterCritique ? (
        <div className="fluency-floating-answer-text">
          "{userTranslation}"
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
          <textarea
            value={userTranslation}
            onChange={(e) => setUserTranslation(e.target.value)}
            rows={4}
            style={{
              width: '100%',
              padding: '12px 14px',
              borderRadius: '10px',
              background: 'rgba(0, 0, 0, 0.5)',
              border: '1px solid rgba(99, 102, 241, 0.5)',
              color: '#fff',
              fontSize: '14.5px',
              lineHeight: 1.6,
              resize: 'vertical',
              outline: 'none',
              boxSizing: 'border-box'
            }}
            autoFocus
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setIsEditingAfterCritique(false)}
              style={{
                padding: '7px 16px',
                fontSize: '12.5px',
                background: 'transparent',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                color: 'var(--text-muted)',
                cursor: 'pointer'
              }}
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={() => {
                setIsEditingAfterCritique(false);
                handleCheckTranslation();
              }}
              disabled={!userTranslation.trim() || isEvaluating}
              className="feedback-btn good"
              style={{
                padding: '7px 20px',
                fontSize: '12.5px',
                fontWeight: '700',
                width: 'auto',
                borderRadius: '8px',
                background: 'var(--color-verb)'
              }}
            >
              {isEvaluating ? '🔄 Prüfe...' : 'Neu auswerten ➔'}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', width: '100%' }}>
      
      {/* Top Banner / Controls & Persistent Filters */}
      <div className="glass-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '16px', background: 'rgba(255, 255, 255, 0.02)' }}>
        
        {/* Title row & Generate action */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '20px' }}>⚡</span>
            <div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: '#fff' }}>
                Fluency Builder: Conversational German
              </h3>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-secondary)' }}>
                Practice spoken everyday German with custom grammar targets, sentence length, and complexity sliders.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleGenerateScenario()}
            disabled={isGenerating}
            className="feedback-btn good"
            style={{ padding: '8px 18px', fontSize: '13px', width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            {isGenerating ? '🔄 Generating...' : '🎲 Generate Scenario'}
          </button>
        </div>

        {/* 1. GRAMMAR FILTERS (Top) */}
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          padding: '12px 14px',
          borderRadius: '12px',
          background: 'rgba(0, 0, 0, 0.25)',
          border: '1px solid rgba(255, 255, 255, 0.06)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '13px' }}>🎯</span>
              <span style={{ fontSize: '12px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.6px', color: '#e2e8f0' }}>
                Grammar Filters ({selectedGrammarFocus.length > 0 ? `${selectedGrammarFocus.length} selected` : 'All 6 active'}):
              </span>
            </div>

            <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
              {selectedGrammarFocus.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedGrammarFocus([]);
                    localStorage.removeItem('b1_fluency_grammar_focus');
                  }}
                  style={{ background: 'none', border: 'none', color: '#93c5fd', fontSize: '11px', cursor: 'pointer', padding: '0 4px', textDecoration: 'underline' }}
                >
                  Reset to All (Any 2+)
                </button>
              ) : (
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                  Click to filter specific targets
                </span>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {FLUENCY_GRAMMAR_AREAS.map(ga => {
              const isExplicit = selectedGrammarFocus.includes(ga.id);
              const isAllActive = selectedGrammarFocus.length === 0;
              return (
                <button
                  key={ga.id}
                  type="button"
                  onClick={() => {
                    let next;
                    if (isExplicit) {
                      next = selectedGrammarFocus.filter(id => id !== ga.id);
                    } else {
                      next = [...selectedGrammarFocus, ga.id];
                    }
                    setSelectedGrammarFocus(next);
                    localStorage.setItem('b1_fluency_grammar_focus', JSON.stringify(next));
                  }}
                  style={{
                    padding: '7px 12px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: isExplicit ? '700' : '500',
                    background: isExplicit ? 'rgba(139, 92, 246, 0.35)' : (isAllActive ? 'rgba(139, 92, 246, 0.12)' : 'rgba(255, 255, 255, 0.04)'),
                    border: isExplicit ? '1px solid rgba(167, 139, 250, 0.8)' : (isAllActive ? '1px solid rgba(139, 92, 246, 0.35)' : '1px solid rgba(255, 255, 255, 0.08)'),
                    color: isExplicit ? '#f3e8ff' : (isAllActive ? '#c4b5fd' : 'var(--text-muted)'),
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    transition: 'all 0.15s ease'
                  }}
                  title={`${ga.label}: ${ga.shortClue} (${ga.rule})`}
                >
                  <span style={{ fontSize: '12px' }}>{isExplicit ? '✅' : (isAllActive ? '✨' : '⚪')}</span>
                  <span>{ga.label}</span>
                  <span style={{ fontSize: '10.5px', opacity: 0.7, fontStyle: 'italic' }}>({ga.shortClue})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. DUAL SLIDERS: SENTENCE LENGTH (1-10) & COMPLEXITY (1-10) */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: '14px',
          padding: '14px 16px',
          borderRadius: '12px',
          background: 'rgba(0, 0, 0, 0.25)',
          border: '1px solid rgba(255, 255, 255, 0.06)'
        }}>
          {/* Slider 1: Sentence Length */}
          {(() => {
            const desc = getLengthDescriptor(sentenceLength);
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label style={{ fontSize: '12px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.6px', color: '#e2e8f0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>📏</span>
                    <span>Sentence Length:</span>
                  </label>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: '700',
                    padding: '2px 8px',
                    borderRadius: '6px',
                    background: 'rgba(59, 130, 246, 0.2)',
                    color: desc.color,
                    border: '1px solid rgba(59, 130, 246, 0.3)'
                  }}>
                    Level {sentenceLength}/10 • {desc.label} ({desc.count})
                  </span>
                </div>

                <input
                  type="range"
                  min="1"
                  max="10"
                  step="1"
                  value={sentenceLength}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    setSentenceLength(val);
                    localStorage.setItem('b1_fluency_sentence_length', val.toString());
                  }}
                  style={{
                    width: '100%',
                    cursor: 'pointer',
                    accentColor: '#3b82f6',
                    height: '6px',
                    borderRadius: '3px',
                    background: 'rgba(255, 255, 255, 0.15)',
                    margin: '4px 0'
                  }}
                />

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-muted)' }}>
                  <span>1 (Short ~6w)</span>
                  <span style={{ opacity: 0.6 }}>5 (Medium ~14w)</span>
                  <span>10 (Long ~28w+)</span>
                </div>
              </div>
            );
          })()}

          {/* Slider 2: Sentence Complexity */}
          {(() => {
            const desc = getComplexityDescriptor(sentenceComplexity);
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label style={{ fontSize: '12px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.6px', color: '#e2e8f0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>🧠</span>
                    <span>Sentence Complexity:</span>
                  </label>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: '700',
                    padding: '2px 8px',
                    borderRadius: '6px',
                    background: 'rgba(168, 85, 247, 0.2)',
                    color: desc.color,
                    border: '1px solid rgba(168, 85, 247, 0.3)'
                  }}>
                    Level {sentenceComplexity}/10 • {desc.label}
                  </span>
                </div>

                <input
                  type="range"
                  min="1"
                  max="10"
                  step="1"
                  value={sentenceComplexity}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    setSentenceComplexity(val);
                    localStorage.setItem('b1_fluency_sentence_complexity', val.toString());
                  }}
                  style={{
                    width: '100%',
                    cursor: 'pointer',
                    accentColor: '#a855f7',
                    height: '6px',
                    borderRadius: '3px',
                    background: 'rgba(255, 255, 255, 0.15)',
                    margin: '4px 0'
                  }}
                />

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-muted)' }}>
                  <span>1 (Simple)</span>
                  <span style={{ opacity: 0.6 }}>5 (Solid B1)</span>
                  <span>10 (Native-like)</span>
                </div>
              </div>
            );
          })()}
        </div>

        {/* 3. SITUATION PRESETS & CUSTOM INPUT */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <span style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-muted)' }}>
            Choose or Customize Situation:
          </span>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {PRESET_SITUATIONS.map(preset => {
              const isSelected = activePreset === preset.id && !customSituation.trim();
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setActivePreset(preset.id);
                    setCustomSituation('');
                    handleGenerateScenario(preset.description);
                  }}
                  disabled={isGenerating}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '20px',
                    fontSize: '12px',
                    fontWeight: isSelected ? '700' : '500',
                    background: isSelected ? 'rgba(59, 130, 246, 0.25)' : 'rgba(255, 255, 255, 0.05)',
                    border: isSelected ? '1px solid var(--color-verb)' : '1px solid rgba(255, 255, 255, 0.1)',
                    color: isSelected ? '#fff' : 'var(--text-secondary)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    transition: 'all 0.2s ease'
                  }}
                  title={preset.description}
                >
                  <span>{preset.icon}</span>
                  <span>{preset.label}</span>
                </button>
              );
            })}
            {(() => {
              const activeMoreTopic = !customSituation.trim()
                ? MORE_B1_TOPICS.find(t => t.id === activePreset)
                : null;
              if (!activeMoreTopic) return null;
              return (
                <button
                  type="button"
                  onClick={() => handleGenerateScenario(`${activeMoreTopic.label} (invent a fresh, specific B1 everyday situation)`)}
                  disabled={isGenerating}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '20px',
                    fontSize: '12px',
                    fontWeight: '700',
                    background: 'rgba(59, 130, 246, 0.25)',
                    border: '1px solid var(--color-verb)',
                    color: '#fff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    transition: 'all 0.2s ease'
                  }}
                  title="Click to generate a fresh situation for this topic"
                >
                  <span>{activeMoreTopic.icon}</span>
                  <span>{activeMoreTopic.label}</span>
                </button>
              );
            })()}
            <button
              type="button"
              onClick={() => setShowMoreTopics(true)}
              disabled={isGenerating}
              style={{
                padding: '6px 12px',
                borderRadius: '20px',
                fontSize: '12px',
                fontWeight: '600',
                background: 'rgba(139, 92, 246, 0.14)',
                border: '1px solid rgba(139, 92, 246, 0.4)',
                color: '#ddd6fe',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.2s ease'
              }}
              title="Browse 50 B1 speaking topics"
            >
              <span>📚</span>
              <span>More Topics (50)</span>
            </button>
          </div>
        </div>

        {/* Custom situation input */}
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            value={customSituation}
            onChange={(e) => setCustomSituation(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleGenerateScenario();
              }
            }}
            placeholder="Or type a custom scenario (e.g. 'Asking neighbor to water my plants', 'Explaining a train delay')..."
            style={{
              flex: '1 1 280px',
              padding: '9px 14px',
              borderRadius: '10px',
              background: 'rgba(0, 0, 0, 0.35)',
              border: '1px solid var(--border-color)',
              color: '#fff',
              fontSize: '13px'
            }}
          />
          <button
            type="button"
            onClick={() => handleGenerateScenario()}
            disabled={isGenerating || !customSituation.trim()}
            style={{
              padding: '9px 16px',
              borderRadius: '10px',
              background: customSituation.trim() ? 'var(--color-verb)' : 'rgba(255, 255, 255, 0.05)',
              border: 'none',
              color: '#fff',
              fontSize: '13px',
              fontWeight: '600',
              cursor: customSituation.trim() ? 'pointer' : 'default',
              opacity: customSituation.trim() ? 1 : 0.6
            }}
          >
            Generate Custom ➔
          </button>
        </div>

      </div>

      {/* Main Challenge Card */}
      {currentScenario && (
        <div className="glass-card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px', background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.08)', overflow: 'visible' }}>
          
          {/* Scenario Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.8px', padding: '3px 8px', borderRadius: '6px', background: 'rgba(139, 92, 246, 0.2)', color: '#c4b5fd', border: '1px solid rgba(139, 92, 246, 0.4)' }}>
                  {currentScenario.sentences?.length || 5} Sentences • Length {sentenceLength}/10 • Complexity {sentenceComplexity}/10
                </span>
                <h4 style={{ margin: 0, fontSize: '17px', fontWeight: '800', color: '#fff' }}>
                  {currentScenario.scenarioTitle || "Conversational Scenario"}
                </h4>
              </div>
              {currentScenario.scenarioContext && (
                <div style={{ fontSize: '13px', color: 'var(--text-secondary)', fontStyle: 'italic', marginTop: '2px' }}>
                  📌 {currentScenario.scenarioContext}
                </div>
              )}
            </div>

            {/* Audio & Vocab buttons */}
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => speakEnglish(currentScenario.englishParagraph)}
                className="sound-btn"
                title="Listen to English paragraph"
                style={{ fontSize: '12px', padding: '6px 12px', background: 'rgba(255,255,255,0.06)', borderRadius: '8px', color: '#fff', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <span>🔊</span>
                <span>Listen (EN)</span>
              </button>
              {currentScenario.keyVocabulary && currentScenario.keyVocabulary.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowVocabHints(!showVocabHints)}
                  className="sound-btn"
                  title="Toggle Vocabulary Hints"
                  style={{ fontSize: '12px', padding: '6px 12px', background: showVocabHints ? 'rgba(59,130,246,0.2)' : 'rgba(255,255,255,0.06)', borderRadius: '8px', color: showVocabHints ? '#93c5fd' : 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <span>💡</span>
                  <span>{showVocabHints ? 'Hide Vocab Hints' : 'Vocab Hints'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Target Grammar Focus Badges */}
          {currentScenario.targetGrammarPoints && currentScenario.targetGrammarPoints.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-muted)' }}>
                Target Grammar to Include in German:
              </span>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {currentScenario.targetGrammarPoints.map((gp, idx) => (
                  <span
                    key={idx}
                    style={{
                      fontSize: '12px',
                      padding: '4px 10px',
                      borderRadius: '8px',
                      background: 'rgba(59, 130, 246, 0.12)',
                      border: '1px solid rgba(59, 130, 246, 0.3)',
                      color: '#93c5fd',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                    title={gp.description}
                  >
                    <span>🎯</span>
                    <strong>{gp.name}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Vocabulary Hints Collapsible */}
          {showVocabHints && currentScenario.keyVocabulary && (
            <div style={{
              background: 'rgba(0, 0, 0, 0.25)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: '10px',
              padding: '12px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px'
            }}>
              <span style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                Key Vocabulary Hints:
              </span>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {currentScenario.keyVocabulary.map((v, i) => (
                  <span key={i} style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                    • <span style={{ color: '#fff' }}>{v.english}:</span> <strong style={{ color: '#4ade80' }}>{v.germanHint}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* The English Paragraph Box */}
          <div style={{
            background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.6), rgba(15, 23, 42, 0.8))',
            borderRadius: '12px',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            padding: '20px 24px',
            boxShadow: '0 4px 20px rgba(0, 0, 0, 0.25)'
          }}>
            <p style={{
              margin: 0,
              fontSize: '16px',
              lineHeight: 1.7,
              color: '#f8fafc',
              fontWeight: '400',
              fontStyle: 'normal'
            }}>
              "{currentScenario.englishParagraph}"
            </p>
          </div>

          {/* Student German Translation Form (Shown when no feedback active) */}
          {!critiqueResult ? (
            <form onSubmit={handleCheckTranslation} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <label style={{ fontSize: '13px', fontWeight: '700', color: '#fff', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>🇩🇪 Your German Translation:</span>
                  <span style={{ fontSize: '11px', fontWeight: '500', color: '#a5b4fc' }}>
                    (Feel free to rephrase naturally or add extra details!)
                  </span>
                </label>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {/* Microphone Dictation Button */}
                  <button
                    type="button"
                    onClick={toggleMic}
                    disabled={isWhisperTranscribing}
                    style={{
                      padding: '6px 14px',
                      borderRadius: '20px',
                      border: (isListening || isWhisperRecording) ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.15)',
                      background: (isListening || isWhisperRecording) ? 'rgba(239, 68, 68, 0.2)' : 'rgba(255, 255, 255, 0.06)',
                      color: (isListening || isWhisperRecording) ? '#fca5a5' : '#fff',
                      fontSize: '12px',
                      fontWeight: '700',
                      cursor: isWhisperTranscribing ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      transition: 'all 0.2s ease'
                    }}
                    title={isWhisperTranscribing ? "Transcribing..." : ((isListening || isWhisperRecording) ? "Click to stop dictation" : (sttEngine === 'whisper' ? "Record German with Groq Whisper" : "Click to speak in German"))}
                  >
                    <span style={{ fontSize: '14px', animation: (isListening || isWhisperRecording) ? 'pulse 1s infinite' : 'none' }}>
                      {isWhisperTranscribing ? '⏳' : ((isListening || isWhisperRecording) ? '🛑' : '🎙️')}
                    </span>
                    <span>
                      {isWhisperTranscribing
                        ? 'Transcribing...'
                        : isWhisperRecording
                          ? `Stop Whisper (${formatDuration(whisperSeconds)})`
                          : isListening
                            ? 'Listening (Speaking)...'
                            : (sttEngine === 'whisper' && groqApiKey ? 'Dictate (Whisper)' : 'Dictate German')}
                    </span>
                  </button>

                  <TimerToolButtons
                    tools={fluencyTimerTools}
                    onStartRepairLoop={onStartRepairLoop}
                    repairSourceText={userTranslation}
                    repairLabel="Fluency"
                  />

                  {userTranslation && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserTranslation('');
                        setFluencyStats(null);
                        clearFluencyRecordings();
                      }}
                      style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '12px', cursor: 'pointer', padding: '4px 8px' }}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {(isWhisperRecording || isWhisperTranscribing || whisperError) && (
                <div style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontWeight: '600',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  background: isWhisperRecording ? 'rgba(239, 68, 68, 0.14)' : (isWhisperTranscribing ? 'rgba(59, 130, 246, 0.14)' : 'rgba(239, 68, 68, 0.14)'),
                  border: isWhisperRecording ? '1px solid rgba(239, 68, 68, 0.4)' : (isWhisperTranscribing ? '1px solid rgba(59, 130, 246, 0.4)' : '1px solid rgba(239, 68, 68, 0.4)'),
                  color: isWhisperRecording ? '#fca5a5' : (isWhisperTranscribing ? '#93c5fd' : '#fca5a5')
                }}>
                  <span>
                    {isWhisperRecording && `🔴 Whisper recording (${formatDuration(whisperSeconds)}) — Click Stop Whisper when finished`}
                    {isWhisperTranscribing && '✨ Whisper is transcribing your German...'}
                    {!isWhisperRecording && !isWhisperTranscribing && whisperError}
                  </span>
                  {whisperError && !isWhisperRecording && !isWhisperTranscribing && (
                    <button type="button" onClick={() => setWhisperError('')} style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer', fontSize: '12px' }}>✕</button>
                  )}
                </div>
              )}

              <CompressionDrillPanel
                tools={fluencyTimerTools}
                speakGermanText={speakGerman}
                onStartRepairLoop={onStartRepairLoop}
              />

              {/* Translation Textarea */}
              <textarea
                value={userTranslation}
                onChange={(e) => setUserTranslation(e.target.value)}
                placeholder="Hier auf Deutsch übersetzen — formuliere frei und füge gern eigene Details oder Notizen hinzu..."
                rows={4}
                style={{
                  width: '100%',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  background: 'rgba(0, 0, 0, 0.35)',
                  border: (isListening || isWhisperRecording) ? '1px solid #ef4444' : '1px solid var(--border-color)',
                  color: '#fff',
                  fontSize: '15px',
                  lineHeight: 1.6,
                  resize: 'vertical',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />

              {/* Submit & Navigation Triggers */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginTop: '6px' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {userTranslation.trim().split(/\s+/).filter(Boolean).length} words
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="submit"
                    disabled={!userTranslation.trim() || isEvaluating}
                    className="feedback-btn good"
                    style={{
                      padding: '10px 24px',
                      fontSize: '14px',
                      fontWeight: '700',
                      width: 'auto',
                      borderRadius: '10px',
                      background: 'var(--color-verb)',
                      border: '1px solid rgba(59, 130, 246, 0.4)'
                    }}
                  >
                    {isEvaluating ? '🔄 Evaluating Word Order & Grammar...' : 'Critique Translation & B1/B2 Version ➔'}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div ref={answerAnchorRef} style={{ width: '100%' }}>
              {renderAnswerCard(false)}
            </div>
          )}

          {/* When user scrolls down through the feedback, float the answer static at top of viewport via Portal */}
          {critiqueResult && isFloating && typeof document !== 'undefined' && createPortal(
            renderAnswerCard(true),
            document.body
          )}

          {/* Feedback & Native Colloquial Output */}
          {critiqueResult && (
            <div
              ref={feedbackContainerRef}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '18px',
              padding: '24px',
              borderRadius: '14px',
              background: 'rgba(0, 0, 0, 0.3)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              animation: 'fadeIn 0.3s ease'
            }}>
              {/* Speech & Fluency Stats Card */}
              {fluencyStats && (
                <div style={{
                  background: 'rgba(16, 185, 129, 0.06)',
                  border: '1px solid rgba(16, 185, 129, 0.25)',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#6ee7b7', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span>📊</span>
                      <span>Speech &amp; Fluency Stats</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      {fluencyStats.hasAudio && (
                        <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: '600' }}>
                          🎙️ {formatRecordingDuration(fluencyStats.totalDurationSec)} recorded
                        </span>
                      )}
                      {onStartRepairLoop && userTranslation.trim() && (
                        <button
                          type="button"
                          onClick={() => onStartRepairLoop(userTranslation.trim(), 'Fluency')}
                          style={{
                            padding: '4px 10px',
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
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: '8px' }}>
                    {fluencyStats.hasAudio && (
                      <>
                        <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '8px 10px' }}>
                          <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Fluency (Pace)</div>
                          <div style={{ fontSize: '18px', fontWeight: '800', color: '#fff', marginTop: '2px' }}>{fluencyStats.wpm} WPM</div>
                          <div style={{ fontSize: '10.5px', color: '#6ee7b7', marginTop: '2px' }}>
                            {fluencyStats.secPerWord}s/word · {fluencyStats.paceLabel}
                          </div>
                        </div>

                        <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '8px 10px' }}>
                          <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Net Speaking Pace</div>
                          <div style={{ fontSize: '18px', fontWeight: '800', color: '#93c5fd', marginTop: '2px' }}>{fluencyStats.netWpm} WPM</div>
                          <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>Excl. pauses</div>
                        </div>

                        {fluencyStats.clarityPct !== null && (
                          <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '8px 10px' }}>
                            <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Whisper Clarity</div>
                            <div style={{
                              fontSize: '18px',
                              fontWeight: '800',
                              color: fluencyStats.clarityPct >= 75 ? '#4ade80' : (fluencyStats.clarityPct >= 58 ? '#facc15' : '#f87171'),
                              marginTop: '2px'
                            }}>
                              {fluencyStats.clarityPct}%
                            </div>
                            <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                              {fluencyStats.clarityLabel}
                            </div>
                          </div>
                        )}

                        <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '8px 10px' }}>
                          <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Speaking vs. Pauses</div>
                          <div style={{ fontSize: '18px', fontWeight: '800', color: '#fff', marginTop: '2px' }}>{fluencyStats.speakingRatioPct}%</div>
                          <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            {fluencyStats.pauseSec}s pauses · max {fluencyStats.longestPauseSec}s
                          </div>
                        </div>
                      </>
                    )}

                    <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '8px 10px' }}>
                      <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Words &amp; Sentences</div>
                      <div style={{ fontSize: '18px', fontWeight: '800', color: '#fff', marginTop: '2px' }}>{fluencyStats.wordCount} words</div>
                      <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                        {fluencyStats.sentenceCount} sent. · avg {fluencyStats.avgWordsPerSentence} w/s
                      </div>
                    </div>

                    <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '8px 10px' }}>
                      <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Vocabulary Variety</div>
                      <div style={{ fontSize: '18px', fontWeight: '800', color: '#c4b5fd', marginTop: '2px' }}>{fluencyStats.vocabRichnessPct}%</div>
                      <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                        {fluencyStats.uniqueWordCount} unique words
                      </div>
                    </div>

                    <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '8px 10px' }}>
                      <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Filler Words</div>
                      <div style={{ fontSize: '18px', fontWeight: '800', color: fluencyStats.fillerCount === 0 ? '#4ade80' : '#facc15', marginTop: '2px' }}>
                        {fluencyStats.fillerCount}
                      </div>
                      <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                        {fluencyStats.fillerCount === 0 ? 'Clean delivery' : 'äh / also / halt'}
                      </div>
                    </div>
                  </div>

                  {fluencyStats.lowestClaritySegment && (
                    <div style={{
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: 'rgba(245, 158, 11, 0.1)',
                      border: '1px solid rgba(245, 158, 11, 0.3)',
                      fontSize: '12px',
                      color: '#fde68a'
                    }}>
                      🎯 <strong>Hardest to catch ({fluencyStats.lowestClaritySegment.clarityPct}% clarity):</strong> &ldquo;{fluencyStats.lowestClaritySegment.text}&rdquo;
                    </div>
                  )}

                  {fluencyRecordings.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '8px' }}>
                      <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                        🎧 Listen to Your Recording{fluencyRecordings.length > 1 ? 's' : ''}
                      </div>
                      {fluencyRecordings.map((rec, rIdx) => (
                        <div key={rIdx} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          {fluencyRecordings.length > 1 && (
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
                              Clip {rIdx + 1} ({rec.durationSec}s)
                            </span>
                          )}
                          <audio controls src={rec.audioUrl} style={{ height: '32px', flexGrow: 1, minWidth: '200px' }} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              
              {/* Header Status & Score */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '24px' }}>
                    {critiqueResult.overallScore >= 80 ? '🎉' : '✍️'}
                  </span>
                  <div>
                    <div style={{ fontSize: '16px', fontWeight: '800', color: critiqueResult.overallScore >= 80 ? '#4ade80' : '#facc15' }}>
                      {critiqueResult.overallScore >= 90 ? 'Excellent Conversational Flow!' : (critiqueResult.overallScore >= 75 ? 'Great Attempt!' : 'Needs Work on Word Order')}
                    </div>
                    <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                      {critiqueResult.summary}
                    </div>
                  </div>
                </div>

                <div style={{
                  padding: '6px 14px',
                  borderRadius: '10px',
                  background: critiqueResult.overallScore >= 80 ? 'rgba(34, 197, 94, 0.2)' : 'rgba(234, 179, 8, 0.2)',
                  color: critiqueResult.overallScore >= 80 ? '#4ade80' : '#facc15',
                  fontWeight: '800',
                  fontSize: '15px'
                }}>
                  {critiqueResult.overallScore}/100
                </div>
              </div>

              {/* 1. Word Order & Connectors Critique Box */}
              {critiqueResult.wordOrderCritique && (
                <div style={{
                  background: 'rgba(59, 130, 246, 0.08)',
                  border: '1px solid rgba(59, 130, 246, 0.3)',
                  borderRadius: '12px',
                  padding: '16px 18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}>
                  <div style={{ fontSize: '12px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.7px', color: '#93c5fd', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>📐</span>
                    <span>Word Order &amp; Verb Placement Critique:</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '13.5px', color: '#f1f5f9', lineHeight: 1.6 }}>
                    {critiqueResult.wordOrderCritique.explanation}
                  </p>
                </div>
              )}

              {/* 2. Targeted Grammar Points Checklist */}
              {critiqueResult.grammarPointsChecklist && critiqueResult.grammarPointsChecklist.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <span style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)' }}>
                    B1 Grammar Check:
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {critiqueResult.grammarPointsChecklist.map((item, idx) => (
                      <div key={idx} style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        fontSize: '13px',
                        background: 'rgba(255, 255, 255, 0.02)',
                        padding: '8px 12px',
                        borderRadius: '8px'
                      }}>
                        <span>{item.achieved ? '✅' : '⚠️'}</span>
                        <strong style={{ color: item.achieved ? '#86efac' : '#fca5a5' }}>{item.point}:</strong>
                        <span style={{ color: 'var(--text-secondary)' }}>{item.feedback}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Detailed Corrections Breakdown */}
              {critiqueResult.corrections && critiqueResult.corrections.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <span style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)' }}>
                    Corrections &amp; Grammar Breakdown:
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {critiqueResult.corrections.map((corr, idx) => (
                      <div
                        key={idx}
                        style={{
                          background: 'rgba(0, 0, 0, 0.35)',
                          borderRadius: '10px',
                          padding: '12px 16px',
                          border: '1px solid rgba(255, 255, 255, 0.06)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px'
                        }}
                      >
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                          <span style={{ color: '#f87171', textDecoration: 'line-through' }}>{corr.original}</span>
                          <span style={{ color: 'var(--text-muted)' }}>➔</span>
                          <strong style={{ color: '#4ade80' }}>{corr.corrected}</strong>
                          {corr.category && (
                            <span style={{ fontSize: '10.5px', padding: '2px 6px', borderRadius: '4px', background: 'rgba(255,255,255,0.06)', color: 'var(--text-secondary)' }}>
                              {corr.category}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                          {corr.explanation}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. 100% Natural, Colloquial German Native Version */}
              {critiqueResult.nativeColloquialGerman && (
                <div style={{
                  background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08), rgba(6, 78, 59, 0.25))',
                  border: '1px solid rgba(52, 211, 153, 0.4)',
                  borderRadius: '14px',
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  boxShadow: '0 4px 20px rgba(0, 0, 0, 0.25)'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '20px' }}>🇩🇪</span>
                      <strong style={{ fontSize: '14px', color: '#6ee7b7', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                        B1/B2-Sounding Spoken Version (Casual Conversation)
                      </strong>
                    </div>

                    <button
                      type="button"
                      onClick={() => speakGerman(critiqueResult.nativeColloquialGerman)}
                      className="sound-btn"
                      title="Listen to B1/B2 spoken German"
                      style={{ fontSize: '13px', padding: '6px 14px', background: 'rgba(52, 211, 153, 0.2)', border: '1px solid rgba(52, 211, 153, 0.4)', borderRadius: '10px', color: '#fff', display: 'flex', alignItems: 'center', gap: '6px' }}
                    >
                      <span>🔊</span>
                      <span>Anhören (Audio)</span>
                    </button>
                  </div>

                  <p style={{
                    margin: 0,
                    fontSize: '15.5px',
                    lineHeight: 1.7,
                    color: '#ecfdf5',
                    fontWeight: '500'
                  }}>
                    "{critiqueResult.nativeColloquialGerman}"
                  </p>

                  {/* Colloquial Nuances breakdown */}
                  {critiqueResult.colloquialNuances && critiqueResult.colloquialNuances.length > 0 && (
                    <div style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                      marginTop: '4px',
                      paddingTop: '10px',
                      borderTop: '1px solid rgba(52, 211, 153, 0.2)'
                    }}>
                      <span style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', color: '#6ee7b7' }}>
                        💡 Useful B1/B2 Phrasing &amp; Particles:
                      </span>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {critiqueResult.colloquialNuances.map((cn, idx) => (
                          <div key={idx} style={{ fontSize: '12.5px', color: '#d1fae5', lineHeight: 1.5 }}>
                            • <strong style={{ color: '#a7f3d0' }}>"{cn.phrase}":</strong> {cn.explanation}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Bottom buttons: Next Scenario or Revise */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap', marginTop: '6px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setCritiqueResult(null);
                  }}
                  className="nav-button"
                  style={{ padding: '10px 18px', fontSize: '13px' }}
                >
                  ✍️ Revise &amp; Retry
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerateScenario()}
                  className="feedback-btn good"
                  style={{ padding: '10px 22px', fontSize: '13px', width: 'auto' }}
                >
                  Next Scenario ➔
                </button>
              </div>

            </div>
          )}

        </div>
      )}

      {showMoreTopics && typeof document !== 'undefined' && createPortal(
        <div
          onClick={() => setShowMoreTopics(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: 'rgba(0, 0, 0, 0.7)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '92vw',
              maxWidth: '780px',
              maxHeight: '82vh',
              background: '#0f172a',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              borderRadius: '16px',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: '#fff' }}>
                  📚 50 B1 Speaking Topics
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
                  Pick any topic — Gemini creates a fresh situation each time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMoreTopics(false)}
                aria-label="Close topics modal"
                style={{
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  color: '#fff',
                  borderRadius: '8px',
                  width: '32px',
                  height: '32px',
                  cursor: 'pointer',
                  fontSize: '14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                value={topicSearch}
                onChange={(e) => setTopicSearch(e.target.value)}
                placeholder="Filter 50 topics..."
                autoFocus
                style={{
                  flex: '1 1 220px',
                  padding: '8px 12px',
                  borderRadius: '10px',
                  background: 'rgba(0, 0, 0, 0.35)',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  color: '#fff',
                  fontSize: '13px'
                }}
              />
              <button
                type="button"
                onClick={() => {
                  const randomTopic = MORE_B1_TOPICS[Math.floor(Math.random() * MORE_B1_TOPICS.length)];
                  setActivePreset(randomTopic.id);
                  setCustomSituation('');
                  setShowMoreTopics(false);
                  setTopicSearch('');
                  handleGenerateScenario(`${randomTopic.label} (invent a fresh, specific B1 everyday situation)`);
                }}
                style={{
                  padding: '8px 14px',
                  borderRadius: '10px',
                  background: 'rgba(139, 92, 246, 0.22)',
                  border: '1px solid rgba(139, 92, 246, 0.45)',
                  color: '#ede9fe',
                  fontSize: '12px',
                  fontWeight: '600',
                  cursor: 'pointer'
                }}
              >
                🎲 Random Topic
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(215px, 1fr))',
                gap: '8px',
                overflowY: 'auto',
                paddingRight: '4px'
              }}
            >
              {MORE_B1_TOPICS.filter(topic =>
                topic.label.toLowerCase().includes(topicSearch.trim().toLowerCase())
              ).map(topic => {
                const isSelected = activePreset === topic.id && !customSituation.trim();
                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => {
                      setActivePreset(topic.id);
                      setCustomSituation('');
                      setShowMoreTopics(false);
                      setTopicSearch('');
                      handleGenerateScenario(`${topic.label} (invent a fresh, specific B1 everyday situation)`);
                    }}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: isSelected ? 'rgba(59, 130, 246, 0.25)' : 'rgba(255, 255, 255, 0.04)',
                      border: isSelected ? '1px solid var(--color-verb)' : '1px solid rgba(255, 255, 255, 0.09)',
                      color: isSelected ? '#fff' : 'var(--text-secondary)',
                      fontSize: '12px',
                      fontWeight: isSelected ? '700' : '500',
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span style={{ fontSize: '15px', flexShrink: 0 }}>{topic.icon}</span>
                    <span style={{ lineHeight: 1.3 }}>{topic.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>,
        document.body
      )}

    </div>
  );
}
