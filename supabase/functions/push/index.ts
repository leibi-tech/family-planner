// Supabase Edge Function «push» (v0.38, E60; Termine ab v0.39)
// Verschickt Push-Nachrichten an die Android-App über Firebase Cloud Messaging (FCM).
//
// Aufrufe:
//   {action:'todo', household, id, title, due, persons, by}
//      – kommt von der Datenbank (update-0.38.sql), wenn jemandem ein ToDo zugeteilt wird.
//        Kopfzeile x-fp-push muss das Kennwort aus der Tabelle push_config enthalten.
//   {action:'event', household, persons, title, when, day, by, mode?, who?}
//      – kommt von der Funktion «google-kalender», wenn ein Termin erstellt wurde (v0.39). Gleiches Kennwort.
//   {action:'test'} – kommt von der App (Einstellungen → Benachrichtigungen → «Test»),
//        mit der Anmeldung der Person. Schickt eine Testmeldung an die eigenen Handys.
//
// Geheimnis (Supabase → Edge Functions → Secrets): FCM_SERVICE_ACCOUNT = Inhalt der JSON-Datei
// «Dienstkonto» aus Firebase (Projekteinstellungen → Dienstkonten → Neuen privaten Schlüssel generieren).
// SUPABASE_URL und SUPABASE_SERVICE_ROLE_KEY stellt Supabase automatisch bereit.
// «Verify JWT» muss AUS sein (die Datenbank ruft ohne Anmeldung auf). Die Funktion prüft selbst.
// Diese Datei lässt sich 1:1 in Supabase einfügen (keine Importe).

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

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ---------- Supabase-Datenbank (mit Server-Schlüssel) ----------
function serviceKey(): string {
  const k = env('FP_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY');
  if (!k) throw new HttpError(500, 'Server-Schlüssel fehlt.');
  return k;
}
async function db(path: string, init: RequestInit = {}): Promise<any> {
  const key = serviceKey();
  const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json', ...(init.headers as any) };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, { ...init, headers });
  const text = await res.text();
  if (!res.ok) {
    if (/push_/.test(text) && /does not exist|schema cache/i.test(text))
      throw new HttpError(500, 'Die Datenbank ist noch nicht auf dem neusten Stand: bitte «update-0.38.sql» in Supabase ausführen.');
    throw new HttpError(500, `Datenbank-Fehler (${res.status}).`);
  }
  return text ? JSON.parse(text) : null;
}
const inList = (ids: string[]) => `in.(${ids.map((i) => `"${String(i).replace(/"/g, '')}"`).join(',')})`;

// ---------- Anmeldung bei Google mit dem Dienstkonto ----------
interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}
function serviceAccount(): ServiceAccount {
  const raw = env('FCM_SERVICE_ACCOUNT');
  if (!raw) throw new HttpError(500, 'Das Geheimnis FCM_SERVICE_ACCOUNT fehlt in Supabase (siehe Anleitung).');
  try {
    const sa = JSON.parse(raw);
    if (!sa.project_id || !sa.client_email || !sa.private_key) throw new Error();
    return sa;
  } catch {
    throw new HttpError(500, 'FCM_SERVICE_ACCOUNT ist keine gültige Dienstkonto-Datei von Firebase.');
  }
}

const b64url = (data: Uint8Array | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

let cachedToken: { token: string; until: number; email: string } | null = null;

async function googleToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.email === sa.client_email && cachedToken.until > now + 60) return cachedToken.token;
  const pem = sa.private_key.replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${claims}`)));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${head}.${claims}.${b64url(sig)}`,
    }).toString(),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new HttpError(502, 'Anmeldung bei Firebase hat nicht geklappt. Stimmt FCM_SERVICE_ACCOUNT?');
  cachedToken = { token: j.access_token, until: now + Number(j.expires_in ?? 3600), email: sa.client_email };
  return j.access_token;
}

// ---------- Meldung verschicken ----------
export interface Message {
  title: string;
  body: string;
  open?: string; // 'todo'
  id?: string;
}

/** Schickt die Meldung an alle Handys dieser Konten. Ungültige Push-Adressen werden gelöscht. */
async function sendTo(userIds: string[], msg: Message): Promise<{ devices: number; sent: number }> {
  if (!userIds.length) return { devices: 0, sent: 0 };
  const devices: Array<{ token: string }> = await db(`push_devices?select=token&user_id=${inList(userIds)}`);
  if (!devices.length) return { devices: 0, sent: 0 };
  const sa = serviceAccount();
  const access = await googleToken(sa);
  let sent = 0;
  for (const d of devices) {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          token: d.token,
          // Nur Daten: die App baut die Meldung selbst (gleich, ob sie offen ist oder nicht)
          data: { title: msg.title, body: msg.body, open: msg.open ?? '', id: msg.id ?? '' },
          android: { priority: 'HIGH', ttl: '86400s' },
        },
      }),
    });
    if (res.ok) {
      sent++;
      continue;
    }
    const text = await res.text();
    // Handy abgemeldet, App gelöscht o.ä. → Adresse vergessen
    if (res.status === 404 || /UNREGISTERED|registration-token-not-registered|not a valid FCM registration token/i.test(text)) {
      await db(`push_devices?token=eq.${encodeURIComponent(d.token)}`, { method: 'DELETE' });
    } else {
      console.log('push: FCM', res.status, text.slice(0, 200));
    }
  }
  return { devices: devices.length, sent };
}

