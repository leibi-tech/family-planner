// Verbindung zu Supabase (Phase 2) – ohne Zusatzbibliothek, direkt über die Web-Schnittstelle.
// Die Adresse und der «publishable»-Schlüssel sind öffentlich gedacht; geschützt wird über
// die Sicherheitsregeln in der Datenbank (siehe supabase/schema.sql).
import { getMeta, setMeta } from './db';

declare const __SUPABASE_URL__: string;
declare const __SUPABASE_KEY__: string;
export const SUPABASE_URL = __SUPABASE_URL__;
const KEY = __SUPABASE_KEY__;

export interface Session {
  access_token: string;
  refresh_token: string;
  expires_at: number; // Sekunden seit 1970
  user: { id: string; email: string };
}

export interface Household {
  id: string;
  name: string;
  invite_code?: string | null; // nur für Admins (separat abgefragt)
}

export type Role = 'owner' | 'admin' | 'member';
export interface Membership {
  role: Role;
  person_id: string | null;
}
export interface Member {
  user_id: string;
  role: Role;
  person_id: string | null;
  email: string | null; // nur für Admins sichtbar
  joined_at: string;
}

export class CloudError extends Error {}

let session: Session | null | undefined;
const listeners = new EventTarget();
export const onSessionChange = (fn: () => void) => {
  listeners.addEventListener('change', fn);
  return () => listeners.removeEventListener('change', fn);
};

async function saveSession(s: Session | null) {
  session = s;
  await setMeta('session', s ?? undefined);
  listeners.dispatchEvent(new Event('change'));
}

export async function getSession(): Promise<Session | null> {
  if (session === undefined) session = (await getMeta<Session>('session')) ?? null;
  return session;
}

/** Übersetzt Fehlermeldungen von Supabase in verständliches Deutsch. */
function niceError(status: number, body: any): string {
  const msg = String(body?.msg ?? body?.message ?? body?.error_description ?? body?.error ?? '');
  const code = String(body?.error_code ?? body?.code ?? '');
  if (code === 'invalid_credentials' || /invalid login/i.test(msg)) return 'E-Mail oder Passwort stimmt nicht.';
  if (code === 'user_already_exists' || /already registered/i.test(msg)) return 'Für diese E-Mail gibt es schon ein Konto. Bitte «Anmelden» wählen.';
  if (code === 'same_password' || /different from the old password/i.test(msg)) return 'Das neue Passwort muss anders sein als das bisherige.';
  if (code === 'weak_password' || /password should be/i.test(msg)) return 'Das Passwort ist zu kurz (mindestens 6, besser 8 Zeichen).';
  if (code === 'email_address_invalid' || /email.*invalid/i.test(msg)) return 'Diese E-Mail-Adresse ist ungültig.';
  if (code === 'email_not_confirmed') return 'Die E-Mail ist noch nicht bestätigt (in Supabase «Confirm email» ausschalten).';
  if (/Code ungültig|Code oder Name falsch/.test(msg)) return 'Code oder Name falsch.';
  if (/owner_id/i.test(msg))
    return 'Die Datenbank ist noch nicht auf dem neusten Stand: bitte «update-0.10.sql» in Supabase ausführen (private ToDos).';
  if (/push_/.test(msg) && /schema cache|Could not find the function/i.test(msg))
    return 'Die Datenbank ist noch nicht auf dem neusten Stand: bitte «update-0.38.sql» in Supabase ausführen (Meldungen).';
  if (/schema cache|Could not find the function/i.test(msg))
    return 'Die Datenbank ist noch nicht auf dem neusten Stand: bitte «update-0.8.sql» in Supabase ausführen.';
  if (/function was not found|not_found/i.test(msg + code) && status === 404)
    return 'Der Link-Import ist in Supabase noch nicht eingerichtet (Funktion «rezept-import» fehlt).';
  if (status === 429) return 'Zu viele Versuche. Bitte kurz warten.';
  return msg || `Fehler ${status}`;
}

