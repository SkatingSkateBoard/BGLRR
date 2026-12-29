package ph.bglrr;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class AlertActivity extends Activity {
  public static final String EXTRA_TITLE = "title";
  public static final String EXTRA_BODY = "body";
  public static final String EXTRA_NOTIFICATION_ID = "notificationId";

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    // Show over the lock screen and wake the screen.
    if (Build.VERSION.SDK_INT >= 27) {
      setShowWhenLocked(true);
      setTurnScreenOn(true);
    } else {
      getWindow().addFlags(
          WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
              | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
    }

    String title = getIntent().getStringExtra(EXTRA_TITLE);
    String body = getIntent().getStringExtra(EXTRA_BODY);

    LinearLayout root = new LinearLayout(this);
    root.setOrientation(LinearLayout.VERTICAL);
    root.setGravity(Gravity.CENTER);
    root.setBackgroundColor(Color.parseColor("#B91C1C"));
    root.setPadding(64, 64, 64, 64);

    TextView heading = new TextView(this);
    heading.setText("EMERGENCY ALERT");
    heading.setTextColor(Color.WHITE);
    heading.setTextSize(16);
    heading.setGravity(Gravity.CENTER);

    TextView titleView = new TextView(this);
    titleView.setText(title != null ? title : "New emergency");
    titleView.setTextColor(Color.WHITE);
    titleView.setTextSize(26);
    titleView.setGravity(Gravity.CENTER);
    titleView.setPadding(0, 32, 0, 32);

    TextView bodyView = new TextView(this);
    bodyView.setText(body != null ? body : "");
    bodyView.setTextColor(Color.WHITE);
    bodyView.setTextSize(16);
    bodyView.setGravity(Gravity.CENTER);

    Button open = new Button(this);
    open.setText("OPEN BGLRR");
    open.setOnClickListener(v -> openApp());

    Button dismiss = new Button(this);
    dismiss.setText("DISMISS");
    dismiss.setOnClickListener(v -> finishAlert());

    root.addView(heading);
    root.addView(titleView);
    root.addView(bodyView);
    root.addView(open);
    root.addView(dismiss);
    setContentView(root);
  }

  private void openApp() {
    Intent intent = new Intent(this, MainActivity.class);
    intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    startActivity(intent);
    finishAlert();
  }

  private void finishAlert() {
    int id = getIntent().getIntExtra(EXTRA_NOTIFICATION_ID, -1);
    if (id != -1) {
      NotificationManager nm = getSystemService(NotificationManager.class);
      nm.cancel(id);
    }
    finish();
  }
}