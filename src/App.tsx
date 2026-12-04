import { useEffect, useRef, useState } from 'react';
import { requestPersistentStorage } from './db';
import { NotifyPage } from './pages/NotifyPage';
import { FamilyPage } from './pages/FamilyPage';
import { MenusPage } from './pages/MenusPage';
import { PlanPage } from './pages/PlanPage';
import { useSync, WhoAmIPrompt } from './components/CloudCard';
import { Welcome } from './components/Welcome';
import { ShoppingPage } from './pages/ShoppingPage';
import { TodoPage, useMe } from './pages/TodoPage';
import { NotesPage } from './pages/NotesPage';
import { StartPage } from './pages/StartPage';
import { CalendarPage } from './pages/CalendarPage';
import { DocsPage } from './pages/DocsPage';
import { NewsPage } from './components/News';
import { BackupPage } from './pages/BackupPage';
import { GreetingGate, GreetingsPage, useThinAlbum } from './components/Greetings';
import { eventTarget, readReturnFromGoogle } from './calendar';
import { readShareStart } from './docs';
import { pushTodoWidget, pushWidget } from './widget';
import { onNavBack, onOpenRequest, requestOpen, TAB_FOR } from './nav';
import { useRecords } from './hooks';
import { onChange, put, type Person } from './db';
import { generateChoreTodos, isMine, type Todo } from './todos';
import { googleTodos, onGoogleTasksChange, useGoogleTasks } from './gtasks';
import { Icon } from './icons';
import { apkVersion, installBack } from './android';
import { SHOP_SETTINGS_ID, getShopSettings, shopMode, type ShopMode } from './shopping';
import { NAV_SLOTS, PINNABLE, setNav, setTheme, useNav, useTheme, type PinTab } from './prefs';

type Tab = 'start' | 'plan' | 'einkauf' | 'todo' | 'notizen' | 'mehr' | 'menues' | 'familie' | 'kalender' | 'dokumente' | 'leiste' | 'gruesse' | 'einstellungen' | 'datenschutz' | 'portionen' | 'sicherung' | 'neuigkeiten' | 'meldungen';

const TITLES: Record<Tab, string> = {
  start: 'Start',
  plan: 'Wochenplan',
  einkauf: 'Einkauf',
  todo: 'ToDo',
  notizen: 'Notizen',
  mehr: 'Mehr',
  menues: 'Menüs',
  familie: 'Familie',
  kalender: 'Kalender',
  dokumente: 'Dokumente',
  leiste: 'Menüleiste',
  gruesse: 'Unsere Grüsse',
  einstellungen: 'Einstellungen',
  datenschutz: 'Datenschutz',
  portionen: 'Portionen',
  meldungen: 'Benachrichtigungen',
  sicherung: 'Datensicherung',
  neuigkeiten: 'Neuigkeiten',
};

/** Name in der Menüleiste und auf «Mehr», mit Beschreibung und Kachelfarbe. */
const PAGE_INFO: Record<PinTab, { label: string; sub: string; color: number }> = {
  einkauf: { label: 'Einkauf', sub: 'Einkaufsliste aus dem Wochenplan', color: 2 },
  todo: { label: 'ToDo', sub: 'Aufgaben und Ämtli', color: 4 },
  notizen: { label: 'Notizen', sub: 'Notizen und Listen', color: 5 },
  kalender: { label: 'Kalender', sub: 'Termine aus Google Kalender', color: 3 },
  plan: { label: 'Wochenplan', sub: 'Menüs für die Woche planen', color: 1 },
  menues: { label: 'Menüs', sub: 'Gerichte erfassen und importieren', color: 2 },
  gruesse: { label: 'Unsere Grüsse', sub: 'Album mit Liebesgrüssen', color: 4 },
  dokumente: { label: 'Dokumente', sub: 'Scannen: Versicherungen, Garantien, Quittungen', color: 4 },
  familie: { label: 'Familie', sub: 'Personen, gemeinsam nutzen', color: 5 },
  einstellungen: { label: 'Einstellungen', sub: 'Benachrichtigungen, Portionen, Aussehen, Menüleiste, Datensicherung', color: 1 },
};
const shortLabel = (id: PinTab) => (id === 'gruesse' ? 'Grüsse' : PAGE_INFO[id].label);

/** Unterseiten: «Zurück» führt zu den Einstellungen statt zu «Mehr». */
const PARENT: Partial<Record<Tab, Tab>> = { leiste: 'einstellungen', datenschutz: 'einstellungen', portionen: 'einstellungen', sicherung: 'einstellungen', neuigkeiten: 'einstellungen', meldungen: 'einstellungen' };

