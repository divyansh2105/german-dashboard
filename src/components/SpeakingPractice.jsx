import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { queryGemini, fetchAvailableModels, DEFAULT_GEMINI_MODELS } from '../utils/geminiApi';
import {
  GROQ_API_KEY_STORAGE,
  STT_ENGINE_STORAGE,
  getSupportedAudioMimeType,
  createVoiceMediaRecorder,
  transcribeWithGroqWhisper,
  computeSpeechStats,
  formatRecordingDuration
} from '../utils/groqWhisper';
import FluencyPractice from './FluencyPractice';
import InterviewInformalTalk from './InterviewInformalTalk';
import RepairLoop20sModal from './RepairLoop20sModal';

const FILLER_WORDS_BANK = [
  { word: 'vor allem', en: 'above all / especially', tier: 'strong' },
  { word: 'kurz gesagt', en: 'in short', tier: 'strong' },
  { word: 'im Grunde genommen', en: 'basically', tier: 'strong' },
  { word: 'beziehungsweise', en: 'or rather / respectively', tier: 'strong' },
  { word: 'nämlich', en: 'because / namely', tier: 'strong' },
  { word: 'zwar ... aber', en: 'admittedly ... but', tier: 'strong' },
  { word: 'soweit ich weiß', en: 'as far as I know', tier: 'strong' },
  { word: 'mal angenommen', en: "let's assume", tier: 'strong' },
  { word: 'auf jeden Fall', en: 'definitely', tier: 'strong' },
  { word: 'meiner Meinung nach', en: 'in my opinion', tier: 'strong' },
  { word: 'genau', en: 'exactly', tier: 'strong' },
  { word: 'also', en: 'so / well', tier: 'bridge' },
  { word: 'ich würde sagen', en: 'I would say', tier: 'bridge' },
  { word: 'ehrlich gesagt', en: 'to be honest', tier: 'bridge' },
  { word: 'sagen wir mal', en: "let's say", tier: 'bridge' },
  { word: 'grob gesagt', en: 'roughly speaking', tier: 'bridge' },
  { word: 'ungefähr', en: 'approximately / about', tier: 'bridge' },
  { word: 'mehr oder weniger', en: 'more or less', tier: 'caution' },
  { word: 'irgendwie', en: 'somehow / kind of (use sparingly)', tier: 'caution' },
  { word: 'irgendwelche', en: 'some / any (use sparingly)', tier: 'caution' },
  { word: 'sozusagen', en: 'so to speak (use sparingly)', tier: 'caution' },
  { word: 'quasi', en: 'practically / kind of (use sparingly)', tier: 'caution' }
];

function pickRandomFillers(count = 10) {
  const pool = [...FILLER_WORDS_BANK];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

const FILLER_TIER_STYLES = {
  strong: { border: 'rgba(16, 185, 129, 0.45)', color: '#a7f3d0', bg: 'rgba(16, 185, 129, 0.1)' },
  bridge: { border: 'rgba(245, 158, 11, 0.45)', color: '#fde68a', bg: 'rgba(245, 158, 11, 0.1)' },
  caution: { border: 'rgba(251, 113, 133, 0.4)', color: '#fecdd3', bg: 'rgba(251, 113, 133, 0.08)' }
};
import {
  useSpeakingTimerTools,
  TimerToolButtons,
  CompressionDrillPanel
} from './SpeakingTimerTools';
import { recordSpeakingStat } from '../utils/speakingStatsHistory';

const TOPIC_HELPERS = [
  {
    title: '🏝️ Letzter Urlaub',
    prompt: 'Erzähle von deinem letzten Urlaub. Wohin bist du gereist? Was hast du dort gemacht? Wie war das Wetter?'
  },
  {
    title: '⚽ Mein Wochenende',
    prompt: 'Was hast du am Wochenende gemacht? Mit wem hast du deine Zeit verbracht? Hast du dich gut erholt?'
  },
  {
    title: '🇩🇪 Deutsch lernen',
    prompt: 'Warum lernst du Deutsch? Seit wann lernst du die Sprache? Was gefällt dir am besten und was ist schwierig?'
  }
];

// Helper for inline markdown rendering (bold, italics, quotes) in tips
export const renderInlineMarkdown = (text) => {
  if (!text || typeof text !== 'string') return text;
  const parts = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|"[^"]+")/g;
  let lastIndex = 0;
  let match;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={key++} style={{ color: '#fff', fontWeight: 600 }}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={key++} style={{ fontStyle: 'italic', color: '#fef08a' }}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('"') && token.endsWith('"')) {
      parts.push(<span key={key++} style={{ color: '#93c5fd', fontWeight: 500 }}>{token}</span>);
    } else {
      parts.push(token);
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts.length > 0 ? parts : text;
};

