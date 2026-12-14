export const GROQ_API_KEY_STORAGE = 'b1_groq_api_key';
export const STT_ENGINE_STORAGE = 'b1_stt_engine';

export function formatRecordingDuration(sec) {
  if (typeof sec !== 'number' || !isFinite(sec) || sec <= 0) return '0s';
  if (sec >= 60) {
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return s === 60 ? `${m + 1}m 0s` : `${m}m ${s}s`;
  }
  return `${Number(sec.toFixed(1))}s`;
}

const B1_CONNECTORS = [
  'weil', 'obwohl', 'dass', 'wenn', 'als', 'damit', 'deshalb', 'trotzdem',
  'außerdem', 'jedoch', 'während', 'bevor', 'nachdem', 'seitdem', 'sodass',
  'falls', 'indem', 'um ... zu', 'ohne ... zu', 'statt ... zu'
];

const FILLER_REGEX = /\b(ähm+|äh+|hmm+|hm+|also|halt|sozusagen|na\s+ja|naja|irgendwie)\b/gi;

export function getSupportedAudioMimeType() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { mimeType: '', extension: 'webm' };
  }

  const candidates = [
    { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
    { mimeType: 'audio/webm', extension: 'webm' },
    { mimeType: 'audio/mp4', extension: 'm4a' },
    { mimeType: 'audio/ogg;codecs=opus', extension: 'ogg' }
  ];

  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }

  return { mimeType: '', extension: 'webm' };
}

export function createVoiceMediaRecorder(stream, mimeType) {
  const opts = mimeType ? { mimeType, audioBitsPerSecond: 32000 } : { audioBitsPerSecond: 32000 };
  try {
    return new MediaRecorder(stream, opts);
  } catch {
    return mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  }
}

export async function analyzeAudioPauses(
  audioBlob,
  { pauseThresholdSec = 0.4, longPauseThresholdSec = 1.0 } = {}
) {
  if (typeof window === 'undefined' || !audioBlob || audioBlob.size === 0) {
    return null;
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return null;
  }

  const audioCtx = new AudioCtx();
  try {
    const arrayBuffer = await audioBlob.arrayBuffer();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    const { sampleRate, numberOfChannels, length, duration } = audioBuffer;

    if (!length || !sampleRate || !duration) {
      return null;
    }

    let mono;
    if (numberOfChannels === 1) {
      mono = audioBuffer.getChannelData(0);
    } else {
      mono = new Float32Array(length);
      for (let ch = 0; ch < numberOfChannels; ch += 1) {
        const channelData = audioBuffer.getChannelData(ch);
        for (let i = 0; i < length; i += 1) {
          mono[i] += channelData[i] / numberOfChannels;
        }
      }
    }

    const frameSamples = Math.max(1, Math.round(sampleRate * 0.02));
    const frameDurSec = frameSamples / sampleRate;
    const rmsValues = [];

    for (let start = 0; start < length; start += frameSamples) {
      const end = Math.min(length, start + frameSamples);
      const count = end - start;
      let sumSq = 0;
      for (let i = start; i < end; i += 1) {
        const s = mono[i];
        sumSq += s * s;
      }
      rmsValues.push(Math.sqrt(sumSq / count));
    }

    if (rmsValues.length === 0) {
      return null;
    }

    const sorted = [...rmsValues].sort((a, b) => a - b);
    const noiseFloor = sorted[Math.floor(sorted.length * 0.10)] || 0;
    const speechPeak = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] || 0;

    if (speechPeak < 0.002) {
      return {
        durationSec: duration,
        pauseSec: Number(duration.toFixed(2)),
        longestPauseSec: Number(duration.toFixed(2)),
        longPauseCount: duration >= longPauseThresholdSec ? 1 : 0
      };
    }

    const noiseDb = 20 * Math.log10(Math.max(noiseFloor, 1e-6));
    const peakDb = 20 * Math.log10(Math.max(speechPeak, 1e-6));
    const thresholdDb = Math.min(peakDb - 12, Math.max(noiseDb + 6, peakDb - 20));
    const threshold = Math.pow(10, thresholdDb / 20);

    const isSpeech = rmsValues.map(r => r >= threshold);

    // Flip isolated <80ms (fewer than 4 frames) speech bursts to silence so mic clicks don't split pauses
    let runStart = -1;
    for (let i = 0; i <= isSpeech.length; i += 1) {
      if (i < isSpeech.length && isSpeech[i]) {
        if (runStart === -1) runStart = i;
      } else if (runStart !== -1) {
        if (i - runStart < 4) {
          for (let j = runStart; j < i; j += 1) {
            isSpeech[j] = false;
          }
        }
        runStart = -1;
      }
    }

    let totalPauseSec = 0;
    let longestPauseSec = 0;
    let longPauseCount = 0;
    let silenceStart = -1;

    for (let i = 0; i <= isSpeech.length; i += 1) {
      if (i < isSpeech.length && !isSpeech[i]) {
        if (silenceStart === -1) silenceStart = i;
      } else if (silenceStart !== -1) {
        const runSec = (i - silenceStart) * frameDurSec;
        if (runSec >= pauseThresholdSec) {
          totalPauseSec += runSec;
          if (runSec > longestPauseSec) longestPauseSec = runSec;
        }
        if (runSec >= longPauseThresholdSec) {
          longPauseCount += 1;
        }
        silenceStart = -1;
      }
    }

    return {
      durationSec: duration,
      pauseSec: Number(totalPauseSec.toFixed(2)),
      longestPauseSec: Number(longestPauseSec.toFixed(2)),
      longPauseCount
    };
  } catch {
    return null;
  } finally {
    audioCtx.close().catch(() => {});
  }
}

