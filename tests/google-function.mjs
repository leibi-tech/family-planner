// Test der Supabase-Funktion «google-kalender» mit gefälschtem Google und gefälschter Datenbank.
// Aufruf: node tests/google-function.mjs
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'gk-'));
await build({
  entryPoints: ['supabase/functions/google-kalender/index.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: join(dir, 'f.mjs'),
  logLevel: 'error',
});

Object.assign(process.env, {
  SUPABASE_URL: 'https://sb.test',
  SUPABASE_SERVICE_ROLE_KEY: 'eyJservice',
  GOOGLE_CLIENT_ID: 'cid',
  GOOGLE_CLIENT_SECRET: 'csecret',
});

// ---- gefälschte Welt ----
const users = { 'tok-tobias': { id: 'u-tobias', email: 't@x.ch' }, 'tok-thadea': { id: 'u-thadea', email: 'th@x.ch' }, 'tok-fremd': { id: 'u-fremd', email: 'f@x.ch' } };
const members = [
  { household_id: 'H1', user_id: 'u-tobias', person_id: 'p-tobias' },
  { household_id: 'H1', user_id: 'u-thadea', person_id: 'p-thadea' },
  { household_id: 'H2', user_id: 'u-fremd', person_id: 'p-fremd' },
];
let accounts = [];
const google = {
  codes: { 'code-t': { email: 'tobias@gmail.com', refresh: 'rt-t' }, 'code-th': { email: 'thadea@gmail.com', refresh: 'rt-th' } },
  refresh: { 'rt-t': 'at-t', 'rt-th': 'at-th' },
  revoked: [],
  calendars: {
    'at-t': [
      { id: 'tobias@gmail.com', summary: 'Tobias', accessRole: 'owner', primary: true },
      { id: 'familie@group', summary: 'Familie', accessRole: 'owner' },
    ],
    'at-th': [
      { id: 'thadea@gmail.com', summary: 'Thadea', accessRole: 'owner', primary: true },
      { id: 'familie@group', summary: 'Familie', accessRole: 'writer' },
    ],
  },
  events: {
    'tobias@gmail.com': [
      { id: 'e1', summary: 'Hockey', start: { dateTime: '2026-10-27T19:00:00+01:00' }, end: { dateTime: '2026-10-27T21:00:00+01:00' }, htmlLink: 'L1' },
      { id: 'e0', status: 'cancelled', start: { dateTime: '2026-10-28T19:00:00+01:00' } },
    ],
    'thadea@gmail.com': [{ id: 'e2', summary: 'Yoga', start: { dateTime: '2026-10-27T19:30:00+01:00' }, end: { dateTime: '2026-10-27T20:30:00+01:00' } }],
    'familie@group': [{ id: 'e3', summary: 'Ferien', start: { date: '2026-10-30' }, end: { date: '2026-11-02' }, recurringEventId: null }],
  },
  eventCalls: [],
  writes: [],
  readonly: [],
  masters: {},
};

const gtasks = { calls: [], mode: {}, lists: {}, items: {} }; // gefälschtes Google Tasks
// Meldungen (v0.39): Personen im Haushalt H1, Kennwort der Funktion «push», Aufrufe an «push»
const personRecs = [
  { household_id: 'H1', store: 'persons', deleted: 'false', id: 'p-tobias', data: { name: 'Tobias' } },
  { household_id: 'H1', store: 'persons', deleted: 'false', id: 'p-thadea', data: { name: 'Thadea', email: null } },
  { household_id: 'H1', store: 'persons', deleted: 'false', id: 'p-kind1', data: { name: 'Kind 1' } },
];
const pushCalls = [];
let pushFail = false;
const R = (body, status = 200, headers = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers });
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  const method = init.method || 'GET';
  const h = init.headers || {};
  if (url.host === 'sb.test' && url.pathname === '/auth/v1/user') {
    const u = users[(h.Authorization || '').replace('Bearer ', '')];
    return u ? R(u) : R({}, 401);
  }
  if (url.host === 'sb.test' && url.pathname.startsWith('/rest/v1/')) {
    if (h.apikey !== 'eyJservice' || h.Authorization !== 'Bearer eyJservice') return R({ message: 'no' }, 401);
    const table = url.pathname.split('/').pop();
    const f = (rows) =>
      rows.filter((r) =>
        [...url.searchParams].every(([k, v]) => ['select', 'on_conflict'].includes(k) || String(r[k]) === v.replace(/^eq\./, '')),
      );
    if (table === 'members') return R(f(members));
    if (table === 'records') return R(f(personRecs).map(({ id, data }) => ({ id, data })));
    if (table === 'push_config') return R([{ url: 'https://sb.test/functions/v1/push', secret: 'pushgeheim' }]);
    if (table === 'google_accounts') {
      if (method === 'GET') return R(f(accounts));
      const b = init.body ? JSON.parse(init.body) : null;
      if (method === 'POST') {
        accounts = accounts.filter((a) => a.user_id !== b.user_id);
        accounts.push({ calendars: [], ...b });
        return R(null, 201);
      }
      if (method === 'PATCH') {
        f(accounts).forEach((a) => Object.assign(a, b));
        return R(null, 204);
      }
      if (method === 'DELETE') {
        const del = new Set(f(accounts));
        accounts = accounts.filter((a) => !del.has(a));
        return R(null, 204);
      }
    }
  }
  if (url.href === 'https://sb.test/functions/v1/push') {
    if (pushFail) throw new Error('push nicht erreichbar');
    pushCalls.push({ secret: h['x-fp-push'], ...JSON.parse(init.body) });
    return R({ sent: 1 });
  }
  if (url.href.startsWith('https://oauth2.googleapis.com/token')) {
    const p = new URLSearchParams(init.body.toString());
    if (p.get('client_secret') !== 'csecret') return R({ error: 'invalid_client' }, 401);
    if (p.get('grant_type') === 'authorization_code') {
      const c = google.codes[p.get('code')];
      if (!c) return R({ error: 'invalid_grant' }, 400);
      if (p.get('redirect_uri') !== 'https://sb.test/functions/v1/google-kalender') return R({ error: 'redirect_uri_mismatch' }, 400);
      const idt = 'x.' + Buffer.from(JSON.stringify({ email: c.email })).toString('base64url') + '.y';
      return R({ access_token: google.refresh[c.refresh], refresh_token: c.refresh, expires_in: 3600, id_token: idt, scope: 'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly' });
    }
    const at = google.refresh[p.get('refresh_token')];
    return at ? R({ access_token: at, expires_in: 3600 }) : R({ error: 'invalid_grant' }, 400);
  }
  if (url.href.startsWith('https://oauth2.googleapis.com/revoke')) {
    google.revoked.push(url.searchParams.get('token'));
    return R({});
  }
  if (url.host === 'tasks.googleapis.com') {
    const at = (h.Authorization || '').replace('Bearer ', '');
    gtasks.calls.push({ at, method, path: url.pathname, q: Object.fromEntries(url.searchParams), body: init.body ? JSON.parse(init.body) : null });
    if (gtasks.mode[at] === 'scope') return R({ error: { status: 'PERMISSION_DENIED', details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } }, 403);
    if (gtasks.mode[at] === 'disabled') return R({ error: { status: 'PERMISSION_DENIED', details: [{ reason: 'SERVICE_DISABLED' }] } }, 403);
    if (url.pathname === '/tasks/v1/users/@me/lists') return R({ items: gtasks.lists[at] ?? [] });
    const m = url.pathname.match(/^\/tasks\/v1\/lists\/([^/]+)\/tasks(?:\/([^/]+))?$/);
    if (m) {
      const list = decodeURIComponent(m[1]);
      const items = (gtasks.items[at + '|' + list] ??= []);
      const id = m[2] && decodeURIComponent(m[2]);
      if (method === 'GET') {
        const showCompleted = url.searchParams.get('showCompleted') !== 'false';
        const cmin = url.searchParams.get('completedMin');
        return R({ items: items.filter((t) => (t.status === 'completed' ? showCompleted && (!cmin || t.completed >= cmin) : !cmin)) });
      }
      const body = init.body ? JSON.parse(init.body) : null;
      if (method === 'POST') { const t = { id: 'nt' + gtasks.calls.length, status: 'needsAction', ...body }; items.push(t); return R(t); }
      const t = items.find((x) => x.id === id);
      if (!t) return R({}, 404);
      if (method === 'PATCH') { Object.assign(t, body); if (body.status === 'completed') t.completed = new Date().toISOString(); return R(t); }
      if (method === 'DELETE') { items.splice(items.indexOf(t), 1); return new Response(null, { status: 204 }); }
    }
  }
  if (url.host === 'www.googleapis.com') {
    const at = (h.Authorization || '').replace('Bearer ', '');
    if (!google.calendars[at]) return R({}, 401);
    if (url.pathname.endsWith('/users/me/calendarList')) return R({ items: google.calendars[at] });
    const w = url.pathname.match(/\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/);
    if (w && method !== 'GET' || (w && w[2])) {
      const cal = decodeURIComponent(w[1]);
      if (!google.calendars[at].some((c) => c.id === cal)) return R({}, 404);
      if (google.readonly.includes(cal + '|' + at)) return R({}, 403);
      const list = (google.events[cal] ??= []);
      const id = w[2] && decodeURIComponent(w[2]);
      const body = init.body ? JSON.parse(init.body) : null;
      google.writes.push({ method, cal, id, body, q: url.search });
      if (method === 'POST') { const ne = { id: 'new' + google.writes.length, ...body }; list.push(ne); return R(ne); }
      const cur = list.find((e) => e.id === id) ?? google.masters[id];
      if (!cur) return R({}, 404);
      if (method === 'GET') return R(cur);
      if (method === 'PATCH') { Object.assign(cur, body); return R(cur); }
      if (method === 'DELETE') { google.events[cal] = list.filter((e) => e.id !== id); delete google.masters[id]; return new Response(null, { status: 204 }); }
    }
    const m = url.pathname.match(/\/calendars\/(.+)\/events$/);
    if (m) {
      const cal = decodeURIComponent(m[1]);
      if (!google.calendars[at].some((c) => c.id === cal)) return R({}, 404);
      google.eventCalls.push({ cal, at, timeMin: url.searchParams.get('timeMin') });
      return R({ items: google.events[cal] ?? [] });
    }
  }
  throw new Error('Unerwarteter Aufruf: ' + method + ' ' + url.href);
};

