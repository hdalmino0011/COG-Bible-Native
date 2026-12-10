package org.cog.tjrbible;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends BridgeActivity {
    static {
        try {
            System.loadLibrary("smooth_engine");
        } catch (Throwable ignored) {
            // Graceful fallback if native library is absent
        }
    }

    public static native boolean nativeInitPerformanceEngine();
    public static native boolean nativeFastSearch(String text, String query);
    public static native void nativeOptimizeMemory();

    private volatile File downloadedApkFile = null;
    private volatile boolean isDownloadingUpdate = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        if (getWindow() != null) {
            // Consistent edge-to-edge across Android 10-16; DecorView applies exact native OS bar insets once
            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            getWindow().setStatusBarColor(Color.BLACK);
            getWindow().setNavigationBarColor(Color.BLACK);
            getWindow().setBackgroundDrawableResource(android.R.color.black);

            WindowInsetsControllerCompat insetsController =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (insetsController != null) {
                insetsController.setAppearanceLightStatusBars(false);
                insetsController.setAppearanceLightNavigationBars(false);
            }
        }

        super.onCreate(savedInstanceState);

        try {
            if (getWindow() != null) {
                View decorView = getWindow().getDecorView();
                ViewCompat.setOnApplyWindowInsetsListener(decorView, (v, windowInsets) -> {
                    Insets sysBars = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                    );
                    Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                    int bottomPad = Math.max(sysBars.bottom, ime.bottom);
                    v.setPadding(sysBars.left, sysBars.top, sysBars.right, bottomPad);

                    // Zero out systemBar/IME insets sent to the WebView so CSS never adds duplicate top/bottom gaps
                    return new WindowInsetsCompat.Builder(windowInsets)
                        .setInsets(
                            WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout(),
                            Insets.NONE
                        )
                        .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
                        .build();
                });
                ViewCompat.requestApplyInsets(decorView);
            }

            try {
                nativeInitPerformanceEngine();
            } catch (Throwable ignored) {}

            WebView webView = getBridge().getWebView();
            if (webView != null) {
                webView.setBackgroundColor(Color.BLACK);
                WebSettings settings = webView.getSettings();
                settings.setDomStorageEnabled(true);
                settings.setDatabaseEnabled(true);
                settings.setRenderPriority(WebSettings.RenderPriority.HIGH);
                settings.setCacheMode(WebSettings.LOAD_DEFAULT);
                webView.setLayerType(WebView.LAYER_TYPE_HARDWARE, null);

                webView.addJavascriptInterface(new AppUpdaterBridge(), "COGAppUpdater");

                webView.setDownloadListener(new DownloadListener() {
                    @Override
                    public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                        try {
                            Intent i = new Intent(Intent.ACTION_VIEW);
                            i.setData(Uri.parse(url));
                            startActivity(i);
                        } catch (Exception ignored) {}
                    }
                });
            }
        } catch (Exception ignored) {
        }
    }

    private void dispatchUpdateEvent(String eventName, String jsonDetail) {
        runOnUiThread(() -> {
            try {
                WebView webView = getBridge().getWebView();
                if (webView != null) {
                    String js = "window.dispatchEvent(new CustomEvent('" + eventName + "', { detail: " + jsonDetail + " }));";
                    webView.evaluateJavascript(js, null);
                }
            } catch (Exception ignored) {}
        });
    }

    private static String escapeJson(String input) {
        if (input == null) return "";
        return input.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ").replace("\r", " ");
    }

    private class AppUpdaterBridge {
        @JavascriptInterface
        public void downloadAndInstallApk(final String apkUrl) {
            if (isDownloadingUpdate) return;
            if (apkUrl == null || (!apkUrl.startsWith("https://github.com/hdalmino0011/") && !apkUrl.startsWith("https://cog-tjr-bible-app.online/"))) {
                dispatchUpdateEvent("cog-update-error", "{\"message\":\"Invalid update download source.\"}");
                return;
            }

            isDownloadingUpdate = true;
            new Thread(() -> {
                HttpURLConnection conn = null;
                InputStream input = null;
                FileOutputStream output = null;
                try {
                    String currentUrl = apkUrl;
                    int redirects = 0;
                    while (redirects < 6) {
                        URL url = new URL(currentUrl);
                        conn = (HttpURLConnection) url.openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(20000);
                        conn.setReadTimeout(30000);
                        conn.setRequestProperty("User-Agent", "COGBibleAndroidUpdater/1.3");
                        int code = conn.getResponseCode();
                        if (code == HttpURLConnection.HTTP_MOVED_TEMP
                            || code == HttpURLConnection.HTTP_MOVED_PERM
                            || code == HttpURLConnection.HTTP_SEE_OTHER
                            || code == 307
                            || code == 308) {
                            String nextLocation = conn.getHeaderField("Location");
                            conn.disconnect();
                            if (nextLocation == null || nextLocation.isEmpty()) {
                                throw new Exception("Redirect missing location header");
                            }
                            currentUrl = nextLocation;
                            redirects++;
                        } else {
                            break;
                        }
                    }

                    int statusCode = conn.getResponseCode();
                    if (statusCode != HttpURLConnection.HTTP_OK) {
                        throw new Exception("Download failed (HTTP " + statusCode + ")");
                    }

                    long totalBytes = conn.getContentLengthLong();
                    File outFile = new File(getCacheDir(), "cog-tjr-bible-update.apk");
                    if (outFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        outFile.delete();
                    }

                    input = conn.getInputStream();
                    output = new FileOutputStream(outFile);

                    byte[] buffer = new byte[16384];
                    long downloaded = 0;
                    int bytesRead;
                    long lastEmit = 0;

                    while ((bytesRead = input.read(buffer)) != -1) {
                        output.write(buffer, 0, bytesRead);
                        downloaded += bytesRead;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 120) {
                            lastEmit = now;
                            int pct = totalBytes > 0 ? (int) Math.min(99, (downloaded * 100L) / totalBytes) : 0;
                            dispatchUpdateEvent(
                                "cog-update-progress",
                                "{\"percent\":" + pct + ",\"downloadedBytes\":" + downloaded + ",\"totalBytes\":" + totalBytes + "}"
                            );
                        }
                    }

                    output.flush();
                    downloadedApkFile = outFile;

                    dispatchUpdateEvent(
                        "cog-update-progress",
                        "{\"percent\":100,\"downloadedBytes\":" + downloaded + ",\"totalBytes\":" + (totalBytes > 0 ? totalBytes : downloaded) + "}"
                    );
                    dispatchUpdateEvent("cog-update-ready", "{\"ready\":true}");
                } catch (Exception e) {
                    dispatchUpdateEvent(
                        "cog-update-error",
                        "{\"message\":\"" + escapeJson(e.getMessage() != null ? e.getMessage() : "Unable to download update.") + "\"}"
                    );
                } finally {
                    isDownloadingUpdate = false;
                    try { if (output != null) output.close(); } catch (Exception ignored) {}
                    try { if (input != null) input.close(); } catch (Exception ignored) {}
                    if (conn != null) conn.disconnect();
                }
            }).start();
        }

        @JavascriptInterface
        public boolean installDownloadedApk() {
            final File apk = downloadedApkFile;
            if (apk == null || !apk.exists()) return false;

            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                        Intent permIntent = new Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + getPackageName())
                        );
                        permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(permIntent);
                        dispatchUpdateEvent(
                            "cog-update-permission-needed",
                            "{\"message\":\"Allow installing updates for COG Bible, then tap Install & Restart again.\"}"
                        );
                        return;
                    }

                    Uri apkUri = FileProvider.getUriForFile(
                        MainActivity.this,
                        getPackageName() + ".fileprovider",
                        apk
                    );
                    Intent installIntent = new Intent(Intent.ACTION_VIEW);
                    installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                    installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(installIntent);
                } catch (Exception e) {
                    dispatchUpdateEvent(
                        "cog-update-error",
                        "{\"message\":\"" + escapeJson(e.getMessage() != null ? e.getMessage() : "Could not launch installer.") + "\"}"
                    );
                }
            });
            return true;
        }

        @JavascriptInterface
        public void restartApp() {
            runOnUiThread(() -> {
                try {
                    Intent intent = getPackageManager().getLaunchIntentForPackage(getPackageName());
                    if (intent != null) {
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                        startActivity(intent);
                        finish();
                    }
                } catch (Exception ignored) {}
            });
        }
    }
}
