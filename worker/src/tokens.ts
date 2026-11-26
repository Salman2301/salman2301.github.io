/**
 * Which workspace a sync token opens. Two kinds work:
 *
 *   - SYNC_TOKEN, the secret set with wrangler: the workspace "default"
 *   - a token a browser made itself, "s2301_" plus 43 base64url characters
 *     (32 random bytes): its own workspace, kept under the token's SHA-256
 */

/** A token made by the site: 32 random bytes, base64url. */
export const MADE_TOKEN = /^s2301_[A-Za-z0-9_-]{43}$/;

/** The token after "Bearer ", or "" when there is none. */
export function bearer(request: Request): string {
  const header = request.headers.get('Authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

/**
 * The workspace a sync token opens, or null. SYNC_TOKEN (checked in constant
 * time) opens "default"; a made token opens "k_" + its SHA-256, so the token
 * itself is never stored.
 */
export async function workspaceForToken(token: string, env: Env): Promise<string | null> {
  if (!token) return null;
  const enc = new TextEncoder();
  const secret = env.SYNC_TOKEN ?? '';
  if (secret) {
    const a = enc.encode(token);
    const b = enc.encode(secret);
    if (a.byteLength === b.byteLength && crypto.subtle.timingSafeEqual(a, b)) return 'default';
  }
  if (!MADE_TOKEN.test(token)) return null;
  return 'k_' + (await sha256(token));
}

/** SHA-256 of text, as hex. */
export async function sha256(text: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
}
