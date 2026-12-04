// v0.38 / APK 1.7: Push-Nachrichten (E60). Die APK liefert die Push-Adresse (FPAndroid.pushToken),
// die App meldet sie an (push_register), Einstellungen → Benachrichtigungen: Erlaubnis, «Neues ToDo
// für mich» Ein/Aus (pro Konto auf dem Server), Testmeldung. Abmelden meldet das Handy ab.
import { chromium } from './pw.mjs';
const b = await chromium.launch();
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const ctl = (path, body) => fetch('http://localhost:8766/__control/' + path, { method: 'POST', body: JSON.stringify(body ?? {}) }).then((r) => r.json());
const APP = 'http://localhost:8765/docs-test/';
const errs = [];
await ctl('reset');
await ctl('push-reset');
const TOKEN = 'fcm-token-tobias-0123456789abcdef';
const helpers = `window.__idb = () => new Promise((res) => { const r = indexedDB.open('family-planner'); r.onsuccess = () => res(r.result); });
window.__setMeta = async (k, v) => { const db = await window.__idb(); return new Promise((res) => { const tx = db.transaction('meta', 'readwrite'); tx.objectStore('meta').put(v, k); tx.oncomplete = res; }); };`;
const openSettings = async (p) => {
  await p.click('.tabbar >> text=Mehr'); await p.click('text=Einstellungen');
  await p.click('.set-row:has-text("Benachrichtigungen")'); await p.waitForTimeout(400);
};

// 1) im Browser: Hinweis, dass es nur in der Android-App geht
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block' });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(APP); await p.waitForSelector('.tabbar');
  await openSettings(p);
  ok((await p.locator('.topbar h1').innerText()) === 'Benachrichtigungen', 'Seite «Benachrichtigungen» unter Einstellungen');
  ok(/nur in der Android-App/.test(await p.locator('[data-testid=push-no-apk]').innerText()), 'Browser: nur in der Android-App');
  await p.locator('[data-back]').first().click();
  ok((await p.locator('.topbar h1').innerText()) === 'Einstellungen', 'Zurück → Einstellungen');
  await ctx.close();
}

// 2) alte APK (1.6): Hinweis auf neue Android-App
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block' });
  await ctx.addInitScript({ content: `window.FPAndroid = { saveFile() {}, shareFile() {}, versionCode: () => 20, versionName: () => '1.6 (Build 20)', takeShared: () => '', setWidget() {} };` });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(APP); await p.waitForSelector('.tabbar');
  await openSettings(p);
  ok(/ab der Android-App 1.7/.test(await p.locator('[data-testid=push-no-apk]').innerText()), 'Alte APK: Hinweis auf Android-App 1.7');
  await ctx.close();
}

// 3) APK 1.7 ohne Firebase
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block' });
  await ctx.addInitScript({ content: `window.FPAndroid = { saveFile() {}, shareFile() {}, versionCode: () => 30, versionName: () => '1.7', takeShared: () => '', setWidget() {},
    pushToken: () => '', pushPermission: () => 'unavailable', pushRequest() {} };` });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(APP); await p.waitForSelector('.tabbar');
  await openSettings(p);
  ok(await p.locator('[data-testid=push-unavailable]').count() === 1, 'APK ohne Firebase: klare Meldung');
  await ctx.close();
}

// 4) APK 1.7: Erlaubnis, Anmeldung, Einstellungen, Test, Abmelden
const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block' });
await ctx.addInitScript({ content: helpers + `
  window.__push = { token: '', perm: 'ask', requests: 0 };
  window.FPAndroid = { saveFile() {}, shareFile() {}, versionCode: () => 30, versionName: () => '1.7 (Build 30)', takeShared: () => '', setWidget() {},
    pushToken: () => window.__push.token, pushPermission: () => window.__push.perm,
    pushRequest: () => { window.__push.requests++; window.__push.perm = 'granted'; setTimeout(() => window.fpPushChanged && window.fpPushChanged(), 50); } };` });
