package ph.bglrr;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import android.media.AudioManager;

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

  // Reads what Android itself says about location, microphone, and the phone's location service.
  @PluginMethod
  public void getPermissions(PluginCall call) {
    Context ctx = getContext();
    boolean location =
        ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    boolean mic =
        ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;

    LocationManager lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
    boolean services =
        lm != null
            && (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)
                || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER));

    JSObject result = new JSObject();
    result.put("location", location ? "granted" : "denied");
    result.put("microphone", mic ? "granted" : "denied");
    result.put("locationServices", services);
    call.resolve(result);
  }

  // Android 14 and later: whether BGLRR may show full-screen alerts. Always true on older Android.
  @PluginMethod
  public void canUseFullScreen(PluginCall call) {
    boolean allowed = true;
    if (Build.VERSION.SDK_INT >= 34) {
      NotificationManager nm = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
      allowed = nm != null && nm.canUseFullScreenIntent();
    }
    JSObject result = new JSObject();
    result.put("allowed", allowed);
    call.resolve(result);
  }

  // Opens BGLRR's "Full screen notifications" page on Android 14 and later.
  // Older Android opens the App info page instead.
  @PluginMethod
  public void openFullScreenSettings(PluginCall call) {
    try {
      Intent intent;
      if (Build.VERSION.SDK_INT >= 34) {
        intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
        intent.setData(Uri.parse("package:" + getContext().getPackageName()));
      } else {
        intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
      }
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      getContext().startActivity(intent);
      call.resolve();
    } catch (Exception e) {
      call.reject(e.getMessage());
    }
  }

  @PluginMethod
  public void openChannelSettings(PluginCall call) {
    try {
      Intent intent = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);
      intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
      intent.putExtra(Settings.EXTRA_CHANNEL_ID, call.getString("channelId"));
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      getContext().startActivity(intent);
      call.resolve();
    } catch (Exception e) {
      call.reject(e.getMessage());
    }
  }

  // Opens BGLRR's App info page, where Location, Microphone, and Notifications are.
  @PluginMethod
  public void openAppSettings(PluginCall call) {
    try {
      Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
      intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      getContext().startActivity(intent);
      call.resolve();
    } catch (Exception e) {
      call.reject(e.getMessage());
    }
  }

  // Opens BGLRR's notification page, which lists every alarm.
  @PluginMethod
  public void openAppNotificationSettings(PluginCall call) {
    try {
      Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
      intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      getContext().startActivity(intent);
      call.resolve();
    } catch (Exception e) {
      call.reject(e.getMessage());
    }
  }

  // Opens the phone's own Location screen, for when the location service is switched off.
  @PluginMethod
  public void openLocationSettings(PluginCall call) {
    try {
      Intent intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      getContext().startActivity(intent);
      call.resolve();
    } catch (Exception e) {
      call.reject(e.getMessage());
    }
  }

    // Reads the ringer switch: sound, vibrate or silent. Silent and vibrate mute notification sounds.
  @PluginMethod
  public void getRingerMode(PluginCall call) {
    String mode = "sound";
    AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    if (am != null) {
      int ringer = am.getRingerMode();
      if (ringer == AudioManager.RINGER_MODE_SILENT) mode = "silent";
      else if (ringer == AudioManager.RINGER_MODE_VIBRATE) mode = "vibrate";
    }
    JSObject result = new JSObject();
    result.put("mode", mode);
    call.resolve(result);
  }

  // Opens the phone's sound settings so the responder can switch the ringer back to sound.
  @PluginMethod
  public void openSoundSettings(PluginCall call) {
    try {
      Intent intent = new Intent(Settings.ACTION_SOUND_SETTINGS);
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      getContext().startActivity(intent);
      call.resolve();
    } catch (Exception e) {
      call.reject(e.getMessage());
    }
  }
}