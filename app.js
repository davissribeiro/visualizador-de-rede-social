// Visor — recebe um link do Instagram ou X e mostra mídia + texto do post (sem comentários).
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
      (m = u.pathname.match(/\/(p|reel|reels|tv)\/([\w-]+)/))) {
    if (m[2] === 'audio') return null; // página de áudio, não é post
    const tipo = m[1] === 'p' ? 'p' : 'reel';
    return { rede: 'ig', id: m[2], tipo,
             original: `https://www.instagram.com/${tipo}/${m[2]}/` };
  }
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

function galeriaEl(midias) {
  const wrap = document.createElement('div');
  wrap.className = 'midia-x';
  if (midias.length === 1) {
    wrap.append(midiaEl(midias[0]));
    return wrap;
  }
  const g = document.createElement('div');
  g.className = 'galeria';
  midias.forEach(m => {
    const c = document.createElement('div');
    c.append(midiaEl(m));
    g.append(c);
  });
  const contador = document.createElement('span');
  contador.className = 'contador';
  contador.textContent = `1/${midias.length}`;
  g.addEventListener('scroll', () => {
    const idx = Math.min(midias.length, Math.max(1, Math.round(g.scrollLeft / g.clientWidth) + 1));
    contador.textContent = `${idx}/${midias.length}`;
  }, { passive: true });
  wrap.append(g, contador);
  return wrap;
}

function textoComLinks(texto) {
  const frag = document.createDocumentFragment();
  const re = /(https?:\/\/[^\s<>"']+)/g;
  let pos = 0, m;
  while ((m = re.exec(texto)) !== null) {
    if (m.index > pos) frag.append(texto.slice(pos, m.index));
    // Mantém pontuação final fora do link
    let url = m[0], sufixo = '';
    const p = url.match(/[.,;:)!?\]]+$/);
    if (p) { sufixo = p[0]; url = url.slice(0, -sufixo.length); }
    const a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.textContent = url;
    frag.append(a);
    if (sufixo) frag.append(sufixo);
    pos = m.index + m[0].length;
  }
  if (pos < texto.length) frag.append(texto.slice(pos));
  return frag;
}

function blocoTexto(tweet) {
  const box = document.createElement('div');
  box.className = 'texto-post';
  if (tweet?.author?.name || tweet?.author?.screen_name) {
    const autor = document.createElement('p');
    autor.className = 'autor';
    if (tweet.author.name) {
      const nome = document.createElement('strong');
      nome.textContent = tweet.author.name;
      autor.append(nome);
    }
    if (tweet.author.screen_name) {
      const handle = document.createElement('span');
      handle.textContent = `@${tweet.author.screen_name}`;
      autor.append(handle);
    }
    box.append(autor);
  }
  const texto = (tweet?.text || '').trim();
  if (texto) {
    const corpo = document.createElement('p');
    corpo.className = 'corpo';
    corpo.append(textoComLinks(texto));
    box.append(corpo);
  }
  return box;
}

// X: API pública do FxTwitter (projeto FxEmbed). Troque API_X se hospedar a sua própria instância.
const API_X = 'https://api.fxtwitter.com';
async function abrirX(p) {
  const r = await fetch(`${API_X}/i/status/${p.id}`);
  if (r.status === 401) throw new Error('Post privado.');
  if (r.status === 404) throw new Error('Post não encontrado.');
  if (!r.ok) throw new Error('Não deu para carregar o post.');
  const { tweet } = await r.json();
  const midias = tweet?.media?.all || [];
  const texto = (tweet?.text || '').trim();
  const citado = tweet?.quote;
  const midiasCitadas = citado?.media?.all || [];
  const textoCitado = (citado?.text || '').trim();

  if (!midias.length && !texto && !textoCitado && !midiasCitadas.length)
    throw new Error('Esse post está vazio.');

  const post = document.createElement('article');
  post.className = 'post-x';
  if (!midias.length && !midiasCitadas.length) post.classList.add('so-texto');

  if (midias.length) {
    post.append(galeriaEl(midias));
  }

  if (texto || tweet?.author?.name || tweet?.author?.screen_name) {
    post.append(blocoTexto(tweet));
  }

  if (citado && (textoCitado || midiasCitadas.length)) {
    const qBox = document.createElement('div');
    qBox.className = 'citado';
    qBox.append(blocoTexto(citado));
    if (midiasCitadas.length) qBox.append(galeriaEl(midiasCitadas));
    const alvo = post.querySelector('.texto-post') || post;
    alvo.append(qBox);
  }

  stage.replaceChildren(post);
}

// Instagram: embed oficial com legenda (/embed/captioned/), sem comentários e sem login.
function abrirIG(p) {
  const wrap = document.createElement('div');
  wrap.className = 'ig-wrap';
  const f = document.createElement('iframe');
  f.src = `https://www.instagram.com/${p.tipo}/${p.id}/embed/captioned/`;
  f.allow = 'autoplay; encrypted-media; fullscreen'; f.allowFullscreen = true;
  wrap.append(f);
  stage.replaceChildren(wrap);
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
