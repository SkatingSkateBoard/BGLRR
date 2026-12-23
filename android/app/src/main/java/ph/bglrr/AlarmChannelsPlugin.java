package ph.bglrr;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

@CapacitorPlugin(name = "AlarmChannels")
public class AlarmChannelsPlugin extends Plugin {

  @PluginMethod
  public void createChannels(PluginCall call) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      call.resolve();
      return;
    }
    Context ctx = getContext();
    NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
    JSArray list = call.getArray("channels");
    if (list == null) {
      call.reject("No channels given.");
      return;
    }
    try {
      for (int i = 0; i < list.length(); i++) {
        JSONObject c = list.getJSONObject(i);
        boolean alarm = c.optBoolean("alarm", false);

        NotificationChannel ch = new NotificationChannel(
            c.getString("id"),
            c.getString("name"),
            alarm ? NotificationManager.IMPORTANCE_HIGH : NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription(c.optString("description", ""));
        ch.enableVibration(true);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setBypassDnd(alarm);

        String sound = c.optString("sound", "");
        if (!sound.isEmpty()) {
          Uri uri = Uri.parse("android.resource://" + ctx.getPackageName() + "/raw/" + sound);
          AudioAttributes attrs = new AudioAttributes.Builder()
              .setUsage(alarm ? AudioAttributes.USAGE_ALARM : AudioAttributes.USAGE_NOTIFICATION)
              .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
              .build();
          ch.setSound(uri, attrs);
        }

        nm.createNotificationChannel(ch);
      }
      call.resolve();
    } catch (Exception e) {
      call.reject(e.getMessage());
    }
  }

  @PluginMethod
  public void openChannelSettings(PluginCall call) {
    Intent intent = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);
    intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
    intent.putExtra(Settings.EXTRA_CHANNEL_ID, call.getString("channelId"));
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    getContext().startActivity(intent);
    call.resolve();
  }
}