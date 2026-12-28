// Visor — recebe links de X, Threads, Instagram, TikTok, YouTube e Facebook e mostra mídia + texto (sem comentários).
const $ = s => document.querySelector(s);
const stage = $('#stage'), form = $('#entrada'), barra = $('#barra'), status = $('#status');
const configEl = $('#config'), configCorpo = $('#config-corpo');

const REDES_INFO = [
  { id: 'x',       nome: 'X / Twitter',                 padrao: true },
  { id: 'threads', nome: 'Threads',                     padrao: true },
  { id: 'ig',      nome: 'Instagram (posts e Reels)',   padrao: true },
  { id: 'tiktok',  nome: 'TikTok',                      padrao: true },
  { id: 'fb',      nome: 'Facebook (posts e Reels)',    padrao: true },
  { id: 'yt',      nome: 'YouTube (vídeos e Shorts)',   padrao: false },
];

const HOSTS_SUPORTADOS = /(^|\.)(x|twitter|fxtwitter|fixupx|vxtwitter|fixvx|instagram|youtube|youtube-nocookie|tiktok|facebook|fb)\.(com)$|(^|\.)threads\.(com|net)$|^youtu\.be$|^fb\.watch$/i;

// Pega o primeiro link de uma rede suportada em qualquer texto (WhatsApp às vezes manda texto + link)
function extrairLink(texto) {
  if (!texto) return null;
  const matches = texto.match(/https?:\/\/[^\s<>"']+/g) || [];
  for (let raw of matches) {
    raw = raw.replace(/[.,;:)!?\]]+$/, '');
    try {
      const h = new URL(raw).hostname.replace(/^www\./, '');
      if (HOSTS_SUPORTADOS.test(h)) return raw;
    } catch { /* ignora */ }
  }
  return null;
}

function limparUrlFacebook(u) {
  const limpa = new URL(`https://www.facebook.com${u.pathname}`);
  ['v', 'story_fbid', 'id', 'fbid', 'set'].forEach(k => {
    const val = u.searchParams.get(k);
    if (val) limpa.searchParams.set(k, val);
  });
  return limpa.toString();
}