// Helper to extract feedback tips in Conversation mode with full support for nested parentheses & brackets
export const parseConversationMessage = (text) => {
  if (!text || typeof text !== 'string') return { tip: null, cleanText: '' };
  const trimmed = text.trim();

  // 1. Tagged format: [TIP]...[/TIP] or <tip>...</tip>
  const tagMatch = trimmed.match(/^\[TIP\]([\s\S]*?)\[\/TIP\]/i) || trimmed.match(/^<tip>([\s\S]*?)<\/tip>/i);
  if (tagMatch) {
    return {
      tip: tagMatch[1].trim(),
      cleanText: trimmed.slice(tagMatch[0].length).trim()
    };
  }

  // Helper for balanced brackets/parentheses depth scanning
  const extractBalanced = (str, openChar, closeChar, prefixRegex) => {
    const match = str.match(prefixRegex);
    if (!match) return null;
    const startIdx = match.index;
    let depth = 0;
    let endIdx = -1;
    for (let i = startIdx; i < str.length; i++) {
      if (str[i] === openChar) depth++;
      else if (str[i] === closeChar) {
        depth--;
        if (depth === 0) {
          endIdx = i;
          break;
        }
      }
    }
    if (endIdx !== -1) {
      const rawBlock = str.slice(startIdx + 1, endIdx);
      const clean = (str.slice(0, startIdx) + ' ' + str.slice(endIdx + 1)).trim();
      const tip = rawBlock.replace(/^(?:Tip|Word\s*Order(?:\s*Tip)?|Grammar\s*Tip|Grammar\s*&\s*Word\s*Order\s*Tip|Grammatik-Tipp)\s*[:\-–—]\s*/i, '').trim();
      return { tip: tip || rawBlock, cleanText: clean };
    }
    return null;
  };

  // 2. Bracket format: [Tip: ...] with balanced square brackets
  const bracketResult = extractBalanced(trimmed, '[', ']', /^\s*\[(?:Tip|Word\s*Order(?:\s*Tip)?|Grammar\s*Tip|Grammar\s*&\s*Word\s*Order\s*Tip|Grammatik-Tipp)\b/i);
  if (bracketResult) return bracketResult;

  // 3. Parenthesis format: (Tip: ...) with balanced parentheses (handles nested parens like (to place))
  const parenResult = extractBalanced(trimmed, '(', ')', /^\s*\((?:Tip|Word\s*Order(?:\s*Tip)?|Grammar\s*Tip|Grammar\s*&\s*Word\s*Order\s*Tip|Grammatik-Tipp)\b/i);
  if (parenResult) return parenResult;

  // 4. Any parenthetical tip anywhere with balanced parentheses
  const generalParen = extractBalanced(trimmed, '(', ')', /\((?:Tip|Word\s*Order(?:\s*Tip)?|Grammar\s*Tip|Grammar\s*&\s*Word\s*Order\s*Tip|Grammatik-Tipp)\s*[:\-–—]/i);
  if (generalParen) return generalParen;

  // 5. Line prefix: "Tip: ..." followed by newline
  const lineMatch = trimmed.match(/^(?:Tip|Word\s*Order(?:\s*Tip)?|Grammar\s*Tip|Grammar\s*&\s*Word\s*Order\s*Tip|Grammatik-Tipp)\s*[:\-–—]\s*([^\n]+(?:\n(?!\n|[A-ZÄÖÜ][a-zäöüß]+ (?:ist|sind|war|habe|hat|hatte|kann|muss|soll|will|geht|macht|finde))[^\n]+)*)\n\n?([\s\S]+)$/i);
  if (lineMatch) {
    return { tip: lineMatch[1].trim(), cleanText: lineMatch[2].trim() };
  }

  // 6. Fallback for legacy (Grammatik-Tipp: ...)
  if (trimmed.includes('(Grammatik-Tipp:')) {
    const match = trimmed.match(/\((Grammatik-Tipp:[\s\S]*?)\)/);
    if (match) {
      const cleanText = trimmed.replace(match[0], '').trim();
      const tipBody = match[1].replace(/^Grammatik-Tipp:\s*/i, '').trim();
      return { tip: tipBody, cleanText };
    }
  }

  return { tip: null, cleanText: text };
};

export default function SpeakingPractice() {
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('b1_gemini_api_key') || '');
  const [showKeyInput, setShowKeyInput] = useState(!apiKey);
  const [tempKey, setTempKey] = useState('');
  
  const [selectedModel, setSelectedModel] = useState(() => {
    const saved = localStorage.getItem('b1_gemini_selected_model');
    if (!saved || saved === 'gemini-1.5-flash') {
      return 'gemini-3.6-flash';
    }
    return saved;
  });
  const [availableModels, setAvailableModels] = useState(() => {
    const saved = localStorage.getItem('b1_gemini_available_models');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return Array.from(new Set([...DEFAULT_GEMINI_MODELS, ...parsed]));
        }
      } catch (e) {
        // ignore JSON parse error
      }
    }
    return DEFAULT_GEMINI_MODELS;
  });

  // Mode: 'fluency' (default), 'conversation' (chat partner), or 'evaluation' (essay analyzer)
  const [activeMode, setActiveMode] = useState(() => localStorage.getItem('b1_speaking_active_mode') || 'fluency');

  // Conversation Mode states
  const [messages, setMessages] = useState(() => {
    const saved = localStorage.getItem('b1_speaking_chat_history');
    return saved ? JSON.parse(saved) : [
      {
        role: 'model',
        text: 'Hallo! Ich bin dein Gemini-Sprachpartner. Lass uns auf Deutsch unterhalten! Worüber möchtest du heute sprechen?'
      }
    ];
  });
  
  // Shared text input
  const [userInput, setUserInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);

  // Paragraph Evaluation Mode states
  const [evaluationResult, setEvaluationResult] = useState(null);
  const [activeTopicHelp, setActiveTopicHelp] = useState(null);
  const [fallbackNotice, setFallbackNotice] = useState('');

  // Groq Whisper STT states & refs
  const [groqApiKey, setGroqApiKey] = useState(() => localStorage.getItem(GROQ_API_KEY_STORAGE) || '');
  const [showGroqKeyModal, setShowGroqKeyModal] = useState(false);
  const [tempGroqKey, setTempGroqKey] = useState('');
  const [sttEngine, setSttEngine] = useState(() => {
    const saved = localStorage.getItem(STT_ENGINE_STORAGE);
    if (saved === 'whisper' || saved === 'browser') return saved;
    return localStorage.getItem(GROQ_API_KEY_STORAGE) ? 'whisper' : 'browser';
  });
  const [isWhisperRecording, setIsWhisperRecording] = useState(false);
  const [isWhisperTranscribing, setIsWhisperTranscribing] = useState(false);
  const [whisperSeconds, setWhisperSeconds] = useState(0);
  const [whisperError, setWhisperError] = useState('');
  const [paragraphRecordings, setParagraphRecordings] = useState([]);
  const [activeStream, setActiveStream] = useState(null);
  const [evaluationStats, setEvaluationStats] = useState(null);
  const [repairLoopState, setRepairLoopState] = useState({ isOpen: false, text: '', label: 'Speaking' });
  const [showFillerBox, setShowFillerBox] = useState(() => {
    try {
      const saved = localStorage.getItem('b1_speaking_filler_box_enabled');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [activeFillers, setActiveFillers] = useState(() => pickRandomFillers(10));
  const [usedFillers, setUsedFillers] = useState(() => new Set());

  const shuffleFillers = () => {
    setActiveFillers(pickRandomFillers(10));
    setUsedFillers(new Set());
  };

  const toggleFillerBox = () => {
    setShowFillerBox(prev => {
      const next = !prev;
      try { localStorage.setItem('b1_speaking_filler_box_enabled', String(next)); } catch {}
      if (next) {
        setActiveFillers(pickRandomFillers(10));
        setUsedFillers(new Set());
      }
      return next;
    });
  };

  const toggleUsedFiller = (word) => {
    setUsedFillers(prev => {
      const next = new Set(prev);
      if (next.has(word)) next.delete(word);
      else next.add(word);
      return next;
    });
  };

  const chatEndRef = useRef(null);
  const chatInputRef = useRef(null);
  const recognitionRef = useRef(null);
  const isListeningRef = useRef(false);
  const sessionBaseTextRef = useRef('');
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const whisperTimerRef = useRef(null);
  const whisperBaseTextRef = useRef('');
  const recordingStartTimeRef = useRef(0);
  const paragraphRecordingsRef = useRef([]);
  const activeModeRef = useRef(activeMode);
  const messagesRef = useRef(messages);

  useEffect(() => {
    paragraphRecordingsRef.current = paragraphRecordings;
  }, [paragraphRecordings]);

  useEffect(() => {
    activeModeRef.current = activeMode;
  }, [activeMode]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const clearParagraphRecordings = () => {
    paragraphRecordingsRef.current.forEach(rec => {
      if (rec?.audioUrl) {
        try { URL.revokeObjectURL(rec.audioUrl); } catch (e) {}
      }
    });
    paragraphRecordingsRef.current = [];
    setParagraphRecordings([]);
  };

  // Auto-resize chat textarea to fit user's text dynamically without scrolling
  useEffect(() => {
    if (chatInputRef.current) {
      chatInputRef.current.style.height = 'auto';
      const newHeight = Math.max(46, Math.min(chatInputRef.current.scrollHeight, 280));
      chatInputRef.current.style.height = `${newHeight}px`;
    }
  }, [userInput, activeMode]);

  // Handle Enter to send, Shift+Enter for new line
  const handleChatKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage(e);
    }
  };

  // Persist messages and auto-scroll (strip transient blob audioUrls before saving)
  useEffect(() => {
    if (activeMode === 'conversation') {
      const serializable = messages.map(({ audioUrls, ...rest }) => rest);
      localStorage.setItem('b1_speaking_chat_history', JSON.stringify(serializable));
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activeMode]);

  // Fetch available models from Gemini API when API key changes
  useEffect(() => {
    if (apiKey) {
      fetchAvailableModels(apiKey).then(models => {
        if (models && models.length > 0) {
          setAvailableModels(models);
          localStorage.setItem('b1_gemini_available_models', JSON.stringify(models));
        }
      });
    }
  }, [apiKey]);

  // Speech Recognition setup (Voice-to-Text)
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
        setUserInput(base ? (base + ' ' + cleanedSession) : cleanedSession);
      };

      rec.onerror = (event) => {
        console.error('Speech recognition error:', event.error);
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
      paragraphRecordingsRef.current.forEach(rec => {
        if (rec?.audioUrl) {
          try { URL.revokeObjectURL(rec.audioUrl); } catch (e) {}
        }
      });
      messagesRef.current.forEach(msg => {
        if (Array.isArray(msg?.audioUrls)) {
          msg.audioUrls.forEach(url => {
            try { URL.revokeObjectURL(url); } catch (e) {}
          });
        }
      });
    };
  }, []);

  const handleSaveGroqKey = (e) => {
    e.preventDefault();
    const cleaned = tempGroqKey.trim();
    if (!cleaned) return;
    localStorage.setItem(GROQ_API_KEY_STORAGE, cleaned);
    setGroqApiKey(cleaned);
    setSttEngine('whisper');
    localStorage.setItem(STT_ENGINE_STORAGE, 'whisper');
    setShowGroqKeyModal(false);
    setTempGroqKey('');
    setWhisperError('');
  };

  const handleRemoveGroqKey = () => {
    if (window.confirm("Remove the Groq API key from this browser?")) {
      localStorage.removeItem(GROQ_API_KEY_STORAGE);
      setGroqApiKey('');
      setSttEngine('browser');
      localStorage.setItem(STT_ENGINE_STORAGE, 'browser');
      setShowGroqKeyModal(false);
      setTempGroqKey('');
    }
  };

  const handleSwitchSttEngine = () => {
    if (isWhisperRecording || isWhisperTranscribing || isListening) return;
    if (sttEngine === 'browser') {
      if (!groqApiKey) {
        setTempGroqKey('');
        setShowGroqKeyModal(true);
        return;
      }
      setSttEngine('whisper');
      localStorage.setItem(STT_ENGINE_STORAGE, 'whisper');
    } else {
      setSttEngine('browser');
      localStorage.setItem(STT_ENGINE_STORAGE, 'browser');
    }
  };

  const toggleWhisperRecording = async () => {
    if (!groqApiKey) {
      setTempGroqKey('');
      setShowGroqKeyModal(true);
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
      whisperBaseTextRef.current = userInput ? userInput.trim() : '';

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
            setUserInput(base ? `${base} ${transcript}` : transcript);
          }
          if (activeModeRef.current === 'evaluation' || activeModeRef.current === 'conversation') {
            const durationSec = typeof duration === 'number' && duration > 0 ? duration : elapsedSec;
            const audioUrl = URL.createObjectURL(audioBlob);
            setParagraphRecordings(prev => [...prev, { durationSec, segments, words, audioAnalysis, audioUrl, audioBlob }]);
          }
        } catch (err) {
          console.error('Groq Whisper transcription error:', err);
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
      console.error('Microphone access error:', err);
      setWhisperError('Microphone access denied or unavailable.');
      setIsWhisperRecording(false);
    }
  };

  const toggleSpeech = () => {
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
      sessionBaseTextRef.current = userInput ? userInput.trim() : '';
      recognitionRef.current.start();
    }
  };

  const formatDuration = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const handleSaveKey = (e) => {
    e.preventDefault();
    if (tempKey.trim()) {
      localStorage.setItem('b1_gemini_api_key', tempKey.trim());
      setApiKey(tempKey.trim());
      setShowKeyInput(false);
      setTempKey('');
    }
  };

  const handleRemoveKey = () => {
    if (window.confirm("Are you sure you want to remove the Gemini API Key from this browser?")) {
      localStorage.removeItem('b1_gemini_api_key');
      setApiKey('');
      setShowKeyInput(true);
    }
  };

  // Speaks complete German sentences out loud
  const speakGermanText = (text) => {
    if (window.speakGerman) {
      // Extract ONLY clean German conversation, completely stripping any English tip/feedback
      const { cleanText } = parseConversationMessage(text);
      
      // Secondary safety check: strip any residual bracketed or parenthetical notes if any remain
      let cleanAudioText = (cleanText || text)
        .replace(/\[TIP[\s\S]*?\[\/TIP\]/gi, '')
        .replace(/\[[\s\S]*?\]/g, '')
        .replace(/\((?:Tip|Word\s*Order|Grammar|Grammatik)[\s\S]*?\)/gi, '')
        .trim();

      // Clean leading stray punctuation (e.g. closing parens/quotes left by broken fragments)
      cleanAudioText = cleanAudioText.replace(/^[)\]"'\s]+/, '').trim();

      if (cleanAudioText) {
        window.speakGerman(cleanAudioText);
      }
    }
  };

  const convTimerTools = useSpeakingTimerTools({
    apiKey,
    selectedModel,
    availableModels,
    setFallbackNotice,
    groqApiKey,
    sttEngine,
    onOpenGroqKeyModal: () => {
      setTempGroqKey(groqApiKey || '');
      setShowGroqKeyModal(true);
    },
    speakGermanText,
    promptContext: activeMode === 'evaluation'
      ? (activeTopicHelp ? `${activeTopicHelp.title}: ${activeTopicHelp.prompt}` : '')
      : ([...messages].reverse().find(m => m.role === 'model' || m.sender === 'ai')?.text || ''),
    isRecording: isWhisperRecording || isListening,
    mediaStream: activeStream,
    liveTranscript: userInput,
    resetKey: `${activeMode}_${messages.length}_${activeTopicHelp?.title || ''}`,
    onStartRecording: async () => {
      if (sttEngine === 'whisper') {
        if (!isWhisperRecording) await toggleWhisperRecording();
        return true;
      }
      if (!recognitionRef.current) return false;
      if (!isListening) {
        sessionBaseTextRef.current = userInput ? userInput.trim() : '';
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
      if (latest?.transcript) setUserInput(latest.transcript);
      if (latest?.recording) setParagraphRecordings([latest.recording]);
    }
  });

  // Conversation handler
  const handleSendMessage = async (e) => {
    if (e) e.preventDefault();
    const promptText = userInput.trim();
    if (!promptText || isLoading) return;

    // Abort speech listening if active
    if (recognitionRef.current && isListeningRef.current) {
      recognitionRef.current.stop();
    }

    const msgStats = computeSpeechStats({ text: promptText, recordings: paragraphRecordings });
    recordSpeakingStat({
      exerciseType: 'conversation',
      label: activeTopicHelp?.title || 'Conversation',
      stats: msgStats,
      audioBlob: paragraphRecordings[paragraphRecordings.length - 1]?.audioBlob || null
    });
    const audioUrls = paragraphRecordings.map(r => r.audioUrl).filter(Boolean);
    const newMessages = [...messages, { role: 'user', text: promptText, stats: msgStats, audioUrls }];
    setMessages(newMessages);
    setUserInput('');
    paragraphRecordingsRef.current = [];
    setParagraphRecordings([]);
    setIsLoading(true);

    try {
      const contentsPayload = newMessages.map(msg => ({
        role: msg.role,
        parts: [{ text: msg.text }]
      }));

      const systemInstructionText = `You are an encouraging, friendly German conversation partner helping a student practice speaking for their Goethe/telc B1 German exam.
Speak ONLY in clear, natural, grammatically correct German suitable for a B1 learner. Keep your conversational responses relatively short (2-3 sentences max) so it feels like a real, lively spoken dialogue. Occasionally ask natural B1-level questions to keep the dialogue flowing.

CRITICAL FEEDBACK & TIP DIRECTIVES FOR USER'S SPOKEN RESPONSES:
1. TIPS MUST BE IN ENGLISH:
   - Any tip, correction, or feedback for the student MUST be written in clear, concise ENGLISH.
   - Format: Place the tip inside brackets or parentheses at the very beginning of your response on its own line: \`[TIP: <feedback in English>]\` or \`(Tip: <feedback in English>)\` before continuing with your conversational German response.
   - If the student's response has no significant grammatical or word order issues, DO NOT include any tip at all—proceed directly with your German conversation reply.

2. PRIMARY EMPHASIS: GERMAN WORD ORDER (SATZSTELLUNG):
   - Always prioritize and focus your tips on German word order, which is the most critical hurdle in B1 spoken German:
     * Verb in Position 2 (V2 rule) in main clauses.
     * Inversion: When a sentence begins with an adverb, time expression, or prepositional phrase (e.g. "Gestern", "Leider", "Am Wochenende", "Normalerweise"), the conjugated verb MUST stay in position 2 immediately followed by the subject (e.g. "Gestern habe ich...", NOT "Gestern ich habe...").
     * Subordinate clauses (Nebensätze with weil, dass, wenn, ob, obwohl, da, damit, etc.): The conjugated verb MUST kick to the very end of the clause.
     * Two-part verb brackets (Satzklammer):
       - Perfekt: Auxiliary (haben/sein) in position 2, Partizip II at the very end.
       - Modal verbs: Conjugated modal in position 2, Infinitive at the very end.
       - Separable verbs (trennbare Verben): Prefix separated and placed at the very end.
     * TeKaMoLo ordering (Temporal, Kausal, Modal, Lokal) where helpful.

3. MICROPHONE & SPEECH RECOGNITION AWARENESS (DO NOT OVER-CORRECT):
   - The user is SPEAKING their response into a microphone via speech-to-text recognition.
   - Voice recognition often has minor acoustic imperfections, phonetic approximations, missing commas/periods, or lack of capitalization.
   - Charitably understand what the user intended to say based on phonetic and conversational context.
   - NEVER complain about punctuation, capitalization, or minor phonetic speech-to-text slips (e.g. "ein" vs "einen", minor word endings, or homophones) unless it genuinely alters the sentence meaning.
   - Focus your English tips strictly on actual spoken sentence structure, verb positions, and word order.

4. AUTHENTIC SPOKEN PAST TENSE (PERFEKT PREFERRED OVER PRÄTERITUM):
   - The student will almost always use conversational Perfekt (haben/sein + Partizip II) for past actions.
   - Respect Perfekt as the authentic standard in spoken German. NEVER tell the user to use narrative Präteritum instead of Perfekt for past actions (reserve Präteritum only for war, hatte, modal verbs, or es gab).`;

      const { text: geminiText, usedModel, wasFallback } = await queryGemini({
        apiKey,
        preferredModel: selectedModel,
        availableModels,
        contents: contentsPayload,
        systemInstruction: systemInstructionText,
        onFallback: ({ failedModel, nextModel }) => {
          setFallbackNotice(`Modell ${failedModel} war überlastet. Versuche automatisch ${nextModel}...`);
        }
      });

      if (wasFallback) {
        setFallbackNotice(`⚡ Antwort über Backup-Modell (${usedModel}) generiert, da ${selectedModel} ausgelastet war.`);
        setTimeout(() => setFallbackNotice(''), 7000);
      } else {
        setFallbackNotice('');
      }

      setMessages(prev => [...prev, { role: 'model', text: geminiText }]);
      speakGermanText(geminiText);
    } catch (err) {
      console.error(err);
      setMessages(prev => [...prev, { 
        role: 'model', 
        text: `⚠️ Fehler bei der Verbindung mit Gemini: ${err.message}. Bitte überprüfe deinen API-Schlüssel oder versuche es später noch einmal.` 
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  // Paragraph Evaluation handler
  const handleEvaluateParagraph = async (e) => {
    if (e) e.preventDefault();
    const paragraphText = userInput.trim();
    if (!paragraphText || isLoading) return;

    // Abort speech listening if active
    if (recognitionRef.current && isListeningRef.current) {
      recognitionRef.current.stop();
    }

    setIsLoading(true);
    setEvaluationResult(null);
    const evalStats = computeSpeechStats({ text: paragraphText, recordings: paragraphRecordings });
    setEvaluationStats(evalStats);
    recordSpeakingStat({
      exerciseType: 'paragraph',
      label: activeTopicHelp?.title || 'Paragraph Evaluation',
      stats: evalStats,
      audioBlob: paragraphRecordings[paragraphRecordings.length - 1]?.audioBlob || null
    });

    const systemInstruction = `You are a helpful German grammar tutor evaluating a B1 student's written or spoken paragraph.
Analyze the paragraph they provide sentence-by-sentence.

CRITICAL SPOKEN PAST TENSE DIRECTIVE (PERFEKT PREFERRED OVER PRÄTERITUM):
- The student will almost always use Perfekt (haben/sein + Partizip II) instead of Präteritum for past actions.
- NEVER penalize or correct Perfekt to Präteritum when the student uses Perfekt for past events; Perfekt is the authentic spoken standard!
- Base your corrections and recommendations on Perfekt as long as it continues sounding natural to speak (only favoring Präteritum for 'war', 'hatte', modal verbs 'konnte/musste/wollte', or 'es gab').

You must output exactly a JSON object matching this schema:
{
  "overallFeedback": "An encouraging summary of their paragraph in English, highlighting key strengths.",
  "sentences": [
    {
      "original": "The original German sentence from the student.",
      "corrected": "The corrected version of the German sentence. If the sentence was already grammatically correct and natural, keep it identical to the original.",
      "isCorrect": true/false (set to true if the original is correct and natural, false if it contains spelling, grammar, or word choice errors),
      "advice": "Specific grammatical corrections and advice in English. If correct, write 'Correct and natural!'"
    }
  ]
}
Output raw JSON only. Do not wrap in markdown code blocks.`;

    try {
      const { parsedJson, text: rawJson, usedModel, wasFallback } = await queryGemini({
        apiKey,
        preferredModel: selectedModel,
        availableModels,
        prompt: `Evaluate this paragraph: "${paragraphText}"`,
        systemInstruction,
        jsonMode: true,
        onFallback: ({ failedModel, nextModel }) => {
          setFallbackNotice(`Modell ${failedModel} war überlastet. Versuche automatisch ${nextModel}...`);
        }
      });

      if (wasFallback) {
        setFallbackNotice(`⚡ Bewertung über Backup-Modell (${usedModel}) generiert, da ${selectedModel} ausgelastet war.`);
        setTimeout(() => setFallbackNotice(''), 7000);
      } else {
        setFallbackNotice('');
      }

      const parsedResult = parsedJson || JSON.parse(rawJson);
      setEvaluationResult(parsedResult);
    } catch (err) {
      console.error(err);
      alert(`Fehler bei der Bewertung: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearHistory = () => {
    if (window.confirm("Möchtest du den Gesprächsverlauf zurücksetzen?")) {
      messagesRef.current.forEach(msg => {
        if (Array.isArray(msg?.audioUrls)) {
          msg.audioUrls.forEach(url => {
            try { URL.revokeObjectURL(url); } catch (e) {}
          });
        }
      });
      clearParagraphRecordings();
      localStorage.removeItem('b1_speaking_chat_history');
      setMessages([
        {
          role: 'model',
          text: 'Hallo! Ich bin dein Gemini-Sprachpartner. Lass uns auf Deutsch unterhalten! Worüber möchtest du heute sprechen?'
        }
      ]);
    }
  };

  const startTopic = (topicText) => {
    setUserInput(topicText);
  };

  const loadTopicHelper = (helper) => {
    setActiveTopicHelp(helper);
    setUserInput('');
  };

  // Render Key input view if no key
  if (showKeyInput) {
    return (
      <div className="flashcard-layout animate-fade-in" style={{ maxWidth: '550px', padding: '20px' }}>
        <div className="glass-card" style={{ padding: '40px 24px', textAlign: 'center', width: '100%' }}>
          <div style={{ fontSize: '48px', marginBottom: '20px' }}>🔑</div>
          <h2 style={{ fontSize: '22px', fontWeight: '800', marginBottom: '12px', color: '#fff' }}>Gemini API-Schlüssel</h2>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '24px', lineHeight: '1.5' }}>
            Um eine Konversation zu führen, benötigst du einen kostenlosen Gemini API-Schlüssel.<br/>
            Dein Schlüssel wird <strong>nur lokal in deinem Browser gespeichert</strong> und niemals ins Netz oder auf Github geladen.
          </p>
          
          <form onSubmit={handleSaveKey} style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
            <input
              type="password"
              className="search-input"
              style={{ textAlign: 'center', padding: '14px', borderRadius: '10px', fontSize: '15px' }}
              placeholder="Füge deinen Gemini API-Key hier ein..."
              value={tempKey}
              onChange={(e) => setTempKey(e.target.value)}
              required
            />
            <button type="submit" className="feedback-btn good" style={{ padding: '12px', borderRadius: '10px' }}>
              Schlüssel Speichern 💾
            </button>
          </form>

          <div style={{ marginTop: '20px', fontSize: '13px' }}>
            <a 
              href="https://aistudio.google.com/" 
              target="_blank" 
              rel="noopener noreferrer" 
              style={{ color: 'var(--color-verb)', textDecoration: 'underline', fontWeight: '600' }}
            >
              Kostenlosen API-Key bei Google AI Studio erstellen ➔
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flashcard-layout animate-fade-in" style={{ maxWidth: '800px', width: '100%' }}>
      {/* Speaking header options */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: '10px', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
          🗣️ Gemini Konversationspartner (B1 Deutsch)
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {/* Model Selector Dropdown */}
          <select
            value={selectedModel}
            onChange={(e) => {
              setSelectedModel(e.target.value);
              localStorage.setItem('b1_gemini_selected_model', e.target.value);
            }}
            style={{
              fontSize: '11px',
              padding: '2px 8px',
              height: '28px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid var(--border-color)',
              color: '#fff',
              borderRadius: '8px',
              cursor: 'pointer'
            }}
            title="Wähle das Gemini-Modell"
          >
            {availableModels.map(model => (
              <option key={model} value={model} style={{ background: '#090a0f', color: '#fff' }}>
                {model}
              </option>
            ))}
          </select>

          {activeMode === 'conversation' && (
            <button
              type="button"
              onClick={handleClearHistory}
              className="sound-btn"
              title="Chatverlauf zurücksetzen"
              style={{ fontSize: '12px', padding: '4px 10px', height: '28px', background: 'rgba(239,68,68,0.1)', color: '#ef4444', borderRadius: '8px' }}
            >
              🗑️ Reset
            </button>
          )}

          <button
            type="button"
            onClick={handleSwitchSttEngine}
            disabled={isWhisperRecording || isWhisperTranscribing || isListening}
            className="sound-btn"
            style={{
              fontSize: '11.5px',
              padding: '4px 10px',
              height: '28px',
              background: (sttEngine === 'whisper' && groqApiKey) ? 'rgba(16, 185, 129, 0.18)' : 'rgba(255,255,255,0.05)',
              border: (sttEngine === 'whisper' && groqApiKey) ? '1px solid rgba(16, 185, 129, 0.45)' : '1px solid var(--border-color)',
              color: (sttEngine === 'whisper' && groqApiKey) ? '#6ee7b7' : 'var(--text-secondary)',
              borderRadius: '8px',
              fontWeight: '700',
              width: 'auto'
            }}
            title={sttEngine === 'whisper' ? 'Using Groq Whisper (click to switch to Browser STT)' : 'Using Browser STT (click to switch to Groq Whisper)'}
          >
            {(sttEngine === 'whisper' && groqApiKey) ? '🎙️ Whisper' : '🎙️ Browser STT'}
          </button>

          <button
            type="button"
            onClick={() => {
              setTempGroqKey(groqApiKey || '');
              setShowGroqKeyModal(true);
            }}
            className="sound-btn"
            style={{
              fontSize: '11.5px',
              padding: '4px 10px',
              height: '28px',
              background: groqApiKey ? 'rgba(255,255,255,0.05)' : 'rgba(245, 158, 11, 0.14)',
              border: groqApiKey ? '1px solid transparent' : '1px solid rgba(245, 158, 11, 0.35)',
              color: groqApiKey ? 'var(--text-secondary)' : '#fcd34d',
              borderRadius: '8px',
              width: 'auto'
            }}
            title="Configure Groq API Key for Whisper"
          >
            🔑 Groq
          </button>

          <button
            type="button"
            onClick={handleRemoveKey}
            className="sound-btn"
            title="API-Schlüssel verwalten"
            style={{ fontSize: '12px', padding: '4px 10px', height: '28px', background: 'rgba(255,255,255,0.05)', color: 'var(--text-secondary)', borderRadius: '8px' }}
          >
            ⚙️ Key
          </button>
        </div>
      </div>

      {/* Fallback notification indicator */}
      {fallbackNotice && (
        <div style={{
          width: '100%',
          padding: '8px 12px',
          background: 'rgba(234, 179, 8, 0.15)',
          border: '1px solid rgba(234, 179, 8, 0.35)',
          borderRadius: '10px',
          color: '#facc15',
          fontSize: '12px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '10px'
        }}>
          <span>🔄</span>
          <span>{fallbackNotice}</span>
        </div>
      )}

      {/* Main chat window container */}
      <div className="glass-card" style={{ width: '100%', minHeight: '520px', display: 'flex', flexDirection: 'column', padding: '20px', position: 'relative', overflow: 'visible' }}>
        
        {/* Mode Selector Segmented Control */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', background: 'rgba(255,255,255,0.02)', padding: '4px', borderRadius: '10px', border: '1px solid var(--border-color)', alignSelf: 'flex-start', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => {
              setActiveMode('fluency');
              localStorage.setItem('b1_speaking_active_mode', 'fluency');
            }}
            className={`nav-button ${activeMode === 'fluency' ? 'active' : ''}`}
            style={{ padding: '6px 14px', fontSize: '12px', borderRadius: '8px', minWidth: 'auto', border: 'none' }}
          >
            ⚡ Fluency
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveMode('interview-informal');
              localStorage.setItem('b1_speaking_active_mode', 'interview-informal');
            }}
            className={`nav-button ${activeMode === 'interview-informal' ? 'active' : ''}`}
            style={{ padding: '6px 14px', fontSize: '12px', borderRadius: '8px', minWidth: 'auto', border: 'none' }}
          >
            💼 Interview Informal Talk
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveMode('conversation');
              localStorage.setItem('b1_speaking_active_mode', 'conversation');
              setUserInput('');
              setEvaluationResult(null);
              setEvaluationStats(null);
              setActiveTopicHelp(null);
              clearParagraphRecordings();
            }}
            className={`nav-button ${activeMode === 'conversation' ? 'active' : ''}`}
            style={{ padding: '6px 14px', fontSize: '12px', borderRadius: '8px', minWidth: 'auto', border: 'none' }}
          >
            💬 Conversation
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveMode('evaluation');
              localStorage.setItem('b1_speaking_active_mode', 'evaluation');
              setUserInput('');
              setEvaluationResult(null);
              setEvaluationStats(null);
              setActiveTopicHelp(null);
              clearParagraphRecordings();
            }}
            className={`nav-button ${activeMode === 'evaluation' ? 'active' : ''}`}
            style={{ padding: '6px 14px', fontSize: '12px', borderRadius: '8px', minWidth: 'auto', border: 'none' }}
          >
            📝 Paragraph Evaluation
          </button>
        </div>

        {/* MODE 0: Fluency Practice UI (Default) */}
        {activeMode === 'fluency' && (
          <FluencyPractice
            apiKey={apiKey}
            selectedModel={selectedModel}
            availableModels={availableModels}
            fallbackNotice={fallbackNotice}
            setFallbackNotice={setFallbackNotice}
            speakGermanText={speakGermanText}
            groqApiKey={groqApiKey}
            sttEngine={sttEngine}
            onOpenGroqKeyModal={() => {
              setTempGroqKey(groqApiKey || '');
              setShowGroqKeyModal(true);
            }}
            onStartRepairLoop={(text, label) => setRepairLoopState({ isOpen: true, text, label })}
          />
        )}

        {/* MODE 0.5: Interview Informal Talk */}
        {activeMode === 'interview-informal' && (
          <InterviewInformalTalk
            apiKey={apiKey}
            selectedModel={selectedModel}
            availableModels={availableModels}
            fallbackNotice={fallbackNotice}
            setFallbackNotice={setFallbackNotice}
            speakGermanText={speakGermanText}
            groqApiKey={groqApiKey}
            sttEngine={sttEngine}
            onOpenGroqKeyModal={() => {
              setTempGroqKey(groqApiKey || '');
              setShowGroqKeyModal(true);
            }}
            onStartRepairLoop={(text, label) => setRepairLoopState({ isOpen: true, text, label })}
          />
        )}

        {/* MODE 1: Conversation Chat UI */}
        {activeMode === 'conversation' && (
          <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1 }}>
            {/* Messages area scrollable */}
            <div style={{ flexGrow: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px', paddingRight: '6px', marginBottom: '16px', maxHeight: '380px' }}>
              {messages.map((msg, index) => {
                const isUser = msg.role === 'user';
                return (
                  <div 
                    key={index} 
                    style={{ 
                      display: 'flex', 
                      flexDirection: 'column', 
                      alignItems: isUser ? 'flex-end' : 'flex-start',
                      width: '100%'
                    }}
                  >
                    {/* Speaker bubble styling */}
                    <div 
                      style={{
                        background: isUser ? 'rgba(59, 130, 246, 0.15)' : 'rgba(255, 255, 255, 0.04)',
                        border: isUser ? '1px solid rgba(59, 130, 246, 0.25)' : '1px solid var(--border-color)',
                        padding: '12px 16px',
                        borderRadius: isUser ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                        maxWidth: '85%',
                        fontSize: '15px',
                        lineHeight: '1.5',
                        color: '#fff',
                        position: 'relative'
                      }}
                    >
                      {/* Grammar & Word Order tips styling highlight */}
                      {(() => {
                        const { tip, cleanText } = parseConversationMessage(msg.text);
                        if (tip) {
                          return (
                            <div>
                              <div style={{
                                background: 'rgba(245, 158, 11, 0.12)',
                                borderLeft: '3.5px solid #f59e0b',
                                padding: '8px 12px',
                                borderRadius: '6px',
                                fontSize: '13px',
                                color: '#fef3c7',
                                marginBottom: '10px',
                                lineHeight: '1.45',
                                textAlign: 'left'
                              }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '3px' }}>
                                  <span style={{ fontSize: '14px' }}>💡</span>
                                  <strong style={{ color: '#fbbf24', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                    Word Order & Grammar Tip (Spoken Feedback)
                                  </strong>
                                </div>
                                <div style={{ color: '#fde68a', fontSize: '13px' }}>
                                  {renderInlineMarkdown(tip)}
                                </div>
                              </div>
                              <div style={{ textAlign: 'left' }}>{cleanText}</div>
                            </div>
                          );
                        }
                        return <div style={{ textAlign: 'left' }}>{cleanText || msg.text}</div>;
                      })()}

                      {/* Play audio button on Gemini bubble */}
                      {!isUser && (
                        <button
                          type="button"
                          className="sound-btn"
                          onClick={() => speakGermanText(msg.text)}
                          title="Antwort anhören"
                          style={{
                            position: 'absolute',
                            right: '-36px',
                            bottom: '4px',
                            width: '26px',
                            height: '26px',
                            fontSize: '12px',
                            padding: 0,
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'center'
                          }}
                        >
                          🔊
                        </button>
                      )}
                    </div>

                    {/* Speech & Fluency Stats + Playback under User Chat Bubble */}
                    {isUser && msg.stats && (
                      <div style={{
                        maxWidth: '85%',
                        marginTop: '6px',
                        padding: '8px 10px',
                        borderRadius: '10px',
                        background: 'rgba(16, 185, 129, 0.06)',
                        border: '1px solid rgba(16, 185, 129, 0.22)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        fontSize: '11px'
                      }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                          {msg.stats.hasAudio && (
                            <>
                              <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(0,0,0,0.3)', color: '#6ee7b7', fontWeight: '700' }}>
                                ⚡ {msg.stats.wpm} WPM ({msg.stats.secPerWord}s/w · {msg.stats.paceLabel})
                              </span>
                              <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(0,0,0,0.3)', color: '#93c5fd', fontWeight: '600' }}>
                                🏃 Net: {msg.stats.netWpm} WPM
                              </span>
                              {msg.stats.clarityPct !== null && (
                                <span style={{
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  background: 'rgba(0,0,0,0.3)',
                                  color: msg.stats.clarityPct >= 75 ? '#4ade80' : (msg.stats.clarityPct >= 58 ? '#facc15' : '#f87171'),
                                  fontWeight: '700'
                                }}>
                                  🎯 Clarity: {msg.stats.clarityPct}% ({msg.stats.clarityLabel})
                                </span>
                              )}
                              <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(0,0,0,0.3)', color: '#7dd3fc', fontWeight: '600' }}>
                                🎙️ Total: {formatRecordingDuration(msg.stats.totalDurationSec)}
                              </span>
                              <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(0,0,0,0.3)', color: 'var(--text-secondary)', fontWeight: '600' }}>
                                ⏱️ {msg.stats.speakingRatioPct}% active · {msg.stats.pauseSec}s pauses (max {msg.stats.longestPauseSec}s)
                              </span>
                            </>
                          )}
                          <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(0,0,0,0.3)', color: '#e2e8f0', fontWeight: '600' }}>
                            📝 {msg.stats.wordCount}w · {msg.stats.vocabRichnessPct}% unique
                          </span>
                          {msg.stats.fillerCount > 0 && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(245, 158, 11, 0.14)', color: '#fcd34d', fontWeight: '600' }}>
                              🗣️ {msg.stats.fillerCount} fillers
                            </span>
                          )}
                          {msg.stats.connectorsFound && msg.stats.connectorsFound.length > 0 && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(139, 92, 246, 0.2)', color: '#ddd6fe', fontWeight: '600' }}>
                              🔗 {msg.stats.connectorsFound.join(', ')}
                            </span>
                          )}
                        </div>

                        {msg.stats.lowestClaritySegment && (
                          <div style={{ color: '#fde68a', fontSize: '11px' }}>
                            🎯 Hardest to catch ({msg.stats.lowestClaritySegment.clarityPct}%): &ldquo;{msg.stats.lowestClaritySegment.text}&rdquo;
                          </div>
                        )}

                        {msg.audioUrls && msg.audioUrls.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {msg.audioUrls.map((url, uIdx) => (
                              <audio key={uIdx} controls src={url} style={{ height: '30px', width: '100%', maxWidth: '300px' }} />
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Drill this response in 20s Loop */}
                    {isUser && msg.text && msg.text.trim() && (
                      <div style={{ marginTop: '5px', display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          onClick={() => setRepairLoopState({ isOpen: true, text: msg.text.trim(), label: 'Conversation' })}
                          style={{
                            padding: '3px 9px',
                            borderRadius: '8px',
                            border: '1px solid rgba(59, 130, 246, 0.45)',
                            background: 'rgba(59, 130, 246, 0.14)',
                            color: '#93c5fd',
                            fontSize: '11px',
                            fontWeight: '700',
                            cursor: 'pointer'
                          }}
                          title="Break this response into 4 × 20s repair prompts"
                        >
                          🔁 Drill in 20s Loop
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {isLoading && (
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', padding: '10px 16px', color: 'var(--text-secondary)', fontSize: '13px', fontStyle: 'italic' }}>
                  <span className="animate-pulse">🔄 Gemini schreibt...</span>
                </div>
              )}
              
              <div ref={chatEndRef} />
            </div>

            {/* Quick starter topics cards (only show if chat is just starting) */}
            {messages.length === 1 && (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px', justifyContent: 'center' }}>
                <button onClick={() => startTopic('Lass uns über Hobbys und Freizeit sprechen.')} className="letter-btn" style={{ padding: '6px 12px', width: 'auto', height: 'auto', borderRadius: '8px', fontSize: '12px' }}>
                  ⚽ Hobbys & Freizeit
                </button>
                <button onClick={() => startTopic('Ich möchte das Bestellen im Restaurant üben.')} className="letter-btn" style={{ padding: '6px 12px', width: 'auto', height: 'auto', borderRadius: '8px', fontSize: '12px' }}>
                  🍽️ Im Restaurant
                </button>
                <button onClick={() => startTopic('Lass uns über das Wetter und meine Pläne für das Wochenende sprechen.')} className="letter-btn" style={{ padding: '6px 12px', width: 'auto', height: 'auto', borderRadius: '8px', fontSize: '12px' }}>
                  ☀️ Wetter & Wochenende
                </button>
              </div>
            )}

            {/* Whisper Recording / Transcribing / Error Banner */}
            {(isWhisperRecording || isWhisperTranscribing || whisperError) && (
              <div style={{
                marginBottom: '10px',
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
                  {isWhisperRecording && `🔴 Whisper Aufnahme läuft (${formatDuration(whisperSeconds)}) — Klicke 🛑 zum Beenden & Transkribieren`}
                  {isWhisperTranscribing && '✨ Whisper transkribiert dein Deutsch...'}
                  {!isWhisperRecording && !isWhisperTranscribing && whisperError}
                </span>
                {whisperError && !isWhisperRecording && !isWhisperTranscribing && (
                  <button type="button" onClick={() => setWhisperError('')} style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer', fontSize: '12px' }}>✕</button>
                )}
              </div>
            )}

            <CompressionDrillPanel
              tools={convTimerTools}
              speakGermanText={speakGermanText}
              onStartRepairLoop={(text, label) => setRepairLoopState({ isOpen: true, text, label })}
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '6px' }}>
              <TimerToolButtons
                tools={convTimerTools}
                onStartRepairLoop={(text, label) => setRepairLoopState({ isOpen: true, text, label })}
                repairSourceText={userInput}
                repairLabel={activeMode === 'evaluation' ? 'Paragraph Evaluation' : 'Conversation'}
              />
            </div>

            {/* Input box section */}
            <form onSubmit={handleSendMessage} style={{ display: 'flex', gap: '10px', alignItems: 'flex-end' }}>
              <div style={{ position: 'relative', flexGrow: 1, display: 'flex', alignItems: 'flex-end' }}>
                <textarea
                  ref={chatInputRef}
                  className="search-input"
                  style={{
                    width: '100%',
                    fontSize: '15px',
                    padding: '12px 85px 12px 16px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-color)',
                    outline: 'none',
                    minHeight: '46px',
                    maxHeight: '280px',
                    lineHeight: '1.45',
                    resize: 'none',
                    fontFamily: 'inherit',
                    boxSizing: 'border-box',
                    overflowY: userInput.length > 250 ? 'auto' : 'hidden'
                  }}
                  placeholder={isListening ? "Ich höre zu... Sprich jetzt..." : "Schreibe oder sprich deine Antwort..."}
                  value={userInput}
                  onChange={(e) => setUserInput(e.target.value)}
                  onKeyDown={handleChatKeyDown}
                  disabled={isLoading}
                  rows={1}
                  autoFocus
                  autoComplete="off"
                  spellCheck="false"
                />
                
                <div style={{ position: 'absolute', right: '10px', bottom: '9px', display: 'flex', gap: '8px', alignItems: 'center' }}>
                  {userInput.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserInput('');
                        clearParagraphRecordings();
                      }}
                      style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '14px', padding: '4px' }}
                      title="Eingabefeld resetten"
                    >
                      ❌
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={toggleSpeech}
                    disabled={isLoading || isWhisperTranscribing}
                    style={{
                      background: (isListening || isWhisperRecording) ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.05)',
                      border: (isListening || isWhisperRecording) ? '1.5px solid #ef4444' : '1px solid var(--border-color)',
                      borderRadius: '6px',
                      color: (isListening || isWhisperRecording) ? '#ef4444' : 'var(--text-secondary)',
                      cursor: (isLoading || isWhisperTranscribing) ? 'not-allowed' : 'pointer',
                      width: '28px',
                      height: '28px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'all 0.2s'
                    }}
                    title={isWhisperTranscribing ? "Transkribiert..." : ((isListening || isWhisperRecording) ? "Aufnahme stoppen" : (sttEngine === 'whisper' ? "Mit Whisper auf Deutsch aufnehmen" : "Auf Deutsch sprechen"))}
                  >
                    {isWhisperTranscribing ? '⏳' : ((isListening || isWhisperRecording) ? '🛑' : '🎙️')}
                  </button>
                </div>
              </div>

              <button 
                type="submit" 
                className="feedback-btn good"
                disabled={!userInput.trim() || isLoading}
                style={{ width: '46px', height: '46px', padding: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', borderRadius: '10px', flexShrink: 0, maxWidth: 'none', minHeight: 'auto', alignSelf: 'flex-end', marginBottom: '1px' }}
              >
                ➔
              </button>
            </form>
          </div>
        )}

        {/* MODE 2: Paragraph Evaluation UI */}
        {activeMode === 'evaluation' && (
          <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1 }}>
            
            {/* Topic prompt helper bar */}
            {!evaluationResult && !isLoading && (
              <div style={{ marginBottom: '16px' }}>
                <div style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px' }}>
                  Themen-Ideen zum Sprechen / Schreiben:
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {TOPIC_HELPERS.map(topic => (
                    <button
                      key={topic.title}
                      type="button"
                      className="letter-btn"
                      onClick={() => loadTopicHelper(topic)}
                      style={{ padding: '6px 12px', width: 'auto', height: 'auto', borderRadius: '8px', fontSize: '12px' }}
                    >
                      {topic.title}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Display active topic instructions */}
            {activeTopicHelp && !evaluationResult && !isLoading && (
              <div style={{ background: 'rgba(59, 130, 246, 0.05)', borderLeft: '3px solid var(--color-verb)', padding: '12px 16px', borderRadius: '4px', marginBottom: '16px', fontSize: '13px', lineHeight: '1.4' }}>
                💡 <strong>{activeTopicHelp.title}:</strong> {activeTopicHelp.prompt}
              </div>
            )}

            {/* Loading placeholder */}
            {isLoading && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '16px', flexGrow: 1, minHeight: '300px' }}>
                <div style={{ fontSize: '32px', animation: 'spin 1.5s linear infinite' }}>🔄</div>
                <div style={{ fontSize: '14px', color: 'var(--text-secondary)', fontStyle: 'italic' }} className="animate-pulse">
                  Gemini analysiert deinen Text Satz für Satz...
                </div>
              </div>
            )}

            {/* Input area */}
            {!evaluationResult && !isLoading && (
              <form onSubmit={handleEvaluateParagraph} style={{ display: 'flex', flexDirection: 'column', gap: '16px', flexGrow: 1 }}>
                <CompressionDrillPanel
              tools={convTimerTools}
              speakGermanText={speakGermanText}
              onStartRepairLoop={(text, label) => setRepairLoopState({ isOpen: true, text, label })}
            />

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <TimerToolButtons
                tools={convTimerTools}
                onStartRepairLoop={(text, label) => setRepairLoopState({ isOpen: true, text, label })}
                repairSourceText={userInput}
                repairLabel={activeMode === 'evaluation' ? 'Paragraph Evaluation' : 'Conversation'}
              />
                </div>

                {(isWhisperRecording || isWhisperTranscribing || whisperError) && (
                  <div style={{
                    padding: '9px 14px',
                    borderRadius: '10px',
                    fontSize: '12.5px',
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
                      {isWhisperRecording && `🔴 Whisper Aufnahme läuft (${formatDuration(whisperSeconds)}) — Klicke 🛑 zum Beenden & Transkribieren`}
                      {isWhisperTranscribing && '✨ Whisper transkribiert deinen Absatz...'}
                      {!isWhisperRecording && !isWhisperTranscribing && whisperError}
                    </span>
                    {whisperError && !isWhisperRecording && !isWhisperTranscribing && (
                      <button type="button" onClick={() => setWhisperError('')} style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer', fontSize: '12px' }}>✕</button>
                    )}
                  </div>
                )}
                <div style={{ position: 'relative', width: '100%' }}>
                  <textarea
                    className="search-input"
                    style={{
                      width: '100%',
                      minHeight: '160px',
                      fontSize: '15px',
                      padding: '16px 50px 16px 16px',
                      borderRadius: '12px',
                      border: '1px solid var(--border-color)',
                      outline: 'none',
                      resize: 'vertical',
                      lineHeight: '1.6',
                      fontFamily: 'inherit'
                    }}
                    placeholder="Sprich oder schreibe hier einen Absatz mit 3 bis 4 Sätzen auf Deutsch..."
                    value={userInput}
                    onChange={(e) => setUserInput(e.target.value)}
                    required
                  />
                  
                  <div style={{ position: 'absolute', right: '14px', bottom: '14px', display: 'flex', gap: '8px' }}>
                    {/* Clear input button */}
                    {userInput.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setUserInput('');
                          setEvaluationStats(null);
                          clearParagraphRecordings();
                        }}
                        style={{
                          background: 'rgba(255,255,255,0.05)',
                          border: 'none',
                          color: 'var(--text-secondary)',
                          cursor: 'pointer',
                          borderRadius: '50%',
                          width: '28px',
                          height: '28px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                        title="Text löschen"
                      >
                        ❌
                      </button>
                    )}

                    {/* Microphone Dictator */}
                    <button
                      type="button"
                      onClick={toggleSpeech}
                      disabled={isWhisperTranscribing}
                      style={{
                        background: (isListening || isWhisperRecording) ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.05)',
                        border: (isListening || isWhisperRecording) ? '1.5px solid #ef4444' : '1px solid var(--border-color)',
                        borderRadius: '50%',
                        color: (isListening || isWhisperRecording) ? '#ef4444' : 'var(--text-secondary)',
                        cursor: isWhisperTranscribing ? 'not-allowed' : 'pointer',
                        width: '28px',
                        height: '28px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'all 0.2s'
                      }}
                      title={isWhisperTranscribing ? "Transkribiert..." : ((isListening || isWhisperRecording) ? "Aufnahme stoppen" : (sttEngine === 'whisper' ? "Mit Whisper einen Absatz diktieren" : "Einen Absatz auf Deutsch diktieren"))}
                    >
                      {isWhisperTranscribing ? '⏳' : ((isListening || isWhisperRecording) ? '🛑' : '🎙️')}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="feedback-btn good"
                  disabled={!userInput.trim()}
                  style={{ alignSelf: 'center', padding: '12px 30px', borderRadius: '10px', fontSize: '14px', width: 'auto', maxWidth: 'none' }}
                >
                  Absatz bewerten ➔
                </button>
              </form>
            )}

            {/* Results display */}
            {evaluationResult && !isLoading && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', animation: 'fadeIn 0.3s ease' }}>

                {/* Speech & Fluency Stats Card */}
                {evaluationStats && (
                  <div style={{
                    background: 'rgba(16, 185, 129, 0.06)',
                    border: '1px solid rgba(16, 185, 129, 0.25)',
                    padding: '16px',
                    borderRadius: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#6ee7b7', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>📊</span>
                        <span>Speech &amp; Fluency Stats</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        {evaluationStats.hasAudio && (
                          <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: '600' }}>
                            🎙️ {formatRecordingDuration(evaluationStats.totalDurationSec)} recorded
                          </span>
                        )}
                        {userInput.trim() && (
                          <button
                            type="button"
                            onClick={() => setRepairLoopState({ isOpen: true, text: userInput.trim(), label: 'Paragraph Evaluation' })}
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

                    {/* Metrics Grid */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px' }}>
                      {evaluationStats.hasAudio && (
                        <>
                          <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '10px 12px' }}>
                            <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Fluency (Pace)</div>
                            <div style={{ fontSize: '19px', fontWeight: '800', color: '#fff', marginTop: '2px' }}>{evaluationStats.wpm} WPM</div>
                            <div style={{ fontSize: '11px', color: '#6ee7b7', marginTop: '2px' }}>
                              {evaluationStats.secPerWord}s/word · {evaluationStats.paceLabel}
                            </div>
                          </div>

                          <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '10px 12px' }}>
                            <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Net Speaking Pace</div>
                            <div style={{ fontSize: '19px', fontWeight: '800', color: '#93c5fd', marginTop: '2px' }}>{evaluationStats.netWpm} WPM</div>
                            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                              Excl. pauses
                            </div>
                          </div>

                          {evaluationStats.clarityPct !== null && (
                            <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '10px 12px' }}>
                              <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Whisper Clarity</div>
                              <div style={{
                                fontSize: '19px',
                                fontWeight: '800',
                                color: evaluationStats.clarityPct >= 75 ? '#4ade80' : (evaluationStats.clarityPct >= 58 ? '#facc15' : '#f87171'),
                                marginTop: '2px'
                              }}>
                                {evaluationStats.clarityPct}%
                              </div>
                              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                                {evaluationStats.clarityLabel}
                              </div>
                            </div>
                          )}

                          <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '10px 12px' }}>
                            <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Speaking vs. Pauses</div>
                            <div style={{ fontSize: '19px', fontWeight: '800', color: '#fff', marginTop: '2px' }}>{evaluationStats.speakingRatioPct}%</div>
                            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                              {evaluationStats.pauseSec}s pauses · max {evaluationStats.longestPauseSec}s
                            </div>
                          </div>
                        </>
                      )}

                      <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '10px 12px' }}>
                        <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Words &amp; Sentences</div>
                        <div style={{ fontSize: '19px', fontWeight: '800', color: '#fff', marginTop: '2px' }}>{evaluationStats.wordCount} words</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          {evaluationStats.sentenceCount} sent. · avg {evaluationStats.avgWordsPerSentence} w/s
                        </div>
                      </div>

                      <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '10px 12px' }}>
                        <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Vocabulary Variety</div>
                        <div style={{ fontSize: '19px', fontWeight: '800', color: '#c4b5fd', marginTop: '2px' }}>{evaluationStats.vocabRichnessPct}%</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          {evaluationStats.uniqueWordCount} unique words
                        </div>
                      </div>

                      <div style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '10px 12px' }}>
                        <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: '600' }}>Filler Words</div>
                        <div style={{ fontSize: '19px', fontWeight: '800', color: evaluationStats.fillerCount === 0 ? '#4ade80' : '#facc15', marginTop: '2px' }}>
                          {evaluationStats.fillerCount}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          {evaluationStats.fillerCount === 0 ? 'Clean delivery' : 'äh / also / halt'}
                        </div>
                      </div>
                    </div>

                    {/* Lowest Clarity Segment Callout */}
                    {evaluationStats.lowestClaritySegment && (
                      <div style={{
                        padding: '8px 12px',
                        borderRadius: '8px',
                        background: 'rgba(245, 158, 11, 0.1)',
                        border: '1px solid rgba(245, 158, 11, 0.3)',
                        fontSize: '12px',
                        color: '#fde68a'
                      }}>
                        🎯 <strong>Hardest to catch ({evaluationStats.lowestClaritySegment.clarityPct}% clarity):</strong> &ldquo;{evaluationStats.lowestClaritySegment.text}&rdquo;
                      </div>
                    )}

                    {/* B1 Connectors Detected */}
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px', fontSize: '11.5px' }}>
                      <span style={{ color: 'var(--text-muted)', fontWeight: '700' }}>🔗 B1 Connectors used:</span>
                      {evaluationStats.connectorsFound.length > 0 ? (
                        evaluationStats.connectorsFound.map(conn => (
                          <span
                            key={conn}
                            style={{
                              padding: '2px 8px',
                              borderRadius: '6px',
                              background: 'rgba(139, 92, 246, 0.2)',
                              border: '1px solid rgba(139, 92, 246, 0.4)',
                              color: '#ddd6fe',
                              fontWeight: '700'
                            }}
                          >
                            {conn}
                          </span>
                        ))
                      ) : (
                        <span style={{ color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                          None detected — try adding weil, obwohl, dass, or deshalb!
                        </span>
                      )}
                    </div>

                    {/* Self-Playback Audio Clips */}
                    {paragraphRecordings.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '10px' }}>
                        <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                          🎧 Listen to Your Recording{paragraphRecordings.length > 1 ? 's' : ''}
                        </div>
                        {paragraphRecordings.map((rec, rIdx) => (
                          <div key={rIdx} style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                            {paragraphRecordings.length > 1 && (
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
                                Clip {rIdx + 1} ({rec.durationSec}s)
                              </span>
                            )}
                            <audio controls src={rec.audioUrl} style={{ height: '34px', flexGrow: 1, minWidth: '200px' }} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Overall feedback banner */}
                <div style={{ background: 'rgba(255, 255, 255, 0.02)', border: '1px solid var(--border-color)', padding: '16px', borderRadius: '12px' }}>
                  <div style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '6px' }}>
                    Gesamtbewertung:
                  </div>
                  <div style={{ fontSize: '14.5px', color: '#fff', lineHeight: '1.5' }}>
                    {evaluationResult.overallFeedback}
                  </div>
                </div>

                {/* Sentence correction cards list */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                    Satz-für-Satz Analyse:
                  </div>

                  {evaluationResult.sentences.map((item, idx) => (
                    <div 
                      key={idx}
                      className="glass-card" 
                      style={{ 
                        padding: '16px', 
                        borderLeft: item.isCorrect ? '4px solid var(--color-noun)' : '4px solid #ef4444',
                        background: 'rgba(255,255,255,0.01)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px'
                      }}
                    >
                      {/* Original Sentence */}
                      <div>
                        <span style={{ fontSize: '10px', textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>Deine Version:</span>
                        <div style={{ fontSize: '14px', color: item.isCorrect ? 'var(--color-noun)' : '#ff6b6b', fontWeight: '500' }}>
                          {item.original}
                        </div>
                      </div>

                      {/* Corrected version and audio trigger */}
                      {!item.isCorrect && (
                        <div style={{ position: 'relative', paddingRight: '40px' }}>
                          <span style={{ fontSize: '10px', textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>Korrekturvorschlag:</span>
                          <div style={{ fontSize: '14px', color: 'var(--color-noun)', fontWeight: '700' }}>
                            {item.corrected}
                          </div>
                          
                          <button
                            type="button"
                            className="sound-btn"
                            onClick={() => speakGermanText(item.corrected)}
                            title="Korrektur anhören"
                            style={{
                              position: 'absolute',
                              right: 0,
                              top: '50%',
                              transform: 'translateY(-50%)',
                              width: '28px',
                              height: '28px',
                              fontSize: '13px',
                              padding: 0,
                              display: 'flex',
                              justifyContent: 'center',
                              alignItems: 'center'
                            }}
                          >
                            🔊
                          </button>
                        </div>
                      )}

                      {/* Advice */}
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: '10px 14px', borderRadius: '6px', fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                        💡 <strong>Erklärung:</strong> {item.advice}
                      </div>

                    </div>
                  ))}
                </div>

                {/* Back / Restart button */}
                <button
                  type="button"
                  className="feedback-btn good"
                  onClick={() => {
                    setEvaluationResult(null);
                    // Retain the text in the editor so they can edit it based on feedback!
                  }}
                  style={{ alignSelf: 'center', padding: '12px 30px', borderRadius: '10px', fontSize: '14px', width: 'auto', maxWidth: 'none', background: 'var(--color-verb)', border: '1px solid rgba(59,130,246,0.3)' }}
                >
                  ✍️ Text bearbeiten / Neuer Versuch
                </button>

              </div>
            )}

          </div>
        )}

      </div>

      {/* Groq API Key Modal for Whisper STT */}
      {showGroqKeyModal && (
        <div
          onClick={() => setShowGroqKeyModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(8px)',
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
        >
          <div
            className="glass-card animate-fade-in"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '460px',
              width: '100%',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '17px', fontWeight: '800', color: '#fff', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>🎙️</span> Groq Whisper API Key
              </h3>
              <button
                type="button"
                onClick={() => setShowGroqKeyModal(false)}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '18px', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: 0, lineHeight: '1.5' }}>
              Uses <code>whisper-large-v3-turbo</code> on Groq&apos;s free tier (2,000 audio clips/day) for high-accuracy German transcription with automatic punctuation. Stored locally in your browser.
            </p>

            <a
              href="https://console.groq.com/keys"
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: '12px', color: '#60a5fa', textDecoration: 'none', fontWeight: '600' }}
            >
              Get a free Groq API Key (console.groq.com/keys) ↗
            </a>

            <form onSubmit={handleSaveGroqKey} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <input
                type="password"
                className="search-input"
                placeholder="gsk_..."
                value={tempGroqKey}
                onChange={(e) => setTempGroqKey(e.target.value)}
                style={{ width: '100%', padding: '10px 12px', fontSize: '14px', borderRadius: '8px' }}
                autoFocus
                required
              />

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {groqApiKey ? (
                  <button
                    type="button"
                    onClick={handleRemoveGroqKey}
                    style={{
                      background: 'rgba(239, 68, 68, 0.15)',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      color: '#fca5a5',
                      borderRadius: '8px',
                      padding: '8px 12px',
                      fontSize: '12px',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                  >
                    Remove Key
                  </button>
                ) : <span />}

                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setShowGroqKeyModal(false)}
                    className="nav-button"
                    style={{ padding: '8px 14px', fontSize: '12px' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="feedback-btn good"
                    style={{ padding: '8px 18px', fontSize: '12px', width: 'auto', maxWidth: 'none', minHeight: 'auto', borderRadius: '8px' }}
                  >
                    Save &amp; Enable Whisper
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <RepairLoop20sModal
        isOpen={repairLoopState.isOpen}
        onClose={() => setRepairLoopState(prev => ({ ...prev, isOpen: false }))}
        initialSourceText={repairLoopState.text}
        sourceLabel={repairLoopState.label}
        apiKey={apiKey}
        selectedModel={selectedModel}
        availableModels={availableModels}
        speakGermanText={speakGermanText}
        groqApiKey={groqApiKey}
        onOpenGroqKeyModal={() => {
          setTempGroqKey(groqApiKey || '');
          setShowGroqKeyModal(true);
        }}
      />

      {/* Fixed Floating Filler Words Challenge Dialog (only mounted in Speaking mode) */}
      {typeof document !== 'undefined' && createPortal(
        <div style={{ position: 'fixed', bottom: '16px', right: '16px', zIndex: 9200, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px', pointerEvents: 'none' }}>
          {showFillerBox && (
            <div style={{
              pointerEvents: 'auto',
              width: 'min(360px, calc(100vw - 32px))',
              maxHeight: '55vh',
              overflowY: 'auto',
              padding: '12px 14px',
              borderRadius: '14px',
              background: 'rgba(11, 17, 32, 0.94)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              boxShadow: '0 14px 36px rgba(0, 0, 0, 0.55)',
              display: 'flex',
              flexDirection: 'column',
              gap: '9px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '12px', fontWeight: '800', color: '#7dd3fc' }}>
                    🎯 Filler Words ({usedFillers.size}/10 used)
                  </span>
                  <span style={{ fontSize: '10px', color: '#94a3b8' }}>
                    Tap to check off · <span style={{ color: '#6ee7b7' }}>● B2</span> <span style={{ color: '#fcd34d' }}>● Bridge</span> <span style={{ color: '#fda4af' }}>● Sparingly</span>
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '5px', flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={shuffleFillers}
                    style={{
                      padding: '4px 8px',
                      borderRadius: '7px',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      background: 'rgba(56, 189, 248, 0.16)',
                      color: '#7dd3fc',
                      fontSize: '11px',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                    title="Pick 10 new random words from the 22"
                  >
                    ↻ Refresh
                  </button>
                  <button
                    type="button"
                    onClick={toggleFillerBox}
                    style={{
                      padding: '4px 8px',
                      borderRadius: '7px',
                      border: '1px solid rgba(255,255,255,0.18)',
                      background: 'rgba(255,255,255,0.06)',
                      color: '#cbd5e1',
                      fontSize: '11px',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                    title="Hide filler words dialog"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {activeFillers.map(item => {
                  const isUsed = usedFillers.has(item.word);
                  const tierStyle = FILLER_TIER_STYLES[item.tier] || FILLER_TIER_STYLES.strong;
                  return (
                    <button
                      key={item.word}
                      type="button"
                      onClick={() => toggleUsedFiller(item.word)}
                      title={item.en}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '999px',
                        border: isUsed ? '1px solid #10b981' : `1px solid ${tierStyle.border}`,
                        background: isUsed ? 'rgba(16, 185, 129, 0.28)' : tierStyle.bg,
                        color: isUsed ? '#fff' : tierStyle.color,
                        fontSize: '11.5px',
                        fontWeight: '700',
                        cursor: 'pointer',
                        textDecoration: isUsed ? 'line-through' : 'none',
                        opacity: isUsed ? 0.78 : 1
                      }}
                    >
                      {isUsed ? '✓ ' : ''}{item.word}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={toggleFillerBox}
            style={{
              pointerEvents: 'auto',
              padding: '7px 12px',
              borderRadius: '999px',
              border: showFillerBox ? '1px solid rgba(16, 185, 129, 0.65)' : '1px solid rgba(56, 189, 248, 0.45)',
              background: showFillerBox ? 'rgba(16, 185, 129, 0.25)' : 'rgba(15, 23, 42, 0.92)',
              backdropFilter: 'blur(10px)',
              color: showFillerBox ? '#6ee7b7' : '#7dd3fc',
              fontSize: '11.5px',
              fontWeight: '800',
              cursor: 'pointer',
              boxShadow: '0 6px 20px rgba(0, 0, 0, 0.45)'
            }}
            title={showFillerBox ? 'Hide Filler Words dialog' : 'Show 10 random Filler Words'}
          >
            {showFillerBox ? `🎯 Fillers (${usedFillers.size}/10)` : '🎯 Fillers'}
          </button>
        </div>,
        document.body
      )}
    </div>
  );
}
