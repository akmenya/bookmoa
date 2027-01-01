import type { IncomingMessage, ServerResponse } from 'node:http';
import { isbn13 } from '../src/lib/isbn.js';
import { spineSearch, type SpineSearch } from '../src/lib/spineQuery.js';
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

type Lookup = string | SpineSearch;

function comparable(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

function label(html = '') {
  return comparable(html.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ')
    .replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"').replace(/&amp;/gi, '&'));
}

// Inspect one search result at a time. A title, author and publisher must all
// refer to the same item. Translations often list the translator right after the author.
function matchProduct(html: string, book: SpineSearch, store: 'aladin' | 'yes24') {
  const aladin = store === 'aladin';
  const rows = html.split(aladin
    ? /<div\b[^>]*class="ss_book_box"[^>]*\bitemid="(\d{1,12})"[^>]*>/i
    : /<li\b[^>]*\bdata-goods-no=["'](\d{1,12})["'][^>]*>/i);
  for (let i = 1; i < rows.length; i += 2) {
    const row = rows[i+1];
    const title = row.match(aladin
      ? /<a\b[^>]*class="bo3"[^>]*>(.*?)<\/a>/is
      : /<a\b[^>]*class="gd_name"[^>]*>(.*?)<\/a>/is)?.[1];
    if (label(title) !== comparable(book.title)) continue;
    const byline = aladin
      ? row.match(/<li>\s*(<a\b[^>]*AuthorSearch=[^>]*>.*?)\s*\(지은이\)/is)?.[1]
      : row.match(/<span\b[^>]*class="authPub info_auth"[^>]*>(.*?)<\/span>/is)?.[1]
          ?.match(/^(.*?)\s+(?:공?저|글)(?=\s|\/|$)/s)?.[1];
    if (!byline || /\((?:옮긴이|그림)\)|\s(?:역|그림)\s*\//.test(byline)) continue;
    const authors = Array.from(byline.matchAll(/<a\b[^>]*>(.*?)<\/a>/gis), m => label(m[1]));
    if (!book.author.split(/[,，]/).every(name => authors.includes(comparable(name)))) continue;
    if (book.publisher) {
      const publisher = row.match(aladin
        ? /<a\b[^>]*PublisherSearch=[^>]*>(.*?)<\/a>/is
        : /<span\b[^>]*class="authPub info_pub"[^>]*>(.*?)<\/span>/is)?.[1];
      const name = label(publisher);
      const requested = comparable(book.publisher);
      if (name !== requested && !name.match(/^(.+)\(([^()]+)\)$/)?.slice(1).includes(requested)) continue;
    }
    return rows[i];
  }
}

function keywords(book: SpineSearch) {
  return encodeURIComponent(book.title + ' ' + book.author);
}

async function aladin(query: Lookup, signal: AbortSignal) {
  const host = 'https://www.aladin.co.kr/shop/';
  let itemId: string | undefined;
  let target: string;
  if (typeof query === 'string') {
    target = 'ISBN=' + query;
  } else {
    const url = 'https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=Book&SearchWord=' + keywords(query);
    itemId = matchProduct((await read(url, signal))?.toString() ?? '', query, 'aladin');
    if (!itemId) return null;
    target = 'ItemId=' + itemId;
  }
  const html = (await read(host + 'wproduct.aspx?' + target, signal))?.toString() ?? '';
  if (typeof query === 'string' && !matchesEdition(html, query)) return null;
  const id = html.match(/\/shop\/book\/wbookspine_down\.aspx\?itemid=(\d{1,12})['"]/i)?.[1];
  if (itemId && itemId !== id) return null;
  return id ? read(host + 'book/wbookspine_down.aspx?itemid=' + id, signal, true, true) : null;
}

async function yes24(query: Lookup, signal: AbortSignal) {
  const host = 'https://www.yes24.com/product/';
  const term = typeof query === 'string' ? query : keywords(query);
  const search = (await read(host + 'search?domain=BOOK&query=' + term, signal))?.toString() ?? '';
  const id = typeof query === 'string'
    ? search.match(/<li\b[^>]*\bdata-goods-no=["'](\d{1,12})["']/i)?.[1]
    : matchProduct(search, query, 'yes24');
  if (!id) return null;
  if (typeof query === 'string') {
    const html = (await read(host + 'goods/' + id, signal))?.toString() ?? '';
    if (!matchesEdition(html, query)) return null;
  }
  return read('https://image.yes24.com/goods/' + id + '/SIDE/XL', signal, true);
}

export async function findSpine(query: Lookup) {
  if (!query || (typeof query === 'string' && isbn13(query) !== query)) return null;
  for (const lookup of [aladin, yes24]) {
    const data = await lookup(query, AbortSignal.timeout(4000)).catch(() => null);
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
  const params = new URLSearchParams(req.url?.split('?')[1]);
  const isbn = params.get('isbn');
  const query = isbn ?? spineSearch(params.get('title'), params.get('author'), params.get('publisher'));
  if (!query || (isbn && isbn13(isbn) !== isbn)) { res.writeHead(400).end(); return; }
  try {
    await verifyFirebaseToken(req.headers.authorization, projectId);
  } catch {
    res.writeHead(401).end();
    return;
  }
  const data = await findSpine(query);
  if (!data) { res.writeHead(204).end(); return; }
  res.setHeader('Cache-Control','private, max-age=604800');
  res.setHeader('Content-Type','image/jpeg');
  res.end(data);
}
