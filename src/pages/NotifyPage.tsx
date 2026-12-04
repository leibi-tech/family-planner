// Einstellungen → Benachrichtigungen (v0.38 / APK 1.7, E60).
// Erlaubnis von Android, was ich bekommen will (gilt für mein Konto, auf dem Server gespeichert),
// Testmeldung. Termine und Erinnerungen kommen in P2/P3 dazu.
import { useEffect, useState } from 'react';
import { apkPushPermission, apkPushRequest, apkPushSupported, inApk, type PushPermission } from '../android';
import { pushGetSettings, pushSetSettings, pushTest, type PushSettings } from '../cloud';
import { useSync } from '../components/CloudCard';
import { Icon } from '../icons';
import { isRegistered, onPushChange, registerPush } from '../push';

export function NotifyPage() {
  const sync = useSync();
  const [perm, setPerm] = useState<PushPermission>(() => apkPushPermission());
  const [registered, setRegistered] = useState<boolean | null>(null);
  const [settings, setSettings] = useState<PushSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const connected = !!sync.household;

  useEffect(() => {
    const refresh = () => {
      setPerm(apkPushPermission());
      isRegistered().then(setRegistered);
    };
    refresh();
    const off = onPushChange(refresh);
    const t = window.setInterval(refresh, 2000); // Push-Adresse kommt evtl. erst nach ein paar Sekunden
    return () => {
      off();
      window.clearInterval(t);
    };
  }, []);

  useEffect(() => {
    if (!connected || !apkPushSupported()) return;
    registerPush().then(() => isRegistered().then(setRegistered));
    pushGetSettings()
      .then((s) => {
        setSettings(s);
        setError(null);
      })
      .catch((e) => setError(e?.message ?? 'Einstellungen nicht erreichbar.'));
  }, [connected]);

  if (!inApk() || !apkPushSupported())
    return (
      <div className="set-box" data-testid="push-no-apk">
        <div className="set-box-h">
          <Icon name="glocke" />
          Benachrichtigungen
        </div>
        <p className="hint" style={{ margin: 0 }}>
          {inApk()
            ? 'Meldungen gibt es ab der Android-App 1.7. Bitte die neue Android-App installieren (Hinweis auf der Startseite).'
            : 'Meldungen aufs Handy gibt es nur in der Android-App (ab 1.7), nicht im Browser.'}
        </p>
      </div>
    );

  if (perm === 'unavailable')
    return (
      <p className="warn" data-testid="push-unavailable">
        Diese Android-App kann keine Meldungen empfangen (ohne Firebase gebaut). Bitte Claude Bescheid geben.
      </p>
    );

  const save = async (patch: PushSettings) => {
    const before = settings;
    setSettings({ ...(settings ?? {}), ...patch });
    try {
      setSettings(await pushSetSettings(patch));
      setError(null);
    } catch (e: any) {
      setSettings(before);
      setError(e?.message ?? 'Speichern hat nicht geklappt.');
    }
  };

  const sendTest = async () => {
    setBusy(true);
    setTest(null);
    try {
      await registerPush(true);
      setRegistered(await isRegistered());
      const r = await pushTest();
      setTest(
        r.sent > 0
          ? 'Gesendet. Die Meldung sollte gleich erscheinen.'
          : r.devices === 0
            ? 'Dieses Handy ist noch nicht angemeldet. Bitte kurz warten und nochmals versuchen.'
            : 'Google hat die Meldung nicht angenommen. Bitte Claude Bescheid geben.',
      );
    } catch (e: any) {
      setTest(e?.message ?? 'Das hat nicht geklappt.');
    } finally {
      setBusy(false);
    }
  };

  const todosOn = settings?.todos !== false;

  return (
    <>
      <div className="set-box" data-testid="push-perm">
        <div className="set-box-h">
          <Icon name="glocke" />
          Meldungen auf diesem Handy
        </div>
        {perm === 'granted' ? (
          <p className="hint" style={{ margin: 0 }}>
            ✓ Erlaubt.{registered === false && connected && ' Handy wird angemeldet …'}
          </p>
        ) : perm === 'ask' ? (
          <>
            <p className="hint" style={{ margin: 0 }}>
              Damit myFam. dir Meldungen schicken kann, musst du sie einmal erlauben.
            </p>
            <button className="btn btn-primary btn-block" onClick={() => apkPushRequest()}>
              Meldungen erlauben
            </button>
          </>
        ) : (
          <>
            <p className="hint" style={{ margin: 0 }}>
              Meldungen sind für myFam. ausgeschaltet. In den Android-Einstellungen → Benachrichtigungen einschalten.
            </p>
            <button className="btn btn-block" onClick={() => apkPushRequest()}>
              Android-Einstellungen öffnen
            </button>
          </>
        )}
      </div>

      {!connected ? (
        <p className="hint" data-testid="push-no-cloud">
          Meldungen gibt es nur, wenn du angemeldet bist und die Familie teilst (Mehr → Familie → Gemeinsam nutzen).
        </p>
      ) : (
        <>
          <div className="set-box" data-testid="push-todos">
            <div className="set-box-h">
              <Icon name="todo" />
              Neues ToDo für mich
            </div>
            <p className="hint small-hint" style={{ margin: 0 }}>
              Wenn dir jemand anderes ein ToDo zuteilt (auch Claude). Nicht bei eigenen und nicht bei Ämtli. Gilt für dein Konto.
            </p>
            <div className="seg" role="group" aria-label="Neues ToDo für mich">
              <button className={settings && !todosOn ? 'on' : ''} disabled={!settings} onClick={() => todosOn && save({ todos: false })}>
                Aus
              </button>
              <button className={settings && todosOn ? 'on' : ''} disabled={!settings} onClick={() => !todosOn && save({ todos: true })}>
                Ein
              </button>
            </div>
          </div>
          <p className="hint small-hint">Termine und Erinnerungen (Vorabend, 1 Stunde vorher) folgen in einem nächsten Schritt.</p>
          {error && <p className="warn">{error}</p>}
          <button className="btn btn-block" disabled={busy} onClick={() => void sendTest()} data-testid="push-test">
            {busy ? 'Sende …' : 'Testmeldung schicken'}
          </button>
          {test && (
            <p className="hint" data-testid="push-test-result">
              {test}
            </p>
          )}
        </>
      )}
    </>
  );
}
