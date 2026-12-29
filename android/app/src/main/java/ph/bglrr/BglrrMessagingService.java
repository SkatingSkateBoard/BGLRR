package ph.bglrr;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import com.capacitorjs.plugins.pushnotifications.PushNotificationsPlugin;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

public class BglrrMessagingService extends FirebaseMessagingService {

  @Override
  public void onNewToken(String token) {
    super.onNewToken(token);
    PushNotificationsPlugin.onNewToken(token);
  }

  @Override
  public void onMessageReceived(RemoteMessage message) {
    super.onMessageReceived(message);
    Map<String, String> data = message.getData();

    String title = data.get("title");
    String body = data.get("body");
    if (title == null && message.getNotification() != null) title = message.getNotification().getTitle();
    if (body == null && message.getNotification() != null) body = message.getNotification().getBody();
    if (title == null) title = "BGLRR";
    if (body == null) body = "";

    // The app is open: the dashboard already plays the alarm, so don't alert twice.
    if (MainActivity.inForeground) return;

    String channelId = data.get("channelId");
    if (channelId == null) return;

    boolean fullscreen = "true".equals(data.get("fullscreen"));

    // Same ID for the same emergency, so a repeat alert replaces the earlier notification.
    String key = data.get("emergencyId") != null ? data.get("emergencyId") : title + body;
    int notificationId = Math.abs(key.hashCode());

    Intent openApp = new Intent(this, MainActivity.class);
    openApp.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    PendingIntent contentIntent = PendingIntent.getActivity(
        this, notificationId, openApp,
        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

    NotificationCompat.Builder builder = new NotificationCompat.Builder(this, channelId)
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
        .setPriority(NotificationCompat.PRIORITY_MAX)
        .setCategory(fullscreen ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_MESSAGE)
        .setAutoCancel(true)
        .setContentIntent(contentIntent);

    if (fullscreen && canUseFullScreen()) {
      Intent alert = new Intent(this, AlertActivity.class);
      alert.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      alert.putExtra(AlertActivity.EXTRA_TITLE, title);
      alert.putExtra(AlertActivity.EXTRA_BODY, body);
      alert.putExtra(AlertActivity.EXTRA_NOTIFICATION_ID, notificationId);
      PendingIntent fullScreenIntent = PendingIntent.getActivity(
          this, notificationId, alert,
          PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
      builder.setFullScreenIntent(fullScreenIntent, true);
    }

    NotificationManager nm = getSystemService(NotificationManager.class);
    nm.notify(notificationId, builder.build());
  }

  // Android 14 and later: full-screen alerts need the user's permission. Without it, the alert
  // still shows as a normal heads-up notification.
  private boolean canUseFullScreen() {
    if (Build.VERSION.SDK_INT < 34) return true;
    NotificationManager nm = getSystemService(NotificationManager.class);
    return nm.canUseFullScreenIntent();
  }
}