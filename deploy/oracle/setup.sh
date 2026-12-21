#!/usr/bin/env bash
# Installe Belote Arena sur un serveur Ubuntu (Oracle Cloud « Always Free » ou autre).
#   bash setup.sh belote-arena.duckdns.org
# Le script peut être relancé sans risque (par ex. pour changer d'adresse).
set -euo pipefail

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  echo "Donne l'adresse de ton site, par exemple : bash setup.sh belote-arena.duckdns.org" >&2
  exit 1
fi
IMAGE="${IMAGE:-ghcr.io/zerkot/belote-arena:latest}"
DIR=/opt/belote-arena

echo "==> 1/5 Docker"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
fi

echo "==> 2/5 Pare-feu de la machine (ports 80 et 443)"
for port in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null ||
    sudo iptables -I INPUT 1 -p tcp --dport "$port" -j ACCEPT
done
if command -v netfilter-persistent >/dev/null 2>&1; then
  sudo netfilter-persistent save >/dev/null
fi

echo "==> 3/5 Mémoire d'appoint (petites machines)"
if [ "$(free -m | awk '/^Mem:/ {print $2}')" -lt 2000 ] && [ ! -f /swapfile ]; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "==> 4/5 Configuration dans $DIR"
sudo mkdir -p "$DIR"
sudo tee "$DIR/compose.yaml" >/dev/null <<YAML
services:
  app:
    image: $IMAGE
    restart: unless-stopped
    environment:
      PUBLIC_URL: https://$DOMAIN
    volumes:
      - data:/data
  caddy:
    image: caddy:2
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    depends_on:
      - app
volumes:
  data: {}
  caddy_data: {}
  caddy_config: {}
YAML
sudo tee "$DIR/Caddyfile" >/dev/null <<CADDY
$DOMAIN {
	encode gzip
	reverse_proxy app:3001
}
CADDY
# Mise à jour automatique : toutes les 10 minutes, récupère la dernière version publiée.
sudo tee /etc/cron.d/belote-arena >/dev/null <<CRON
*/10 * * * * root cd $DIR && docker compose pull -q && docker compose up -d --remove-orphans >/dev/null 2>&1 && docker image prune -f >/dev/null 2>&1
CRON

echo "==> 5/5 Démarrage"
cd "$DIR"
sudo docker compose pull
sudo docker compose up -d --remove-orphans

echo
echo "C'est lancé. Dans une minute ou deux, ouvre : https://$DOMAIN"
echo "Journal du serveur : sudo docker compose -f $DIR/compose.yaml logs -f"
