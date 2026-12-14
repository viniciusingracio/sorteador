#!/usr/bin/env bash
# Preparação única na VPS. Rode com sudo, depois que o DNS de
# sorteador.viniciusingracio.tech já apontar para a VPS:
#   sudo bash ~/sorteador-deploy/setup-vps.sh
set -euo pipefail
DOMINIO=sorteador.viniciusingracio.tech
BASE=/var/www/sorteador
DONO=${SUDO_USER:-vinicius}

# Pastas: código do usuário de deploy; data/ gravável pelo PHP (www-data).
install -d -o "$DONO" -g www-data -m 755 "$BASE" "$BASE/public" "$BASE/api"
install -d -o "$DONO" -g www-data -m 2770 "$BASE/data"
install -d -o "$DONO" -g www-data -m 2750 "$BASE/private"

install -m 644 "$(dirname "$0")/nginx-sorteador.conf" /etc/nginx/sites-available/sorteador
ln -sf /etc/nginx/sites-available/sorteador /etc/nginx/sites-enabled/sorteador
nginx -t
systemctl reload nginx

certbot --nginx -d "$DOMINIO" --redirect --non-interactive --agree-tos --keep-until-expiring
echo "Pronto: https://$DOMINIO"