const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(APP); await p.waitForSelector('.tabbar');
await openSettings(p);
ok(await p.locator('[data-testid=push-no-cloud]').count() === 1, 'Ohne Anmeldung: Hinweis «Familie teilen»');
const allow = p.locator('button:has-text("Meldungen erlauben")');
ok(await allow.count() === 1, 'Knopf «Meldungen erlauben»');
await allow.click(); await p.waitForTimeout(300);
ok((await p.evaluate(() => window.__push.requests)) === 1 && /Erlaubt/.test(await p.locator('[data-testid=push-perm]').innerText()), 'Nach Erlauben: «✓ Erlaubt»');

// anmelden + Haushalt; Push-Adresse kommt erst später (wie beim ersten Start)
await ctl('members', { uA: { role: 'owner', person_id: null } });
await p.evaluate(() => window.__setMeta('session', { access_token: 'uA:tok', refresh_token: 'r', expires_at: 4102444800, user: { id: 'uA', email: 'uA@x.ch' } }));
await p.evaluate(() => window.__setMeta('household', { id: 'hh1', name: 'Test' }));
await p.reload(); await p.waitForSelector('.tabbar'); await p.waitForTimeout(800);
ok(Object.keys((await ctl('push')).devices).length === 0, 'Ohne Push-Adresse: noch nichts angemeldet');
await p.evaluate((t) => { window.__push.token = t; }, TOKEN);
await p.waitForTimeout(3000);
let push = await ctl('push');
ok(push.devices[TOKEN]?.user_id === 'uA', 'Push-Adresse kommt später → Handy wird angemeldet');

await openSettings(p);
await p.waitForSelector('[data-testid=push-todos] .seg button.on');
ok((await p.locator('[data-testid=push-todos] .seg button.on').innerText()) === 'Ein', '«Neues ToDo für mich» ist zuerst Ein');
await p.click('[data-testid=push-todos] .seg >> text=Aus'); await p.waitForTimeout(400);
push = await ctl('push');
ok(push.settings.uA?.todos === false, 'Aus wird für das Konto gespeichert');
await p.reload(); await p.waitForSelector('.tabbar'); await openSettings(p);
await p.waitForSelector('[data-testid=push-todos] .seg button.on');
ok((await p.locator('[data-testid=push-todos] .seg button.on').innerText()) === 'Aus', 'Nach Neuladen: Aus');
await p.click('[data-testid=push-todos] .seg >> text=Ein'); await p.waitForTimeout(400);
ok((await ctl('push')).settings.uA?.todos === true, 'Wieder Ein');
ok((await p.locator('[data-testid=push-events] .seg button.on').innerText()) === 'Ein', '«Neuer Termin mit mir» ist zuerst Ein');
await p.click('[data-testid=push-events] .seg >> text=Aus'); await p.waitForTimeout(400);
push = await ctl('push');
ok(push.settings.uA?.events === false && push.settings.uA?.todos === true, 'Termine Aus, ToDos bleiben Ein');
ok((await p.locator('[data-testid=push-others] .seg button.on').innerText()) === 'Ein', '«Termine der anderen» ist zuerst Ein');
await p.click('[data-testid=push-others] .seg >> text=Aus'); await p.waitForTimeout(400);
ok((await ctl('push')).settings.uA?.eventsOthers === false, '«Termine der anderen» Aus gespeichert');

await p.click('[data-testid=push-test]'); await p.waitForSelector('[data-testid=push-test-result]');
ok(/Gesendet/.test(await p.locator('[data-testid=push-test-result]').innerText()), 'Testmeldung: «Gesendet»');
push = await ctl('push');
ok(push.tests.length === 1 && push.tests[0].devices.includes(TOKEN), 'Testmeldung geht an dieses Handy');

// Abmelden → Handy abgemeldet
await p.click('.tabbar >> text=Mehr'); await p.click('text=Familie'); await p.waitForTimeout(300);
await p.click('.cloud-card'); await p.waitForTimeout(400);
const out = p.locator('button:has-text("Abmelden")').last();
await out.click(); await p.waitForTimeout(200);
await p.locator('button:has-text("Wirklich abmelden")').click(); await p.waitForTimeout(800);
ok(!(await ctl('push')).devices[TOKEN], 'Abmelden: Handy bekommt keine Meldungen mehr');

ok(errs.length === 0, 'keine Fehler im Browser' + (errs.length ? ': ' + errs.join(' | ') : ''));
await b.close();
