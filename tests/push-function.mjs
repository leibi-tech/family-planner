// Test der Supabase-Funktion «push» (v0.38, E60) mit gefälschtem Firebase/Google und gefälschter Datenbank.
// Aufruf: node tests/push-function.mjs
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync, createVerify } from 'node:crypto';

const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const dir = mkdtempSync(join(tmpdir(), 'push-'));
await build({ entryPoints: ['supabase/functions/push/index.ts'], bundle: true, format: 'esm', platform: 'node', outfile: join(dir, 'f.mjs'), logLevel: 'error' });

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
Object.assign(process.env, {
  SUPABASE_URL: 'https://sb.test',
  SUPABASE_SERVICE_ROLE_KEY: 'eyJservice',
  FCM_SERVICE_ACCOUNT: JSON.stringify({ project_id: 'myfam-test', client_email: 'push@myfam-test.iam.gserviceaccount.com', private_key: pem }),
});

const H = '11111111-1111-1111-1111-111111111111';
const world = {
  secret: 'geheim123',
  members: [
    { household_id: H, user_id: 'u-tobias', person_id: 'p-tobias' },
    { household_id: H, user_id: 'u-thadea', person_id: 'p-thadea' },
  ],
  settings: [],
  devices: [
    { token: 'tok-thadea-1', user_id: 'u-thadea' },
    { token: 'tok-thadea-alt', user_id: 'u-thadea' },
    { token: 'tok-tobias', user_id: 'u-tobias' },
  ],
  persons: { 'p-tobias': 'Tobias', 'p-thadea': 'Thadea' },
  gone: ['tok-thadea-alt'],
  fcm: [],
  tokenCalls: 0,
  jwtValid: null,
};
const inList = (v) => decodeURIComponent(v).replace(/^in\.\(|\)$/g, '').split(',').map((x) => x.replace(/"/g, ''));

globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const res = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  if (u.host === 'oauth2.googleapis.com') {
    world.tokenCalls++;
    const assertion = new URLSearchParams(init.body).get('assertion');
    const [h, c, s] = assertion.split('.');
    const v = createVerify('RSA-SHA256'); v.update(`${h}.${c}`);
    world.jwtValid = v.verify(publicKey, Buffer.from(s, 'base64url')) && JSON.parse(Buffer.from(c, 'base64url')).scope.includes('firebase.messaging');
    return res({ access_token: 'ga-1', expires_in: 3600 });
  }
  if (u.host === 'fcm.googleapis.com') {
    const m = JSON.parse(init.body).message;
    world.fcm.push({ path: u.pathname, auth: init.headers.Authorization, ...m });
    if (world.gone.includes(m.token)) return res({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }, 404);
    return res({ name: 'projects/x/messages/1' });
  }
  if (u.host === 'sb.test' && u.pathname === '/auth/v1/user') {
    const t = (init.headers.Authorization || '').replace('Bearer ', '');
    return t === 'jwt-thadea' ? res({ id: 'u-thadea' }) : res({ msg: 'bad' }, 401);
  }
  if (u.host === 'sb.test' && u.pathname.startsWith('/rest/v1/')) {
    if (init.headers.apikey !== 'eyJservice') return res({ message: 'no key' }, 401);
    const table = u.pathname.slice('/rest/v1/'.length);
    const q = u.searchParams;
    if (table === 'push_config') return res([{ secret: world.secret }]);
    if (table === 'members') return res(world.members.filter((m) => q.get('household_id') === 'eq.' + m.household_id && inList(q.get('person_id')).includes(m.person_id)));
    if (table === 'push_settings') return res(world.settings.filter((s) => inList(q.get('user_id')).includes(s.user_id)));
    if (table === 'push_devices' && init.method === 'DELETE') {
      const t = decodeURIComponent(q.get('token').slice(3));
      world.devices = world.devices.filter((d) => d.token !== t);
      return res('');
    }
    if (table === 'push_devices') return res(world.devices.filter((d) => inList(q.get('user_id')).includes(d.user_id)).map((d) => ({ token: d.token })));
    if (table === 'records') { const id = q.get('id').slice(3); return res(world.persons[id] ? [{ data: { name: world.persons[id] } }] : []); }
  }
  throw new Error('unerwartet: ' + url);
};

const { handler } = await import(join(dir, 'f.mjs'));
const call = async (body, headers = {}) => {
  const r = await handler(new Request('https://sb.test/functions/v1/push', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }));
  return { status: r.status, body: await r.json() };
};
const todo = { action: 'todo', household: H, id: 't1', title: 'Velo flicken', due: '2026-12-05', persons: ['p-thadea'], by: 'p-tobias' };

// 1) ohne bzw. mit falschem Kennwort
let r = await call(todo);
ok(r.status === 403 && world.fcm.length === 0, 'ToDo ohne Kennwort: abgelehnt');
r = await call(todo, { 'x-fp-push': 'falsch' });
ok(r.status === 403, 'ToDo mit falschem Kennwort: abgelehnt');

