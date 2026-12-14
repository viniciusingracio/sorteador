# sorteador

Sorteio ao vivo para eventos, feito para o meetup do DevOpsDays. O público entra pelo celular (QR code no telão) e o organizador sorteia no telão.

Publicado em https://sorteador.viniciusingracio.tech.

- `/` é a página de inscrição, aberta para o público.
- `/telao` é o telão do organizador e pede a chave. Também abre direto com `/telao#chave=SUA_CHAVE`; a chave fica salva no navegador e some da barra de endereço.

## Estrutura

```
public/      frontend estático (HTML, CSS, JS, sem build)
api/         backend em PHP: um arquivo, sem dependências
deploy/      nginx, preparação da VPS e script de deploy
dev-router.php  servidor local que imita o nginx
```

Os dados ficam em `data/estado.json` e a chave do organizador em `private/chave.txt`. As duas pastas ficam fora do git e fora da raiz pública.

## API

O frontend veio de uma versão que rodava no Netlify. O backend foi reconstruído a partir do que o `public/app.js` chama.

| Rota | Corpo | Resposta |
|---|---|---|
| `GET /api/state` | | `{config, count, codes, draws, builtAt}`: público, sem ids de inscrição |
| `POST /api/entrar` | `{id, name}` | `{name, at}`; 403 se as inscrições estiverem fechadas |
| `POST /api/sair` | `{id}` | `{ok: true}` |
| `POST /api/admin` | `{action, ...}` + header `x-admin-key` | estado completo `{config, entries, draws, builtAt}`; 401 com chave errada |

Ações do admin: `state`, `draw`, `config` (`title`, `prize`, `open`, `repeat`), `add` (`name`), `remove` (`id`), `clearDraws`, `clearEntries`.

Erros vêm como `{"error": "mensagem"}`, que o app mostra para quem está usando.

O `id` de cada inscrição é gerado no celular e funciona como bilhete secreto, por isso a rota pública nunca o expõe. O "Nº" do bilhete é um hash FNV-1a do id em base 36, calculado igual no JS (`cod()`) e no PHP (`codigo()`).

## Rodar localmente

```bash
SORTEIO_CHAVE=teste SORTEIO_DADOS=/tmp/estado.json php -S localhost:8080 dev-router.php
```

Abra http://localhost:8080 e http://localhost:8080/telao#chave=teste.

## Deploy

Na VPS (Ubuntu com nginx e PHP 8.3-FPM), a preparação é feita uma vez, com o DNS já apontando para ela:

```bash
rsync -a deploy/ vps-hostinger:~/sorteador-deploy/
ssh -t vps-hostinger 'sudo bash ~/sorteador-deploy/setup-vps.sh'
```

Depois, cada atualização é só:

```bash
deploy/deploy.sh
```

## Dependências

O telão desenha o QR code com o [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4 (MIT, Kazuhiko Arase), copiado em `public/vendor/` para o sorteador não depender de CDN na rede do evento. As fontes vêm do Google Fonts; sem elas, a página usa as fontes do sistema.
