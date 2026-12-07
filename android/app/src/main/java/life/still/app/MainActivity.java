package life.still.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.net.wifi.WifiManager;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {
    private GameServer server;
    private WifiManager.MulticastLock multicast;
    private WebView web;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        File www = new File(getFilesDir(), "www");
        try {
            publishWww(www);
            server = new GameServer(www, GameServer.HTTP_PORT);
            server.start();
        } catch (Exception e) {
            finish();
            return;
        }
        WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wifi != null) {
            multicast = wifi.createMulticastLock("still-life");
            multicast.setReferenceCounted(false);
            multicast.acquire();
        }
        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        web.setWebViewClient(new WebViewClient());
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(web);
        web.loadUrl("http://127.0.0.1:" + server.port() + "/");
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (server != null) server.stop();
        if (multicast != null && multicast.isHeld()) multicast.release();
        if (web != null) web.destroy();
        super.onDestroy();
    }

    private void publishWww(File dest) throws Exception {
        File stamp = new File(dest, "VERSION");
        String want = "0";
        try {
            String name = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            if (name != null && name.length() > 0) want = name.trim();
        } catch (Exception ignored) {
        }
        if (stamp.isFile()) {
            try (InputStream in = new java.io.FileInputStream(stamp)) {
                byte[] buf = new byte[32];
                int n = in.read(buf);
                String have = n > 0 ? new String(buf, 0, n, java.nio.charset.StandardCharsets.UTF_8).trim() : "";
                if (want.equals(have)) return;
            }
        }
        deleteAll(dest);
        copyAsset("www", dest);
    }

    private void copyAsset(String path, File dest) throws Exception {
        String[] kids = getAssets().list(path);
        if (kids == null || kids.length == 0) {
            dest.getParentFile().mkdirs();
            try (InputStream in = getAssets().open(path); OutputStream out = new FileOutputStream(dest)) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            }
            return;
        }
        dest.mkdirs();
        for (String kid : kids) copyAsset(path + "/" + kid, new File(dest, kid));
    }

    private static void deleteAll(File file) {
        if (file == null || !file.exists()) return;
        File[] kids = file.listFiles();
        if (kids != null) for (File kid : kids) deleteAll(kid);
        file.delete();
    }
}