const shortDate = (d: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d ?? '');
  return m ? `${m[3]}.${m[2]}.` : '';
};

// ---------- ToDo zugeteilt ----------
let cachedSecret: string | null = null;
async function pushSecret(): Promise<string | null> {
  if (cachedSecret) return cachedSecret;
  const rows = await db('push_config?select=secret&id=eq.1');
  cachedSecret = rows?.[0]?.secret ?? null;
  return cachedSecret;
}

/** Empfänger: Konten dieser Personen im Haushalt (ohne Absender), die diese Art Meldung nicht ausgeschaltet haben. */
async function recipients(b: any, kind: 'todos' | 'events' | 'eventsOthers'): Promise<{ users: string[]; from: string }> {
  const household = String(b.household ?? '');
  const persons: string[] = Array.isArray(b.persons) ? b.persons.map(String).filter((p: string) => p && p !== b.by) : [];
  if (!/^[0-9a-f-]{36}$/i.test(household) || !persons.length) return { users: [], from: '' };
  const members: Array<{ user_id: string; person_id: string }> = await db(
    `members?select=user_id,person_id&household_id=eq.${household}&person_id=${inList(persons)}`,
  );
  let users = members.map((m) => m.user_id);
  if (!users.length) return { users: [], from: '' };
  const settings: Array<{ user_id: string; settings: any }> = await db(`push_settings?select=user_id,settings&user_id=${inList(users)}`);
  const off = new Set(settings.filter((s) => s.settings?.[kind] === false).map((s) => s.user_id));
  users = users.filter((u) => !off.has(u));
  let from = '';
  if (b.by && users.length) {
    const rows = await db(`records?select=data&household_id=eq.${household}&store=eq.persons&id=eq.${encodeURIComponent(String(b.by))}`);
    from = String(rows?.[0]?.data?.name ?? '').trim();
  }
  return { users, from };
}

async function checkSecret(req: Request) {
  const given = req.headers.get('x-fp-push') ?? '';
  const secret = await pushSecret();
  if (!secret || given !== secret) throw new HttpError(403, 'Nicht erlaubt.');
}

async function todoAssigned(req: Request, b: any) {
  await checkSecret(req);
  const { users, from } = await recipients(b, 'todos');
  const title = String(b.title ?? '').trim() || 'ToDo';
  const due = shortDate(b.due);
  return sendTo(users, {
    title: from ? `Neues ToDo von ${from}` : 'Neues ToDo für dich',
    body: due ? `${title} · bis ${due}` : title,
    open: 'todo',
    id: String(b.id ?? ''),
  });
}

// ---------- Neuer Termin (v0.39, P2) ----------
// Kommt von der Funktion «google-kalender», wenn ein Termin erstellt wurde (in der App oder über Claude).
// mode 'others' (v0.39.1): Termin betrifft mich nicht, aber andere Erwachsene («Tobias ist dann weg»).
async function eventCreated(req: Request, b: any) {
  await checkSecret(req);
  const others = b.mode === 'others';
  const { users, from } = await recipients(b, others ? 'eventsOthers' : 'events');
  const title = String(b.title ?? '').trim() || 'Termin';
  const when = String(b.when ?? '').trim();
  const who = String(b.who ?? '').trim() || from;
  return sendTo(users, {
    title: others ? (who ? `Neuer Termin: ${who}` : 'Neuer Termin') : from ? `Neuer Termin von ${from}` : 'Neuer Termin mit dir',
    body: when ? `${title} · ${when}` : title,
    open: 'kalender',
    id: /^\d{4}-\d{2}-\d{2}$/.test(String(b.day ?? '')) ? String(b.day) : '',
  });
}

// ---------- Testmeldung (aus der App) ----------
async function userOf(req: Request): Promise<string> {
  const auth = req.headers.get('authorization') ?? '';
  if (!/^Bearer .+/.test(auth)) throw new HttpError(401, 'Bitte zuerst anmelden.');
  const res = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, {
    headers: { Authorization: auth, apikey: req.headers.get('apikey') ?? serviceKey() },
  });
  if (!res.ok) throw new HttpError(401, 'Anmeldung abgelaufen. Bitte neu anmelden.');
  const u = await res.json();
  if (!u?.id) throw new HttpError(401, 'Anmeldung abgelaufen. Bitte neu anmelden.');
  return u.id;
}

async function test(req: Request) {
  const user = await userOf(req);
  return sendTo([user], { title: 'myFam. Testmeldung', body: 'So sehen Meldungen von myFam. aus. 👍', open: 'todo' });
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Nur POST.' }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    if (b.action === 'todo') return json(await todoAssigned(req, b));
    if (b.action === 'event') return json(await eventCreated(req, b));
    if (b.action === 'test') return json(await test(req));
    return json({ error: 'Unbekannte Aktion.' }, 400);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.log('push: Fehler', e);
    return json({ error: 'Unerwarteter Fehler.' }, 500);
  }
}

if (typeof Deno !== 'undefined') Deno.serve(handler);
