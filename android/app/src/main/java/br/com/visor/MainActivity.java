package br.com.visor;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.pm.verify.domain.DomainVerificationManager;
import android.content.pm.verify.domain.DomainVerificationUserState;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainActivity extends Activity {

    // Site do Visor (GitHub Pages). O app só mostra esse site, então
    // melhorias no site chegam ao app sem precisar gerar outro APK.
    static final String SITE = "https://davissribeiro.github.io/visualizador-de-rede-social/";
    static final String PREFS = "visor_prefs";
    static final Pattern URL_RE = Pattern.compile("https://[^\\s<>\"']+");
    // UA desktop ao resolver redirects evita redirecionar para m.facebook.com ou telas de app
    static final String UA_RESOLVE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    static final String[] REDES = {"x", "threads", "ig", "tiktok", "fb", "yt"};
    static final Map<String, String[]> HOSTS_POR_REDE = new HashMap<>();
    static {
        HOSTS_POR_REDE.put("x", new String[]{"x.com", "twitter.com"});
        HOSTS_POR_REDE.put("threads", new String[]{"threads.com", "www.threads.com", "threads.net", "www.threads.net"});
        HOSTS_POR_REDE.put("ig", new String[]{"instagram.com", "www.instagram.com"});
        HOSTS_POR_REDE.put("tiktok", new String[]{"tiktok.com", "www.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"});
        HOSTS_POR_REDE.put("fb", new String[]{"facebook.com", "www.facebook.com", "fb.watch"});
        HOSTS_POR_REDE.put("yt", new String[]{"youtube.com", "www.youtube.com", "youtu.be"});
    }

    private SharedPreferences prefs;
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private FrameLayout raiz;
    private WebView web;
    private ProgressBar loading;
    private View telaCheia;
    private WebChromeClient.CustomViewCallback telaCheiaCb;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);

        raiz = new FrameLayout(this);
        raiz.setBackgroundColor(Color.BLACK);

        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        raiz.addView(web, new FrameLayout.LayoutParams(-1, -1));

        loading = new ProgressBar(this);
        loading.setVisibility(View.GONE);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        raiz.addView(loading, lp);

        setContentView(raiz);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        // Remove "; wv" do User-Agent para players embarcados tratarem como Chrome Mobile normal
        String ua = s.getUserAgentString();
        if (ua != null && ua.contains("; wv")) {
            s.setUserAgentString(ua.replace("; wv", ""));
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.addJavascriptInterface(new VisorBridge(), "VisorApp");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!r.isForMainFrame()) return false;
                String siteHost = Uri.parse(SITE).getHost();
                if (siteHost != null && siteHost.equalsIgnoreCase(u.getHost())) return false;
                abrirForaDoVisor(u, false);
                return true;
            }
        });

        // Vídeo em tela cheia
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View v, CustomViewCallback cb) {
                if (telaCheia != null) { cb.onCustomViewHidden(); return; }
                telaCheia = v; telaCheiaCb = cb;
                raiz.addView(v, new FrameLayout.LayoutParams(-1, -1));
                web.setVisibility(View.GONE);
            }
            @Override
            public void onHideCustomView() { sairTelaCheia(); }
        });

        boolean veioDeLink = carregar(getIntent(), true);
        if (!veioDeLink && !isFinishing()) talvezPedirConfiguracaoUmaVez();
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        sairTelaCheia();
        carregar(i, false);
    }

    @Override
    protected void onDestroy() {
        executor.shutdownNow();
        super.onDestroy();
    }

    /** Padrão: YouTube começa desligado; demais redes começam ligadas. */
    private boolean padraoRede(String rede) {
        return !"yt".equals(rede);
    }

    private boolean isRedeAtiva(String rede) {
        return prefs.getBoolean("rede_" + rede, padraoRede(rede));
    }

    private String normalizarHost(Uri u) {
        if (u == null || u.getHost() == null) return "";
        return u.getHost().toLowerCase(Locale.ROOT).replaceFirst("^(www|m|mobile|web)\\.", "");
    }

    private String identificarRede(Uri u) {
        String h = normalizarHost(u);
        if (h.equals("x.com") || h.equals("twitter.com") || h.equals("fxtwitter.com")
                || h.equals("fixupx.com") || h.equals("vxtwitter.com") || h.equals("fixvx.com")) {
            return "x";
        }
        if (h.equals("threads.com") || h.equals("threads.net")) return "threads";
        if (h.equals("instagram.com")) return "ig";
        if (h.equals("tiktok.com") || h.equals("vm.tiktok.com") || h.equals("vt.tiktok.com")) return "tiktok";
        if (h.equals("youtube.com") || h.equals("youtu.be") || h.equals("music.youtube.com")) return "yt";
        if (h.equals("facebook.com") || h.equals("fb.watch") || h.equals("fb.com")) return "fb";
        return null;
    }

    private boolean isHostSocial(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.ROOT).replaceFirst("^(www|m|mobile|web)\\.", "");
        return h.equals("x.com") || h.equals("twitter.com")
                || h.equals("threads.com") || h.equals("threads.net")
                || h.equals("instagram.com")
                || h.equals("tiktok.com") || h.equals("vm.tiktok.com") || h.equals("vt.tiktok.com")
                || h.equals("youtube.com") || h.equals("youtu.be")
                || h.equals("facebook.com") || h.equals("fb.watch") || h.equals("fb.com");
    }

    // TikTok resolve direto no app.js via TikWM; aqui resolvemos apenas /share/ e fb.watch.
    private boolean isLinkCurto(Uri u) {
        String h = normalizarHost(u);
        String p = u.getPath() == null ? "" : u.getPath();
        if (h.equals("fb.watch")) return true;
        if (h.equals("instagram.com") && p.startsWith("/share/")) return true;
        if ((h.equals("threads.com") || h.equals("threads.net")) && p.startsWith("/share/")) return true;
        if ((h.equals("facebook.com") || h.equals("fb.com")) && p.startsWith("/share/")) return true;
        return false;
    }

    private String extrairPrimeiraUrl(String texto) {
        if (texto == null) return null;
        Matcher m = URL_RE.matcher(texto);
        if (m.find()) return m.group(0).replaceAll("[.,;:)!?\\]]+$", "");
        return null;
    }

    /** Carrega o site com o link recebido. Retorna true se veio um link. */
    private boolean carregar(Intent i, boolean inicial) {
        if (i != null && Intent.ACTION_VIEW.equals(i.getAction()) && i.getData() != null) {
            Uri u = i.getData();
            String rede = identificarRede(u);
            // Se o usuário desligou essa rede dentro do Visor, repassa para o app oficial ou navegador.
            if (rede != null && !isRedeAtiva(rede)) {
                abrirForaDoVisor(u, true);
                if (inicial) finish();
                return true;
            }
            abrirLinkNoWebView(u.toString());
            return true;
        }
        if (i != null && Intent.ACTION_SEND.equals(i.getAction())) {
            String texto = i.getStringExtra(Intent.EXTRA_TEXT);
            String url = extrairPrimeiraUrl(texto);
            if (url != null) {
                abrirLinkNoWebView(url);
                return true;
            }
            web.loadUrl(SITE);
            return false;
        }
        web.loadUrl(SITE);
        return false;
    }

    private void abrirLinkNoWebView(String urlStr) {
        Uri u = Uri.parse(urlStr);
        if (!isLinkCurto(u)) {
            web.loadUrl(SITE + "?u=" + Uri.encode(urlStr));
            return;
        }
        loading.setVisibility(View.VISIBLE);
        executor.execute(() -> {
            String finalUrl = resolverRedirects(urlStr);
            String destino = (finalUrl != null) ? finalUrl : urlStr;
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) return;
                loading.setVisibility(View.GONE);
                web.loadUrl(SITE + "?u=" + Uri.encode(destino));
            });
        });
    }

    /** Segue até 4 redirects HTTPS em domínios sociais para transformar links curtos no link real. */
    private String resolverRedirects(String urlInicial) {
        String atual = urlInicial;
        try {
            for (int hop = 0; hop < 4; hop++) {
                Uri uriAtual = Uri.parse(atual);
                if (!"https".equalsIgnoreCase(uriAtual.getScheme()) || !isHostSocial(uriAtual.getHost())) {
                    return null;
                }
                String loc = buscarLocation(atual, "HEAD");
                if (loc == null) loc = buscarLocation(atual, "GET");
                if (loc == null || loc.isEmpty()) break;
                String proximo = new URL(new URL(atual), loc).toString();
                Uri uriProx = Uri.parse(proximo);
                String pathProx = uriProx.getPath() == null ? "" : uriProx.getPath();
                // Não aceita redirecionamento para tela de login ou raiz vazia
                if (pathProx.startsWith("/login") || pathProx.equals("/") || pathProx.isEmpty()) {
                    return null;
                }
                atual = proximo;
                if (!isLinkCurto(uriProx)) return atual;
            }
            return isLinkCurto(Uri.parse(atual)) ? null : atual;
        } catch (Exception e) {
            return null;
        }
    }

    private String buscarLocation(String urlStr, String method) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod(method);
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(5000);
            conn.setRequestProperty("User-Agent", UA_RESOLVE);
            int code = conn.getResponseCode();
            if (code >= 300 && code < 400) return conn.getHeaderField("Location");
            return null;
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /** Abre fora do Visor. Se preferirApp=true, tenta o app oficial da rede antes do navegador. */
    private void abrirForaDoVisor(Uri u, boolean preferirApp) {
        PackageManager pm = getPackageManager();
        String meuPkg = getPackageName();
        Intent base = new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE);

        Set<String> navegadores = new HashSet<>();
        List<ResolveInfo> browList = pm.queryIntentActivities(
                new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")).addCategory(Intent.CATEGORY_BROWSABLE),
                PackageManager.MATCH_DEFAULT_ONLY);
        for (ResolveInfo ri : browList) {
            if (ri.activityInfo != null) navegadores.add(ri.activityInfo.packageName);
        }

        try {
            if (preferirApp) {
                List<ResolveInfo> candidatos = pm.queryIntentActivities(base, PackageManager.MATCH_DEFAULT_ONLY);
                for (ResolveInfo ri : candidatos) {
                    if (ri.activityInfo == null) continue;
                    String pkg = ri.activityInfo.packageName;
                    if (!pkg.equals(meuPkg) && !navegadores.contains(pkg)) {
                        base.setPackage(pkg);
                        startActivity(base);
                        return;
                    }
                }
            }

            ResolveInfo padrao = pm.resolveActivity(
                    new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")),
                    PackageManager.MATCH_DEFAULT_ONLY);
            String pkgPadrao = (padrao != null && padrao.activityInfo != null) ? padrao.activityInfo.packageName : null;
            if (pkgPadrao != null && !pkgPadrao.equals("android") && !pkgPadrao.equals(meuPkg)) {
                base.setPackage(pkgPadrao);
                startActivity(base);
            } else {
                Intent c = Intent.createChooser(base, "Abrir com");
                c.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS,
                        new ComponentName[]{new ComponentName(this, MainActivity.class)});
                startActivity(c);
            }
        } catch (Exception ignored) { }
    }

    /** Android 12+: orienta uma única vez sobre "Abrir links compatíveis". */
    private void talvezPedirConfiguracaoUmaVez() {
        if (Build.VERSION.SDK_INT < 31 || linksLiberados()) return;
        if (prefs.getBoolean("aviso_visto", false)) return;
        prefs.edit().putBoolean("aviso_visto", true).apply();
        new AlertDialog.Builder(this)
                .setTitle("Abrir links direto no Visor")
                .setMessage("Usar \"Compartilhar › Visor\" já funciona sem configurar nada.\n\n"
                        + "Se quiser que tocar num link abra direto aqui:\n"
                        + "1. Toque em Configurar.\n"
                        + "2. Ative \"Abrir links compatíveis\".\n"
                        + "3. Marque as redes que quiser (você pode ligar/desligar cada uma depois em ⚙ dentro do Visor).")
                .setPositiveButton("Configurar", (d, w) -> abrirConfigLinksAndroid())
                .setNegativeButton("Agora não", null)
                .show();
    }

    private void abrirConfigLinksAndroid() {
        try {
            startActivity(new Intent(Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS,
                    Uri.parse("package:" + getPackageName())));
        } catch (Exception e) {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getPackageName())));
        }
    }

    private boolean linksLiberados() {
        if (Build.VERSION.SDK_INT < 31) return true;
        try {
            DomainVerificationManager m = getSystemService(DomainVerificationManager.class);
            DomainVerificationUserState st = m.getDomainVerificationUserState(getPackageName());
            if (st == null || !st.isLinkHandlingAllowed()) return false;
            Map<String, Integer> mapa = st.getHostToStateMap();
            for (String rede : REDES) {
                if (!isRedeAtiva(rede)) continue;
                String[] hosts = HOSTS_POR_REDE.get(rede);
                if (hosts == null) continue;
                for (String h : hosts) {
                    Integer e = mapa.get(h);
                    if (e == null || e == DomainVerificationUserState.DOMAIN_STATE_NONE) return false;
                }
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void sairTelaCheia() {
        if (telaCheia == null) return;
        raiz.removeView(telaCheia);
        telaCheia = null;
        web.setVisibility(View.VISIBLE);
        if (telaCheiaCb != null) telaCheiaCb.onCustomViewHidden();
        telaCheiaCb = null;
    }

    @Override
    public void onBackPressed() {
        if (telaCheia != null) sairTelaCheia();
        else if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    /** Ponte JavaScript exposta como window.VisorApp dentro do site. */
    private class VisorBridge {
        @JavascriptInterface
        public String getPrefs() {
            try {
                JSONObject redes = new JSONObject();
                for (String r : REDES) redes.put(r, isRedeAtiva(r));
                JSONObject obj = new JSONObject();
                obj.put("redes", redes);
                obj.put("linksLiberados", linksLiberados());
                obj.put("android12Plus", Build.VERSION.SDK_INT >= 31);
                return obj.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void setRede(String rede, boolean ativa) {
            if (!HOSTS_POR_REDE.containsKey(rede)) return;
            prefs.edit().putBoolean("rede_" + rede, ativa).apply();
        }

        @JavascriptInterface
        public String lerClipboard() {
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                if (cm == null || !cm.hasPrimaryClip()) return "";
                ClipData clip = cm.getPrimaryClip();
                if (clip == null || clip.getItemCount() == 0) return "";
                CharSequence txt = clip.getItemAt(0).coerceToText(MainActivity.this);
                return txt != null ? txt.toString() : "";
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void abrirConfigLinks() {
            runOnUiThread(MainActivity.this::abrirConfigLinksAndroid);
        }

        @JavascriptInterface
        public void resolverLinkAsync(String reqId, String urlStr) {
            executor.execute(() -> {
                String res = resolverRedirects(urlStr);
                String js = "window.__visorResolved && window.__visorResolved("
                        + JSONObject.quote(reqId == null ? "" : reqId) + ","
                        + (res == null ? "null" : JSONObject.quote(res)) + ")";
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    web.evaluateJavascript(js, null);
                });
            });
        }
    }
}