declare const __APP_VERSION__: string;

/** Vom Widget «Termine» geöffnet? (?kalender=1 oder ?kalender=JJJJ-MM-TT für einen Tag) */
function readWidgetStart(): string | null {
  const m = /[?&]kalender=([0-9-]+)/.exec(location.search);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.hash);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(m[1]) ? m[1] : '';
  if (day) requestOpen('event', eventTarget(day), null);
  return day || 'kalender';
}

/** Vom Widget «ToDos» geöffnet? (?todo=1 oder ?todo=<ID> für ein bestimmtes ToDo) */
function readTodoWidgetStart(): boolean {
  const m = /[?&]todo=([^&#]+)/.exec(location.search);
  if (!m) return false;
  history.replaceState(null, '', location.pathname + location.hash);
  const id = decodeURIComponent(m[1]);
  if (id !== '1') requestOpen('todo', id, null);
  return true;
}

export function App() {
  // Die App startet immer mit der Startseite – ausser nach der Rückkehr von der Google-Anmeldung
  // oder wenn eine andere App ein Dokument geteilt hat.
  const [shared] = useState(readShareStart);
  const [fromWidget] = useState(readWidgetStart);
  const [fromTodoWidget] = useState(readTodoWidgetStart);
  const [tab, setTabState] = useState<Tab>(() =>
    shared ? 'dokumente' : fromWidget || readReturnFromGoogle() ? 'kalender' : fromTodoWidget ? 'todo' : 'start',
  );
  const setTab = (t: Tab) => {
    setTabState(t);
    window.scrollTo(0, 0);
  };
  const [persistent, setPersistent] = useState<boolean | null>(null);
  const [apk] = useState(apkVersion);
  const sync = useSync();
  useThinAlbum();
  const [online, setOnline] = useState(navigator.onLine);

  // Ämtli: fällige Wochen automatisch als ToDo eröffnen (beim Start, bei Änderungen, beim Zurückkehren)
  useEffect(() => {
    const gen = () => void generateChoreTodos();
    gen();
    const offC = onChange('chores', gen);
    const offP = onChange('persons', gen);
    const vis = () => document.visibilityState === 'visible' && gen();
    document.addEventListener('visibilitychange', vis);
    const t = window.setInterval(gen, 30 * 60000);
    return () => {
      offC();
      offP();
      document.removeEventListener('visibilitychange', vis);
      clearInterval(t);
    };
  }, []);

  // Direkt zu einem Menü, einer Notiz oder einem ToDo springen (Startseite, ToDo → Notiz) und wieder zurück
  useEffect(() => {
    const off1 = onOpenRequest((kind) => setTab(TAB_FOR[kind] as Tab));
    const off2 = onNavBack((from) => setTab(from as Tab));
    return () => {
      off1();
      off2();
    };
  }, []);

  // Widgets «Termine» und «ToDos» (APK): beim Start, bei Änderungen und beim Verlassen der App nachführen.
  // Antippen öffnet den Kalender bzw. das ToDo.
  useEffect(() => {
    void pushWidget();
    const off = onChange('persons', () => void pushWidget());
    const offT = onChange('todos', () => void pushTodoWidget(500));
    const offG = onGoogleTasksChange(() => void pushTodoWidget(500));
    const vis = () => document.visibilityState === 'hidden' && void pushWidget();
    document.addEventListener('visibilitychange', vis);
    (window as unknown as { fpOpenCalendar?: (day: string) => boolean }).fpOpenCalendar = (day) => {
      if (day) requestOpen('event', eventTarget(day), null);
      else setTab('kalender');
      return true;
    };
    (window as unknown as { fpOpenTodo?: (id: string) => boolean }).fpOpenTodo = (id) => {
      if (id) requestOpen('todo', id, null);
      else setTab('todo');
      return true;
    };
    return () => {
      off();
      offT();
      offG();
      document.removeEventListener('visibilitychange', vis);
    };
  }, []);

  // Zurück-Taste der Android-App: Fenster schliessen, Seite zurück, zur Startseite
  const tabRef = useRef(tab);
  tabRef.current = tab;
  useEffect(() => {
    installBack(() => {
      if (tabRef.current === 'start') return false;
      setTab('start');
      return true;
    });
  }, []);

  // Zähler in der Menüleiste: meine offenen ToDos
  const todos = useRecords<Todo>('todos');
  const persons = useRecords<Person>('persons');
  const me = useMe(persons);
  const gtasks = useGoogleTasks();
  const myOpen =
    (todos ?? []).filter((t) => !t.done && !t.cleared && isMine(t, me)).length + googleTodos(gtasks.cache, me).filter((t) => !t.done).length;

  useEffect(() => {
    requestPersistentStorage().then(setPersistent);
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  // Menüleiste: jede Person legt auf ihrem Handy fest, was angeheftet ist (Start Mitte, Mehr rechts)
  const pinned = useNav();
  const inMore = tab !== 'start' && tab !== 'mehr' && !(pinned as string[]).includes(tab);

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-left">
          {inMore && (
            <button className="topbar-back" data-back aria-label={'Zurück zu ' + TITLES[PARENT[tab] ?? 'mehr']} onClick={() => setTab(PARENT[tab] ?? 'mehr')}>
              ‹
            </button>
          )}
          <h1>{TITLES[tab]}</h1>
        </div>
        {!online ? (
          <span className="pill">offline</span>
        ) : sync.household ? (
          <button className="pill pill-cloud" onClick={() => setTab('familie')} title="Abgleich">
            <Icon name={sync.status === 'läuft' ? 'sync' : sync.status === 'fehler' ? 'warn' : 'wolke'} />
          </button>
        ) : null}
      </header>

      <main className="content">
        {tab === 'start' ? (
          <StartPage goto={(t) => setTab(t as Tab)} />
        ) : tab === 'familie' ? (
          <FamilyPage />
        ) : tab === 'menues' ? (
          <MenusPage />
        ) : tab === 'plan' ? (
          <PlanPage />
        ) : tab === 'einkauf' ? (
          <ShoppingPage />
        ) : tab === 'todo' ? (
          <TodoPage />
        ) : tab === 'notizen' ? (
          <NotesPage />
        ) : tab === 'dokumente' ? (
          <DocsPage shared={shared} />
        ) : tab === 'gruesse' ? (
          <GreetingsPage />
        ) : tab === 'kalender' ? (
          <CalendarPage goto={(t) => setTab(t as Tab)} />
        ) : tab === 'leiste' ? (
          <NavSettingsPage />
        ) : tab === 'einstellungen' ? (
          <SettingsPage goto={setTab} apk={apk} />
        ) : tab === 'portionen' ? (
          <FamilyPage portions />
        ) : tab === 'sicherung' ? (
          <BackupPage />
        ) : tab === 'meldungen' ? (
          <NotifyPage />
        ) : tab === 'neuigkeiten' ? (
          <NewsPage />
        ) : tab === 'datenschutz' ? (
          <PrivacyPage />
        ) : (
          <MorePage goto={setTab} pinned={pinned} />
        )}

        <footer className="foot muted">
          Version {__APP_VERSION__}
          {apk && <> · Android-App {apk.name || apk.code}</>}
          <br />
          {persistent === true && 'Daten dauerhaft auf diesem Gerät gespeichert ✓'}
          {persistent === false && 'Daten auf diesem Gerät gespeichert'}
        </footer>
      </main>

      <WhoAmIPrompt />
      <Welcome onJoin={() => setTab('familie')} />
      <GreetingGate />

      <TabBar pinned={pinned} tab={tab} inMore={inMore} myOpen={myOpen} onTab={setTab} />
    </div>
  );
}

/** Menüleiste unten: 2 Plätze, Start (Mitte), 1 Platz, Mehr. Ohne onTab = nur Vorschau. */
function TabBar({ pinned, tab, inMore, myOpen, onTab }: { pinned: PinTab[]; tab: Tab | null; inMore: boolean; myOpen: number; onTab?: (t: Tab) => void }) {
  const slots: Array<PinTab | null> = Array.from({ length: NAV_SLOTS }, (_, i) => pinned[i] ?? null);
  const items: Array<Tab | null> = [slots[0], slots[1], 'start', slots[2], 'mehr'];
  return (
    <nav className={onTab ? 'tabbar' : 'tabbar-demo'}>
      {items.map((id, i) => {
        if (!id)
          return (
            <span key={'frei' + i} className="tab free" aria-hidden>
              <span className="tab-icon">
                <svg className="ico" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <rect x="5" y="5" width="14" height="14" rx="4" strokeDasharray="3 3" />
                </svg>
              </span>
              <span>frei</span>
            </span>
          );
        const active = id === tab || (id === 'mehr' && inMore);
        const label = id === 'start' ? 'Start' : id === 'mehr' ? 'Mehr' : shortLabel(id as PinTab);
        return (
          <button
            key={id}
            className={'tab' + (active ? ' active' : '') + (id === 'start' ? ' home' : '')}
            onClick={onTab ? () => onTab(id) : undefined}
            tabIndex={onTab ? undefined : -1}
            aria-current={active ? 'page' : undefined}
          >
            <span className="tab-icon" aria-hidden>
              <Icon name={id} />
              {id === 'todo' && myOpen > 0 && <span className="tab-badge">{myOpen > 99 ? '99+' : myOpen}</span>}
            </span>
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** «Mehr»: alle Seiten, die nicht in der Menüleiste angeheftet sind, und die Einstellungen. */
function MorePage({ goto, pinned }: { goto: (t: Tab) => void; pinned: PinTab[] }) {
  const rest = PINNABLE.filter((id) => !pinned.includes(id));
  return (
    <>
      <ul className="more-grid">
        {rest.map((id) => (
          <li key={id}>
            <button className="row" onClick={() => goto(id)}>
              <span className={'more-ico mc-' + PAGE_INFO[id].color}>
                <Icon name={id} />
              </span>
              <span className="row-main">
                {PAGE_INFO[id].label}
                <span className="row-sub">{PAGE_INFO[id].sub}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Einstellungen: eigene Seite (anheftbar wie ToDo), mit Datenschutz und Copyright. */
function SettingsPage({ goto, apk }: { goto: (t: Tab) => void; apk: ReturnType<typeof apkVersion> }) {
  const theme = useTheme();
  return (
    <>
      <button className="set-row" onClick={() => goto('leiste')}>
        <Icon name="leiste" />
        <span className="grow">Menüleiste anpassen</span>
        <span className="chev" aria-hidden>
          ›
        </span>
      </button>
      <button className="set-row" onClick={() => goto('meldungen')}>
        <Icon name="glocke" />
        <span className="grow">Benachrichtigungen</span>
        <span className="chev" aria-hidden>
          ›
        </span>
      </button>
      <ShopSetting />
      <button className="set-row" onClick={() => goto('portionen')}>
        <Icon name="familie" />
        <span className="grow">Portionen pro Person</span>
        <span className="chev" aria-hidden>
          ›
        </span>
      </button>
      <div className="set-box">
        <div className="set-box-h">
          <Icon name="aussehen" />
          Aussehen
        </div>
        <div className="seg" role="group" aria-label="Aussehen">
          <button className={theme === 'hell' ? 'on' : ''} onClick={() => setTheme('hell')}>
            Hell
          </button>
          <button className={theme === 'dunkel' ? 'on' : ''} onClick={() => setTheme('dunkel')}>
            Dunkel
          </button>
        </div>
      </div>
      <button className="set-row" onClick={() => goto('sicherung')}>
        <Icon name="sicherung" />
        <span className="grow">Datensicherung</span>
        <span className="chev" aria-hidden>
          ›
        </span>
      </button>
      <button className="set-row" onClick={() => goto('neuigkeiten')}>
        <Icon name="neu" />
        <span className="grow">Neuigkeiten</span>
        <span className="chev" aria-hidden>
          ›
        </span>
      </button>
      <button className="set-row" onClick={() => goto('datenschutz')}>
        <Icon name="schloss" />
        <span className="grow">Datenschutzerklärung</span>
        <span className="chev" aria-hidden>
          ›
        </span>
      </button>
      <div className="set-box about" data-testid="about">
        <div className="set-box-h">myFam.</div>
        <p className="hint small-hint">
          Version {__APP_VERSION__}
          {apk && (
            <>
              <br />
              Android-App {apk.name || apk.code}
            </>
          )}
        </p>
        <p className="copy">© {new Date().getFullYear() > 2026 ? '2026–' + new Date().getFullYear() : '2026'} Tobias Leibacher. Alle Rechte vorbehalten.</p>
      </div>
    </>
  );
}

/** Datenschutzerklärung in der App (gleicher Text wie datenschutz.html, auch offline). */
function PrivacyPage() {
  const [html, setHtml] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch('./datenschutz.html')
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then((t) => {
        const main = new DOMParser().parseFromString(t, 'text/html').querySelector('main');
        if (!main) throw new Error();
        main.querySelectorAll('[data-web-only]').forEach((e) => e.remove());
        main.querySelectorAll('a[href^="http"]').forEach((a) => a.setAttribute('target', '_blank'));
        setHtml(main.innerHTML);
      })
      .catch(() => setFailed(true));
  }, []);
  if (failed) return <p className="warn">Die Datenschutzerklärung lässt sich gerade nicht laden. Bitte mit Internet nochmals öffnen.</p>;
  if (html === null) return <p className="muted center">Lade …</p>;
  return <article className="privacy" dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Einkaufsliste aus den Menüs: gilt für die ganze Familie. Bereits Eingeplantes bleibt, wie es ist. */
function ShopSetting() {
  const rows = useRecords('shopping');
  if (!rows) return null;
  const s = getShopSettings(rows);
  const mode = shopMode(rows);
  const set = (m: ShopMode) => m !== mode && put('shopping', { ...s, id: SHOP_SETTINGS_ID, fromMenus: m === 'ein', ask: m === 'fragen' });
  return (
    <div className="set-box">
      <div className="set-box-h">
        <Icon name="einkauf" />
        Einkaufsliste aus Menüs
      </div>
      <p className="hint small-hint">
        Kommen die Zutaten von Menüs, die im Wochenplan eingeplant werden, in die Einkaufsliste? <b>Ein</b> = automatisch. <b>Fragen</b> = jedes Mal fragen, Artikel vorher anpassen. Umstellen ändert nichts an dem, was schon in der Liste ist. Gilt für die ganze Familie.
      </p>
      <div className="seg" role="group" aria-label="Einkaufsliste aus Menüs">
        <button className={mode === 'aus' ? 'on' : ''} onClick={() => set('aus')}>
          Aus
        </button>
        <button className={mode === 'fragen' ? 'on' : ''} onClick={() => set('fragen')}>
          Fragen
        </button>
        <button className={mode === 'ein' ? 'on' : ''} onClick={() => set('ein')}>
          Ein
        </button>
      </div>
    </div>
  );
}

/** Menüleiste anpassen: anheften, lösen, verschieben. Gilt für dieses Handy. */
function NavSettingsPage() {
  const pinned = useNav();
  const full = pinned.length >= NAV_SLOTS;
  const move = (i: number, d: number) => {
    const n = [...pinned];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    setNav(n);
  };
  const rest = PINNABLE.filter((id) => !pinned.includes(id));
  return (
    <>
      <p className="hint">Start bleibt in der Mitte, Mehr ganz rechts. Dazu kommen 3 Plätze: zwei links, einer rechts. Was nicht angeheftet ist, findest du unter «Mehr». Die Einstellung gilt für dieses Handy.</p>
      <div className="nav-preview" aria-label="Vorschau der Menüleiste">
        <TabBar pinned={pinned} tab="start" inMore={false} myOpen={0} />
      </div>
      <h3 className="nav-group">Angeheftet</h3>
      <ul className="nav-list">
        {pinned.map((id, i) => (
          <li key={id}>
            <span className="nav-num">{i + 1}</span>
            <span className="nav-name">
              <Icon name={id} />
              {shortLabel(id)}
            </span>
            <button className="nav-btn" aria-label={shortLabel(id) + ' nach links'} disabled={i === 0} onClick={() => move(i, -1)}>
              ‹
            </button>
            <button className="nav-btn" aria-label={shortLabel(id) + ' nach rechts'} disabled={i === pinned.length - 1} onClick={() => move(i, 1)}>
              ›
            </button>
            <button className="nav-btn" aria-label={shortLabel(id) + ' lösen'} onClick={() => setNav(pinned.filter((x) => x !== id))}>
              ✕
            </button>
          </li>
        ))}
        <li>
          <span className="nav-num off">·</span>
          <span className="nav-name">
            <Icon name="start" />
            Start
          </span>
          <span className="nav-fixed">immer Mitte</span>
        </li>
        <li>
          <span className="nav-num off">·</span>
          <span className="nav-name">
            <Icon name="mehr" />
            Mehr
          </span>
          <span className="nav-fixed">immer rechts</span>
        </li>
      </ul>
      <h3 className="nav-group">Unter «Mehr»</h3>
      <ul className="nav-list">
        {rest.map((id) => (
          <li key={id}>
            <span className="nav-name">
              <Icon name={id} />
              {shortLabel(id)}
            </span>
            <button className="nav-pin" disabled={full} onClick={() => setNav([...pinned, id])}>
              Anheften
            </button>
          </li>
        ))}
      </ul>
      {full && <p className="hint">Alle 3 Plätze sind belegt. Zuerst oben einen Knopf lösen (✕).</p>}
    </>
  );
}
