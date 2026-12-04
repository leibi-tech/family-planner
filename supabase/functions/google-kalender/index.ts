// Supabase Edge Function «google-kalender»
// Verbindet ein Konto der App mit einem Google-Konto und holt die Termine aus Google Kalender.
//
// Ablauf «Verbinden»:
//   1) App ruft {action:'connect'} auf → bekommt die Google-Anmeldeseite (Adresse)
//   2) Google schickt nach der Zustimmung hierher zurück (GET ?code=…&state=…)
//   3) Diese Funktion tauscht den Code gegen einen dauerhaften Schlüssel (refresh_token),
//      speichert ihn geschützt in der Tabelle google_accounts und leitet zurück in die App.
// Der Schlüssel verlässt den Server nie. Die App sieht nur die Termine.
//
// Geheimnisse (Supabase → Edge Functions → Secrets): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.
// SUPABASE_URL und SUPABASE_SERVICE_ROLE_KEY stellt Supabase automatisch bereit.
// «Verify JWT» muss AUS sein (Google ruft ohne App-Anmeldung zurück). Die Funktion prüft selbst.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

declare const Deno: any;
const env = (k: string): string | undefined =>
  typeof Deno !== 'undefined' ? Deno.env.get(k) : (globalThis as any).process?.env?.[k];

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE = 'https://oauth2.googleapis.com/revoke';
const GCAL = 'https://www.googleapis.com/calendar/v3';
const SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/tasks', // Google-ToDos (v0.35), nur für die eigene Person
].join(' ');
const GTASKS = 'https://tasks.googleapis.com/tasks/v1';
const DEFAULT_APP_URL = 'https://leibi-tech.github.io/family-planner/';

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
    if (/google_accounts/.test(text) && /does not exist|schema cache/i.test(text))
      throw new HttpError(500, 'Die Datenbank ist noch nicht auf dem neusten Stand: bitte «update-0.14.sql» in Supabase ausführen.');
    let detail = '';
    try {
      detail = String(JSON.parse(text)?.message ?? '');
    } catch {}
    throw new HttpError(500, `Datenbank-Fehler (${res.status}${detail ? ': ' + detail.slice(0, 120) : ''}).`);
  }
  return text ? JSON.parse(text) : null;
}

interface Account {
  user_id: string;
  household_id: string;
  google_email: string | null;
  refresh_token: string;
  access_token: string | null;
  access_expires: number | null;
  calendars: Array<{ id: string; name: string; kind: 'own' | 'family'; access?: string }>;
}

const getAccount = async (userId: string): Promise<Account | null> =>
  (await db(`google_accounts?user_id=eq.${userId}&select=*`))?.[0] ?? null;

async function isMember(userId: string, household: string): Promise<{ person_id: string | null } | null> {
  const rows = await db(`members?user_id=eq.${userId}&household_id=eq.${household}&select=person_id`);
  return rows?.[0] ?? null;
}

// ---------- Wer ruft an? ----------
async function currentUser(req: Request): Promise<{ id: string; email: string }> {
  const auth = req.headers.get('authorization') ?? '';
  const apikey = req.headers.get('apikey') ?? '';
  if (!auth.startsWith('Bearer ')) throw new HttpError(401, 'Bitte zuerst in der App anmelden.');
  const res = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { Authorization: auth, apikey } }).catch(() => null);
  if (!res || !res.ok) throw new HttpError(401, 'Bitte zuerst in der App anmelden.');
  const u = await res.json();
  return { id: u.id, email: u.email };
}

// ---------- «state» bei Google: signiert, damit niemand ein fremdes Konto unterschieben kann ----------
const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(env('GOOGLE_CLIENT_SECRET')!), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
async function makeState(payload: object): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  return `${body}.${await hmac(body)}`;
}
async function readState(state: string): Promise<{ u: string; h: string; r: string; t: number } | null> {
  const [body, sig] = state.split('.');
  if (!body || !sig || (await hmac(body)) !== sig) return null;
  const p = JSON.parse(decodeURIComponent(escape(fromB64url(body))));
  if (Date.now() - p.t > 30 * 60000) return null; // 30 Minuten gültig
  return p;
}

const redirectUri = () => `${env('SUPABASE_URL')}/functions/v1/google-kalender`;
const appUrlOk = (u: string) => {
  const allowed = (env('APP_URL') || DEFAULT_APP_URL).split(',').map((s) => s.trim());
  return allowed.some((a) => u.startsWith(a)) || /^http:\/\/localhost(:\d+)?\//.test(u);
};

// ---------- Google ----------
async function googleToken(params: Record<string, string>): Promise<any> {
  const res = await fetch(GOOGLE_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env('GOOGLE_CLIENT_ID')!, client_secret: env('GOOGLE_CLIENT_SECRET')!, ...params }),
  });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status === 400 || res.status === 401 ? 409 : 502, String(b.error || 'google'));
  return b;
}

/** Gültiger Zugangsschlüssel für ein Konto (wird bei Bedarf erneuert und gespeichert). */
async function accessToken(acc: Account): Promise<string> {
  if (acc.access_token && (acc.access_expires ?? 0) - 60000 > Date.now()) return acc.access_token;
  let t: any;
  try {
    t = await googleToken({ grant_type: 'refresh_token', refresh_token: acc.refresh_token });
  } catch (e) {
    if (e instanceof HttpError && e.status === 409)
      throw new HttpError(409, `Die Verbindung zu Google (${acc.google_email ?? 'Konto'}) ist abgelaufen. Bitte neu verbinden.`);
    throw e;
  }
  acc.access_token = t.access_token;
  acc.access_expires = Date.now() + (t.expires_in ?? 3600) * 1000;
  await db(`google_accounts?user_id=eq.${acc.user_id}`, {
    method: 'PATCH',
    body: JSON.stringify({ access_token: acc.access_token, access_expires: acc.access_expires, updated_at: new Date().toISOString() }),
  });
  return acc.access_token!;
}

