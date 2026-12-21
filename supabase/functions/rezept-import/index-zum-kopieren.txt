// Supabase Edge Function «rezept-import»
// Holt eine Rezept-Webseite und gibt Titel, Zutaten, Personenzahl und Zubereitung zurück.
// Viele Rezeptseiten (Fooby, Betty Bossi, Migusto, Chefkoch …) enthalten diese Angaben
// maschinenlesbar für Google («schema.org/Recipe»). Die App kann fremde Seiten nicht selbst
// abrufen (Browser-Sperre), darum macht das diese kleine Funktion.
// Nur angemeldete Konten dürfen sie verwenden (Prüfung unten), damit sie nicht missbraucht wird.
//
// Sicherheit (21.12.2026): Weiterleitungen werden nicht mehr automatisch befolgt. Jede Adresse
// (auch jedes Weiterleitungsziel) wird selbst geprüft: nur http/https, nur Standard-Ports, keine
// privaten, lokalen oder internen IP-Adressen (auch nicht über den Namen), höchstens 3 Weiterleitungen,
// insgesamt höchstens 12 Sekunden und 4 MB.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

declare const Deno: any;
const env = (k: string): string | undefined =>
  typeof Deno !== 'undefined' ? Deno.env.get(k) : (globalThis as any).process?.env?.[k];

const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 12000;
const MAX_BYTES = 4_000_000;

// Austauschbar für die Tests (tests/rezept-import.mjs)
export const deps = {
  fetch: (url: string, init: RequestInit): Promise<Response> => fetch(url, init),
  // Liefert alle IP-Adressen eines Namens (leer = unbekannt)
  resolve: async (host: string): Promise<string[]> => {
    if (typeof Deno === 'undefined' || typeof Deno.resolveDns !== 'function') return [];
    const out: string[] = [];
    for (const t of ['A', 'AAAA']) {
      try {
        out.push(...((await Deno.resolveDns(host, t)) as string[]));
      } catch {
        /* kein Eintrag dieser Art */
      }
    }
    return out;
  },
};

class Blocked extends Error {}

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Nur POST erlaubt.' }, 405);

  // 1) Angemeldet? Wir fragen Supabase Auth mit dem Token der App.
  const auth = req.headers.get('authorization') ?? '';
  const apikey = req.headers.get('apikey') ?? '';
  const base = env('SUPABASE_URL');
  if (!auth.startsWith('Bearer ') || !base) return json({ error: 'Bitte zuerst in der App anmelden.' }, 401);
  const who = await deps.fetch(`${base}/auth/v1/user`, { headers: { Authorization: auth, apikey } }).catch(() => null);
  if (!who || !who.ok) return json({ error: 'Bitte zuerst in der App anmelden.' }, 401);

  // 2) Link lesen
  let url: URL;
  try {
    const body = await req.json();
    url = new URL(String(body?.url ?? '').trim());
  } catch {
    return json({ error: 'Das ist kein gültiger Link.' }, 400);
  }

  // 3) Seite holen: jede Weiterleitung selbst prüfen, Zeit und Grösse begrenzt
  let html: string;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    let res: Response | null = null;
    for (let hop = 0; ; hop++) {
      await checkUrl(url);
      res = await deps.fetch(url.toString(), {
        signal: ctrl.signal,
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'de-CH,de;q=0.9',
        },
      });
      if (res.status < 300 || res.status > 399) break;
      const loc = res.headers.get('location');
      await res.body?.cancel().catch(() => {});
      if (!loc) break;
      if (hop >= MAX_REDIRECTS) return json({ error: 'Die Seite leitet zu oft weiter.' }, 422);
      try {
        url = new URL(loc, url);
      } catch {
        throw new Blocked();
      }
    }
    if (!res.ok) return json({ error: `Die Seite konnte nicht geladen werden (Fehler ${res.status}).` }, 422);
    html = await readLimited(res, MAX_BYTES);
  } catch (e) {
    if (e instanceof Blocked) return json({ error: 'Das ist kein gültiger Link.' }, 400);
    return json({ error: 'Die Seite konnte nicht geladen werden.' }, 422);
  } finally {
    clearTimeout(timer);
  }

  const recipe = extractRecipe(html, url.toString());
  if (!recipe || recipe.ingredients.length === 0)
    return json({ error: 'Auf dieser Seite wurde kein Rezept gefunden. Bitte die Zutaten als Text kopieren und einfügen.' }, 422);
  return json(recipe);
}

// Erlaubt nur öffentliche http/https-Adressen. Wirft «Blocked», wenn nicht.
async function checkUrl(url: URL): Promise<void> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Blocked();
  if (url.username || url.password) throw new Blocked();
  if (url.port && url.port !== '80' && url.port !== '443') throw new Blocked();
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) throw new Blocked();
  if (isIpLiteral(host)) {
    if (isPrivateIp(host)) throw new Blocked();
    return;
  }
  if (host === 'localhost' || /\.(localhost|local|internal|lan|home|intranet|corp|localdomain)$/.test(host) || !host.includes('.'))
    throw new Blocked();
  // Den Namen auflösen und jede Adresse prüfen (verhindert Namen, die auf interne Adressen zeigen)
  const ips = await deps.resolve(host);
  if (ips.some(isPrivateIp)) throw new Blocked();
}

function isIpLiteral(h: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':');
}

function v4ToNum(ip: string): number | null {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return null;
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

const V4_BLOCKED: [string, number][] = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];

function isPrivateV4(ip: string): boolean {
  const n = v4ToNum(ip);
  if (n === null) return true;
  return V4_BLOCKED.some(([net, bits]) => {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return ((n & mask) >>> 0) === ((v4ToNum(net)! & mask) >>> 0);
  });
}

