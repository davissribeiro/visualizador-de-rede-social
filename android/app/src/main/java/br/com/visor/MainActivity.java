package br.com.visor;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.pm.verify.domain.DomainVerificationManager;
import android.content.pm.verify.domain.DomainVerificationUserState;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.util.Map;

public class MainActivity extends Activity {

    // Site do Visor (GitHub Pages). O app só mostra esse site, então
    // melhorias no site chegam ao app sem precisar gerar outro APK.
    static final String SITE = "https://davissribeiro.github.io/visualizador-de-rede-social/";
    static final String[] HOSTS_PRINCIPAIS = {"x.com", "twitter.com", "instagram.com", "www.instagram.com"};

    private FrameLayout raiz;
    private WebView web;
    private View telaCheia;
    private WebChromeClient.CustomViewCallback telaCheiaCb;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        raiz = new FrameLayout(this);
        raiz.setBackgroundColor(Color.BLACK);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        raiz.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(raiz);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!r.isForMainFrame()) return false;                       // iframe do Instagram etc.
                if (Uri.parse(SITE).getHost().equals(u.getHost())) return false; // o próprio Visor
                abrirNoNavegador(u);                                           // "Abrir original" e afins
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

        boolean veioDeLink = carregar(getIntent());
        if (!veioDeLink) talvezPedirConfiguracao();
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        sairTelaCheia();
        carregar(i);
    }

    /** Carrega o site com o link recebido. Retorna true se veio um link. */
    private boolean carregar(Intent i) {
        String link = null;
        if (i != null) {
            if (Intent.ACTION_VIEW.equals(i.getAction()) && i.getData() != null) link = i.getData().toString();
            else if (Intent.ACTION_SEND.equals(i.getAction())) link = i.getStringExtra(Intent.EXTRA_TEXT);
        }
        web.loadUrl(link == null ? SITE : SITE + "?u=" + Uri.encode(link));
        return link != null;
    }

    /** Abre fora do Visor, no navegador, sem cair de volta no Visor. */
    private void abrirNoNavegador(Uri u) {
        Intent i = new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE);
        ResolveInfo ri = getPackageManager().resolveActivity(
                new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")), PackageManager.MATCH_DEFAULT_ONLY);
        String pkg = (ri != null && ri.activityInfo != null) ? ri.activityInfo.packageName : null;
        try {
            if (pkg != null && !pkg.equals("android") && !pkg.equals(getPackageName())) {
                i.setPackage(pkg);
                startActivity(i);
            } else {
                Intent c = Intent.createChooser(i, "Abrir com");
                c.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS,
                        new ComponentName[]{new ComponentName(this, MainActivity.class)});
                startActivity(c);
            }
        } catch (Exception ignored) { }
    }

    /** Android 12+: links de outros domínios precisam ser liberados pelo usuário uma vez. */
    private void talvezPedirConfiguracao() {
        if (Build.VERSION.SDK_INT < 31 || linksLiberados()) return;
        new AlertDialog.Builder(this)
                .setTitle("Abrir links no Visor")
                .setMessage("Para os links do X e do Instagram abrirem direto aqui:\n\n"
                        + "1. Toque em Configurar.\n"
                        + "2. Ative \"Abrir links compatíveis\".\n"
                        + "3. Toque em \"Adicionar link\" e marque todos.")
                .setPositiveButton("Configurar", (d, w) -> {
                    try {
                        startActivity(new Intent(Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS,
                                Uri.parse("package:" + getPackageName())));
                    } catch (Exception e) {
                        startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.parse("package:" + getPackageName())));
                    }
                })
                .setNegativeButton("Agora não", null)
                .show();
    }

    private boolean linksLiberados() {
        try {
            DomainVerificationManager m = getSystemService(DomainVerificationManager.class);
            DomainVerificationUserState st = m.getDomainVerificationUserState(getPackageName());
            if (st == null || !st.isLinkHandlingAllowed()) return false;
            Map<String, Integer> mapa = st.getHostToStateMap();
            for (String h : HOSTS_PRINCIPAIS) {
                Integer e = mapa.get(h);
                if (e == null || e == DomainVerificationUserState.DOMAIN_STATE_NONE) return false;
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
}
