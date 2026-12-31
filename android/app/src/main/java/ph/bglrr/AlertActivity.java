package ph.bglrr;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class AlertActivity extends Activity {
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_BODY = "body";
    public static final String EXTRA_NOTIFICATION_ID = "notificationId";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window window = getWindow();
        window.addFlags(
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        );
        if (Build.VERSION.SDK_INT >= 31) {
            // Softly blur whatever is behind the card. Older Android shows it unblurred.
            window.setBackgroundBlurRadius(dp(30));
        }
        render();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        render();
    }

    private void render() {
        Intent intent = getIntent();
        String title = textOr(intent, EXTRA_TITLE, "Emergency alert");
        String body = textOr(intent, EXTRA_BODY, "");

        // No dark layer: the screen behind the card shows through.
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.TRANSPARENT);
        root.setPadding(dp(24), dp(24), dp(24), dp(24));

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(24), dp(24), dp(24), dp(20));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.WHITE);
        bg.setCornerRadius(dp(18));
        card.setBackground(bg);
        card.setElevation(dp(12));

        TextView heading = new TextView(this);
        heading.setText(title);
        heading.setTextSize(22);
        heading.setTypeface(null, Typeface.BOLD);
        heading.setTextColor(Color.parseColor("#0F172A"));
        card.addView(heading);

        if (!body.isEmpty()) {
            TextView bodyView = new TextView(this);
            bodyView.setText(body);
            bodyView.setTextSize(16);
            bodyView.setTextColor(Color.parseColor("#334155"));
            LinearLayout.LayoutParams bodyLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            bodyLp.topMargin = dp(12);
            card.addView(bodyView, bodyLp);
        }

        TextView received = new TextView(this);
        received.setText("Received: " + new SimpleDateFormat("h:mm a", Locale.getDefault()).format(new Date()));
        received.setTextSize(13);
        received.setTextColor(Color.parseColor("#64748B"));
        LinearLayout.LayoutParams receivedLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        receivedLp.topMargin = dp(12);
        card.addView(received, receivedLp);

        Button ok = new Button(this);
        ok.setText("OK");
        ok.setAllCaps(false);
        ok.setTextColor(Color.WHITE);
        ok.setTextSize(16);
        ok.setBackgroundColor(Color.parseColor("#B91C1C"));
        ok.setOnClickListener(v -> {
            // Close the alert and clear its notification. The app is not opened.
            int notificationId = getIntent().getIntExtra(EXTRA_NOTIFICATION_ID, -1);
            if (notificationId != -1) {
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) nm.cancel(notificationId);
            }
            finish();
        });
        LinearLayout.LayoutParams okLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(52));
        okLp.topMargin = dp(20);
        card.addView(ok, okLp);

        FrameLayout.LayoutParams cardLp = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.CENTER);
        root.addView(card, cardLp);

        setContentView(root);
    }

    private String textOr(Intent intent, String key, String fallback) {
        String value = intent.getStringExtra(key);
        return value == null || value.isEmpty() ? fallback : value;
    }

    private int dp(int value) {
        return (int) (value * getResources().getDisplayMetrics().density);
    }
}