async function call(path: string, init: RequestInit & { auth?: boolean } = {}): Promise<any> {
  const headers: Record<string, string> = { apikey: KEY, 'Content-Type': 'application/json', ...(init.headers as any) };
  if (init.auth !== false) {
    const s = await validSession();
    headers.Authorization = `Bearer ${s.access_token}`;
  }
  let res: Response;
  try {
    res = await fetch(SUPABASE_URL + path, { ...init, headers });
  } catch {
    throw new CloudError('Keine Verbindung zum Internet.');
  }
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    if (res.status === 401 && init.auth !== false) {
      // Sitzung ungültig geworden
      await saveSession(null);
    }
    throw new CloudError(niceError(res.status, body));
  }
  return body;
}

function toSession(b: any): Session {
  return {
    access_token: b.access_token,
    refresh_token: b.refresh_token,
    expires_at: b.expires_at ?? Math.floor(Date.now() / 1000) + (b.expires_in ?? 3600),
    user: { id: b.user.id, email: b.user.email },
  };
}

let refreshing: Promise<Session> | null = null;

async function validSession(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new CloudError('Nicht angemeldet.');
  if (s.expires_at - 60 > Date.now() / 1000) return s;
  if (!refreshing) {
    refreshing = call('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      auth: false,
      body: JSON.stringify({ refresh_token: s.refresh_token }),
    })
      .then(async (b) => {
        const ns = toSession(b);
        await saveSession(ns);
        return ns;
      })
      .finally(() => (refreshing = null));
  }
  return refreshing;
}

export async function signUp(email: string, password: string): Promise<void> {
  const b = await call('/auth/v1/signup', { method: 'POST', auth: false, body: JSON.stringify({ email, password }) });
  if (!b?.access_token) throw new CloudError('Konto erstellt, aber in Supabase ist «Confirm email» noch eingeschaltet.');
  await saveSession(toSession(b));
}

export async function signIn(email: string, password: string): Promise<void> {
  const b = await call('/auth/v1/token?grant_type=password', {
    method: 'POST',
    auth: false,
    body: JSON.stringify({ email, password }),
  });
  await saveSession(toSession(b));
}

