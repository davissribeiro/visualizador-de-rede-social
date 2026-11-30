# Visor v0.2 — app Android

Tocar num link de post do X ou do Instagram (no WhatsApp ou em qualquer app)
abre direto no Visor.

## Arquivos novos (somam aos da v0.1, que continuam na raiz)
- android/ : projeto do app (abre o site do Visor por dentro)
- android/app/visor.keystore : chave do app (mantém as atualizações instaláveis por cima)
- .github/workflows/gerar-apk.yml : faz o GitHub gerar o APK sozinho

## Gerar o APK
Ao subir os arquivos, a aba Actions roda "Gerar APK" (~5 min).
O APK sai em Releases › Visor.apk.

## Instalar
Baixe o Visor.apk no celular › abrir › permitir "instalar apps desconhecidos".

## Configurar (uma vez)
Abra o Visor › Configurar › ative "Abrir links compatíveis" › Adicionar link › marque todos.
Se o app do Instagram ou do X estiver instalado, desligue "Abrir links compatíveis" neles.