export async function transcribeWithGroqWhisper({
  audioBlob,
  apiKey,
  language = 'de',
  prompt = 'Guten Tag! Ich spreche auf Deutsch. Bitte mit korrekter Zeichensetzung: Punkt, Komma und Fragezeichen.'
}) {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    throw new Error('Missing Groq API key.');
  }
  if (!audioBlob || audioBlob.size === 0) {
    throw new Error('Recorded audio is empty.');
  }

  const mime = (audioBlob.type || '').toLowerCase();
  let extension = 'webm';
  if (mime.includes('mp4') || mime.includes('m4a')) extension = 'm4a';
  else if (mime.includes('ogg')) extension = 'ogg';
  else if (mime.includes('wav')) extension = 'wav';
  else if (mime.includes('mpeg') || mime.includes('mp3')) extension = 'mp3';

  const formData = new FormData();
  formData.append('file', audioBlob, `recording.${extension}`);
  formData.append('model', 'whisper-large-v3-turbo');
  formData.append('language', language);
  formData.append('response_format', 'verbose_json');
  formData.append('timestamp_granularities[]', 'word');
  formData.append('timestamp_granularities[]', 'segment');
  formData.append('temperature', '0');
  if (prompt) {
    formData.append('prompt', prompt);
  }

  const [res, audioAnalysis] = await Promise.all([
    fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${trimmedKey}`
      },
      body: formData
    }),
    analyzeAudioPauses(audioBlob)
  ]);

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMessage = data?.error?.message || `Groq Whisper request failed (${res.status})`;
    throw new Error(errMessage);
  }

  const duration = typeof data.duration === 'number'
    ? data.duration
    : (audioAnalysis?.durationSec > 0 ? audioAnalysis.durationSec : null);

  return {
    text: (data.text || '').trim(),
    duration,
    segments: Array.isArray(data.segments) ? data.segments : [],
    words: Array.isArray(data.words) ? data.words : [],
    audioAnalysis
  };
}

export function computeSpeechStats({ text = '', recordings = [] }) {
  const cleanText = text.trim();
  const words = cleanText
    .split(/\s+/)
    .map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);

  const wordCount = words.length;
  const uniqueWords = new Set(words.map(w => w.toLowerCase()));
  const uniqueWordCount = uniqueWords.size;
  const vocabRichnessPct = wordCount > 0 ? Math.round((uniqueWordCount / wordCount) * 100) : 0;

  const sentences = cleanText
    .split(/[.!?]+/)
    .map(s => s.trim())
    .filter(Boolean);
  const sentenceCount = sentences.length || (wordCount > 0 ? 1 : 0);
  const avgWordsPerSentence = sentenceCount > 0 ? Number((wordCount / sentenceCount).toFixed(1)) : 0;

  const fillerMatches = cleanText.match(FILLER_REGEX) || [];
  const fillerCount = fillerMatches.length;

  const lowerText = cleanText.toLowerCase();
  const connectorsFound = B1_CONNECTORS.filter(conn => {
    if (conn === 'um ... zu') return /\bum\b[^.!?]+\bzu\b/i.test(lowerText);
    if (conn === 'ohne ... zu') return /\bohne\b[^.!?]+\bzu\b/i.test(lowerText);
    if (conn === 'statt ... zu') return /\b(an)?statt\b[^.!?]+\bzu\b/i.test(lowerText);
    const re = new RegExp(`\\b${conn}\\b`, 'i');
    return re.test(lowerText);
  });

  const validRecordings = Array.isArray(recordings)
    ? recordings.filter(r => r && typeof r.durationSec === 'number' && r.durationSec > 0)
    : [];

  if (validRecordings.length === 0) {
    return {
      hasAudio: false,
      wordCount,
      uniqueWordCount,
      vocabRichnessPct,
      sentenceCount,
      avgWordsPerSentence,
      fillerCount,
      fillerMatches,
      connectorsFound
    };
  }

  const totalDurationSec = Number(
    validRecordings.reduce((sum, r) => sum + r.durationSec, 0).toFixed(1)
  );
  const wpm = totalDurationSec > 0 && wordCount > 0
    ? Math.round((wordCount / totalDurationSec) * 60)
    : 0;
  const secPerWord = wordCount > 0
    ? Number((totalDurationSec / wordCount).toFixed(2))
    : 0;

  let paceLabel = 'Solid B1 Pace';
  if (wpm < 75) paceLabel = 'Slow / Deliberate';
  else if (wpm > 120) paceLabel = 'Fluent Pace';

  const PAUSE_THRESHOLD_SEC = 0.4;
  const LONG_PAUSE_THRESHOLD_SEC = 1.0;

  let totalPauseSec = 0;
  let longestPauseSec = 0;
  let longPauseCount = 0;
  let weightedLogProbSum = 0;
  let logProbWeightSum = 0;
  let lowestClaritySegment = null;

  const recordGap = (gap) => {
    if (gap >= PAUSE_THRESHOLD_SEC) {
      totalPauseSec += gap;
      if (gap > longestPauseSec) longestPauseSec = gap;
    }
    if (gap >= LONG_PAUSE_THRESHOLD_SEC) {
      longPauseCount += 1;
    }
  };

  validRecordings.forEach(rec => {
    const segs = Array.isArray(rec.segments)
      ? rec.segments.filter(s => typeof s.no_speech_prob !== 'number' || s.no_speech_prob < 0.7)
      : [];

    segs.forEach((seg) => {
      const start = typeof seg.start === 'number' ? Math.max(0, seg.start) : 0;
      const end = typeof seg.end === 'number' ? Math.max(start, seg.end) : start;
      const segDur = Math.max(0.1, end - start);

      if (typeof seg.avg_logprob === 'number') {
        weightedLogProbSum += seg.avg_logprob * segDur;
        logProbWeightSum += segDur;

        const segClarity = Math.max(0, Math.min(100, Math.round(Math.exp(seg.avg_logprob) * 100)));
        const segText = (seg.text || '').trim();
        if (segText && (!lowestClaritySegment || segClarity < lowestClaritySegment.clarityPct)) {
          lowestClaritySegment = { text: segText, clarityPct: segClarity };
        }
      }
    });

    if (rec.audioAnalysis && typeof rec.audioAnalysis.pauseSec === 'number') {
      totalPauseSec += Math.min(rec.durationSec, Math.max(0, rec.audioAnalysis.pauseSec));
      if (rec.audioAnalysis.longestPauseSec > longestPauseSec) {
        longestPauseSec = rec.audioAnalysis.longestPauseSec;
      }
      longPauseCount += rec.audioAnalysis.longPauseCount || 0;
      return;
    }

    const rawItems = Array.isArray(rec.words) && rec.words.length > 0 ? rec.words : segs;
    const intervals = rawItems
      .map(item => {
        if (typeof item?.start !== 'number' || typeof item?.end !== 'number') return null;
        const start = Math.max(0, Math.min(rec.durationSec, item.start));
        const end = Math.max(start, Math.min(rec.durationSec, item.end));
        return [start, end];
      })
      .filter(Boolean)
      .sort((a, b) => a[0] - b[0]);

    if (intervals.length === 0) return;

    const merged = [intervals[0].slice()];
    for (let i = 1; i < intervals.length; i += 1) {
      const prev = merged[merged.length - 1];
      const curr = intervals[i];
      if (curr[0] <= prev[1]) {
        prev[1] = Math.max(prev[1], curr[1]);
      } else {
        merged.push(curr.slice());
      }
    }

    recordGap(merged[0][0]);
    for (let i = 1; i < merged.length; i += 1) {
      recordGap(Math.max(0, merged[i][0] - merged[i - 1][1]));
    }
    recordGap(Math.max(0, rec.durationSec - merged[merged.length - 1][1]));
  });

  const pauseSec = Math.min(totalDurationSec, Number(totalPauseSec.toFixed(1)));
  const activeSpeakingSec = Math.max(0.1, Number((totalDurationSec - pauseSec).toFixed(1)));
  const speakingRatioPct = totalDurationSec > 0
    ? Math.max(0, Math.min(100, Math.round((activeSpeakingSec / totalDurationSec) * 100)))
    : 100;
  const netWpm = activeSpeakingSec > 0 && wordCount > 0
    ? Math.round((wordCount / activeSpeakingSec) * 60)
    : wpm;

  const clarityPct = logProbWeightSum > 0
    ? Math.max(0, Math.min(100, Math.round(Math.exp(weightedLogProbSum / logProbWeightSum) * 100)))
    : null;

  let clarityLabel = 'Clear';
  if (clarityPct !== null) {
    if (clarityPct >= 82) clarityLabel = 'Very Clear';
    else if (clarityPct >= 68) clarityLabel = 'Clear';
    else if (clarityPct >= 55) clarityLabel = 'Moderate';
    else clarityLabel = 'Hard to Catch';
  }

  if (lowestClaritySegment && lowestClaritySegment.clarityPct >= 80) {
    lowestClaritySegment = null;
  }

  return {
    hasAudio: true,
    totalDurationSec,
    wpm,
    netWpm,
    secPerWord,
    paceLabel,
    activeSpeakingSec,
    pauseSec,
    speakingRatioPct,
    longestPauseSec: Number(longestPauseSec.toFixed(1)),
    longPauseCount,
    clarityPct,
    clarityLabel,
    lowestClaritySegment,
    wordCount,
    uniqueWordCount,
    vocabRichnessPct,
    sentenceCount,
    avgWordsPerSentence,
    fillerCount,
    fillerMatches,
    connectorsFound
  };
}
