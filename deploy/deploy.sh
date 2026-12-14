#!/usr/bin/env bash
# Envia o código para a VPS (sem sudo). Não toca em data/ nem private/.
set -euo pipefail
cd "$(dirname "$0")/.."
HOST=${HOST:-vps-hostinger}
php -l api/index.php >/dev/null
rsync -av --delete --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r public/ "$HOST:/var/www/sorteador/public/"
rsync -av --delete --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r api/    "$HOST:/var/www/sorteador/api/"
echo "Deploy feito."
