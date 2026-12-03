package ch.leibitech.familyplanner;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/**
 * Push-Nachrichten (APK 1.7, E60) über Firebase Cloud Messaging.
 * Die Push-Adresse (Token) wird hier gemerkt; die App holt sie mit FPAndroid.pushToken()
 * und meldet sie bei Supabase an. Der Server schickt nur Daten (Titel, Text, was öffnen),
 * die Meldung baut immer diese Klasse – gleich, ob die App offen ist oder nicht.
 */
public class Push extends FirebaseMessagingService {

    static final String CHANNEL = "meldungen";
    private static final String PREFS = "fp_push";

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Gibt es Firebase in dieser APK (google-services.json beim Bauen vorhanden)? */
    static boolean available(Context c) {
        try {
            return !FirebaseApp.getApps(c).isEmpty();
        } catch (Exception e) {
            return false;
        }
    }

    /** Push-Adresse holen und merken (beim Start der App). */
    static void refreshToken(Context c) {
        if (!available(c)) return;
        final Context app = c.getApplicationContext();
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
                if (task.isSuccessful() && task.getResult() != null) prefs(app).edit().putString("token", task.getResult()).apply();
            });
        } catch (Exception e) {
            // Firebase nicht bereit – dann eben ohne Meldungen
        }
    }

    static String token(Context c) {
        return prefs(c).getString("token", "");
    }

    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Meldungen", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Neue ToDos und Erinnerungen von myFam.");
        nm.createNotificationChannel(ch);
    }

    @Override
    public void onNewToken(String token) {
        prefs(this).edit().putString("token", token).apply();
    }

    @Override
    public void onMessageReceived(RemoteMessage msg) {
        Map<String, String> d = msg.getData();
        String title = d.get("title");
        String body = d.get("body");
        if (title == null || title.isEmpty()) return;
        show(this, title, body == null ? "" : body, d.get("open"), d.get("id"));
    }

    static void show(Context c, String title, String body, String open, String id) {
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return;
        ensureChannel(c);
        Intent tap = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if ("todo".equals(open)) tap.setAction(TodoWidget.ACTION_OPEN).putExtra(TodoWidget.EXTRA_ID, id == null ? "" : id);
        int nr = (int) (System.currentTimeMillis() % Integer.MAX_VALUE);
        PendingIntent pi = PendingIntent.getActivity(c, nr, tap, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder n = new NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_myfam)
            .setColor(0xFF6C4CF5)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pi);
        try {
            NotificationManagerCompat.from(c).notify(nr, n.build());
        } catch (SecurityException e) {
            // Meldungen nicht erlaubt
        }
    }
}
