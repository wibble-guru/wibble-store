import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export default async function launch(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const { ticket } = req.query;
  if (req.method !== 'GET' || typeof ticket !== 'string' || !/^[a-f0-9]{64}$/.test(ticket)) {
    return res.status(403).end();
  }

  try {
    const result = await fetch('https://api.wibble.guru/api/preview/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'midnight-store', ticket }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (result.status !== 204) return res.status(result.status === 403 ? 403 : 503).end();
    const entry = await readFile(join(process.cwd(), 'private/game-entry.txt'));
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    return res.status(200).end(entry);
  } catch {
    return res.status(503).end();
  }
}