async function gcal(acc: Account, path: string, init: { method?: string; body?: unknown } = {}): Promise<any> {
  const tok = await accessToken(acc);
  const method = init.method ?? 'GET';
  const headers: Record<string, string> = { Authorization: `Bearer ${tok}` };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(GCAL + path, { method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  const b = await res.json().catch(() => ({}));
  if (res.status === 401) throw new HttpError(409, `Die Verbindung zu Google (${acc.google_email ?? 'Konto'}) ist abgelaufen. Bitte neu verbinden.`);
  if (method !== 'GET') {
    if (res.status === 403) throw new HttpError(403, 'Keine Berechtigung, in diesem Kalender etwas zu ändern.');
    if (res.status === 404 || res.status === 410) throw new HttpError(404, 'Diesen Termin gibt es in Google nicht mehr.');
    if (res.status === 400) throw new HttpError(400, 'Google hat die Angaben nicht angenommen. Bitte Datum und Zeit prüfen.');
  }
  if (res.status === 404 || res.status === 403) throw new HttpError(404, 'Kalender nicht gefunden oder nicht freigegeben.');
  if (!res.ok) throw new HttpError(502, `Google antwortet nicht richtig (${res.status}).`);
  return b;
}

// ---------- Termine in ein einfaches Format bringen ----------
export interface CalEvent {
  id: string;
  calendarId: string;
  recurringEventId: string | null;
  title: string;
  allDay: boolean;
  start: string; // ganztägig: JJJJ-MM-TT, sonst ISO mit Zeitzone
  end: string; // ganztägig: Folgetag (exklusiv), wie bei Google
  location: string | null;
  description: string | null;
  link: string | null;
  uid?: string | null; // gleiche Kennung in allen Kalendern (Einladungen)
  invitedBy?: string | null; // Kopie einer Einladung: Adresse der Person, die eingeladen hat
  guests?: Array<{ email: string; status: string }>; // eingeladene Personen
}

const low = (s: unknown) => String(s ?? '').trim().toLowerCase();

export function simplifyEvent(e: any, calendarId: string): CalEvent | null {
  if (!e || e.status === 'cancelled' || !e.start) return null;
  const allDay = !!e.start.date;
  const att: any[] = Array.isArray(e.attendees) ? e.attendees : [];
  const org = low(e.organizer?.email);
  const invitedBy = att.length && org && org !== low(calendarId) ? org : null;
  const guests = att
    .filter((a) => a?.email && !a.organizer && low(a.email) !== org)
    .map((a) => ({ email: low(a.email), status: String(a.responseStatus ?? 'needsAction') }));
  return {
    id: e.id,
    calendarId,
    recurringEventId: e.recurringEventId ?? null,
    title: e.summary || '(ohne Titel)',
    allDay,
    start: allDay ? e.start.date : e.start.dateTime,
    end: allDay ? e.end?.date ?? e.start.date : e.end?.dateTime ?? e.start.dateTime,
    location: e.location ?? null,
    description: e.description ? String(e.description).slice(0, 2000) : null,
    link: e.htmlLink ?? null,
    uid: e.iCalUID ?? null,
    invitedBy,
    guests,
  };
}

async function listEvents(acc: Account, calId: string, from: string, to: string): Promise<CalEvent[]> {
  const out: CalEvent[] = [];
  let page: string | undefined;
  for (let i = 0; i < 10; i++) {
    const q = new URLSearchParams({
      singleEvents: 'true',
      orderBy: 'startTime',
      timeMin: from,
      timeMax: to,
      maxResults: '2500',
      timeZone: 'Europe/Zurich',
      fields: 'nextPageToken,items(id,status,summary,start,end,location,description,recurringEventId,htmlLink,iCalUID,organizer(email),attendees(email,responseStatus,organizer))',
    });
    if (page) q.set('pageToken', page);
    const b = await gcal(acc, `/calendars/${encodeURIComponent(calId)}/events?${q}`);
    for (const e of b.items ?? []) {
      const s = simplifyEvent(e, calId);
      if (s) out.push(s);
    }
    page = b.nextPageToken;
    if (!page) break;
  }
  return out;
}

// ---------- Aktionen ----------
async function actConnect(user: { id: string }, body: any): Promise<Response> {
  const household = String(body?.household ?? '');
  const returnUrl = String(body?.returnUrl ?? '');
  if (!appUrlOk(returnUrl)) throw new HttpError(400, 'Ungültige Rücksprung-Adresse.');
  if (!(await isMember(user.id, household))) throw new HttpError(403, 'Du gehörst nicht zu diesem Haushalt.');
  if (!env('GOOGLE_CLIENT_ID') || !env('GOOGLE_CLIENT_SECRET'))
    throw new HttpError(500, 'Google ist in Supabase noch nicht eingerichtet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET fehlen).');
  const state = await makeState({ u: user.id, h: household, r: returnUrl, t: Date.now() });
  const q = new URLSearchParams({
    client_id: env('GOOGLE_CLIENT_ID')!,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  if (body?.hint) q.set('login_hint', String(body.hint));
  return json({ url: `${GOOGLE_AUTH}?${q}` });
}

function backToApp(returnUrl: string, result: string): Response {
  const u = returnUrl.split('#')[0] + '#kalender=' + encodeURIComponent(result);
  return new Response(null, { status: 302, headers: { Location: u } });
}

async function actCallback(url: URL): Promise<Response> {
  const state = await readState(url.searchParams.get('state') ?? '').catch(() => null);
  if (!state) return new Response('Der Link ist abgelaufen. Bitte in der App nochmals «Mit Google verbinden» wählen.', { status: 400 });
  if (url.searchParams.get('error')) return backToApp(state.r, 'abgebrochen');
  const code = url.searchParams.get('code');
  if (!code) return backToApp(state.r, 'fehler');
  try {
    const t = await googleToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri() });
    const granted = String(t.scope ?? '');
    if (!granted.includes('calendar.events')) return backToApp(state.r, 'rechte');
    let email: string | null = null;
    try {
      email = JSON.parse(decodeURIComponent(escape(fromB64url(String(t.id_token).split('.')[1])))).email ?? null;
    } catch {}
    const old = await getAccount(state.u);
    const refresh = t.refresh_token ?? old?.refresh_token;
    if (!refresh) return backToApp(state.r, 'fehler');
    const sameGoogle = old && old.google_email === email;
    await db('google_accounts?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        user_id: state.u,
        household_id: state.h,
        google_email: email,
        refresh_token: refresh,
        access_token: t.access_token,
        access_expires: Date.now() + (t.expires_in ?? 3600) * 1000,
        calendars: sameGoogle ? old!.calendars : [],
        updated_at: new Date().toISOString(),
      }),
    });
    return backToApp(state.r, 'ok');
  } catch {
    return backToApp(state.r, 'fehler');
  }
}

