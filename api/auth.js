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

export default async function handler(request, response) {
  const origin = request.headers?.origin || '';
  if (origin && !isOriginAllowed(origin)) {
    return response.status(403).json({ error: 'Origin not allowed.' });
  }

  if (origin) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
  }
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  response.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');

  if (request.method === 'OPTIONS') {
    return response.status(200).end();
  }

  if (request.method !== 'POST') {
    return response.status(405).json({ error: 'Method not allowed' });
  }

  const expectedUser = process.env.APP_USERNAME;
  const expectedPass = process.env.APP_PASSWORD;
  if (!expectedUser || !expectedPass) {
    return response.status(503).json({
      error: 'Login credentials are not configured on the server. Set APP_USERNAME and APP_PASSWORD in your project environment variables.'
    });
  }

  let body = request.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (e) {
      return response.status(400).json({ error: 'Invalid JSON request body.' });
    }
  }

  const submittedUser = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
  const submittedPass = typeof body?.password === 'string' ? body.password : '';

  const userMatch = timingSafeEqualStr(submittedUser, expectedUser.trim().toLowerCase());
  const passMatch = timingSafeEqualStr(submittedPass, expectedPass);

  if (!userMatch || !passMatch) {
    return response.status(401).json({ error: 'Invalid username or password.' });
  }

  return response.status(200).json({ ok: true });
}
