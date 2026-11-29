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

function timingSafeEqualStr(a, b) {
  const s1 = String(a);
  const s2 = String(b);
  const maxLen = Math.max(s1.length, s2.length);
  let diff = s1.length ^ s2.length;
  for (let i = 0; i < maxLen; i++) {
    const c1 = i < s1.length ? s1.charCodeAt(i) : 0;
    const c2 = i < s2.length ? s2.charCodeAt(i) : 0;
    diff |= c1 ^ c2;
  }
  return diff === 0;
}

export async function onRequest(context) {
  const { request, env } = context;
  const origin = request.headers.get('Origin') || '';

  if (origin && !isOriginAllowed(origin, env)) {
    return new Response(JSON.stringify({ error: 'Origin not allowed.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const corsHeaders = {
    ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0'
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json', ...corsHeaders }
    });
  }

  const expectedUser = env.APP_USERNAME;
  const expectedPass = env.APP_PASSWORD;
  if (!expectedUser || !expectedPass) {
    return new Response(
      JSON.stringify({
        error: 'Login credentials are not configured on the server. Set APP_USERNAME and APP_PASSWORD in your project environment variables.'
      }),
      { status: 503, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
    );
  }

  let body = null;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...corsHeaders }
    });
  }

  const submittedUser = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
  const submittedPass = typeof body?.password === 'string' ? body.password : '';

  const userMatch = timingSafeEqualStr(submittedUser, expectedUser.trim().toLowerCase());
  const passMatch = timingSafeEqualStr(submittedPass, expectedPass);

  if (!userMatch || !passMatch) {
    return new Response(JSON.stringify({ error: 'Invalid username or password.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json', ...corsHeaders }
    });
  }

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', ...corsHeaders }
  });
}