function identificar(url) {
  let u; try { u = new URL(url); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|mobile|web)\./, '').toLowerCase();
  const path = u.pathname;
  let m;

  // X / Twitter
  if (/^(x|twitter|fxtwitter|fixupx|vxtwitter|fixvx)\.com$/.test(host) &&
      (m = path.match(/\/status(?:es)?\/(\d+)/))) {
    return { rede: 'x', id: m[1], original: `https://x.com/i/status/${m[1]}` };
  }

  // Threads (threads.com e legado threads.net)
  if (host === 'threads.com' || host === 'threads.net') {
    if (/^\/share\/[\w-]+/.test(path)) {
      return { rede: 'threads', curto: true, original: url };
    }
    if ((m = path.match(/^\/@([^/]+)\/post\/([\w-]+)/))) {
      return {
        rede: 'threads', user: m[1], id: m[2],
        original: `https://www.threads.com/@${m[1]}/post/${m[2]}`,
      };
    }
    if ((m = path.match(/^\/t\/([\w-]+)/))) {
      return {
        rede: 'threads', id: m[1],
        original: `https://www.threads.com/t/${m[1]}`,
      };
    }
  }

  // Instagram (posts, Reels, TV e links de compartilhamento)
  if (host === 'instagram.com') {
    if (/^\/share\/[\w-]+/.test(path)) {
      return { rede: 'ig', curto: true, original: url };
    }
    if ((m = path.match(/\/(p|reel|reels|tv)\/([\w-]+)/))) {
      if (m[2] === 'audio') return null; // página de áudio, não é post
      const tipo = m[1] === 'p' ? 'p' : 'reel';
      return { rede: 'ig', id: m[2], tipo, original: `https://www.instagram.com/${tipo}/${m[2]}/` };
    }
  }

  // YouTube (vídeos, Shorts, Lives, youtu.be)
  if (host === 'youtu.be' && (m = path.match(/^\/([\w-]{11})/))) {
    return { rede: 'yt', id: m[1], shorts: false, original: `https://www.youtube.com/watch?v=${m[1]}` };
  }
  if (/^(music\.)?(youtube|youtube-nocookie)\.com$/.test(host)) {
    const v = u.searchParams.get('v');
    if (path === '/watch' && v && /^[\w-]{11}$/.test(v)) {
      return { rede: 'yt', id: v, shorts: false, original: `https://www.youtube.com/watch?v=${v}` };
    }
    if ((m = path.match(/^\/(shorts|live|embed)\/([\w-]{11})/))) {
      const shorts = m[1] === 'shorts';
      return {
        rede: 'yt', id: m[2], shorts,
        original: shorts ? `https://www.youtube.com/shorts/${m[2]}` : `https://www.youtube.com/watch?v=${m[2]}`,
      };
    }
  }

  // TikTok (links completos, /v/<id>.html, /@/video/<id> e encurtados vm/vt/t)
  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    return { rede: 'tiktok', curto: true, original: url };
  }
  if (host === 'tiktok.com') {
    if (/^\/t\/[\w-]+/.test(path)) {
      return { rede: 'tiktok', curto: true, original: url };
    }
    if ((m = path.match(/\/(?:@[^/]*\/)?(video|photo|v)\/(\d+)/))) {
      return { rede: 'tiktok', tipo: m[1] === 'photo' ? 'photo' : 'video', id: m[2], original: url };
    }
  }

  // Facebook (posts, vídeos, Reels e links de compartilhamento)
  if (host === 'fb.watch') {
    return { rede: 'fb', curto: true, original: url };
  }
  if (host === 'facebook.com' || host === 'fb.com') {
    if (/^\/share\//.test(path)) {
      return { rede: 'fb', curto: true, original: url };
    }
    const cleanUrl = limparUrlFacebook(u);
    if (/^\/reel\/\d+/.test(path) ||
        /^\/watch\/?$/.test(path) && u.searchParams.get('v') ||
        /\/videos\/\d+/.test(path) ||
        (path === '/video.php' && u.searchParams.get('v'))) {
      return { rede: 'fb', tipo: 'video', original: cleanUrl };
    }
    if (/\/posts\//.test(path) ||
        path === '/permalink.php' ||
        path === '/story.php' ||
        /^\/photo(\.php)?$/.test(path)) {
      return { rede: 'fb', tipo: 'post', original: cleanUrl };
    }
  }

  return null;
}

// Resolução de links curtos via bridge do app Android (zero backend).
const _pendentes = new Map();
let _seq = 0;
window.__visorResolved = (id, finalUrl) => {
  const cb = _pendentes.get(id);
  if (cb) { _pendentes.delete(id); cb(finalUrl || null); }
};

function resolverCurto(url) {
  if (!(window.VisorApp && typeof window.VisorApp.resolverLinkAsync === 'function')) {
    return Promise.resolve(null);
  }
  return new Promise(resolve => {
    const id = String(++_seq);
    const timer = setTimeout(() => { _pendentes.delete(id); resolve(null); }, 7000);
    _pendentes.set(id, res => { clearTimeout(timer); resolve(res); });
    try { window.VisorApp.resolverLinkAsync(id, url); }
    catch { clearTimeout(timer); _pendentes.delete(id); resolve(null); }
  });
}

const metaReferrer = document.querySelector('meta[name="referrer"]');
function setReferrer(policy) {
  if (metaReferrer) metaReferrer.setAttribute('content', policy);
}

// Listener global de altura para embeds do Threads (evita fundo branco abaixo do card)
let threadsIframeAtivo = null;
window.addEventListener('message', e => {
  if (!threadsIframeAtivo || !threadsIframeAtivo.isConnected) return;
  if (e.origin !== 'https://www.threads.com' && e.origin !== 'https://www.threads.net') return;
  let h = null;
  if (typeof e.data === 'number' && e.data > 40) {
    h = e.data;
  } else if (typeof e.data === 'string') {
    const n = Number(e.data);
    if (n > 40) h = n;
    else {
      try {
        const obj = JSON.parse(e.data);
        const cand = obj?.details?.height || obj?.height;
        if (typeof cand === 'number' && cand > 40) h = cand;
      } catch { /* ignora */ }
    }
  } else if (e.data && typeof e.data === 'object') {
    const cand = e.data.details?.height || e.data.height;
    if (typeof cand === 'number' && cand > 40) h = cand;
  }
  if (h) {
    threadsIframeAtivo.style.height = `${Math.ceil(h)}px`;
    threadsIframeAtivo.classList.add('pronto');
  }
});