const { handler } = await import(join(dir, 'f.mjs'));
const post = async (tok, body) => {
  const res = await handler(
    new Request('https://sb.test/functions/v1/google-kalender', {
      method: 'POST',
      headers: { authorization: tok ? `Bearer ${tok}` : '', apikey: 'pub', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, body: await res.json() };
};
const get = async (q) => handler(new Request('https://sb.test/functions/v1/google-kalender?' + q, { method: 'GET' }));

let fails = 0;
const ok = (cond, msg) => {
  console.log((cond ? 'OK   ' : 'FAIL ') + msg);
  if (!cond) fails++;
};
const APP = 'https://leibi-tech.github.io/family-planner/';

// 1) ohne Anmeldung
ok((await post(null, { action: 'status' })).status === 401, 'ohne Anmeldung → 401');
// 2) Status: nicht verbunden
ok((await post('tok-tobias', { action: 'status' })).body.connected === false, 'Status: noch nicht verbunden');
// 3) Connect: fremder Haushalt verboten, falsche Rücksprung-Adresse verboten
ok((await post('tok-fremd', { action: 'connect', household: 'H1', returnUrl: APP })).status === 403, 'fremder Haushalt → 403');
ok((await post('tok-tobias', { action: 'connect', household: 'H1', returnUrl: 'https://boese.example/' })).status === 400, 'fremde Rücksprung-Adresse → 400');
const c = await post('tok-tobias', { action: 'connect', household: 'H1', returnUrl: APP + '#x' });
const gurl = new URL(c.body.url);
ok(gurl.host === 'accounts.google.com' && gurl.searchParams.get('access_type') === 'offline' && gurl.searchParams.get('prompt') === 'consent', 'Connect liefert Google-Adresse (offline, consent)');
ok(gurl.searchParams.get('redirect_uri') === 'https://sb.test/functions/v1/google-kalender', 'Rücksprung zur Funktion');
const state = gurl.searchParams.get('state');

// 4) Callback mit gefälschtem state → abgelehnt
const bad = await get('code=code-t&state=' + encodeURIComponent(state.replace(/.$/, (x) => (x === 'A' ? 'B' : 'A'))));
ok(bad.status === 400, 'manipulierter state → abgelehnt');
// 5) Abbruch bei Google
const ab = await get('error=access_denied&state=' + encodeURIComponent(state));
ok(ab.status === 302 && ab.headers.get('location') === APP + '#kalender=abgebrochen', 'Abbruch → zurück in die App mit «abgebrochen»');
// 6) Callback ok
const cb = await get('code=code-t&state=' + encodeURIComponent(state));
ok(cb.status === 302 && cb.headers.get('location') === APP + '#kalender=ok', 'Callback → zurück in die App mit «ok»');
ok(accounts.length === 1 && accounts[0].refresh_token === 'rt-t' && accounts[0].google_email === 'tobias@gmail.com', 'Schlüssel und E-Mail gespeichert');

// 7) Kalenderliste und Auswahl
const cl = await post('tok-tobias', { action: 'calendars' });
ok(cl.body.calendars.length === 2 && cl.body.calendars[0].primary, 'Kalenderliste von Google');
await post('tok-tobias', { action: 'select', calendars: [{ id: 'tobias@gmail.com', name: 'Tobias', kind: 'own' }, { id: 'familie@group', name: 'Familie', kind: 'family' }, { id: 'x', kind: 'böse' }] });
ok(accounts[0].calendars.length === 2, 'Auswahl gespeichert (Ungültiges ignoriert)');
const st = await post('tok-tobias', { action: 'status' });
ok(st.body.connected && st.body.email === 'tobias@gmail.com' && !('refresh_token' in st.body), 'Status ohne Schlüssel');

// 8) Thadea verbindet sich auch
const c2 = await post('tok-thadea', { action: 'connect', household: 'H1', returnUrl: APP });
await get('code=code-th&state=' + encodeURIComponent(new URL(c2.body.url).searchParams.get('state')));
await post('tok-thadea', { action: 'select', calendars: [{ id: 'thadea@gmail.com', name: 'Thadea', kind: 'own' }, { id: 'familie@group', name: 'Familie', kind: 'family' }] });

// 9) Termine holen (aus Sicht Thadea)
google.eventCalls.length = 0;
const ev = await post('tok-thadea', { action: 'events', household: 'H1', from: '2026-10-01T00:00:00Z', to: '2026-12-01T00:00:00Z' });
ok(ev.status === 200, 'Termine: Status 200');
ok(ev.body.events.length === 3, 'drei Termine (abgesagter weggelassen, Familienkalender nur einmal)');
const fam = google.eventCalls.filter((x) => x.cal === 'familie@group');
ok(fam.length === 1 && fam[0].at === 'at-th', 'Familienkalender einmal, mit eigenem Zugang gelesen');
const cals = Object.fromEntries(ev.body.calendars.map((x) => [x.id, x]));
ok(cals['tobias@gmail.com'].personId === 'p-tobias' && !cals['tobias@gmail.com'].mine, 'Kalender Tobias → Person Tobias, nicht «meiner»');
ok(cals['thadea@gmail.com'].mine && cals['familie@group'].kind === 'family', 'eigener Kalender und Familienkalender erkannt');
const ferien = ev.body.events.find((e) => e.id === 'e3');
ok(ferien.allDay && ferien.start === '2026-10-30' && ferien.end === '2026-11-02', 'Ganztägiger Termin richtig');
const hockey = ev.body.events.find((e) => e.id === 'e1');
ok(hockey.start === '2026-10-27T19:00:00+01:00' && hockey.title === 'Hockey' && hockey.link === 'L1', 'Termin mit Zeit');

// 10) Fremder Haushalt kann keine Termine holen
ok((await post('tok-fremd', { action: 'events', household: 'H1', from: '2026-10-01T00:00:00Z', to: '2026-12-01T00:00:00Z' })).status === 403, 'fremder Haushalt → keine Termine');
ok((await post('tok-tobias', { action: 'events', household: 'H1', from: '2026-10-01', to: '2028-10-01' })).status === 400, 'zu langer Zeitraum → 400');


// ---------- K2: Termine schreiben ----------
google.writes.length = 0;
ok((await post('tok-fremd', { action: 'create', calendarId: 'tobias@gmail.com', event: {} })).status === 409, 'Erstellen ohne Google-Verbindung → abgelehnt');
ok((await post('tok-tobias', { action: 'create', calendarId: 'thadea@gmail.com', event: { title: 'X', allDay: true, startDate: '2026-11-02', endDate: '2026-11-02' } })).status === 403, 'Termin in Thadeas Kalender erstellen → verboten');
ok((await post('tok-tobias', { action: 'create', calendarId: 'tobias@gmail.com', event: { title: ' ', allDay: true, startDate: '2026-11-02', endDate: '2026-11-02' } })).status === 400, 'ohne Titel → 400');
ok((await post('tok-tobias', { action: 'create', calendarId: 'tobias@gmail.com', event: { title: 'A', allDay: false, startDate: '2026-11-02', endDate: '2026-11-02', startTime: '10:00', endTime: '09:00' } })).status === 400, 'Ende vor Beginn → 400');
let r = await post('tok-tobias', { action: 'create', calendarId: 'tobias@gmail.com', event: { title: '[Kind 1] Zahnarzt', allDay: false, startDate: '2026-11-03', endDate: '2026-11-03', startTime: '14:00', endTime: '15:00', location: 'Weinfelden' } });
let wr = google.writes.at(-1);
ok(r.status === 200 && wr.method === 'POST' && wr.body.start.dateTime === '2026-11-03T14:00:00' && wr.body.start.timeZone === 'Europe/Zurich' && wr.body.summary === '[Kind 1] Zahnarzt' && !('date' in wr.body.start), 'Termin mit Zeit erstellt (Zürcher Zeit, Personen im Titel)');
r = await post('tok-tobias', { action: 'create', calendarId: 'familie@group', event: { title: 'Hockey', allDay: false, startDate: '2026-11-03', endDate: '2026-11-03', startTime: '19:00', endTime: '21:00', repeat: { freq: 'biweekly', until: '2027-03-31' } } });
wr = google.writes.at(-1);
ok(wr.body.recurrence[0] === 'RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20270331T215959Z', 'Serie «alle 2 Wochen bis» als Google-Regel');
await post('tok-tobias', { action: 'create', calendarId: 'familie@group', event: { title: 'Ferien', allDay: true, startDate: '2026-12-24', endDate: '2026-12-26', repeat: { freq: 'yearly' } } });
wr = google.writes.at(-1);
ok(wr.body.start.date === '2026-12-24' && wr.body.end.date === '2026-12-27' && wr.body.recurrence[0] === 'RRULE:FREQ=YEARLY', 'ganztägig: Ende exklusiv (+1 Tag), jährlich');

// Meldung «Neuer Termin» (v0.39): an die Betroffenen ohne den Ersteller, über die Funktion «push»
// v0.39.1: zusätzlich «Termine der anderen» an die übrigen Erwachsenen (Personen mit Konto), nicht bei reinen Kinder-Terminen
const pc = (i) => JSON.stringify(pushCalls[i]?.persons);
ok(pushCalls.length === 4 && pushCalls.every((c) => c.secret === 'pushgeheim' && c.action === 'event' && c.household === 'H1' && c.by === 'p-tobias'), 'Neue Termine lösen Meldungen aus (mit Kennwort, Absender Tobias)');
ok(pc(0) === '["p-kind1"]' && !pushCalls[0].mode && pushCalls[0].title === 'Zahnarzt' && pushCalls[0].when === 'Di 03.11. 14:00' && pushCalls[0].day === '2026-11-03', 'Eigener Kalender «[Kind 1] Zahnarzt»: Kind 1 (ohne Tobias), Titel ohne Namen, «Di 03.11. 14:00»');
ok(pc(1) === '["p-thadea"]' && pushCalls[1].mode === 'others' && pushCalls[1].who === 'Tobias, Kind 1', '… und Thadea als «Termin der anderen» (Tobias, Kind 1)');
ok(pc(2) === '["p-thadea","p-kind1"]' && !pushCalls[2].mode, 'Familienkalender ohne Namen: ganze Familie ausser Tobias, kein «andere»');
ok(pushCalls[3].when === 'Do 24.12. ganztags', 'Ganztägig: «Do 24.12. ganztags»');
pushCalls.length = 0;
await post('tok-tobias', { action: 'create', calendarId: 'tobias@gmail.com', event: { title: 'Arbeit', allDay: true, startDate: '2026-11-09', endDate: '2026-11-09' } });
ok(pushCalls.length === 1 && pc(0) === '["p-thadea"]' && pushCalls[0].mode === 'others' && pushCalls[0].who === 'Tobias', 'Eigener Termin nur für mich: Thadea erfährt es («Tobias»)');
pushCalls.length = 0;
await post('tok-tobias', { action: 'create', calendarId: 'familie@group', event: { title: '(Kind 1) Schwimmen', allDay: true, startDate: '2026-11-09', endDate: '2026-11-09' } });
ok(pushCalls.length === 1 && pc(0) === '["p-kind1"]' && !pushCalls[0].mode, 'Reiner Kinder-Termin: keine Meldung an die anderen Erwachsenen');
pushCalls.length = 0;
await post('tok-tobias', { action: 'create', calendarId: 'familie@group', event: { title: '[Unbekannt] Fest', allDay: true, startDate: '2026-11-09', endDate: '2026-11-09' } });
ok(pc(0) === '["p-thadea","p-kind1"]' && pushCalls[0].title === '[Unbekannt] Fest', 'Unbekannter Name: Titel bleibt, Familienkalender = alle');
pushFail = true;
r = await post('tok-tobias', { action: 'create', calendarId: 'familie@group', event: { title: 'Ausflug', allDay: true, startDate: '2026-11-10', endDate: '2026-11-10' } });
ok(r.status === 200 && r.body.ok, 'Meldung scheitert → Termin trotzdem erstellt');
pushFail = false;
pushCalls.length = 0;

// Einzelnen Termin ändern
const newId = google.writes[google.writes.length - 3].body && google.events['tobias@gmail.com'].find((e) => e.summary === '[Kind 1] Zahnarzt').id;
r = await post('tok-tobias', { action: 'update', calendarId: 'tobias@gmail.com', eventId: newId, scope: 'one', event: { title: 'Zahnarzt', allDay: true, startDate: '2026-11-04', endDate: '2026-11-04', repeat: null } });
wr = google.writes.at(-1);
ok(r.status === 200 && wr.method === 'PATCH' && wr.body.start.date === '2026-11-04' && wr.body.start.dateTime === null && Array.isArray(wr.body.recurrence) && wr.body.recurrence.length === 0, 'Ändern: von Zeit auf ganztägig (dateTime gelöscht)');

// Serie: ein Termin vs. alle
google.masters['serie1'] = { id: 'serie1', summary: 'Turnen', start: { dateTime: '2026-09-01T17:00:00+02:00' }, end: { dateTime: '2026-09-01T18:00:00+02:00' }, recurrence: ['EXDATE;TZID=Europe/Zurich:20261013T170000', 'RRULE:FREQ=WEEKLY;BYDAY=TU'] };
google.events['familie@group'].push({ id: 'serie1_20261103T160000Z', recurringEventId: 'serie1', summary: 'Turnen', start: { dateTime: '2026-11-03T17:00:00+01:00' }, end: { dateTime: '2026-11-03T18:00:00+01:00' } });
const ms = await post('tok-tobias', { action: 'master', calendarId: 'familie@group', eventId: 'serie1' });
ok(ms.body.repeat?.freq === 'weekly' && ms.body.repeat.until === null, 'Wiederholung der Serie gelesen (wöchentlich)');
await post('tok-tobias', { action: 'update', calendarId: 'familie@group', eventId: 'serie1_20261103T160000Z', recurringEventId: 'serie1', scope: 'one', event: { title: 'Turnen fällt aus?', allDay: false, startDate: '2026-11-03', endDate: '2026-11-03', startTime: '17:30', endTime: '18:30' } });
wr = google.writes.at(-1);
ok(wr.id === 'serie1_20261103T160000Z' && !('recurrence' in wr.body), '«Nur diesen»: nur der eine Termin geändert');
await post('tok-tobias', { action: 'update', calendarId: 'familie@group', eventId: 'serie1_20261103T160000Z', recurringEventId: 'serie1', scope: 'all', origStartDate: '2026-11-03', event: { title: 'Turnen', allDay: false, startDate: '2026-11-04', endDate: '2026-11-04', startTime: '18:00', endTime: '19:00', repeat: { freq: 'weekly', until: '2027-06-30' } } });
wr = google.writes.at(-1);
ok(wr.id === 'serie1' && wr.body.start.dateTime === '2026-09-02T18:00:00' && wr.body.end.dateTime === '2026-09-02T19:00:00', '«Alle»: Serie um einen Tag und auf 18:00 verschoben (ab Serienbeginn)');
ok(wr.body.recurrence[0].startsWith('EXDATE') && wr.body.recurrence[1] === 'RRULE:FREQ=WEEKLY;UNTIL=20270630T215959Z', '«Alle»: Ausnahmen behalten, neue Regel');

// Löschen
await post('tok-tobias', { action: 'delete', calendarId: 'familie@group', eventId: 'serie1_20261103T160000Z', recurringEventId: 'serie1', scope: 'one' });
ok(google.writes.at(-1).method === 'DELETE' && google.writes.at(-1).id === 'serie1_20261103T160000Z', 'Löschen «nur diesen»');
await post('tok-tobias', { action: 'delete', calendarId: 'familie@group', eventId: 'serie1_20261110T160000Z', recurringEventId: 'serie1', scope: 'all' });
ok(google.writes.at(-1).id === 'serie1' && !google.masters.serie1, 'Löschen «alle» löscht die Serie');
ok((await post('tok-tobias', { action: 'delete', calendarId: 'familie@group', eventId: 'gibtsnicht' })).status === 200, 'Löschen eines schon gelöschten Termins = ok');

// Einladungen (v0.23)
r = await post('tok-tobias', { action: 'create', calendarId: 'tobias@gmail.com', invite: ['Thadea@Gmail.com', 'kein-mail', 'tobias@gmail.com'], event: { title: '(Thadea) Zahnarzt', allDay: false, startDate: '2026-11-05', endDate: '2026-11-05', startTime: '10:00', endTime: '11:00' } });
wr = google.writes.at(-1);
ok(r.status === 200 && wr.q === '?sendUpdates=all' && JSON.stringify(wr.body.attendees) === '[{"email":"thadea@gmail.com"}]', 'Erstellen mit Einladung: nur gültige fremde Adresse, Google verschickt sie');
ok(JSON.stringify(pushCalls.at(-1)?.persons) === '["p-thadea"]', 'Einladung «(Thadea) …» im eigenen Kalender: Meldung an Thadea');
const invId = r.body.id;
google.events['tobias@gmail.com'].find((x) => x.id === invId).attendees = [{ email: 'thadea@gmail.com', responseStatus: 'accepted' }, { email: 'gotte@gmx.ch', responseStatus: 'needsAction' }];
await post('tok-tobias', { action: 'update', calendarId: 'tobias@gmail.com', eventId: invId, scope: 'one', invite: ['thadea@gmail.com'], inviteKnown: ['thadea@gmail.com'], event: { title: '(Thadea) Zahnarzt', allDay: false, startDate: '2026-11-05', endDate: '2026-11-05', startTime: '10:30', endTime: '11:30' } });
wr = google.writes.at(-1);
ok(wr.method === 'PATCH' && !('attendees' in wr.body) && wr.q === '?sendUpdates=all', 'Ändern ohne neue Gäste: Gästeliste (und Zusage) unverändert, Gäste werden informiert');
await post('tok-tobias', { action: 'update', calendarId: 'tobias@gmail.com', eventId: invId, scope: 'one', invite: [], inviteKnown: ['thadea@gmail.com'], event: { title: 'Zahnarzt', allDay: false, startDate: '2026-11-05', endDate: '2026-11-05', startTime: '10:30', endTime: '11:30' } });
wr = google.writes.at(-1);
ok(JSON.stringify(wr.body.attendees.map((a) => a.email)) === '["gotte@gmx.ch"]', 'Thadea abgewählt: Einladung entfernt, fremder Gast bleibt');
await post('tok-tobias', { action: 'delete', calendarId: 'tobias@gmail.com', eventId: invId });
ok(google.writes.at(-1).method === 'DELETE' && google.writes.at(-1).q === '?sendUpdates=all', 'Löschen: Gäste bekommen eine Absage');
const { simplifyEvent, mergeAttendees } = await import(join(dir, 'f.mjs'));
const copy = simplifyEvent({ id: 'x', iCalUID: 'u1@google.com', summary: 'Zahnarzt', start: { dateTime: '2026-11-05T10:00:00+01:00' }, end: { dateTime: '2026-11-05T11:00:00+01:00' }, organizer: { email: 'Tobias@gmail.com' }, attendees: [{ email: 'tobias@gmail.com', organizer: true, responseStatus: 'accepted' }, { email: 'thadea@gmail.com', responseStatus: 'tentative' }] }, 'thadea@gmail.com');
const orig = simplifyEvent({ id: 'x', iCalUID: 'u1@google.com', summary: 'Zahnarzt', start: { dateTime: '2026-11-05T10:00:00+01:00' }, end: { dateTime: '2026-11-05T11:00:00+01:00' }, organizer: { email: 'tobias@gmail.com' }, attendees: [{ email: 'thadea@gmail.com' }] }, 'tobias@gmail.com');
ok(copy.invitedBy === 'tobias@gmail.com' && copy.uid === 'u1@google.com' && JSON.stringify(copy.guests) === '[{"email":"thadea@gmail.com","status":"tentative"}]' && orig.invitedBy === null, 'Kopie einer Einladung erkannt (eingeladen von, Gäste ohne Organisator)');
ok(mergeAttendees(undefined, ['a@x.ch'], ['a@x.ch'], 'me@x.ch').length === 1 && mergeAttendees([{ email: 'me@x.ch', organizer: true }], [], ['me@x.ch'], 'me@x.ch').length === 1, 'Gästeliste: Organisator bleibt immer');

// Nur-Lesen-Kalender
accounts.find((a) => a.user_id === 'u-tobias').calendars.push({ id: 'feiertage', name: 'Feiertage', kind: 'family', access: 'reader' });
ok((await post('tok-tobias', { action: 'create', calendarId: 'feiertage', event: { title: 'X', allDay: true, startDate: '2026-11-02', endDate: '2026-11-02' } })).status === 403, 'Nur-Lesen-Kalender: Schreiben verboten');
const ev3 = await post('tok-tobias', { action: 'events', household: 'H1', from: '2026-10-01T00:00:00Z', to: '2026-12-01T00:00:00Z' });
const cmap = Object.fromEntries(ev3.body.calendars.map((x) => [x.id, x]));
accounts.find((a) => a.user_id === 'u-tobias').calendars.pop();
ok(cmap['tobias@gmail.com'].writable && !cmap['thadea@gmail.com'].writable, '«writable»: eigener ja, fremder nein');

// Regeln lesen
const { ruleToRepeat } = await import(join(dir, 'f.mjs'));
ok(ruleToRepeat(['RRULE:FREQ=WEEKLY;BYDAY=MO,WE']) === 'other' && ruleToRepeat(['RRULE:FREQ=DAILY;COUNT=5']) === 'other' && ruleToRepeat(['RRULE:FREQ=MONTHLY;UNTIL=20270101T000000Z']).until === '2027-01-01', 'Google-Regeln: einfache erkannt, komplizierte als «andere»');

// 11) Abgelaufener Zugang bei Thadea: Tobias sieht trotzdem seine Termine + Hinweis
const th = accounts.find((a) => a.user_id === 'u-thadea');
th.access_token = null;
th.refresh_token = 'rt-widerrufen';
const ev2 = await post('tok-tobias', { action: 'events', household: 'H1', from: '2026-10-01T00:00:00Z', to: '2026-12-01T00:00:00Z' });
ok(!ev2.body.events.some((e) => e.id === 'e2') && ev2.body.events.some((e) => e.id === 'e1') && ev2.body.errors.length === 1 && /thadea@gmail.com/.test(ev2.body.errors[0]), 'abgelaufene Verbindung: Rest kommt, Hinweis mit Konto');

// 11b) Google-ToDos (v0.35): nur das eigene Konto
const recent = new Date(Date.now() - 2 * 86400000).toISOString();
const old = new Date(Date.now() - 60 * 86400000).toISOString();
gtasks.lists['at-t'] = [{ id: 'L1', title: 'Meine Aufgaben' }];
gtasks.items['at-t|L1'] = [
  { id: 't1', title: 'Steuern', notes: 'Belege', due: '2026-11-20T00:00:00.000Z', status: 'needsAction' },
  { id: 't2', title: 'Erledigt neu', status: 'completed', completed: recent, hidden: true },
  { id: 't3', title: 'Erledigt alt', status: 'completed', completed: old },
  { id: 't4', title: '', status: 'needsAction' },
];
gtasks.lists['at-th'] = [{ id: 'LT', title: 'Thadea' }];
gtasks.items['at-th|LT'] = [{ id: 'x1', title: 'Geschenk Tobias', status: 'needsAction' }];
let tr = await post('tok-tobias', { action: 'tasks' });
const tt = tr.body.tasks ?? [];
ok(tr.body.state === 'ok' && tt.length === 2 && tt.find((t) => t.id === 't1')?.due === '2026-11-20' && tt.find((t) => t.id === 't1')?.notes === 'Belege', 'ToDos: offene + kürzlich erledigte, Datum als JJJJ-MM-TT, leere Zeilen weg');
ok(tt.some((t) => t.id === 't2' && t.done) && !tt.some((t) => t.id === 't3'), 'erledigt vor über 30 Tagen nicht mehr dabei');
ok(!gtasks.calls.some((c) => c.at === 'at-th'), 'nur das eigene Google-Konto wird gelesen (nie das von Thadea)');
ok((await post('tok-fremd', { action: 'tasks' })).body.state === 'none', 'ohne Google-Verbindung: «none»');
await post('tok-tobias', { action: 'taskUpdate', listId: 'L1', taskId: 't1', task: { done: true } });
let gc = gtasks.calls.at(-1);
ok(gc.method === 'PATCH' && gc.body.status === 'completed' && !('title' in gc.body), 'Abhaken: nur Status an Google');
await post('tok-tobias', { action: 'taskUpdate', listId: 'L1', taskId: 't1', task: { done: false, title: 'Steuern 2026', notes: '', due: null } });
gc = gtasks.calls.at(-1);
ok(gc.body.status === 'needsAction' && gc.body.completed === null && gc.body.title === 'Steuern 2026' && gc.body.due === null, 'Wieder öffnen, Titel ändern, Datum entfernen');
tr = await post('tok-tobias', { action: 'taskCreate', listId: 'L1', task: { title: 'Velo', notes: 'Kette', due: '2026-12-01' } });
gc = gtasks.calls.at(-1);
ok(gc.method === 'POST' && gc.path === '/tasks/v1/lists/L1/tasks' && gc.body.due === '2026-12-01T00:00:00.000Z' && !('status' in gc.body) && tr.body.task.title === 'Velo', 'Neu erfassen mit Datum');
ok((await post('tok-tobias', { action: 'taskCreate', listId: 'L1', task: { title: '  ' } })).status === 400, 'leerer Titel abgelehnt');
ok((await post('tok-tobias', { action: 'taskUpdate', listId: 'L1', taskId: 't1', task: { due: '20.11.2026' } })).status === 400, 'falsches Datum abgelehnt');
ok((await post('tok-tobias', { action: 'taskDelete', listId: 'L1', taskId: 't1' })).status === 200 && !gtasks.items['at-t|L1'].some((t) => t.id === 't1'), 'Löschen');
ok((await post('tok-tobias', { action: 'taskDelete', listId: 'L1', taskId: 't1' })).status === 200, 'nochmals löschen (schon weg) = ok');
gtasks.mode['at-t'] = 'scope';
ok((await post('tok-tobias', { action: 'tasks' })).body.state === 'scope', 'Erlaubnis fehlt → «scope» (App zeigt «neu verbinden»)');
ok((await post('tok-tobias', { action: 'taskCreate', task: { title: 'x' } })).status === 409, 'Erlaubnis fehlt: Schreiben mit Hinweis abgelehnt');
gtasks.mode['at-t'] = 'disabled';
ok((await post('tok-tobias', { action: 'tasks' })).body.state === 'disabled', 'Google Tasks im Cloud-Projekt aus → «disabled»');
delete gtasks.mode['at-t'];

// 12) Trennen
await post('tok-tobias', { action: 'disconnect' });
ok(!accounts.some((a) => a.user_id === 'u-tobias') && google.revoked.includes('rt-t'), 'Trennen: gelöscht und bei Google widerrufen');

console.log(fails ? `FEHLER: ${fails}` : 'ALLE OK');
process.exit(fails ? 1 : 0);
