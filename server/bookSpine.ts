import type { IncomingMessage, ServerResponse } from 'node:http';
import { isbn13 } from '../src/lib/isbn.js';
import { verifyFirebaseToken } from './auth.js';

// Only fetch fixed catalogue hosts. Never proxy a URL supplied by a reader or HTML page.
async function read(url: string, signal: AbortSignal, image = false, post = false) {
  const response = await fetch(url, {
    signal, redirect:'error', ...(post ? {method:'POST', body:''} : {}),
  });
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const limit = image ? 512 * 1024 : 2 * 1024 * 1024;
  if (!response.ok || !response.body || type !== (image ? 'image/jpeg' : 'text/html')) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

// Some missing spines return a 420x600 placeholder JPEG with HTTP 200.
export function isSpineJpeg(data: Buffer) {
  if (data[0] !== 0xff || data[1] !== 0xd8) return false;
  for (let i = 2; i + 4 <= data.length && data[i] === 0xff;) {
    const marker = data[i+1];
    const size = data.readUInt16BE(i+2);
    if (size < 2 || i + size + 2 > data.length || marker === 0xda) return false;
    if (marker === 0xc0 || marker === 0xc2) {
      if (size < 8) return false;
      const h = data.readUInt16BE(i+5), w = data.readUInt16BE(i+7);
      return h >= 300 && h <= 5000 && w >= 10 && w / h <= 0.35;
    }
    i += size + 2;
  }
  return false;
}

function matchesEdition(html: string, isbn: string) {
  return html.match(/<meta\s+property=["']books:isbn["']\s+content=["'](\d{13})["']/i)?.[1] === isbn;
}

async function aladin(isbn: string, signal: AbortSignal) {
  const host = 'https://www.aladin.co.kr/shop/';
  const html = (await read(host + 'wproduct.aspx?ISBN=' + isbn, signal))?.toString() ?? '';
  if (!matchesEdition(html, isbn)) return null;
  const id = html.match(/\/shop\/book\/wbookspine_down\.aspx\?itemid=(\d{1,12})['"]/i)?.[1];
  return id ? read(host + 'book/wbookspine_down.aspx?itemid=' + id, signal, true, true) : null;
}

async function yes24(isbn: string, signal: AbortSignal) {
  const host = 'https://www.yes24.com/product/';
  const search = (await read(host + 'search?domain=BOOK&query=' + isbn, signal))?.toString() ?? '';
  const id = search.match(/<li\b[^>]*\bdata-goods-no=["'](\d{1,12})["']/i)?.[1];
  if (!id) return null;
  const html = (await read(host + 'goods/' + id, signal))?.toString() ?? '';
  if (!matchesEdition(html, isbn)) return null;
  return read('https://image.yes24.com/goods/' + id + '/SIDE/XL', signal, true);
}

export async function findSpine(isbn: string) {
  if (!isbn || isbn13(isbn) !== isbn) return null;
  for (const lookup of [aladin, yes24]) {
    const data = await lookup(isbn, AbortSignal.timeout(4000)).catch(() => null);
    if (data && isSpineJpeg(data)) return data;
  }
  return null;
}

export async function serveSpine(req: IncomingMessage, res: ServerResponse, projectId?: string) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow','GET');
    res.writeHead(405).end();
    return;
  }
  const isbn = new URLSearchParams(req.url?.split('?')[1]).get('isbn');
  if (!isbn || isbn13(isbn) !== isbn) { res.writeHead(400).end(); return; }
  try {
    await verifyFirebaseToken(req.headers.authorization, projectId);
  } catch {
    res.writeHead(401).end();
    return;
  }
  const data = await findSpine(isbn);
  if (!data) { res.writeHead(204).end(); return; }
  res.setHeader('Cache-Control','private, max-age=604800');
  res.setHeader('Content-Type','image/jpeg');
  res.end(data);
}