function aviso(msg) { status.textContent = msg; status.hidden = !msg; }

function mostrarEntrada() {
  threadsIframeAtivo = null;
  stage.innerHTML = ''; barra.hidden = true; form.hidden = false; aviso('');
  history.replaceState(null, '', location.pathname);
}

function candidatosVideo(item) {
  const lista = [];
  const formatos = Array.isArray(item.formats) ? item.formats : [];
  const mp4H264 = formatos
    .filter(f => f?.url && (f.container === 'mp4' || /\.mp4(\?|$)/i.test(f.url)) && f.codec !== 'hevc' && f.codec !== 'av1')
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
  mp4H264.forEach(f => lista.push(f.url));
  const outrosMp4 = formatos
    .filter(f => f?.url && f.container !== 'm3u8' && !/\.m3u8(\?|$)/i.test(f.url) && !lista.includes(f.url))
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
  outrosMp4.forEach(f => lista.push(f.url));
  if (item.url && !/\.m3u8(\?|$)/i.test(item.url) && !lista.includes(item.url)) {
    lista.unshift(item.url);
  } else if (item.url && !lista.includes(item.url)) {
    lista.push(item.url);
  }
  return lista;
}

function midiaEl(item) {
  if (item.type === 'video' || item.type === 'gif') {
    const v = document.createElement('video');
    const urls = candidatosVideo(item);
    let idx = 0;
    v.src = urls[0] || item.url;
    v.controls = item.type === 'video';
    v.playsInline = true;
    v.autoplay = true;
    v.loop = item.type === 'gif';
    v.muted = item.type === 'gif';
    v.preload = 'metadata';
    v.poster = item.thumbnail_url || '';
    v.setAttribute('referrerpolicy', 'no-referrer');
    if (urls.length > 1) {
      v.addEventListener('error', () => {
        idx += 1;
        if (idx < urls.length) {
          v.src = urls[idx];
          v.load();
        }
      });
    }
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

  const pontos = document.createElement('div');
  pontos.className = 'pontos';
  const dotEls = midias.map((_, i) => {
    const d = document.createElement('span');
    if (i === 0) d.className = 'ativo';
    pontos.append(d);
    return d;
  });

  g.addEventListener('scroll', () => {
    if (!g.clientWidth) return;
    const idx = Math.min(midias.length - 1, Math.max(0, Math.round(g.scrollLeft / g.clientWidth)));
    contador.textContent = `${idx + 1}/${midias.length}`;
    dotEls.forEach((d, i) => d.classList.toggle('ativo', i === idx));
  }, { passive: true });
  wrap.append(g, contador, pontos);
  return wrap;
}

function textoComLinks(texto) {
  const frag = document.createDocumentFragment();
  const re = /(https?:\/\/[^\s<>"']+)/g;
  let pos = 0, m;
  while ((m = re.exec(texto)) !== null) {
    if (m.index > pos) frag.append(texto.slice(pos, m.index));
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
  // video.twimg.com retorna 403 se receber Referer; <video> ignora referrerpolicy próprio, então ajustamos o meta.
  setReferrer('no-referrer');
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

  if (midias.length) post.append(galeriaEl(midias));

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

// Threads: embed oficial em modo escuro com altura ajustada via postMessage (sem fundo branco).
function abrirThreads(p) {
  setReferrer('strict-origin-when-cross-origin');
  const wrap = document.createElement('div');
  wrap.className = 'threads-wrap';
  const f = document.createElement('iframe');
  const base = p.original.replace(/\/+$/, '');
  f.src = `${base}/embed?theme=dark`;
  f.scrolling = 'no';
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  f.allow = 'autoplay; encrypted-media; fullscreen';
  f.allowFullscreen = true;
  threadsIframeAtivo = f;
  // Fallback caso o postMessage demore ou não chegue
  setTimeout(() => {
    if (f.isConnected && !f.classList.contains('pronto')) {
      f.style.height = '540px';
      f.scrolling = 'auto';
      f.classList.add('pronto');
    }
  }, 3000);
  wrap.append(f);
  stage.replaceChildren(wrap);
}

// Instagram: embed oficial com legenda (/embed/captioned/), sem comentários e sem login.
function abrirIG(p) {
  setReferrer('strict-origin-when-cross-origin');
  const wrap = document.createElement('div');
  wrap.className = 'ig-wrap';
  const f = document.createElement('iframe');
  f.src = `https://www.instagram.com/${p.tipo}/${p.id}/embed/captioned/`;
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  f.allow = 'autoplay; encrypted-media; fullscreen'; f.allowFullscreen = true;
  wrap.append(f);
  stage.replaceChildren(wrap);
}

// YouTube: player oficial sem cookies + título/canal via oEmbed (sem descrição e sem comentários).
function abrirYT(p) {
  setReferrer('strict-origin-when-cross-origin');
  const wrap = document.createElement('div');
  wrap.className = p.shorts ? 'yt-wrap yt-short' : 'yt-wrap';
  const box = document.createElement('div');
  box.className = 'yt-frame-box';
  const f = document.createElement('iframe');
  const params = new URLSearchParams({ rel: '0', playsinline: '1' });
  if (location.origin && location.origin.startsWith('http')) params.set('origin', location.origin);
  f.src = `https://www.youtube-nocookie.com/embed/${p.id}?${params}`;
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen';
  f.allowFullscreen = true;
  box.append(f);
  wrap.append(box);
  stage.replaceChildren(wrap);

  fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(p.original)}&format=json`)
    .then(r => r.ok ? r.json() : null)
    .then(info => {
      if (!info || !wrap.isConnected) return;
      const meta = document.createElement('div');
      meta.className = 'texto-post';
      if (info.author_name) {
        const autor = document.createElement('p');
        autor.className = 'autor';
        const nome = document.createElement('strong');
        nome.textContent = info.author_name;
        autor.append(nome);
        meta.append(autor);
      }
      if (info.title) {
        const corpo = document.createElement('p');
        corpo.className = 'corpo';
        corpo.textContent = info.title;
        meta.append(corpo);
      }
      wrap.append(meta);
    })
    .catch(() => { /* oEmbed é só complemento */ });
}

// TikTok: API pública do TikWM (MP4 direto sem propaganda do app + carrossel de fotos + legenda, sem comentários).
const TIKWM_ORIGIN = 'https://www.tikwm.com';
function absTikwm(u) {
  if (typeof u !== 'string' || !u) return '';
  try {
    const parsed = new URL(u.startsWith('/') ? TIKWM_ORIGIN + u : u);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? parsed.href : '';
  } catch { return ''; }
}

async function abrirTT(p) {
  setReferrer('no-referrer');
  let dados = null;
  try {
    const resp = await fetch(`${TIKWM_ORIGIN}/api/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ url: p.original, hd: '1' }).toString(),
    });
    if (resp.ok) {
      const json = await resp.json();
      if (json && json.code === 0 && json.data) dados = json.data;
    }
  } catch { /* tenta fallback abaixo */ }

  if (dados) {
    const midias = [];
    if (Array.isArray(dados.images) && dados.images.length) {
      dados.images.forEach(img => {
        const u = absTikwm(img);
        if (u) midias.push({ type: 'photo', url: u });
      });
    } else {
      const vid = absTikwm(dados.play) || absTikwm(dados.hdplay) || absTikwm(dados.wmplay);
      if (vid) midias.push({ type: 'video', url: vid, thumbnail_url: absTikwm(dados.cover || dados.origin_cover) });
    }

    if (midias.length || dados.title) {
      const post = document.createElement('article');
      post.className = 'post-x';
      if (!midias.length) post.classList.add('so-texto');
      if (midias.length) post.append(galeriaEl(midias));

      if (Array.isArray(dados.images) && dados.images.length) {
        const audioUrl = absTikwm(dados.music);
        if (audioUrl) {
          const audio = document.createElement('audio');
          audio.className = 'audio-tt';
          audio.src = audioUrl;
          audio.controls = true;
          post.append(audio);
        }
      }

      const info = {
        author: {
          name: dados.author?.nickname || '',
          screen_name: dados.author?.unique_id || '',
        },
        text: dados.title || '',
      };
      if (info.text || info.author.name || info.author.screen_name) {
        post.append(blocoTexto(info));
      }
      stage.replaceChildren(post);
      return;
    }
  }

  // Fallback se TikWM estiver indisponível e tivermos o ID numérico
  if (p.id) {
    setReferrer('strict-origin-when-cross-origin');
    const wrap = document.createElement('div');
    wrap.className = 'tt-wrap';
    const f = document.createElement('iframe');
    f.src = `https://www.tiktok.com/embed/v2/${p.id}`;
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.allow = 'autoplay; encrypted-media; fullscreen';
    f.allowFullscreen = true;
    wrap.append(f);
    stage.replaceChildren(wrap);
    return;
  }

  throw new Error('Não deu para carregar esse vídeo do TikTok. Toque em "Abrir original".');
}

