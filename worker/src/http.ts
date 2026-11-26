/** Small response helpers shared by the routes. */

export function json(body: unknown, status: number, headers?: HeadersInit): Response {
  const out = new Headers(headers);
  out.set('Content-Type', 'application/json; charset=utf-8');
  if (!out.has('Cache-Control')) out.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(body), { status, headers: out });
}

export function methodNotAllowed(allow: string, headers?: HeadersInit): Response {
  const out = new Headers(headers);
  out.set('Allow', allow);
  return json({ error: 'method not allowed' }, 405, out);
}

/** Text for an HTML page: the five characters that matter, escaped. */
export function esc(text: unknown): string {
  return String(text ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function html(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