/** Passwort ändern (angemeldet): prüft zuerst das bisherige Passwort, setzt dann das neue. */
export async function changePassword(current: string, next: string): Promise<void> {
  const s = await validSession();
  let b: any;
  try {
    b = await call('/auth/v1/token?grant_type=password', {
      method: 'POST',
      auth: false,
      body: JSON.stringify({ email: s.user.email, password: current }),
    });
  } catch (e) {
    if (e instanceof CloudError && /E-Mail oder Passwort stimmt nicht/.test(e.message))
      throw new CloudError('Das bisherige Passwort stimmt nicht.');
    throw e;
  }
  await saveSession(toSession(b));
  await call('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password: next }) });
}

export async function signOut(): Promise<void> {
  // Dieses Handy soll keine Meldungen mehr für dieses Konto bekommen
  const reg = await getMeta<string>('pushRegistered');
  if (reg) {
    try {
      await pushUnregister(reg.split('|')[0]);
    } catch {
      /* offline – egal */
    }
    await setMeta('pushRegistered', undefined);
  }
  try {
    await call('/auth/v1/logout', { method: 'POST' });
  } catch {
    /* offline oder schon abgemeldet – egal */
  }
  await saveSession(null);
}

export async function myHouseholds(): Promise<Household[]> {
  return call('/rest/v1/households?select=id,name&order=created_at.asc');
}

const rpc = (fn: string, args: Record<string, unknown>) =>
  call('/rest/v1/rpc/' + fn, { method: 'POST', body: JSON.stringify(args) });

export async function myMembership(householdId: string): Promise<Membership | null> {
  const rows: Membership[] = await rpc('my_membership', { p_household: householdId });
  return rows?.[0] ?? null;
}
export const claimPerson = (h: string, personId: string) => rpc('claim_person', { p_household: h, p_person: personId });
export const householdMembers = (h: string): Promise<Member[]> => rpc('household_members', { p_household: h });
export const setMemberRole = (h: string, user: string, role: 'admin' | 'member') =>
  rpc('set_member_role', { p_household: h, p_user: user, p_role: role });
export const assignPerson = (h: string, user: string, personId: string) =>
  rpc('assign_person', { p_household: h, p_user: user, p_person: personId });
export const removeMember = (h: string, user: string) => rpc('remove_member', { p_household: h, p_user: user });
export const getInviteCode = (h: string): Promise<string> => rpc('get_invite_code', { p_household: h });
export const newInviteCode = (h: string): Promise<string> => rpc('new_invite_code', { p_household: h });

// ---------- Push-Nachrichten (v0.38, E60) ----------
export interface PushSettings {
  todos?: boolean; // Neues ToDo für mich (fehlt = ein)
  events?: boolean; // Neuer Termin mit mir (v0.39, fehlt = ein)
  eventsOthers?: boolean; // Termine der anderen Erwachsenen (v0.39.1, fehlt = ein)
}
export const pushRegister = (h: string, token: string) => rpc('push_register', { p_household: h, p_token: token });
export const pushUnregister = (token: string) => rpc('push_unregister', { p_token: token });
export const pushGetSettings = (): Promise<PushSettings> => rpc('push_get_settings', {}).then((r) => r ?? {});
export const pushSetSettings = (s: PushSettings): Promise<PushSettings> => rpc('push_set_settings', { p_settings: s });
export async function pushTest(): Promise<{ devices: number; sent: number }> {
  try {
    return await call('/functions/v1/push', { method: 'POST', body: JSON.stringify({ action: 'test' }) });
  } catch (e) {
    if (e instanceof CloudError && /rezept-import|function was not found|Fehler 404/i.test(e.message))
      throw new CloudError('Die Funktion «push» ist in Supabase noch nicht eingerichtet (Anleitung AM).');
    throw e;
  }
}

export async function createHousehold(name: string): Promise<Household> {
  return call('/rest/v1/rpc/create_household', { method: 'POST', body: JSON.stringify({ p_name: name }) });
}

export async function joinHousehold(code: string, name: string): Promise<Household> {
  return call('/rest/v1/rpc/join_household', { method: 'POST', body: JSON.stringify({ p_code: code, p_name: name }) });
}

export interface CloudRecord {
  household_id: string;
  store: string;
  id: string;
  data: any;
  updated_at: number;
  deleted: boolean;
  owner_id?: string | null; // nur bei privaten Einträgen: Konto, das sie sehen darf
  server_updated_at?: string;
}

export async function pushRecords(rows: CloudRecord[]): Promise<void> {
  for (let i = 0; i < rows.length; i += 200) {
    await call('/rest/v1/records', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(rows.slice(i, i + 200)),
    });
  }
}

/** Holt bestimmte Einträge einer Art vom Server (z.B. um eine Liste vor dem Hochladen zusammenzuführen). */
export async function fetchRecords(householdId: string, store: string, ids: string[]): Promise<CloudRecord[]> {
  const out: CloudRecord[] = [];
  for (let i = 0; i < ids.length; i += 40) {
    const list = ids.slice(i, i + 40).map((id) => `"${id}"`).join(',');
    const page: CloudRecord[] = await call(
      `/rest/v1/records?select=store,id,data,updated_at,deleted&household_id=eq.${householdId}&store=eq.${encodeURIComponent(store)}&id=in.(${encodeURIComponent(list)})`,
    );
    out.push(...page);
  }
  return out;
}

/** Holt alle Einträge, die seit «since» auf dem Server geändert wurden (seitenweise). */
export async function pullRecords(householdId: string, since: string | null): Promise<CloudRecord[]> {
  const out: CloudRecord[] = [];
  let cursor = since;
  for (;;) {
    const filter = cursor ? `&server_updated_at=gt.${encodeURIComponent(cursor)}` : '';
    const page: CloudRecord[] = await call(
      `/rest/v1/records?select=store,id,data,updated_at,deleted,server_updated_at&household_id=eq.${householdId}${filter}&order=server_updated_at.asc&limit=500`,
    );
    out.push(...page);
    if (page.length < 500) break;
    cursor = page[page.length - 1].server_updated_at!;
  }
  return out;
}