async function actStatus(user: { id: string }): Promise<Response> {
  const acc = await getAccount(user.id);
  if (!acc) return json({ connected: false });
  return json({ connected: true, email: acc.google_email, calendars: acc.calendars });
}

async function actCalendars(user: { id: string }): Promise<Response> {
  const acc = await getAccount(user.id);
  if (!acc) throw new HttpError(409, 'Noch nicht mit Google verbunden.');
  const b = await gcal(acc, '/users/me/calendarList?fields=items(id,summary,summaryOverride,backgroundColor,accessRole,primary)&maxResults=250');
  const list = (b.items ?? []).map((c: any) => ({
    id: c.id,
    name: c.summaryOverride || c.summary || c.id,
    color: c.backgroundColor ?? null,
    access: c.accessRole,
    primary: !!c.primary,
  }));
  return json({ email: acc.google_email, calendars: list, selected: acc.calendars });
}

async function actSelect(user: { id: string }, body: any): Promise<Response> {
  const acc = await getAccount(user.id);
  if (!acc) throw new HttpError(409, 'Noch nicht mit Google verbunden.');
  const sel = (Array.isArray(body?.calendars) ? body.calendars : [])
    .filter((c: any) => c && typeof c.id === 'string' && (c.kind === 'own' || c.kind === 'family'))
    .slice(0, 20)
    .map((c: any) => ({ id: c.id, name: String(c.name ?? c.id).slice(0, 100), kind: c.kind, access: typeof c.access === 'string' ? c.access : undefined }));
  await db(`google_accounts?user_id=eq.${user.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ calendars: sel, updated_at: new Date().toISOString() }),
  });
  return json({ ok: true, calendars: sel });
}

async function actDisconnect(user: { id: string }): Promise<Response> {
  const acc = await getAccount(user.id);
  if (acc) {
    await fetch(`${GOOGLE_REVOKE}?token=${encodeURIComponent(acc.refresh_token)}`, { method: 'POST' }).catch(() => null);
    await db(`google_accounts?user_id=eq.${user.id}`, { method: 'DELETE' });
  }
  return json({ ok: true });
}

/** Termine aller verbundenen Konten des Haushalts im Zeitraum from–to. */
async function actEvents(user: { id: string }, body: any): Promise<Response> {
  const household = String(body?.household ?? '');
  const from = new Date(String(body?.from ?? ''));
  const to = new Date(String(body?.to ?? ''));
  if (isNaN(+from) || isNaN(+to) || to <= from || +to - +from > 400 * 86400000) throw new HttpError(400, 'Ungültiger Zeitraum.');
  if (!(await isMember(user.id, household))) throw new HttpError(403, 'Du gehörst nicht zu diesem Haushalt.');

  const accounts: Account[] = await db(`google_accounts?household_id=eq.${household}&select=*`);
  const members: Array<{ user_id: string; person_id: string | null }> = await db(
    `members?household_id=eq.${household}&select=user_id,person_id`,
  );
  const personOf = new Map(members.map((m) => [m.user_id, m.person_id]));
  // Nur Konten, die (noch) zum Haushalt gehören
  const active = accounts.filter((a) => personOf.has(a.user_id));
  // Eigenes Konto zuerst, damit ein gemeinsamer Familienkalender mit dem eigenen Zugang gelesen wird
  active.sort((a, b) => (a.user_id === user.id ? -1 : b.user_id === user.id ? 1 : 0));

  const calendars: Array<{ id: string; name: string; kind: 'own' | 'family'; personId: string | null; mine: boolean; writable: boolean; email: string | null }> = [];
  const events: CalEvent[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const acc of active) {
    for (const c of acc.calendars ?? []) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      try {
        const evs = await listEvents(acc, c.id, from.toISOString(), to.toISOString());
        events.push(...evs);
        calendars.push({
          id: c.id,
          name: c.name,
          kind: c.kind,
          personId: c.kind === 'own' ? personOf.get(acc.user_id) ?? null : null,
          mine: acc.user_id === user.id,
          writable: acc.user_id === user.id && (!c.access || c.access === 'owner' || c.access === 'writer'),
          email: acc.google_email,
        });
      } catch (e) {
        errors.push(e instanceof HttpError ? e.message : `Kalender «${c.name}» konnte nicht geladen werden.`);
        seen.delete(c.id); // evtl. mit einem anderen Konto lesbar
      }
    }
  }
  return json({ calendars, events, errors: [...new Set(errors)] });
}


// ---------- Termine schreiben (K2) ----------
export interface EventInput {
  title: string;
  allDay: boolean;
  startDate: string; // JJJJ-MM-TT
  endDate: string; // JJJJ-MM-TT (inkl., auch bei ganztägig)
  startTime?: string; // HH:MM
  endTime?: string; // HH:MM
  location?: string;
  description?: string;
  repeat?: Repeat | null; // null = keine Wiederholung, undefined = unverändert
}
export interface Repeat {
  freq: 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
  until?: string | null; // JJJJ-MM-TT
}

const TZ = 'Europe/Zurich';
const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
const isTime = (s: unknown) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const addDaysStr = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

export function repeatToRule(r: Repeat, allDay: boolean): string {
  const base: Record<Repeat['freq'], string> = {
    daily: 'FREQ=DAILY',
    weekly: 'FREQ=WEEKLY',
    biweekly: 'FREQ=WEEKLY;INTERVAL=2',
    monthly: 'FREQ=MONTHLY',
    yearly: 'FREQ=YEARLY',
  };
  let rule = 'RRULE:' + base[r.freq];
  if (r.until && isDate(r.until)) {
    const d = r.until.replace(/-/g, '');
    // Ende des Tages in der Schweiz (höchstens 23:59 Sommer- bzw. 22:59 Winterzeit)
    rule += allDay ? `;UNTIL=${d}` : `;UNTIL=${d}T215959Z`;
  }
  return rule;
}

/** Liest eine Google-Wiederholung in die einfache Auswahl. «other» = zu kompliziert für die App. */
export function ruleToRepeat(recurrence: string[] | undefined): Repeat | 'other' | null {
  const rr = (recurrence ?? []).filter((x) => x.startsWith('RRULE:'));
  if (!rr.length) return null;
  if (rr.length > 1 || (recurrence ?? []).some((x) => x.startsWith('RDATE'))) return 'other'; // EXDATE (gelöschte Einzeltermine) ist ok
  const parts = Object.fromEntries(rr[0].slice(6).split(';').map((kv) => kv.split('=')));
  const allowed = ['FREQ', 'INTERVAL', 'UNTIL', 'WKST', 'BYDAY', 'BYMONTHDAY', 'BYMONTH'];
  if (Object.keys(parts).some((k) => !allowed.includes(k)) || parts.COUNT) return 'other';
  const interval = Number(parts.INTERVAL ?? 1);
  // BYDAY mit genau einem Tag bei wöchentlich ist Googles Normalfall; mehrere Tage = «other»
  if (parts.BYDAY && (parts.FREQ !== 'WEEKLY' || parts.BYDAY.includes(','))) return 'other';
  if ((parts.BYMONTHDAY && parts.FREQ !== 'MONTHLY' && parts.FREQ !== 'YEARLY') || (parts.BYMONTH && parts.FREQ !== 'YEARLY')) return 'other';
  let freq: Repeat['freq'] | null = null;
  if (parts.FREQ === 'DAILY' && interval === 1) freq = 'daily';
  else if (parts.FREQ === 'WEEKLY' && interval === 1) freq = 'weekly';
  else if (parts.FREQ === 'WEEKLY' && interval === 2) freq = 'biweekly';
  else if (parts.FREQ === 'MONTHLY' && interval === 1) freq = 'monthly';
  else if (parts.FREQ === 'YEARLY' && interval === 1) freq = 'yearly';
  if (!freq) return 'other';
  let until: string | null = null;
  if (parts.UNTIL) {
    const u = parts.UNTIL;
    until = `${u.slice(0, 4)}-${u.slice(4, 6)}-${u.slice(6, 8)}`;
  }
  return { freq, until };
}

function validInput(e: any): EventInput {
  const title = String(e?.title ?? '').trim().slice(0, 300);
  if (!title) throw new HttpError(400, 'Bitte einen Titel eingeben.');
  if (!isDate(e.startDate) || !isDate(e.endDate)) throw new HttpError(400, 'Ungültiges Datum.');
  const allDay = !!e.allDay;
  if (allDay) {
    if (e.endDate < e.startDate) throw new HttpError(400, 'Das Ende liegt vor dem Beginn.');
  } else {
    if (!isTime(e.startTime) || !isTime(e.endTime)) throw new HttpError(400, 'Ungültige Uhrzeit.');
    if (`${e.endDate}T${e.endTime}` <= `${e.startDate}T${e.startTime}`) throw new HttpError(400, 'Das Ende muss nach dem Beginn liegen.');
  }
  let repeat: Repeat | null | undefined = undefined;
  if (e.repeat === null) repeat = null;
  else if (e.repeat && ['daily', 'weekly', 'biweekly', 'monthly', 'yearly'].includes(e.repeat.freq))
    repeat = { freq: e.repeat.freq, until: isDate(e.repeat.until) ? e.repeat.until : null };
  if (repeat?.until && repeat.until < e.startDate) throw new HttpError(400, '«Wiederholen bis» liegt vor dem Beginn.');
  return {
    title,
    allDay,
    startDate: e.startDate,
    endDate: e.endDate,
    startTime: allDay ? undefined : e.startTime,
    endTime: allDay ? undefined : e.endTime,
    location: String(e.location ?? '').trim().slice(0, 500),
    description: String(e.description ?? '').slice(0, 4000),
    repeat,
  };
}

/** Google-Format für Beginn/Ende. */
export function googleTimes(e: EventInput) {
  if (e.allDay) return { start: { date: e.startDate, dateTime: null, timeZone: null }, end: { date: addDaysStr(e.endDate, 1), dateTime: null, timeZone: null } };
  return {
    start: { dateTime: `${e.startDate}T${e.startTime}:00`, timeZone: TZ, date: null },
    end: { dateTime: `${e.endDate}T${e.endTime}:00`, timeZone: TZ, date: null },
  };
}

// ---------- Einladungen (v0.23) ----------
const isEmail = (s: unknown) => typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
/** Liste gültiger Adressen (klein geschrieben, ohne Doppelte). undefined = nicht mitgeschickt. */
function emailList(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  return [...new Set(v.filter(isEmail).map(low))].slice(0, 20);
}
/** Neue Gästeliste: Familienmitglieder (known) nach Wunsch (invite) ein-/austragen,
 *  andere Gäste (z.B. in Google selbst eingeladen) und die Antworten bleiben erhalten. */
export function mergeAttendees(current: any[] | undefined, invite: string[], known: string[], calendarId: string): any[] {
  const cur = Array.isArray(current) ? current : [];
  const own = low(calendarId);
  const want = invite.filter((x) => x !== own);
  const keep = cur.filter((a) => a.organizer || low(a.email) === own || !known.includes(low(a.email)) || want.includes(low(a.email)));
  for (const em of want) if (!keep.some((a) => low(a.email) === em)) keep.push({ email: em });
  return keep;
}
const sameGuests = (a: any[] | undefined, b: any[]) =>
  (a ?? []).map((x) => low(x.email)).sort().join(',') === b.map((x) => low(x.email)).sort().join(',');

/** Eigener Zugang + Prüfung, dass der Kalender zu meiner Auswahl gehört und änderbar ist. */
async function writableAccount(user: { id: string }, calendarId: string): Promise<Account> {
  const acc = await getAccount(user.id);
  if (!acc) throw new HttpError(409, 'Du bist noch nicht mit Google verbunden.');
  const cal = (acc.calendars ?? []).find((c) => c.id === calendarId);
  if (!cal) throw new HttpError(403, 'Diesen Kalender kannst du nicht ändern (nicht in deiner Auswahl).');
  if (cal.access && cal.access !== 'owner' && cal.access !== 'writer') throw new HttpError(403, 'Diesen Kalender kannst du nur lesen.');
  return acc;
}
const evPath = (cal: string, id?: string) => `/calendars/${encodeURIComponent(cal)}/events${id ? '/' + encodeURIComponent(id) : ''}`;

async function actCreate(user: { id: string }, body: any): Promise<Response> {
  const calId = String(body?.calendarId ?? '');
  const acc = await writableAccount(user, calId);
  const e = validInput(body?.event);
  const ev: any = { summary: e.title, location: e.location || undefined, description: e.description || undefined, ...googleTimes(e) };
  for (const k of ['start', 'end']) for (const f of ['date', 'dateTime', 'timeZone']) if (ev[k][f] === null) delete ev[k][f];
  if (e.repeat) ev.recurrence = [repeatToRule(e.repeat, e.allDay)];
  const invite = (emailList(body?.invite) ?? []).filter((x) => x !== low(calId));
  if (invite.length) ev.attendees = invite.map((email) => ({ email }));
  // sendUpdates=all: Google verschickt die Einladung per E-Mail
  const created = await gcal(acc, evPath(calId) + (invite.length ? '?sendUpdates=all' : ''), { method: 'POST', body: ev });
  // Meldung an die Betroffenen (v0.39). Darf das Erstellen nie stören.
  try {
    await notifyNewEvent(acc, calId, e, invite);
  } catch (err) {
    console.log('google-kalender: Meldung nicht verschickt', String(err));
  }
  return json({ ok: true, id: created.id });
}

// ---------- Meldung «Neuer Termin» (v0.39, Push P2, E60) ----------
interface PersonLite {
  id: string;
  name: string;
  email?: string | null;
}
/**
 * Wen betrifft ein neuer Termin? Gleiche Regeln wie in der App (calendar.ts: parseTitle/eventPersons):
 * «[A, B] Titel» = A und B (+ Besitzer des eigenen Kalenders), «(A) Titel» = nur A,
 * Familienkalender ohne Namen = ganze Familie, dazu eingeladene Personen.
 */
export function involvedPersons(
  title: string,
  calKind: 'own' | 'family' | undefined,
  owner: string | null,
  persons: PersonLite[],
  invited: string[],
): { ids: string[]; title: string } {
  let ids: string[] = [];
  let only = false;
  let clean = title;
  const m = title.match(/^\s*(?:\[([^\]]+)\]|\(([^)]+)\))\s*(.*)$/);
  if (m) {
    const found: string[] = [];
    let known = true;
    for (const raw of (m[1] ?? m[2]).split(/[,;+&]/)) {
      const n = raw.trim().toLowerCase();
      const p = persons.find((x) => x.name.trim().toLowerCase() === n);
      if (!p) {
        known = false;
        break;
      }
      if (!found.includes(p.id)) found.push(p.id);
    }
    if (known) {
      ids = found;
      only = m[2] !== undefined;
      clean = m[3] || title;
    }
  }
  if (calKind === 'own' && owner && !only && !ids.includes(owner)) ids.unshift(owner);
  if (calKind === 'family' && !ids.length) ids = persons.map((p) => p.id);
  for (const p of invited) if (!ids.includes(p)) ids.push(p);
  return { ids, title: clean };
}

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export function whenText(e: EventInput): string {
  const d = new Date(e.startDate + 'T00:00:00Z');
  const day = `${WEEKDAYS[d.getUTCDay()]} ${e.startDate.slice(8, 10)}.${e.startDate.slice(5, 7)}.`;
  return e.allDay ? `${day} ganztags` : `${day} ${e.startTime}`;
}

async function notifyNewEvent(acc: Account, calId: string, e: EventInput, invite: string[]) {
  const cal = (acc.calendars ?? []).find((c) => c.id === calId);
  const members: Array<{ user_id: string; person_id: string | null }> = await db(
    `members?household_id=eq.${acc.household_id}&select=user_id,person_id`,
  );
  const me = members.find((m) => m.user_id === acc.user_id)?.person_id ?? null;
  const rows: Array<{ id: string; data: any }> = await db(
    `records?household_id=eq.${acc.household_id}&store=eq.persons&deleted=eq.false&select=id,data`,
  );
  const persons: PersonLite[] = rows.map((r) => ({ id: r.id, name: String(r.data?.name ?? ''), email: r.data?.email ?? null }));
  const invited: string[] = [];
  if (invite.length) {
    for (const p of persons) if (p.email && invite.includes(low(p.email))) invited.push(p.id);
    const accs: Array<{ user_id: string; google_email: string | null }> = await db(
      `google_accounts?household_id=eq.${acc.household_id}&select=user_id,google_email`,
    );
    for (const a of accs) {
      const pid = members.find((m) => m.user_id === a.user_id)?.person_id;
      if (pid && a.google_email && invite.includes(low(a.google_email)) && !invited.includes(pid)) invited.push(pid);
    }
  }
  const { ids, title } = involvedPersons(e.title, cal?.kind, me, persons, invited);
  // Betrifft mich: alle Betroffenen ausser mir. Termine der anderen (Wunsch Tobias 04.12.2026):
  // die übrigen Erwachsenen (Personen mit Konto), aber nur wenn ein Erwachsener betroffen ist (nicht bei reinen Kinder-Terminen).
  const mine = ids.filter((id) => id !== me);
  const adults = [...new Set(members.map((m) => m.person_id).filter((p): p is string => !!p))];
  const others = ids.some((id) => adults.includes(id)) ? adults.filter((id) => id !== me && !ids.includes(id)) : [];
  if (!mine.length && !others.length) return;
  const cfg = (await db('push_config?select=url,secret&id=eq.1'))?.[0];
  if (!cfg?.url || !cfg?.secret) return; // Meldungen noch nicht eingerichtet (update-0.38.sql)
  const nameOf = (id: string) => persons.find((p) => p.id === id)?.name ?? '';
  const base = { action: 'event', household: acc.household_id, title, when: whenText(e), day: e.startDate, by: me };
  const send = (body: any) =>
    fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-fp-push': cfg.secret }, body: JSON.stringify(body) });
  if (mine.length) await send({ ...base, persons: mine });
  if (others.length) await send({ ...base, persons: others, mode: 'others', who: ids.map(nameOf).filter(Boolean).join(', ') });
}

/** Termin der Serie (Vorlage) holen, um die Wiederholung im Formular zu zeigen. */
async function actMaster(user: { id: string }, body: any): Promise<Response> {
  const calId = String(body?.calendarId ?? '');
  const acc = await writableAccount(user, calId);
  const m = await gcal(acc, evPath(calId, String(body?.eventId ?? '')));
  return json({ repeat: ruleToRepeat(m.recurrence) });
}

const shiftDate = (d: string, deltaDays: number) => addDaysStr(d, deltaDays);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

async function actUpdate(user: { id: string }, body: any): Promise<Response> {
  const calId = String(body?.calendarId ?? '');
  const acc = await writableAccount(user, calId);
  const e = validInput(body?.event);
  const eventId = String(body?.eventId ?? '');
  const seriesId = body?.recurringEventId ? String(body.recurringEventId) : null;
  const scope = body?.scope === 'all' && seriesId ? 'all' : 'one';
  const patch: any = { summary: e.title, location: e.location ?? '', description: e.description ?? '' };
  const invite = emailList(body?.invite);
  const known = emailList(body?.inviteKnown) ?? [];
  /** Gäste nachführen; gibt die Zusatz-Adresse zurück (Google benachrichtigt die Gäste). */
  const guests = (cur: any): string => {
    if (invite === undefined) return (cur?.attendees ?? []).length ? '?sendUpdates=all' : '';
    const next = mergeAttendees(cur?.attendees, invite, [...known, ...invite], calId);
    if (!sameGuests(cur?.attendees, next)) patch.attendees = next;
    return (cur?.attendees ?? []).length || next.length ? '?sendUpdates=all' : '';
  };

  if (scope === 'one') {
    Object.assign(patch, googleTimes(e));
    if (!seriesId) patch.recurrence = e.repeat ? [repeatToRule(e.repeat, e.allDay)] : e.repeat === null ? [] : undefined;
    if (patch.recurrence === undefined) delete patch.recurrence;
    const q = invite === undefined ? '' : guests(await gcal(acc, evPath(calId, eventId)));
    await gcal(acc, evPath(calId, eventId) + q, { method: 'PATCH', body: patch });
    return json({ ok: true });
  }

  // Ganze Serie: Verschiebung des angetippten Termins auf die Vorlage übertragen
  const origStartDate = String(body?.origStartDate ?? '');
  if (!isDate(origStartDate)) throw new HttpError(400, 'Ursprüngliches Datum fehlt.');
  const master = await gcal(acc, evPath(calId, seriesId!));
  const masterStartDate: string = master.start?.date ?? String(master.start?.dateTime ?? '').slice(0, 10);
  const delta = dayDiff(origStartDate, e.startDate);
  const span = dayDiff(e.startDate, e.endDate);
  const newStart = shiftDate(masterStartDate, delta);
  Object.assign(patch, googleTimes({ ...e, startDate: newStart, endDate: shiftDate(newStart, span) }));
  if (e.repeat !== undefined) {
    const keep = (master.recurrence ?? []).filter((x: string) => !x.startsWith('RRULE:'));
    patch.recurrence = e.repeat ? [...keep, repeatToRule(e.repeat, e.allDay)] : [];
  }
  const q = guests(master);
  await gcal(acc, evPath(calId, seriesId!) + q, { method: 'PATCH', body: patch });
  return json({ ok: true });
}

async function actDelete(user: { id: string }, body: any): Promise<Response> {
  const calId = String(body?.calendarId ?? '');
  const acc = await writableAccount(user, calId);
  const seriesId = body?.recurringEventId ? String(body.recurringEventId) : null;
  const id = body?.scope === 'all' && seriesId ? seriesId : String(body?.eventId ?? '');
  try {
    // Gäste bekommen eine Absage (ohne Gäste verschickt Google nichts)
    await gcal(acc, evPath(calId, id) + '?sendUpdates=all', { method: 'DELETE' });
  } catch (err) {
    if (!(err instanceof HttpError && err.status === 404)) throw err; // schon weg = ok
  }
  return json({ ok: true });
}

// ---------- Google-ToDos (Google Tasks, v0.35) ----------
// Nur die eigenen ToDos der angemeldeten Person: Es wird immer das EIGENE Google-Konto benutzt,
// nie das eines anderen Familienmitglieds. Die ToDos landen nicht in der gemeinsamen Datenbank.
export interface GTask {
  id: string;
  listId: string;
  title: string;
  notes: string;
  due: string | null; // JJJJ-MM-TT
  done: boolean;
  completedAt: string | null;
  updated: string | null;
}

/** Fehlt die Erlaubnis oder ist Google Tasks im Cloud-Projekt ausgeschaltet? */
class TasksState extends Error {
  constructor(public state: 'scope' | 'disabled') {
    super(state);
  }
}

async function gtasks(acc: Account, path: string, init: { method?: string; body?: unknown } = {}): Promise<any> {
  const tok = await accessToken(acc);
  const method = init.method ?? 'GET';
  const headers: Record<string, string> = { Authorization: `Bearer ${tok}` };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(GTASKS + path, { method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  const text = await res.text();
  if (res.status === 401) throw new HttpError(409, `Die Verbindung zu Google (${acc.google_email ?? 'Konto'}) ist abgelaufen. Bitte neu verbinden.`);
  if (res.status === 403) {
    if (/SERVICE_DISABLED|accessNotConfigured|has not been used|is disabled/i.test(text)) throw new TasksState('disabled');
    if (/SCOPE_INSUFFICIENT|insufficient/i.test(text)) throw new TasksState('scope');
    throw new HttpError(403, 'Google erlaubt den Zugriff auf diese ToDo-Liste nicht.');
  }
  if (res.status === 404 || res.status === 410) throw new HttpError(404, 'Dieses ToDo gibt es in Google nicht mehr.');
  if (res.status === 400) throw new HttpError(400, 'Google hat die Angaben nicht angenommen.');
  if (!res.ok) throw new HttpError(502, `Google antwortet nicht richtig (${res.status}).`);
  return text ? JSON.parse(text) : null;
}

export function simplifyTask(t: any, listId: string): GTask | null {
  if (!t || t.deleted || !t.id) return null;
  const title = String(t.title ?? '').trim();
  if (!title && !t.notes) return null; // leere Zeilen, die Google beim Erfassen anlegt
  return {
    id: t.id,
    listId,
    title: title || '(ohne Titel)',
    notes: String(t.notes ?? '').slice(0, 4000),
    due: typeof t.due === 'string' ? t.due.slice(0, 10) : null,
    done: t.status === 'completed',
    completedAt: t.completed ?? null,
    updated: t.updated ?? null,
  };
}

const taskPath = (listId: string, taskId?: string) =>
  `/lists/${encodeURIComponent(listId)}/tasks` + (taskId ? `/${encodeURIComponent(taskId)}` : '');

/** Alle Listen und ToDos der eigenen Person (erledigte der letzten 30 Tage). */
async function actTasks(user: { id: string }): Promise<Response> {
  const acc = await getAccount(user.id);
  if (!acc) return json({ state: 'none' });
  try {
    const l = await gtasks(acc, '/users/@me/lists?maxResults=100');
    const lists = (l?.items ?? []).map((x: any) => ({ id: String(x.id), title: String(x.title ?? 'Liste') }));
    const tasks: GTask[] = [];
    const since = new Date(Date.now() - 30 * 86400000).toISOString();
    // Offene ToDos (alle) und erledigte der letzten 30 Tage getrennt holen:
    // «completedMin» würde sonst die offenen ausfiltern.
    const queries = [
      { maxResults: '100', showCompleted: 'false' },
      { maxResults: '100', showCompleted: 'true', showHidden: 'true', completedMin: since },
    ];
    for (const list of lists.slice(0, 20)) {
      for (const base of queries) {
        let page: string | undefined;
        for (let i = 0; i < 5; i++) {
          const q = new URLSearchParams(base);
          if (page) q.set('pageToken', page);
          const b = await gtasks(acc, `${taskPath(list.id)}?${q}`);
          for (const t of b?.items ?? []) {
            const s = simplifyTask(t, list.id);
            if (s && !tasks.some((x) => x.id === s.id)) tasks.push(s);
          }
          page = b?.nextPageToken;
          if (!page) break;
        }
      }
    }
    return json({ state: 'ok', email: acc.google_email, lists, tasks });
  } catch (e) {
    if (e instanceof TasksState) return json({ state: e.state, email: acc.google_email });
    throw e;
  }
}

function taskBody(t: any, partial: boolean): any {
  const out: any = {};
  if (!partial || t?.title !== undefined) {
    const title = String(t?.title ?? '').trim().slice(0, 1000);
    if (!title) throw new HttpError(400, 'Bitte einen Titel eingeben.');
    out.title = title;
  }
  if (!partial || t?.notes !== undefined) out.notes = String(t?.notes ?? '').slice(0, 8000);
  if (!partial || t?.due !== undefined) {
    if (t?.due === null || t?.due === '' || t?.due === undefined) out.due = null;
    else if (isDate(String(t.due))) out.due = `${t.due}T00:00:00.000Z`;
    else throw new HttpError(400, 'Ungültiges Datum.');
  }
  if (t?.done !== undefined) {
    out.status = t.done ? 'completed' : 'needsAction';
    if (!t.done) out.completed = null;
  }
  return out;
}

async function ownTasksAccount(user: { id: string }): Promise<Account> {
  const acc = await getAccount(user.id);
  if (!acc) throw new HttpError(409, 'Noch nicht mit Google verbunden.');
  return acc;
}
const tasksCall = async <T>(f: () => Promise<T>): Promise<T> => {
  try {
    return await f();
  } catch (e) {
    if (e instanceof TasksState)
      throw new HttpError(409, e.state === 'scope' ? 'Für die Google-ToDos bitte Google neu verbinden.' : 'Google Tasks ist im Google-Cloud-Projekt noch nicht eingeschaltet.');
    throw e;
  }
};

async function actTaskCreate(user: { id: string }, body: any): Promise<Response> {
  const acc = await ownTasksAccount(user);
  const listId = String(body?.listId || '@default');
  const b = taskBody(body?.task, false);
  if (body?.task?.done) b.status = 'completed';
  else delete b.status;
  if (b.due === null) delete b.due;
  const t = await tasksCall(() => gtasks(acc, taskPath(listId), { method: 'POST', body: b }));
  return json({ ok: true, task: simplifyTask(t, listId) });
}

async function actTaskUpdate(user: { id: string }, body: any): Promise<Response> {
  const acc = await ownTasksAccount(user);
  const listId = String(body?.listId ?? '');
  const taskId = String(body?.taskId ?? '');
  if (!listId || !taskId) throw new HttpError(400, 'ToDo fehlt.');
  const b = taskBody(body?.task, true);
  const t = await tasksCall(() => gtasks(acc, taskPath(listId, taskId), { method: 'PATCH', body: b }));
  return json({ ok: true, task: simplifyTask(t, listId) });
}

async function actTaskDelete(user: { id: string }, body: any): Promise<Response> {
  const acc = await ownTasksAccount(user);
  const listId = String(body?.listId ?? '');
  const taskId = String(body?.taskId ?? '');
  if (!listId || !taskId) throw new HttpError(400, 'ToDo fehlt.');
  try {
    await tasksCall(() => gtasks(acc, taskPath(listId, taskId), { method: 'DELETE' }));
  } catch (e) {
    if (!(e instanceof HttpError && e.status === 404)) throw e; // schon weg = ok
  }
  return json({ ok: true });
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);
  try {
    if (req.method === 'GET') return await actCallback(url);
    if (req.method !== 'POST') return json({ error: 'Nicht erlaubt.' }, 405);
    const user = await currentUser(req);
    const body = await req.json().catch(() => ({}));
    switch (body?.action) {
      case 'connect':
        return await actConnect(user, body);
      case 'status':
        return await actStatus(user);
      case 'calendars':
        return await actCalendars(user);
      case 'select':
        return await actSelect(user, body);
      case 'disconnect':
        return await actDisconnect(user);
      case 'events':
        return await actEvents(user, body);
      case 'create':
        return await actCreate(user, body);
      case 'update':
        return await actUpdate(user, body);
      case 'delete':
        return await actDelete(user, body);
      case 'master':
        return await actMaster(user, body);
      case 'tasks':
        return await actTasks(user);
      case 'taskCreate':
        return await actTaskCreate(user, body);
      case 'taskUpdate':
        return await actTaskUpdate(user, body);
      case 'taskDelete':
        return await actTaskDelete(user, body);
      default:
        return json({ error: 'Unbekannte Aktion.' }, 400);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    return json({ error: 'Unerwarteter Fehler in der Kalender-Funktion.' }, 500);
  }
}

if (typeof Deno !== 'undefined') Deno.serve(handler);