// Facebook: plugin oficial com texto (sem comentários); exige URL canônica www.facebook.com e Referer válido.
function abrirFB(p) {
  setReferrer('strict-origin-when-cross-origin');
  const wrap = document.createElement('div');
  wrap.className = 'fb-wrap';
  const endpoint = p.tipo === 'video' ? 'video.php' : 'post.php';
  const w = Math.min(500, Math.max(320, Math.floor(window.innerWidth || 380)));
  const qs = new URLSearchParams({
    href: p.original,
    show_text: 'true',
    width: String(w),
  });
  const f = document.createElement('iframe');
  f.src = `https://www.facebook.com/plugins/${endpoint}?${qs}`;
  f.width = String(w);
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  f.allow = 'autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share; fullscreen';
  f.allowFullscreen = true;
  const nota = document.createElement('p');
  nota.className = 'nota-embed';
  nota.textContent = 'Apenas posts públicos com incorporação liberada carregam aqui.';
  wrap.append(f, nota);
  stage.replaceChildren(wrap);
}

const RENDERERS = {
  x: abrirX,
  threads: abrirThreads,
  ig: abrirIG,
  yt: abrirYT,
  tiktok: abrirTT,
  fb: abrirFB,
};

async function abrir(url) {
  threadsIframeAtivo = null;
  let p = identificar(url);
  if (!p) {
    form.hidden = false;
    return aviso('Link não reconhecido. Use X, Threads, Instagram, TikTok, YouTube ou Facebook.');
  }
  form.hidden = true; barra.hidden = false; $('#original').href = p.original;
  stage.innerHTML = '';
  history.replaceState(null, '', `?u=${encodeURIComponent(url)}`);

  // Para links curtos: TikTok é resolvido direto pelo TikWM (funciona no celular e no navegador);
  // demais redes (ig/share, fb.watch, fb/share, threads/share) resolvem no app Android.
  if (p.curto && p.rede !== 'tiktok') {
    aviso('Abrindo link…');
    const finalUrl = await resolverCurto(url);
    if (!finalUrl) {
      return aviso(window.VisorApp
        ? 'Não deu para resolver esse link encurtado. Toque em "Abrir original".'
        : 'Links encurtados funcionam automaticamente no app Visor para Android. No navegador, cole o link completo.');
    }
    const resolvido = identificar(finalUrl);
    if (!resolvido || resolvido.curto) {
      return aviso('Esse link não aponta para um post público (pode ter expirado).');
    }
    p = resolvido;
    $('#original').href = p.original;
    history.replaceState(null, '', `?u=${encodeURIComponent(finalUrl)}`);
  }

  aviso('Carregando…');
  try {
    await RENDERERS[p.rede](p);
    aviso('');
  } catch (e) {
    aviso(e.message || 'Não deu para carregar.');
  }
}

