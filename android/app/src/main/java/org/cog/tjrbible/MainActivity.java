package org.cog.tjrbible;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.View;
import android.view.ViewParent;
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
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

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
    private volatile boolean isDownloadingOta = false;

    private void ensureSavedOtaBundleValid() {
        try {
            SharedPreferences prefs = getSharedPreferences(
                com.getcapacitor.plugin.WebView.WEBVIEW_PREFS_NAME,
                MODE_PRIVATE
            );
            String savedPath = prefs.getString(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH, null);
            if (savedPath != null && !savedPath.isEmpty()) {
                File dir = new File(savedPath);
                File indexFile = new File(dir, "index.html");
                File assetsDir = new File(dir, "assets");
                if (!dir.isDirectory() || !indexFile.isFile() || indexFile.length() < 200 || !assetsDir.isDirectory()) {
                    // Self-heal: fall back cleanly to built-in offline APK bundle
                    prefs.edit().remove(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH).apply();
                }
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Validate any previously downloaded live OTA bundle BEFORE Capacitor Bridge loads it
        ensureSavedOtaBundleValid();

        if (getWindow() != null) {
            // Consistent edge-to-edge across Android 10-16; DecorView applies exact native OS bar insets once
            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            getWindow().setStatusBarColor(Color.BLACK);
            getWindow().setNavigationBarColor(Color.BLACK);
            getWindow().setBackgroundDrawableResource(android.R.color.black);
            getWindow().getDecorView().setBackgroundColor(Color.BLACK);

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
                decorView.setBackgroundColor(Color.BLACK);
                View contentView = findViewById(android.R.id.content);
                if (contentView != null) {
                    contentView.setBackgroundColor(Color.BLACK);
                }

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
                ViewParent parent = webView.getParent();
                if (parent instanceof View) {
                    ((View) parent).setBackgroundColor(Color.BLACK);
                }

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
        StringBuilder sb = new StringBuilder(input.length() + 16);
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            switch (c) {
                case '\\': sb.append("\\\\"); break;
                case '"': sb.append("\\\""); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default:
                    if (c < 0x20) {
                        sb.append(' ');
                    } else {
                        sb.append(c);
                    }
            }
        }
        return sb.toString();
    }

    private static boolean isTrustedManifestUrl(String url) {
        if (url == null) return false;
        return url.startsWith("https://cog-tjr-bible-app.online/")
            || url.startsWith("https://github.com/hdalmino0011/")
            || url.startsWith("https://raw.githubusercontent.com/hdalmino0011/")
            || url.startsWith("https://api.github.com/repos/hdalmino0011/");
    }

    /**
     * Copies the downloaded APK to the device's public Downloads folder so that
     * even if the user uninstalls the old app first, the new APK remains ready to install.
     */
    private boolean saveApkCopyToPublicDownloads(File sourceApk, String displayName) {
        if (sourceApk == null || !sourceApk.exists()) return false;
        InputStream in = null;
        OutputStream out = null;
        try {
            in = new FileInputStream(sourceApk);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, displayName);
                values.put(MediaStore.Downloads.MIME_TYPE, "application/vnd.android.package-archive");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                Uri itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (itemUri == null) return false;

                out = resolver.openOutputStream(itemUri);
                if (out == null) return false;

                byte[] buf = new byte[16384];
                int len;
                while ((len = in.read(buf)) != -1) {
                    out.write(buf, 0, len);
                }
                out.flush();
                out.close();
                out = null;

                ContentValues doneValues = new ContentValues();
                doneValues.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(itemUri, doneValues, null, null);
                return true;
            } else {
                File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (downloadsDir != null && (downloadsDir.exists() || downloadsDir.mkdirs())) {
                    File dest = new File(downloadsDir, displayName);
                    out = new FileOutputStream(dest);
                    byte[] buf = new byte[16384];
                    int len;
                    while ((len = in.read(buf)) != -1) {
                        out.write(buf, 0, len);
                    }
                    out.flush();
                    return true;
                }
            }
        } catch (Exception ignored) {
            return false;
        } finally {
            try { if (out != null) out.close(); } catch (Exception ignored) {}
            try { if (in != null) in.close(); } catch (Exception ignored) {}
        }
        return false;
    }

    private static void deleteRecursive(File target) {
        if (target == null || !target.exists()) return;
        if (target.isDirectory()) {
            File[] children = target.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursive(child);
                }
            }
        }
        //noinspection ResultOfMethodCallIgnored
        target.delete();
    }

    private class AppUpdaterBridge {
        @JavascriptInterface
        public int getNativeVersionCode() {
            try {
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    return (int) info.getLongVersionCode();
                } else {
                    //noinspection deprecation
                    return info.versionCode;
                }
            } catch (Exception e) {
                return 0;
            }
        }

        @JavascriptInterface
        public void downloadAndApplyWebBundle(final String bundleUrl, final String targetBuildId, final boolean applyImmediately) {
            if (isDownloadingOta) return;
            if (bundleUrl == null || (!bundleUrl.startsWith("https://github.com/hdalmino0011/") && !bundleUrl.startsWith("https://cog-tjr-bible-app.online/"))) {
                dispatchUpdateEvent("cog-ota-error", "{\"message\":\"Invalid live update source.\"}");
                return;
            }

            final String safeId = (targetBuildId != null ? targetBuildId : String.valueOf(System.currentTimeMillis()))
                .replaceAll("[^a-zA-Z0-9_-]", "");
            final String bundleKey = safeId.isEmpty() ? String.valueOf(System.currentTimeMillis()) : safeId;

            isDownloadingOta = true;
            new Thread(() -> {
                HttpURLConnection conn = null;
                InputStream input = null;
                FileOutputStream zipOut = null;
                File zipFile = new File(getCacheDir(), "cog-ota-" + bundleKey + ".zip");
                File stagingDir = new File(getFilesDir(), "ota_staging_" + bundleKey);
                File liveDir = new File(getFilesDir(), "ota_live_" + bundleKey);
                try {
                    if (zipFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        zipFile.delete();
                    }
                    deleteRecursive(stagingDir);

                    String currentUrl = bundleUrl;
                    int redirects = 0;
                    while (redirects < 6) {
                        URL url = new URL(currentUrl);
                        conn = (HttpURLConnection) url.openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(20000);
                        conn.setReadTimeout(30000);
                        conn.setRequestProperty("User-Agent", "COGBibleAndroidUpdater/1.3.3");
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
                            currentUrl = new URL(url, nextLocation).toString();
                            redirects++;
                        } else {
                            break;
                        }
                    }

                    int statusCode = conn.getResponseCode();
                    if (statusCode != HttpURLConnection.HTTP_OK) {
                        throw new Exception("Live bundle HTTP " + statusCode);
                    }

                    long totalBytes = conn.getContentLengthLong();
                    input = conn.getInputStream();
                    zipOut = new FileOutputStream(zipFile);

                    byte[] buffer = new byte[16384];
                    long downloaded = 0;
                    int bytesRead;
                    long lastEmit = 0;

                    while ((bytesRead = input.read(buffer)) != -1) {
                        zipOut.write(buffer, 0, bytesRead);
                        downloaded += bytesRead;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 150) {
                            lastEmit = now;
                            int pct = totalBytes > 0 ? (int) Math.min(82, (downloaded * 82L) / totalBytes) : 25;
                            dispatchUpdateEvent(
                                "cog-ota-progress",
                                "{\"percent\":" + pct + ",\"downloadedBytes\":" + downloaded + ",\"totalBytes\":" + totalBytes + "}"
                            );
                        }
                    }
                    zipOut.flush();
                    zipOut.close();
                    zipOut = null;

                    dispatchUpdateEvent(
                        "cog-ota-progress",
                        "{\"percent\":88,\"downloadedBytes\":" + downloaded + ",\"totalBytes\":" + (totalBytes > 0 ? totalBytes : downloaded) + "}"
                    );

                    // Extract safely into stagingDir with Zip-Slip protection
                    if (!stagingDir.mkdirs() && !stagingDir.isDirectory()) {
                        throw new Exception("Could not create update folder");
                    }
                    String stagingCanonical = stagingDir.getCanonicalPath();
                    try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
                        ZipEntry entry;
                        while ((entry = zis.getNextEntry()) != null) {
                            String entryName = entry.getName();
                            if (entryName == null || entryName.isEmpty()) {
                                zis.closeEntry();
                                continue;
                            }
                            File destFile = new File(stagingDir, entryName);
                            String destCanonical = destFile.getCanonicalPath();
                            if (!destCanonical.equals(stagingCanonical) && !destCanonical.startsWith(stagingCanonical + File.separator)) {
                                throw new Exception("Blocked unsafe archive entry");
                            }
                            if (entry.isDirectory()) {
                                //noinspection ResultOfMethodCallIgnored
                                destFile.mkdirs();
                            } else {
                                File parentDir = destFile.getParentFile();
                                if (parentDir != null && !parentDir.exists()) {
                                    //noinspection ResultOfMethodCallIgnored
                                    parentDir.mkdirs();
                                }
                                try (FileOutputStream fos = new FileOutputStream(destFile)) {
                                    int n;
                                    while ((n = zis.read(buffer)) != -1) {
                                        fos.write(buffer, 0, n);
                                    }
                                }
                            }
                            zis.closeEntry();
                        }
                    }

                    // Strict integrity check before committing live update
                    File extractedIndex = new File(stagingDir, "index.html");
                    File extractedAssets = new File(stagingDir, "assets");
                    File[] assetChildren = extractedAssets.isDirectory() ? extractedAssets.listFiles() : null;
                    if (!extractedIndex.isFile() || extractedIndex.length() < 200 || assetChildren == null || assetChildren.length == 0) {
                        throw new Exception("Downloaded update package was incomplete");
                    }

                    deleteRecursive(liveDir);
                    if (!stagingDir.renameTo(liveDir)) {
                        throw new Exception("Failed to commit live update");
                    }

                    // Persist to Capacitor's native CapWebViewSettings so future launches load it offline automatically
                    SharedPreferences prefs = getSharedPreferences(
                        com.getcapacitor.plugin.WebView.WEBVIEW_PREFS_NAME,
                        MODE_PRIVATE
                    );
                    prefs.edit().putString(
                        com.getcapacitor.plugin.WebView.CAP_SERVER_PATH,
                        liveDir.getAbsolutePath()
                    ).apply();

                    // Clean up stale older ota_live_* directories to save phone storage
                    File[] appFiles = getFilesDir().listFiles();
                    if (appFiles != null) {
                        for (File f : appFiles) {
                            if (f.isDirectory() && f.getName().startsWith("ota_live_") && !f.getAbsolutePath().equals(liveDir.getAbsolutePath())) {
                                deleteRecursive(f);
                            }
                        }
                    }

                    dispatchUpdateEvent(
                        "cog-ota-progress",
                        "{\"percent\":100,\"downloadedBytes\":" + downloaded + ",\"totalBytes\":" + (totalBytes > 0 ? totalBytes : downloaded) + "}"
                    );
                    dispatchUpdateEvent(
                        "cog-ota-ready",
                        "{\"ready\":true,\"buildId\":\"" + escapeJson(bundleKey) + "\",\"appliedImmediately\":" + applyImmediately + "}"
                    );

                    if (applyImmediately) {
                        final String targetPath = liveDir.getAbsolutePath();
                        runOnUiThread(() -> {
                            try {
                                getBridge().setServerBasePath(targetPath);
                            } catch (Exception ignored) {}
                        });
                    }
                } catch (Exception e) {
                    deleteRecursive(stagingDir);
                    dispatchUpdateEvent(
                        "cog-ota-error",
                        "{\"message\":\"" + escapeJson(e.getMessage() != null ? e.getMessage() : "Live update failed") + "\"}"
                    );
                } finally {
                    isDownloadingOta = false;
                    try { if (zipOut != null) zipOut.close(); } catch (Exception ignored) {}
                    try { if (input != null) input.close(); } catch (Exception ignored) {}
                    if (conn != null) conn.disconnect();
                    if (zipFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        zipFile.delete();
                    }
                }
            }).start();
        }

        @JavascriptInterface
        public boolean applyPendingOtaNow() {
            try {
                SharedPreferences prefs = getSharedPreferences(
                    com.getcapacitor.plugin.WebView.WEBVIEW_PREFS_NAME,
                    MODE_PRIVATE
                );
                String savedPath = prefs.getString(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH, null);
                if (savedPath != null && !savedPath.isEmpty()) {
                    File indexFile = new File(savedPath, "index.html");
                    if (indexFile.isFile() && indexFile.length() >= 200) {
                        runOnUiThread(() -> {
                            try {
                                getBridge().setServerBasePath(savedPath);
                            } catch (Exception ignored) {}
                        });
                        return true;
                    }
                }
            } catch (Exception ignored) {}
            return false;
        }

        @JavascriptInterface
        public void fetchVersionManifest(final String requestId, final String manifestUrl) {
            final String safeReqId = escapeJson(requestId != null ? requestId : "");
            if (!isTrustedManifestUrl(manifestUrl)) {
                dispatchUpdateEvent(
                    "cog-manifest-result",
                    "{\"requestId\":\"" + safeReqId + "\",\"ok\":false,\"status\":0,\"body\":\"\",\"error\":\"Invalid manifest source\"}"
                );
                return;
            }

            new Thread(() -> {
                HttpURLConnection conn = null;
                InputStream input = null;
                try {
                    String currentUrl = manifestUrl;
                    int redirects = 0;
                    while (redirects < 6) {
                        URL url = new URL(currentUrl);
                        conn = (HttpURLConnection) url.openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(12000);
                        conn.setReadTimeout(12000);
                        conn.setUseCaches(false);
                        conn.setRequestProperty("Cache-Control", "no-cache");
                        conn.setRequestProperty("Accept", "application/json, text/plain, */*");
                        conn.setRequestProperty("User-Agent", "COGBibleAndroidUpdater/1.3.2");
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
                            currentUrl = new URL(url, nextLocation).toString();
                            redirects++;
                        } else {
                            break;
                        }
                    }

                    int statusCode = conn.getResponseCode();
                    if (statusCode != HttpURLConnection.HTTP_OK) {
                        dispatchUpdateEvent(
                            "cog-manifest-result",
                            "{\"requestId\":\"" + safeReqId + "\",\"ok\":false,\"status\":" + statusCode + ",\"body\":\"\",\"error\":\"HTTP " + statusCode + "\"}"
                        );
                        return;
                    }

                    input = conn.getInputStream();
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    byte[] buffer = new byte[4096];
                    int bytesRead;
                    int totalRead = 0;
                    final int maxManifestBytes = 131072; // 128 KB cap
                    while ((bytesRead = input.read(buffer)) != -1) {
                        totalRead += bytesRead;
                        if (totalRead > maxManifestBytes) {
                            throw new Exception("Manifest response too large");
                        }
                        baos.write(buffer, 0, bytesRead);
                    }

                    String body = new String(baos.toByteArray(), StandardCharsets.UTF_8);
                    dispatchUpdateEvent(
                        "cog-manifest-result",
                        "{\"requestId\":\"" + safeReqId + "\",\"ok\":true,\"status\":200,\"body\":\"" + escapeJson(body) + "\",\"error\":\"\"}"
                    );
                } catch (Exception e) {
                    dispatchUpdateEvent(
                        "cog-manifest-result",
                        "{\"requestId\":\"" + safeReqId + "\",\"ok\":false,\"status\":0,\"body\":\"\",\"error\":\"" + escapeJson(e.getMessage() != null ? e.getMessage() : "Network error") + "\"}"
                    );
                } finally {
                    try { if (input != null) input.close(); } catch (Exception ignored) {}
                    if (conn != null) conn.disconnect();
                }
            }).start();
        }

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
                        conn.setRequestProperty("User-Agent", "COGBibleAndroidUpdater/1.3.2");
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
                            currentUrl = new URL(url, nextLocation).toString();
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
                            int pct = totalBytes > 0 ? (int) Math.min(98, (downloaded * 100L) / totalBytes) : 0;
                            dispatchUpdateEvent(
                                "cog-update-progress",
                                "{\"percent\":" + pct + ",\"downloadedBytes\":" + downloaded + ",\"totalBytes\":" + totalBytes + "}"
                            );
                        }
                    }

                    output.flush();
                    output.close();
                    output = null;
                    downloadedApkFile = outFile;

                    // Also export a copy to public Downloads so uninstalling the old app keeps the new APK safe
                    final String publicFileName = "COG-TJR-Bible-Latest.apk";
                    boolean savedToDownloads = saveApkCopyToPublicDownloads(outFile, publicFileName);

                    dispatchUpdateEvent(
                        "cog-update-progress",
                        "{\"percent\":100,\"downloadedBytes\":" + downloaded + ",\"totalBytes\":" + (totalBytes > 0 ? totalBytes : downloaded) + "}"
                    );
                    dispatchUpdateEvent(
                        "cog-update-ready",
                        "{\"ready\":true,\"savedToDownloads\":" + savedToDownloads + ",\"fileName\":\"" + publicFileName + "\"}"
                    );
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
        public boolean openUninstallDialog() {
            runOnUiThread(() -> {
                try {
                    Intent deleteIntent = new Intent(Intent.ACTION_DELETE);
                    deleteIntent.setData(Uri.parse("package:" + getPackageName()));
                    deleteIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(deleteIntent);
                } catch (Exception e) {
                    try {
                        Intent detailsIntent = new Intent(
                            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:" + getPackageName())
                        );
                        detailsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(detailsIntent);
                    } catch (Exception ignored) {}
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
