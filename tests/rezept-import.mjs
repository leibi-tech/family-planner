// Test der Supabase-Funktion «rezept-import» (Sicherheit 21.12.2026):
// Weiterleitungen werden selbst geprüft, interne Adressen sind gesperrt.
// Aufruf: node tests/rezept-import.mjs
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ri-'));
await build({ entryPoints: ['supabase/functions/rezept-import/index.ts'], bundle: true, format: 'esm', platform: 'node', outfile: join(dir, 'f.mjs'), logLevel: 'error' });
process.env.SUPABASE_URL = 'https://sb.test';
const { handler, deps, isPrivateIp } = await import(join(dir, 'f.mjs'));

let failed = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond ? '' : ' ' + extra}`);
  if (!cond) failed++;
};

const RECIPE = '<html><script type="application/ld+json">{"@type":"Recipe","name":"Rösti","recipeIngredient":["1 kg Kartoffeln"]}</script></html>';
// gefälschtes Internet: Adresse → Antwort
let web = {};
let dns = {};
const fetched = [];
deps.resolve = async (h) => dns[h] ?? ['93.184.216.34'];
deps.fetch = async (url, init) => {
  if (url === 'https://sb.test/auth/v1/user') return new Response('{}', { status: 200 });
  fetched.push(url);
  if (init.redirect !== 'manual') throw new Error('Weiterleitung nicht manuell');
  const r = web[url];
  if (!r) return new Response('nicht da', { status: 404 });
  if (r.to) return new Response(null, { status: 302, headers: { location: r.to } });
  return new Response(r.html, { status: 200 });
};
const call = (u) =>
  handler(new Request('https://sb.test/functions/v1/rezept-import', { method: 'POST', headers: { authorization: 'Bearer x', apikey: 'a' }, body: JSON.stringify({ url: u }) }));

// 1) normal
web = { 'https://rezept.ch/r': { html: RECIPE } };
let res = await call('https://rezept.ch/r');
check('normales Rezept', res.status === 200 && (await res.json()).name === 'Rösti');

// 2) erlaubte Weiterleitung (relativ)
web = { 'https://rezept.ch/a': { to: '/b' }, 'https://rezept.ch/b': { html: RECIPE } };
res = await call('https://rezept.ch/a');
check('Weiterleitung auf öffentliche Seite geht', res.status === 200);

// 3) Weiterleitung auf interne Adressen wird blockiert
for (const target of ['http://127.0.0.1/', 'http://169.254.169.254/latest/meta-data', 'http://[::ffff:7f00:1]/', 'http://[::1]/', 'http://localhost:8080/', 'http://10.1.2.3/', 'http://2130706433/', 'file:///etc/passwd', 'http://[fd00::1]/', 'http://intern/']) {
  fetched.length = 0;
  web = { 'https://boese.ch/x': { to: target } };
  res = await call('https://boese.ch/x');
  check(`Weiterleitung auf ${target} gesperrt`, res.status === 400 && fetched.length === 1, `${res.status} ${fetched}`);
}

// 4) Name, der auf eine interne Adresse zeigt
dns = { 'intern.boese.ch': ['10.0.0.5'] };
web = { 'https://boese.ch/y': { to: 'https://intern.boese.ch/' }, 'https://intern.boese.ch/': { html: RECIPE } };
fetched.length = 0;
res = await call('https://boese.ch/y');
check('Name mit interner IP gesperrt', res.status === 400 && fetched.length === 1);
dns = {};

// 5) direkt interne Adresse / falscher Port / Benutzername
for (const u of ['http://192.168.1.1/', 'https://rezept.ch:5432/', 'https://user:pw@rezept.ch/', 'ftp://rezept.ch/']) {
  res = await call(u);
  check(`direkt ${u} gesperrt`, res.status === 400);
}

// 6) höchstens 3 Weiterleitungen
web = { 'https://a.ch/1': { to: 'https://a.ch/2' }, 'https://a.ch/2': { to: 'https://a.ch/3' }, 'https://a.ch/3': { to: 'https://a.ch/4' }, 'https://a.ch/4': { html: RECIPE } };
res = await call('https://a.ch/1');
check('3 Weiterleitungen gehen', res.status === 200);
web['https://a.ch/0'] = { to: 'https://a.ch/1' };
res = await call('https://a.ch/0');
check('4 Weiterleitungen gesperrt', res.status === 422);

// 7) IP-Prüfung direkt
check('öffentliche IPv4 frei', !isPrivateIp('8.8.8.8'));
check('öffentliche IPv6 frei', !isPrivateIp('2a00:1450:4001:80b::2003'));
check('CGNAT gesperrt', isPrivateIp('100.64.1.1'));
check('IPv6-Link-Local gesperrt', isPrivateIp('fe80::1'));

console.log(failed ? `${failed} FEHLER` : 'alle ok');
process.exit(failed ? 1 : 0);