// Painel de configurações ("chavezinhas" por rede dentro do Visor)
function lerPrefs() {
  const padrao = {};
  REDES_INFO.forEach(r => { padrao[r.id] = r.padrao; });
  if (window.VisorApp && typeof window.VisorApp.getPrefs === 'function') {
    try {
      const dados = JSON.parse(window.VisorApp.getPrefs());
      return {
        nativo: true,
        redes: { ...padrao, ...(dados.redes || {}) },
        linksLiberados: !!dados.linksLiberados,
        android12Plus: !!dados.android12Plus,
      };
    } catch { /* fallback abaixo */ }
  }
  return { nativo: false, redes: padrao, linksLiberados: false, android12Plus: false };
}

function abrirConfig() {
  const prefs = lerPrefs();
  configCorpo.innerHTML = '';

  const secRedes = document.createElement('div');
  secRedes.className = 'config-sec';
  const desc = document.createElement('p');
  desc.className = 'config-desc';
  desc.textContent = prefs.nativo
    ? 'Escolha quais redes o Visor abre ao tocar num link fora do app. As desligadas vão direto para o app da rede ou navegador. (Colar ou "Compartilhar › Visor" sempre abre aqui.)'
    : 'Redes suportadas. No app Visor para Android, você pode ligar/desligar a abertura automática de cada uma.';
  secRedes.append(desc);

  const lista = document.createElement('div');
  lista.className = 'config-lista';
  REDES_INFO.forEach(r => {
    const label = document.createElement('label');
    label.className = 'config-item';
    const nome = document.createElement('span');
    nome.textContent = r.nome;
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.className = 'switch';
    chk.checked = !!prefs.redes[r.id];
    chk.disabled = !prefs.nativo;
    chk.addEventListener('change', () => {
      if (prefs.nativo && window.VisorApp?.setRede) {
        window.VisorApp.setRede(r.id, chk.checked);
      }
    });
    label.append(nome, chk);
    lista.append(label);
  });
  secRedes.append(lista);
  configCorpo.append(secRedes);

  if (prefs.nativo && prefs.android12Plus) {
    const secOs = document.createElement('div');
    secOs.className = 'config-sec';
    const titulo = document.createElement('p');
    titulo.className = 'config-subtitulo';
    titulo.textContent = 'Permissão do Android';
    const st = document.createElement('p');
    st.className = prefs.linksLiberados ? 'config-status ok' : 'config-desc';
    st.textContent = prefs.linksLiberados
      ? '✓ Abertura automática ativada para as redes ligadas.'
      : 'Por segurança, o Android exige ativar "Abrir links compatíveis" uma vez. (Usar "Compartilhar › Visor" já funciona sem mexer nisso.)';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'config-btn';
    btn.textContent = prefs.linksLiberados ? 'Gerenciar no Android' : 'Ativar abertura automática';
    btn.addEventListener('click', () => window.VisorApp?.abrirConfigLinks?.());
    const dica = document.createElement('p');
    dica.className = 'config-dica';
    dica.textContent = 'Se o app oficial de uma rede estiver instalado (ex.: Instagram), desligue "Abrir links compatíveis" nele para o Visor assumir.';
    secOs.append(titulo, st, btn, dica);
    configCorpo.append(secOs);
  }

  configEl.hidden = false;
}