// IPv6 in 8 Zahlen (je 16 Bit) zerlegen; null = ungültig
function v6Parts(ip: string): number[] | null {
  ip = ip.replace(/%.*$/, '');
  const v4 = ip.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) {
    const n = v4ToNum(v4[1]);
    if (n === null) return null;
    ip = ip.slice(0, -v4[1].length) + ((n >>> 16).toString(16) + ':' + (n & 0xffff).toString(16));
  }
  const halves = ip.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0) return null;
  const all = [...head, ...Array(fill).fill('0'), ...tail];
  if (all.length !== 8 || all.some((x) => !/^[0-9a-f]{1,4}$/i.test(x))) return null;
  return all.map((x) => parseInt(x, 16));
}

export function isPrivateIp(ip: string): boolean {
  ip = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip.includes(':')) return isPrivateV4(ip);
  const p = v6Parts(ip);
  if (!p) return true;
  const v4of = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  if (p.slice(0, 7).every((x) => x === 0)) return true; // :: und ::1
  if (p.slice(0, 5).every((x) => x === 0) && (p[5] === 0xffff || p[5] === 0)) return isPrivateV4(v4of(p[6], p[7])); // ::ffff:a.b.c.d
  if (p[0] === 0x64 && p[1] === 0xff9b) return isPrivateV4(v4of(p[6], p[7])); // NAT64
  if (p[0] === 0x2002) return isPrivateV4(v4of(p[1], p[2])); // 6to4
  if ((p[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 privat
  if ((p[0] & 0xffc0) === 0xfe80 || (p[0] & 0xffc0) === 0xfec0) return true; // lokal
  if ((p[0] & 0xff00) === 0xff00) return true; // Multicast
  if (p[0] === 0x2001 && p[1] === 0x0db8) return true; // Dokumentation
  if (p[0] === 0x2001 && p[1] === 0) return true; // Teredo
  return false;
}

async function readLimited(res: Response, max: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return await res.text();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    if (size > max) {
      reader.cancel();
      break;
    }
  }
  const all = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    all.set(c.subarray(0, Math.min(c.length, size - o)), o);
    o += c.length;
    if (o >= size) break;
  }
  return new TextDecoder('utf-8').decode(all);
}

// ---------------- Rezept aus HTML lesen ----------------

export interface WebRecipe {
  name: string;
  ingredients: string[];
  yield: string | null;
  instructions: string[];
  url: string;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ss', eacute: 'é', egrave: 'è', ndash: '–', mdash: '—' };

function clean(s: unknown): string {
  return String(s ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) ? String.fromCodePoint(n) : m;
      }
      return ENTITIES[e] ?? m;
    })
    .replace(/<[^>]*>/g, ' ') // doppelt verpackte Tags («&lt;b&gt;»)
    .replace(/\s+/g, ' ')
    .trim();
}

function isRecipe(o: any): boolean {
  const t = o?.['@type'];
  return t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'));
}

function findRecipe(o: any, depth = 0): any {
  if (!o || typeof o !== 'object' || depth > 8) return null;
  if (Array.isArray(o)) {
    for (const x of o) {
      const r = findRecipe(x, depth + 1);
      if (r) return r;
    }
    return null;
  }
  if (isRecipe(o)) return o;
  for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) {
    const r = findRecipe(o[k], depth + 1);
    if (r) return r;
  }
  return null;
}

function instructionsOf(x: any, out: string[] = []): string[] {
  if (!x) return out;
  if (typeof x === 'string') {
    for (const part of x.split(/\n+|<br\s*\/?>|<\/p>|<\/li>/i)) {
      const c = clean(part);
      if (c) out.push(c);
    }
  } else if (Array.isArray(x)) {
    for (const y of x) instructionsOf(y, out);
  } else if (typeof x === 'object') {
    if (x.itemListElement) {
      if (x.name) out.push(clean(x.name) + ':');
      instructionsOf(x.itemListElement, out);
    } else instructionsOf(x.text ?? x.name, out);
  }
  return out;
}

export function extractRecipe(html: string, url: string): WebRecipe | null {
  // a) JSON-LD (am häufigsten)
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    let data: any;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      try {
        data = JSON.parse(m[1].replace(/[\u0000-\u001f]+/g, ' ').trim());
      } catch {
        continue;
      }
    }
    const r = findRecipe(data);
    if (!r) continue;
    const ing = r.recipeIngredient ?? r.ingredients ?? [];
    const ingredients = (Array.isArray(ing) ? ing : [ing]).map(clean).filter(Boolean);
    const y = Array.isArray(r.recipeYield) ? r.recipeYield.map(String).find((s: string) => /\d/.test(s)) ?? r.recipeYield[0] : r.recipeYield;
    return {
      name: clean(r.name) || titleOf(html),
      ingredients,
      yield: y != null ? clean(y) : null,
      instructions: instructionsOf(r.recipeInstructions),
      url,
    };
  }
  // b) Microdata: <li itemprop="recipeIngredient">
  const items: string[] = [];
  const mi = /<([a-z0-9]+)[^>]*itemprop\s*=\s*["'](?:recipeIngredient|ingredients)["'][^>]*>([\s\S]*?)<\/\1>/gi;
  while ((m = mi.exec(html))) {
    const c = clean(m[2]);
    if (c) items.push(c);
  }
  if (items.length) return { name: titleOf(html), ingredients: items, yield: null, instructions: [], url };
  return null;
}

function titleOf(html: string): string {
  const og = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']*)["']/i);
  const t = og?.[1] ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '';
  return clean(t).replace(/\s*[|–-]\s*[^|–-]*$/, '').trim();
}

if (typeof Deno !== 'undefined') Deno.serve(handler);
