// Push-Nachrichten (v0.38 / APK 1.7, E60).
// Die APK kennt die Push-Adresse dieses Handys (FPAndroid.pushToken). Die App meldet sie bei
// Supabase an (push_register), sobald jemand angemeldet und mit einem Haushalt verbunden ist.
// Verschickt wird auf dem Server: Wird jemandem ein ToDo zugeteilt, ruft die Datenbank die
// Funktion «push» auf (update-0.38.sql).
import { apkPushSupported, apkPushToken } from './android';
import { getSession, pushRegister } from './cloud';
import { getMeta, setMeta } from './db';
import { getSyncState, onSyncChange } from './sync';

const KEY = 'pushRegistered'; // «Adresse|Konto|Haushalt», zuletzt angemeldet
const changed = new EventTarget();

/** Seite «Benachrichtigungen» neu zeichnen lassen (z.B. nach der Erlaubnis-Frage von Android). */
export const onPushChange = (fn: () => void) => {
  changed.addEventListener('change', fn);
  return () => changed.removeEventListener('change', fn);
};

let busy = false;
/** Push-Adresse dieses Handys anmelden. force = auch wenn schon angemeldet (einmal pro Start). */
export async function registerPush(force = false): Promise<boolean> {
  if (!apkPushSupported() || busy) return false;
  const hh = getSyncState().household;
  const s = await getSession();
  const token = apkPushToken();
  if (!hh || !s || !token) return false;
  const sig = `${token}|${s.user.id}|${hh.id}`;
  if (!force && (await getMeta<string>(KEY)) === sig) return true;
  busy = true;
  try {
    await pushRegister(hh.id, token);
    await setMeta(KEY, sig);
    changed.dispatchEvent(new Event('change'));
    return true;
  } catch {
    return false; // offline oder Datenbank noch nicht nachgeführt – später nochmals
  } finally {
    busy = false;
  }
}

export async function isRegistered(): Promise<boolean> {
  const hh = getSyncState().household;
  const s = await getSession();
  const token = apkPushToken();
  return !!hh && !!s && !!token && (await getMeta<string>(KEY)) === `${token}|${s.user.id}|${hh.id}`;
}

/** Beim App-Start einmal aufrufen. */
export function startPush() {
  if (!apkPushSupported()) return;
  let first = true;
  const tryNow = async () => {
    if (await registerPush(first)) first = false;
  };
  // Die Push-Adresse kommt beim ersten Start erst nach ein paar Sekunden
  tryNow();
  [3000, 10000, 30000].forEach((ms) => window.setTimeout(tryNow, ms));
  onSyncChange(() => tryNow());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && tryNow());
  (window as unknown as { fpPushChanged?: () => void }).fpPushChanged = () => {
    tryNow();
    changed.dispatchEvent(new Event('change'));
  };
}
