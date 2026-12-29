package ph.bglrr;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  // True while the app is on screen. The alert service skips its own alert then,
  // because the dashboard already plays the alarm.
  public static volatile boolean inForeground = false;

  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(AlarmChannelsPlugin.class);
    super.onCreate(savedInstanceState);
  }

  @Override
  protected void onResume() {
    super.onResume();
    inForeground = true;
  }

  @Override
  protected void onPause() {
    super.onPause();
    inForeground = false;
  }
}