import crypto from 'node:crypto';

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function getSecret() {
  return (
    process.env.AUTH_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'blueprint-local-dev-secret-change-in-prod'
  );
}

export function normalizeUsername(raw) {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
}

export function validateUsername(raw) {
  const clean = normalizeUsername(raw);
  if (!USERNAME_RE.test(clean)) {
    return {
      ok: false,
      username: clean,
      error: 'Username must be 3–24 characters using only letters, numbers, or underscores.',
    };
  }
  return { ok: true, username: clean };
}

export function validatePassword(raw) {
  const pwd = String(raw || '');
  if (pwd.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters long.' };
  }
  if (pwd.length > 128) {
    return { ok: false, error: 'Password is too long.' };
  }
  return { ok: true };
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function signSessionToken(user) {
  const payload = {
    uid: user.id,
    u: user.username || '',
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', getSecret()).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload?.uid || !payload?.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export function extractBearerToken(req) {
  const header = String(req.headers?.authorization || '');
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  return header.slice(7).trim() || null;
}

const DEV_USERNAMES = new Set(['kaixeralvar']);

export function resolveUserRole(user) {
  if (!user) return 'user';
  if (user.role === 'dev' || DEV_USERNAMES.has(String(user.username || '').toLowerCase())) {
    return 'dev';
  }
  return 'user';
}

export function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash: _hidden, ...safe } = user;
  return { ...safe, role: resolveUserRole(user) };
}
