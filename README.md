# Gráfico de crochê (PWA)

Converte uma imagem em gráfico de crochê (graphghan / tapeçaria, 1 quadradinho = 1 ponto baixo), com legenda de cores e instruções carreira por carreira. Inclui **modo carreira** (uma carreira por vez, tela sempre ligada, lembra onde parou) e projetos salvos no aparelho.

Tudo roda no aparelho: a imagem nunca é enviada a nenhum servidor. HTML, CSS e JS puros, sem build.

## Publicar no GitHub Pages
1. Suba estes arquivos para a branch `main` do repositório (público).
2. No GitHub: **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)` → Save**.
3. Em 1–2 minutos o app fica em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

## Instalar no Android
1. Abra o endereço acima no **Chrome**.
2. Menu ⋮ → **Instalar app** (ou **Adicionar à tela inicial**).
3. Depois da primeira visita ele abre em tela cheia e funciona sem internet.

## Atualizar o app
Depois de mudar qualquer arquivo, aumente `VERSION` no topo de `sw.js` (ex.: `'1'` → `'2'`) antes de publicar. Sem isso o celular continua usando a versão antiga em cache. Na próxima abertura o app baixa a nova versão e, ao fechar e abrir de novo, passa a usá-la.

## Arquivos
- `index.html`, `style.css`, `app.js`: o app
- `manifest.webmanifest`, `sw.js`, `icons/`: instalação e uso offline

## Testar no computador
```bash
python3 -m http.server 8000
```
Abra `http://localhost:8000` (service worker e instalação funcionam em localhost).
