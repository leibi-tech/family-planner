package ch.leibitech.familyplanner;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.FileProvider;
import androidx.core.content.IntentCompat;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.ByteArrayOutputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    // Nur die eigene App darf Dateien speichern/teilen
    static final String HOME = "https://leibi-tech.github.io/family-planner/";
    // Gleiche Grenze wie in der App (Dokumente höchstens 20 MB)
    static final int MAX_SHARE = 20 * 1024 * 1024;

    // Von einer anderen App geteilte Datei, bis die App sie abholt (FPAndroid.takeShared)
    private volatile String shared = null;

    private static final int ASK_NOTIFY = 7301;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        final WebView web = getBridge().getWebView();

        // Speichern und Teilen für die App (window.FPAndroid). Danach neu laden,
        // damit die erste Seite die Verbindung sicher schon hat.
        web.addJavascriptInterface(new FpAndroid(), "FPAndroid");
        // Push-Nachrichten (APK 1.7): Kanal anlegen, Push-Adresse holen
        Push.ensureChannel(this);
        Push.refreshToken(this);
        String[] w = widgetOpen(getIntent());
        if (w != null) web.loadUrl(w[0]);
        else if (!receiveShare(getIntent())) web.loadUrl(HOME);

        // Zurück-Taste: die App entscheidet (Fenster schliessen, Seite zurück).
        // Gibt sie false zurück (Startseite), geht die App in den Hintergrund.
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    web.evaluateJavascript(
                        "(function(){try{return window.fpBack?window.fpBack():false}catch(e){return false}})()",
                        (result) -> {
                            if (!"true".equals(result)) moveTaskToBack(true);
                        }
                    );
                }
            }
        );
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        final String[] w = widgetOpen(intent);
        if (w != null) {
            // App läuft schon: direkt zum Kalender bzw. ToDo springen, sonst neu laden
            final WebView web = getBridge().getWebView();
            String url = web.getUrl();
            if (url == null || !url.startsWith(HOME)) {
                web.loadUrl(w[0]);
                return;
            }
            web.evaluateJavascript(
                "(function(){try{return " + w[1] + "}catch(e){return false}})()",
                (result) -> {
                    if (!"true".equals(result)) web.loadUrl(w[0]);
                }
            );
            return;
        }
        receiveShare(intent);
    }

    /**
     * Von einem Widget geöffnet? Gibt { Adresse beim Neuladen, JavaScript bei laufender App } zurück, sonst null.
     * «Termine»: Tag (JJJJ-MM-TT) oder nur Kalender. «ToDos»: ein bestimmtes ToDo oder nur die ToDo-Seite.
     */
    private String[] widgetOpen(Intent intent) {
        if (intent == null) return null;
        String action = intent.getAction();
        if (TermineWidget.ACTION_OPEN.equals(action)) {
            String day = intent.getStringExtra(TermineWidget.EXTRA_DAY);
            setIntent(new Intent());
            if (day == null || !day.matches("\\d{4}-\\d{2}-\\d{2}")) day = "";
            return new String[] {
                HOME + "?kalender=" + (day.isEmpty() ? "1" : day),
                "window.fpOpenCalendar?window.fpOpenCalendar('" + day + "'):false",
            };
        }
        if (TodoWidget.ACTION_OPEN.equals(action)) {
            String id = intent.getStringExtra(TodoWidget.EXTRA_ID);
            setIntent(new Intent());
            if (id == null || !id.matches("[A-Za-z0-9:_.-]{1,200}")) id = "";
            return new String[] {
                HOME + "?todo=" + (id.isEmpty() ? "1" : Uri.encode(id)),
                "window.fpOpenTodo?window.fpOpenTodo('" + id + "'):false",
            };
        }
        return null;
    }

    /**
     * «Teilen» aus einer anderen App: Datei einlesen, merken und die App mit ?teilen=1 öffnen.
     * Die App holt die Datei dann mit FPAndroid.takeShared() ab und zeigt sie bei den Dokumenten.
     */
    private boolean receiveShare(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return false;
        final Uri uri = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
        final String type = intent.getType();
        setIntent(new Intent()); // nicht ein zweites Mal übernehmen
        if (uri == null) return false;
        new Thread(() -> {
            String json = null;
            String problem = null;
            try {
                String mime = getContentResolver().getType(uri);
                if (mime == null) mime = type == null ? "" : type;
                String name = "Dokument";
                try (Cursor c = getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                    if (c != null && c.moveToFirst() && !c.isNull(0)) name = c.getString(0);
                }
                ByteArrayOutputStream buf = new ByteArrayOutputStream();
                try (InputStream in = getContentResolver().openInputStream(uri)) {
                    if (in == null) throw new Exception("Datei nicht lesbar");
                    byte[] chunk = new byte[65536];
                    int n;
                    while ((n = in.read(chunk)) > 0) {
                        buf.write(chunk, 0, n);
                        if (buf.size() > MAX_SHARE) throw new IllegalStateException();
                    }
                }
                JSONObject o = new JSONObject();
                o.put("name", safeName(name));
                o.put("mime", mime);
                o.put("data", Base64.encodeToString(buf.toByteArray(), Base64.NO_WRAP));
                json = o.toString();
            } catch (IllegalStateException e) {
                problem = "Die Datei ist zu gross (höchstens 20 MB).";
            } catch (Exception e) {
                problem = "Die Datei liess sich nicht übernehmen: " + e.getMessage();
            }
            final String result = json;
            final String msg = problem;
            runOnUiThread(() -> {
                shared = result;
                if (msg != null) toast(msg);
                getBridge().getWebView().loadUrl(result != null ? HOME + "?teilen=1" : HOME);
            });
        }).start();
        return true;
    }

    /**
     * Darf die App Meldungen zeigen? «granted», «ask» (fragen möglich), «denied» (nur noch über die
     * Android-Einstellungen) oder «unavailable» (diese APK hat kein Firebase).
     */
    private String notifyState() {
        if (!Push.available(this)) return "unavailable";
        if (NotificationManagerCompat.from(this).areNotificationsEnabled()) return "granted";
        if (Build.VERSION.SDK_INT < 33) return "denied";
        boolean asked = Push.prefs(this).getBoolean("asked", false);
        if (asked && !ActivityCompat.shouldShowRequestPermissionRationale(this, Manifest.permission.POST_NOTIFICATIONS)) return "denied";
        return "ask";
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == ASK_NOTIFY) {
            Push.refreshToken(this);
            getBridge().getWebView().evaluateJavascript("window.fpPushChanged&&window.fpPushChanged()", null);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        // z.B. zurück aus den Android-Einstellungen: App neu nachsehen lassen
        getBridge().getWebView().evaluateJavascript("window.fpPushChanged&&window.fpPushChanged()", null);
    }

    /** Adresse der angezeigten Seite (darf nur auf dem Haupt-Thread gelesen werden). */
    private String currentUrl() {
        FutureTask<String> task = new FutureTask<>(() -> getBridge().getWebView().getUrl());
        runOnUiThread(task);
        try {
            return task.get(2, TimeUnit.SECONDS);
        } catch (Exception e) {
            return null;
        }
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    private static String safeName(String name) {
        String n = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        return n.isEmpty() ? "Dokument" : n;
    }

    /** Läuft auf dem Haupt-Thread, aber nur wenn die eigene App angezeigt wird. */
    private void onApp(Runnable job) {
        runOnUiThread(() -> {
            WebView web = getBridge().getWebView();
            String url = web.getUrl();
            if (url == null || !url.startsWith(HOME)) return;
            try {
                job.run();
            } catch (Exception e) {
                toast("Das hat nicht geklappt: " + e.getMessage());
            }
        });
    }

    private void open(Uri uri, String mime) {
        Intent view = new Intent(Intent.ACTION_VIEW);
        view.setDataAndType(uri, mime);
        view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(view);
        } catch (ActivityNotFoundException e) {
            // keine passende App zum Anzeigen: gespeichert ist die Datei trotzdem
        }
    }

    private File cacheFile(String name, byte[] data) throws Exception {
        File dir = new File(getCacheDir(), "teilen");
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("Ordner fehlt");
        File f = new File(dir, safeName(name));
        try (FileOutputStream out = new FileOutputStream(f)) {
            out.write(data);
        }
        return f;
    }

    private Uri providerUri(File f) {
        return FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", f);
    }

    class FpAndroid {

        /** Installierte Version (für den Hinweis «Neue Android-App bereit»). */
        @JavascriptInterface
        public int versionCode() {
            try {
                return (int) PackageInfoCompat.getLongVersionCode(getPackageManager().getPackageInfo(getPackageName(), 0));
            } catch (Exception e) {
                return 0;
            }
        }

        @JavascriptInterface
        public String versionName() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "";
            }
        }

        /** Push-Adresse dieses Handys (APK 1.7) oder leer, solange es keine gibt. */
        @JavascriptInterface
        public String pushToken() {
            String url = currentUrl();
            if (url == null || !url.startsWith(HOME)) return "";
            return Push.token(getApplicationContext());
        }

        /** Dürfen Meldungen erscheinen? granted / ask / denied / unavailable */
        @JavascriptInterface
        public String pushPermission() {
            return notifyState();
        }

        /** Um Erlaubnis fragen bzw. die Android-Einstellungen für Meldungen öffnen. */
        @JavascriptInterface
        public void pushRequest() {
            onApp(() -> {
                String st = notifyState();
                if ("ask".equals(st)) {
                    Push.prefs(MainActivity.this).edit().putBoolean("asked", true).apply();
                    ActivityCompat.requestPermissions(MainActivity.this, new String[] { Manifest.permission.POST_NOTIFICATIONS }, ASK_NOTIFY);
                } else if ("denied".equals(st)) {
                    Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                    try {
                        startActivity(i);
                    } catch (ActivityNotFoundException e) {
                        toast("Bitte in den Android-Einstellungen bei myFam. die Benachrichtigungen erlauben.");
                    }
                }
            });
        }

        /**
         * Von einer anderen App geteilte Datei abholen (nur einmal):
         * {"name": "...", "mime": "...", "data": "<base64>"} oder leer.
         */
        @JavascriptInterface
        public String takeShared() {
            String url = currentUrl();
            if (url == null || !url.startsWith(HOME)) return "";
            String s = shared;
            shared = null;
            return s == null ? "" : s;
        }

        /** Daten für ein Widget auf dem Startbildschirm: «termine» (APK 1.5) oder «todos» (APK 1.6). */
        @JavascriptInterface
        public void setWidget(String name, String json) {
            if (json == null || json.length() > 500000) return;
            String url = currentUrl();
            if (url == null || !url.startsWith(HOME)) return;
            if (TermineWidget.KEY.equals(name)) TermineWidget.save(getApplicationContext(), json);
            else if (TodoWidget.KEY.equals(name)) TodoWidget.save(getApplicationContext(), json);
        }

        /** Datei im Ordner «Download» speichern und gleich öffnen. */
        @JavascriptInterface
        public void saveFile(final String name, final String mime, final String base64) {
            final byte[] data = Base64.decode(base64, Base64.DEFAULT);
            onApp(() -> {
                try {
                    String file = safeName(name);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ContentValues v = new ContentValues();
                        v.put(MediaStore.Downloads.DISPLAY_NAME, file);
                        v.put(MediaStore.Downloads.MIME_TYPE, mime);
                        v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                        Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                        if (uri == null) throw new Exception("kein Speicherplatz");
                        try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                            if (out == null) throw new Exception("kein Zugriff");
                            out.write(data);
                        }
                        toast("Gespeichert im Ordner «Download»: " + file);
                        open(uri, mime);
                    } else {
                        // Ältere Android-Versionen: Kopie öffnen, dort lässt sie sich speichern
                        File f = cacheFile(file, data);
                        open(providerUri(f), mime);
                    }
                } catch (Exception e) {
                    toast("Speichern hat nicht geklappt: " + e.getMessage());
                }
            });
        }

        /** Android-Teilen-Fenster mit der Datei öffnen. */
        @JavascriptInterface
        public void shareFile(final String name, final String mime, final String base64) {
            final byte[] data = Base64.decode(base64, Base64.DEFAULT);
            onApp(() -> {
                try {
                    Uri uri = providerUri(cacheFile(name, data));
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType(mime);
                    send.putExtra(Intent.EXTRA_STREAM, uri);
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    Intent chooser = Intent.createChooser(send, safeName(name));
                    chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(chooser);
                } catch (Exception e) {
                    toast("Teilen hat nicht geklappt: " + e.getMessage());
                }
            });
        }
    }
}