// ---------- Menü-Import per Link (Supabase-Funktion «rezept-import») ----------
export interface WebRecipe {
  name: string;
  ingredients: string[];
  yield: string | null;
  instructions: string[];
  url: string;
}

export async function fetchRecipeFromUrl(url: string): Promise<WebRecipe> {
  if (!(await getSession())) throw new CloudError('Der Import per Link braucht ein Konto. Melde dich unter «Familie» an oder kopiere den Rezepttext.');
  return call('/functions/v1/rezept-import', { method: 'POST', body: JSON.stringify({ url }) });
}

// ---------- Kalender (Supabase-Funktion «google-kalender») ----------
export async function calendarCall<T = any>(action: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!(await getSession())) throw new CloudError('Der Kalender braucht ein Konto. Melde dich unter «Familie» → «Gemeinsam nutzen» an.');
  try {
    return await call('/functions/v1/google-kalender', { method: 'POST', body: JSON.stringify({ action, ...args }) });
  } catch (e) {
    if (e instanceof CloudError && /rezept-import|function was not found|Fehler 404/i.test(e.message))
      throw new CloudError('Der Kalender ist in Supabase noch nicht eingerichtet (Funktion «google-kalender» fehlt).');
    throw e;
  }
}

// ---------- Dokumente: Dateiablage in Supabase Storage (v0.21) ----------
// Ordner im Speicher = Haushalt, darin eine Datei pro Dokument. Nur Mitglieder des Haushalts
// dürfen lesen und schreiben (Regeln in supabase/update-0.21.sql).
export const DOC_BUCKET = 'dokumente';

async function storageCall(path: string, init: RequestInit): Promise<Response> {
  const s = await validSession();
  let res: Response;
  try {
    res = await fetch(SUPABASE_URL + '/storage/v1/object/' + path, {
      ...init,
      headers: { apikey: KEY, Authorization: `Bearer ${s.access_token}`, ...(init.headers as any) },
    });
  } catch {
    throw new CloudError('Keine Verbindung zum Internet.');
  }
  if (res.ok) return res;
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* keine Angaben */
  }
  const msg = String(body?.message ?? body?.error ?? '');
  if (/bucket not found/i.test(msg) || /row-level security|violates|Unauthorized/i.test(msg) || res.status === 403)
    throw new CloudError('Die Dokumenten-Ablage ist in Supabase noch nicht eingerichtet: bitte «update-0.21.sql» und «update-0.22.sql» ausführen (Anleitung Y).');
  if (/exceeded the maximum|too large|Payload too large/i.test(msg) || res.status === 413) throw new CloudError('Die Datei ist zu gross (höchstens 20 MB).');
  if (/mime type|invalid_mime/i.test(msg)) throw new CloudError('Diese Art Datei kann nicht gespeichert werden (nur PDF und Fotos).');
  if (res.status === 404 || /not found/i.test(msg)) throw new CloudError('Die Datei gibt es in der Ablage nicht (mehr).');
  throw new CloudError(msg || `Fehler ${res.status}`);
}

const encPath = (p: string) => p.split('/').map(encodeURIComponent).join('/');

export async function uploadDocFile(path: string, blob: Blob): Promise<void> {
  await storageCall(`${DOC_BUCKET}/${encPath(path)}`, {
    method: 'POST',
    headers: { 'Content-Type': blob.type || 'application/octet-stream', 'x-upsert': 'true', 'cache-control': '3600' },
    body: blob,
  });
}

export async function downloadDocFile(path: string): Promise<Blob> {
  const res = await storageCall(`authenticated/${DOC_BUCKET}/${encPath(path)}`, { method: 'GET' });
  return res.blob();
}

export async function deleteDocFiles(paths: string[]): Promise<void> {
  if (!paths.length) return;
  await storageCall(DOC_BUCKET, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) });
}
