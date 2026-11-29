export const GROQ_API_KEY_STORAGE = 'b1_groq_api_key';
export const STT_ENGINE_STORAGE = 'b1_stt_engine';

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
  formData.append('response_format', 'json');
  formData.append('temperature', '0');
  if (prompt) {
    formData.append('prompt', prompt);
  }

  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${trimmedKey}`
    },
    body: formData
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMessage = data?.error?.message || `Groq Whisper request failed (${res.status})`;
    throw new Error(errMessage);
  }

  return (data.text || '').trim();
}
