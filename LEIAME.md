# Visor v0.1

Recebe um link de post do Instagram ou X e mostra só a mídia.

## Arquivos
- index.html, style.css, app.js: o app
- manifest.webmanifest: instalação e "Compartilhar › Visor" (Android)
- sw.js: necessário para o app ser instalável
- icons/: ícones 192 e 512

## Publicar (GitHub Pages)
1. Crie um repositório e suba estes arquivos na raiz.
2. Settings › Pages › Deploy from branch › main / root.
3. Abra o endereço no Chrome do Android › menu › "Instalar app".

## Usar
- Android: no WhatsApp, segure o link › Compartilhar › Visor.
- Qualquer aparelho: abra o Visor e toque em "Colar".
- Direto: https://SEU-SITE/?u=LINK_DO_POST

## Como funciona
- X: API pública do FxTwitter (FxEmbed), vídeo em tela cheia.
- Instagram: player de incorporação oficial do Instagram.

## Próximos passos
- v0.2: app Android (casca) que abre sozinho ao tocar o link.
- Instagram em tela cheia "limpa", via instância própria do FxEmbed.
