const ALLOWED_TYPES = new Set([
  'mylist',
  'ankii_deleted',
  'verb_tenses_deleted',
  'ankii_review_pos',
  'mylist_review_pos',
  'word_edits',
  'custom_words',
  'deleted_tech_terms',
  'speaking_stats',
  'practice_logs',
  'ankii_archived_deleted'
]);
const MAX_LIST_ITEMS = 10000;
const MAX_BODY_BYTES = 512000;

function isOriginAllowed(origin) {
  if (!origin) return true;
  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  if (extra.includes(origin)) return true;

  try {
    const { protocol, hostname } = new URL(origin);
    if (
      protocol === 'https:' &&
      (hostname === 'german-dashboard.pages.dev' ||
        hostname.endsWith('.german-dashboard.pages.dev') ||
        hostname === 'german-dashboard-five.vercel.app')
    ) {
      return true;
    }
    if (
      (protocol === 'http:' || protocol === 'https:') &&
      (hostname === 'localhost' || hostname === '127.0.0.1')
    ) {
      return true;
    }
  } catch (e) {
    return false;
  }
  return false;
}

export default async function handler(request, response) {
  const origin = request.headers?.origin || '';
  if (origin && !isOriginAllowed(origin)) {
    return response.status(403).json({ error: 'Origin not allowed.' });
  }

  // CORS Headers (origin-restricted)
  if (origin) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
  }
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  // Disable Caching for Dynamic Sync Data
  response.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  response.setHeader('Pragma', 'no-cache');
  response.setHeader('Expires', '0');

  if (request.method === 'OPTIONS') {
    return response.status(200).end();
  }

  // Support both standard Vercel KV and direct Upstash integrations automatically
  const redisUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!redisUrl || !redisToken) {
    return response.status(500).json({ 
      error: 'Database environment variables are missing on Vercel. Please ensure Upstash is connected to your project.' 
    });
  }

  const { method } = request;
  const { code, type } = request.query;

  if (!code || code.trim().length < 3) {
    return response.status(400).json({ error: 'Sync code must be at least 3 characters long.' });
  }

  const cleanCode = code.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (cleanCode.length < 3) {
    return response.status(400).json({ error: 'Sync code must be at least 3 alphanumeric characters.' });
  }

  const allowedCodesRaw = (process.env.ALLOWED_SYNC_CODES || '').trim();
  if (allowedCodesRaw) {
    const allowedCodes = new Set(
      allowedCodesRaw
        .split(',')
        .map(c => c.trim().toLowerCase().replace(/[^a-z0-9]/g, ''))
        .filter(Boolean)
    );
    if (!allowedCodes.has(cleanCode)) {
      return response.status(403).json({ error: 'Unauthorized sync code.' });
    }
  }

  const syncType = (type || 'mylist').toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (!ALLOWED_TYPES.has(syncType)) {
    return response.status(400).json({ error: 'Invalid sync type.' });
  }

  const key = `${syncType}:${cleanCode}`;

  try {
    if (method === 'GET') {
      const res = await fetch(`${redisUrl}/get/${key}`, {
        headers: { Authorization: `Bearer ${redisToken}` }
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();

      let list = [];
      if (data.result) {
        try {
          list = typeof data.result === 'string' ? JSON.parse(data.result) : data.result;
          if (typeof list === 'string') {
            list = JSON.parse(list); // Handle double-stringified cases
          }
        } catch (e) {
          console.error("JSON parse error of Upstash result:", e);
        }
      }

      if (!Array.isArray(list)) {
        list = [];
      }
      return response.status(200).json(list);
    }

    if (method === 'POST') {
      let list = request.body;
      if (typeof list === 'string') {
        try {
          list = JSON.parse(list);
        } catch (e) {
          return response.status(400).json({ error: 'Body must be valid JSON.' });
        }
      }
      if (!Array.isArray(list)) {
        return response.status(400).json({ error: 'Body must be a JSON array.' });
      }
      if (list.length > MAX_LIST_ITEMS) {
        return response.status(413).json({ error: `Payload exceeds maximum item limit (${MAX_LIST_ITEMS}).` });
      }

      const serialized = JSON.stringify(list);
      if (serialized.length > MAX_BODY_BYTES) {
        return response.status(413).json({ error: 'Payload exceeds maximum byte size.' });
      }
      
      const res = await fetch(`${redisUrl}/set/${key}`, {
        method: 'POST',
        headers: { 
          Authorization: `Bearer ${redisToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(serialized) // Stringify the list array to store in Redis
      });
      if (!res.ok) throw new Error(await res.text());
      return response.status(200).json({ success: true, count: list.length });
    }

    return response.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error("Sync Route Error:", error);
    return response.status(500).json({ error: error.message || 'Internal database sync error.' });
  }
}