// 2) richtig: an Thadeas Handys, das alte wird gelöscht
r = await call(todo, { 'x-fp-push': 'geheim123' });
ok(r.status === 200 && r.body.sent === 1 && r.body.devices === 2, 'An Thadea: 2 Handys, 1 zugestellt (' + JSON.stringify(r.body) + ')');
ok(world.jwtValid === true, 'Anmeldung bei Google mit gültig unterschriebenem Schlüssel (RS256)');
const m = world.fcm.find((x) => x.token === 'tok-thadea-1');
ok(m && m.path === '/v1/projects/myfam-test/messages:send' && m.auth === 'Bearer ga-1', 'FCM v1 mit Projekt und Zugang');
ok(m && m.data.title === 'Neues ToDo von Tobias' && m.data.body === 'Velo flicken · bis 05.12.' && m.data.open === 'todo' && m.data.id === 't1', 'Inhalt: von Tobias, Titel, Datum, öffnet das ToDo');
ok(m && m.android.priority === 'HIGH' && !m.notification, 'Nur Daten, hohe Priorität');
ok(!world.devices.some((d) => d.token === 'tok-thadea-alt'), 'Abgemeldetes Handy wird vergessen');
ok(!world.fcm.some((x) => x.token === 'tok-tobias'), 'Tobias (Absender) bekommt nichts');

// 3) Zugang zu Google wird wiederverwendet
world.fcm = [];
r = await call({ ...todo, due: null, by: null }, { 'x-fp-push': 'geheim123' });
ok(world.tokenCalls === 1, 'Google-Zugang wird wiederverwendet');
ok(world.fcm[0]?.data.title === 'Neues ToDo für dich' && world.fcm[0]?.data.body === 'Velo flicken', 'Ohne Absender/Datum: «Neues ToDo für dich»');

// 4) Thadea hat ToDo-Meldungen ausgeschaltet
world.fcm = [];
world.settings = [{ user_id: 'u-thadea', settings: { todos: false } }];
r = await call(todo, { 'x-fp-push': 'geheim123' });
ok(r.body.sent === 0 && world.fcm.length === 0, 'Ausgeschaltet: keine Meldung');
world.settings = [];

// 4b) Neuer Termin (v0.39): von «google-kalender», Einstellung «events»
world.fcm = [];
const ev = { action: 'event', household: H, persons: ['p-thadea', 'p-tobias'], title: 'Zahnarzt', when: 'Di 03.11. 14:00', day: '2026-11-03', by: 'p-tobias' };
r = await call(ev);
ok(r.status === 403, 'Termin ohne Kennwort: abgelehnt');
r = await call(ev, { 'x-fp-push': 'geheim123' });
const em = world.fcm[0];
ok(r.body.sent === 1 && world.fcm.length === 1 && em.token === 'tok-thadea-1', 'Termin: nur an Thadea (nicht an Tobias als Ersteller)');
ok(em?.data.title === 'Neuer Termin von Tobias' && em?.data.body === 'Zahnarzt · Di 03.11. 14:00' && em?.data.open === 'kalender' && em?.data.id === '2026-11-03', 'Inhalt: Neuer Termin von Tobias, Titel, Zeit, öffnet den Tag');
world.settings = [{ user_id: 'u-thadea', settings: { events: false } }];
world.fcm = [];
r = await call(ev, { 'x-fp-push': 'geheim123' });
ok(world.fcm.length === 0, 'Termine ausgeschaltet: keine Meldung');
r = await call(todo, { 'x-fp-push': 'geheim123' });
ok(world.fcm.length === 1, '… ToDo-Meldungen kommen trotzdem');
world.settings = [];
// v0.39.1: «Termine der anderen» (Tobias hat einen eigenen Termin → Thadea erfährt es)
world.fcm = [];
const oth = { ...ev, persons: ['p-thadea'], mode: 'others', who: 'Tobias', title: 'Hockey', when: 'Fr 05.12. 19:00', day: '2026-12-05' };
r = await call(oth, { 'x-fp-push': 'geheim123' });
ok(world.fcm.length === 1 && world.fcm[0].data.title === 'Neuer Termin: Tobias' && world.fcm[0].data.body === 'Hockey · Fr 05.12. 19:00', 'Termin der anderen: «Neuer Termin: Tobias»');
world.settings = [{ user_id: 'u-thadea', settings: { eventsOthers: false } }];
world.fcm = [];
await call(oth, { 'x-fp-push': 'geheim123' });
ok(world.fcm.length === 0, '«Termine der anderen» ausgeschaltet: keine Meldung');
await call(ev, { 'x-fp-push': 'geheim123' });
ok(world.fcm.length === 1, '… Termine mit mir kommen trotzdem');
world.settings = [];

// 5) Person ohne Konto, fremder Haushalt
r = await call({ ...todo, persons: ['p-kind'] }, { 'x-fp-push': 'geheim123' });
ok(r.body.sent === 0, 'Person ohne Konto: niemand');
r = await call({ ...todo, household: '22222222-2222-2222-2222-222222222222' }, { 'x-fp-push': 'geheim123' });
ok(r.body.sent === 0, 'Anderer Haushalt: niemand');

// 6) Testmeldung aus der App
world.fcm = [];
r = await call({ action: 'test' });
ok(r.status === 401, 'Test ohne Anmeldung: abgelehnt');
r = await call({ action: 'test' }, { Authorization: 'Bearer jwt-thadea', apikey: 'anon' });
ok(r.status === 200 && r.body.sent === 1 && world.fcm.length === 1 && world.fcm[0].token === 'tok-thadea-1', 'Test geht nur an die eigenen Handys');

// 7) Geheimnis fehlt
delete process.env.FCM_SERVICE_ACCOUNT;
r = await call({ action: 'test' }, { Authorization: 'Bearer jwt-thadea' });
ok(r.status === 500 && /FCM_SERVICE_ACCOUNT/.test(r.body.error), 'Fehlendes Geheimnis: verständliche Meldung');
