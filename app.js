// Visor v0.1 — recebe um link do Instagram ou X e mostra só a mídia.
const $ = s => document.querySelector(s);
const stage = $('#stage'), form = $('#entrada'), barra = $('#barra'), status = $('#status');

// Pega o primeiro link de X/Instagram de qualquer texto (WhatsApp às vezes manda texto + link)
function extrairLink(texto) {
  if (!texto) return null;
  const m = texto.match(/https?:\/\/[^\s]+/g) || [];
  return m.find(u => /(x|twitter|fxtwitter|fixupx|vxtwitter|instagram)\.com/i.test(u)) || null;
}

function identificar(url) {
  let u; try { u = new URL(url); } catch { return null; }
  const host = u.hostname.replace(/^www\./, '');
  let m;
  if (/(^|\.)(x|twitter|fxtwitter|fixupx|vxtwitter|fixvx)\.com$/.test(host) &&
      (m = u.pathname.match(/\/status(?:es)?\/(\d+)/)))
    return { rede: 'x', id: m[1], original: `https://x.com/i/status/${m[1]}` };
  if (/instagram\.com$/.test(host) &&
      (m = u.pathname.match(/\/(p|reel|reels|tv)\/([\w-]+)/)))
    return { rede: 'ig', id: m[2], tipo: m[1] === 'p' ? 'p' : 'reel',
             original: `https://www.instagram.com/${m[1] === 'p' ? 'p' : 'reel'}/${m[2]}/` };
  return null;
}

function aviso(msg) { status.textContent = msg; status.hidden = !msg; }

function mostrarEntrada() {
  stage.innerHTML = ''; barra.hidden = true; form.hidden = false; aviso('');
  history.replaceState(null, '', location.pathname);
}

function midiaEl(item) {
  if (item.type === 'video' || item.type === 'gif') {
    const v = document.createElement('video');
    v.src = item.url; v.controls = item.type === 'video'; v.playsInline = true;
    v.autoplay = true; v.loop = item.type === 'gif'; v.muted = item.type === 'gif';
    v.poster = item.thumbnail_url || '';
    v.setAttribute('referrerpolicy', 'no-referrer');
    return v;
  }
  const i = document.createElement('img');
  i.src = item.url; i.referrerPolicy = 'no-referrer'; return i;
}

// X: API pública do FxTwitter (projeto FxEmbed). Troque API_X se hospedar a sua própria instância.
const API_X = 'https://api.fxtwitter.com';
async function abrirX(p) {
  const r = await fetch(`${API_X}/i/status/${p.id}`);
  if (!r.ok) throw new Error('Post não encontrado ou privado.');
  const { tweet } = await r.json();
  const midias = tweet?.media?.all || [];
  if (!midias.length) throw new Error('Esse post não tem foto nem vídeo.');
  if (midias.length === 1) return stage.replaceChildren(midiaEl(midias[0]));
  const g = document.createElement('div'); g.className = 'galeria';
  midias.forEach(m => { const c = document.createElement('div'); c.append(midiaEl(m)); g.append(c); });
  stage.replaceChildren(g);
}

// Instagram: player de incorporação oficial (toca vídeo de post público sem login).
function abrirIG(p) {
  const f = document.createElement('iframe');
  f.src = `https://www.instagram.com/${p.tipo}/${p.id}/embed/`;
  f.allow = 'autoplay; encrypted-media; fullscreen'; f.allowFullscreen = true;
  stage.replaceChildren(f);
}

async function abrir(url) {
  const p = identificar(url);
  if (!p) { form.hidden = false; return aviso('Link não reconhecido. Use um link de post do Instagram ou X.'); }
  form.hidden = true; barra.hidden = false; $('#original').href = p.original;
  aviso('Carregando…'); stage.innerHTML = '';
  history.replaceState(null, '', `?u=${encodeURIComponent(url)}`);
  try { p.rede === 'x' ? await abrirX(p) : abrirIG(p); aviso(''); }
  catch (e) { aviso(e.message || 'Não deu para carregar.'); }
}

form.addEventListener('submit', e => { e.preventDefault(); abrir(extrairLink($('#link').value) || $('#link').value.trim()); });
$('#colar').addEventListener('click', async () => {
  try { const t = await navigator.clipboard.readText(); const l = extrairLink(t); if (l) abrir(l); else $('#link').value = t; }
  catch { aviso('Sem permissão para colar. Cole manualmente.'); }
});
$('#voltar').addEventListener('click', mostrarEntrada);

// Entrada: ?u=link (abrir direto) ou parâmetros do "Compartilhar" (url/text/title)
const q = new URLSearchParams(location.search);
const recebido = extrairLink([q.get('u'), q.get('url'), q.get('text'), q.get('title')].join(' '));
recebido ? abrir(recebido) : mostrarEntrada();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
