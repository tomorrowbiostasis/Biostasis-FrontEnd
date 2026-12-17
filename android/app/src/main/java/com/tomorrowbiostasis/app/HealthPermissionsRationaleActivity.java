package com.tomorrowbiostasis.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.widget.Toast;

/**
 * Opened by Health Connect when the member taps the privacy policy link on its
 * permission screen. Shows the policy in the browser, then gets out of the way.
 */
public class HealthPermissionsRationaleActivity extends Activity {

    // Same address as privacyUrl in src/i18n/locales/en.ts
    private static final String PRIVACY_POLICY_URL = "https://tomorrowbiostasis.com/privacy/";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(PRIVACY_POLICY_URL)));
        } catch (ActivityNotFoundException e) {
            Log.w("HealthRationale", "No browser to show the privacy policy", e);
            Toast.makeText(this, PRIVACY_POLICY_URL, Toast.LENGTH_LONG).show();
        }
        finish();
    }
}