function fecharConfig() { configEl.hidden = true; }

form.addEventListener('submit', e => {
  e.preventDefault();
  abrir(extrairLink($('#link').value) || $('#link').value.trim());
});

$('#colar').addEventListener('click', async () => {
  try {
    let t = '';
    if (window.VisorApp && typeof window.VisorApp.lerClipboard === 'function') {
      t = window.VisorApp.lerClipboard() || '';
    } else if (navigator.clipboard && navigator.clipboard.readText) {
      t = await navigator.clipboard.readText();
    } else {
      throw new Error('no-clipboard');
    }
    if (!t.trim()) return aviso('Área de transferência vazia.');
    const l = extrairLink(t);
    if (l) abrir(l); else { $('#link').value = t.trim(); aviso(''); }
  } catch {
    aviso('Sem permissão para colar. Cole manualmente.');
  }
});

$('#voltar').addEventListener('click', mostrarEntrada);
$('#abrir-config').addEventListener('click', abrirConfig);
$('#btn-config').addEventListener('click', abrirConfig);
$('#fechar-config').addEventListener('click', fecharConfig);
configEl.addEventListener('click', e => { if (e.target === configEl) fecharConfig(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !configEl.hidden) fecharConfig(); });

// Entrada: ?u=link (abrir direto) ou parâmetros do "Compartilhar" (url/text/title)
const q = new URLSearchParams(location.search);
const recebido = extrairLink([q.get('u'), q.get('url'), q.get('text'), q.get('title')].join(' '));
recebido ? abrir(recebido) : mostrarEntrada();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
