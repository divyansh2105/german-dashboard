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

function isOriginAllowed(origin, env) {
  if (!origin) return true;
  const extra = (env.ALLOWED_ORIGINS || '')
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

export async function onRequest(context) {
  const { request, env } = context;
  const origin = request.headers.get('Origin') || '';

  if (origin && !isOriginAllowed(origin, env)) {
    return new Response(JSON.stringify({ error: 'Origin not allowed.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const corsHeaders = {
    ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
    'Pragma': 'no-cache',
    'Expires': '0',
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    });
  }

  // Support Upstash Redis via Cloudflare Pages environment variables
  const redisUrl = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const redisToken = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;

  if (!redisUrl || !redisToken) {
    return new Response(
      JSON.stringify({ 
        error: 'Database environment variables are missing on Cloudflare Pages. Please set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in your Pages project settings.' 
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }
    );
  }

  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const type = url.searchParams.get('type');

  if (!code || code.trim().length < 3) {
    return new Response(
      JSON.stringify({ error: 'Sync code must be at least 3 characters long.' }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }
    );
  }

  const cleanCode = code.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (cleanCode.length < 3) {
    return new Response(
      JSON.stringify({ error: 'Sync code must be at least 3 alphanumeric characters.' }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }
    );
  }

  const allowedCodesRaw = (env.ALLOWED_SYNC_CODES || '').trim();
  if (allowedCodesRaw) {
    const allowedCodes = new Set(
      allowedCodesRaw
        .split(',')
        .map(c => c.trim().toLowerCase().replace(/[^a-z0-9]/g, ''))
        .filter(Boolean)
    );
    if (!allowedCodes.has(cleanCode)) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized sync code.' }),
        {
          status: 403,
          headers: { 'Content-Type': 'application/json', ...corsHeaders },
        }
      );
    }
  }

  const syncType = (type || 'mylist').toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (!ALLOWED_TYPES.has(syncType)) {
    return new Response(
      JSON.stringify({ error: 'Invalid sync type.' }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }
    );
  }

  const key = `${syncType}:${cleanCode}`;

  try {
    if (request.method === 'GET') {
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
      return new Response(JSON.stringify(list), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    if (request.method === 'POST') {
      let list = null;
      try {
        list = await request.json();
      } catch (e) {
        return new Response(
          JSON.stringify({ error: 'Body must be valid JSON.' }),
          {
            status: 400,
            headers: { 'Content-Type': 'application/json', ...corsHeaders },
          }
        );
      }

      if (typeof list === 'string') {
        try {
          list = JSON.parse(list);
        } catch (e) {
          return new Response(
            JSON.stringify({ error: 'Body must be valid JSON array.' }),
            {
              status: 400,
              headers: { 'Content-Type': 'application/json', ...corsHeaders },
            }
          );
        }
      }

      if (!Array.isArray(list)) {
        return new Response(
          JSON.stringify({ error: 'Body must be a JSON array.' }),
          {
            status: 400,
            headers: { 'Content-Type': 'application/json', ...corsHeaders },
          }
        );
      }

      if (list.length > MAX_LIST_ITEMS) {
        return new Response(
          JSON.stringify({ error: `Payload exceeds maximum item limit (${MAX_LIST_ITEMS}).` }),
          {
            status: 413,
            headers: { 'Content-Type': 'application/json', ...corsHeaders },
          }
        );
      }

      const serialized = JSON.stringify(list);
      if (serialized.length > MAX_BODY_BYTES) {
        return new Response(
          JSON.stringify({ error: 'Payload exceeds maximum byte size.' }),
          {
            status: 413,
            headers: { 'Content-Type': 'application/json', ...corsHeaders },
          }
        );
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

      return new Response(
        JSON.stringify({ success: true, count: list.length }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...corsHeaders },
        }
      );
    }

    return new Response(
      JSON.stringify({ error: 'Method not allowed' }),
      {
        status: 405,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }
    );
  } catch (error) {
    console.error("Sync Route Error:", error);
    return new Response(
      JSON.stringify({ error: error.message || 'Internal database sync error.' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }
    );
  }
}
