#!/usr/bin/env bash
# Deploy LeadZ on an Ubuntu EC2 host. Safe to re-run: first run installs, later runs update.
#   On the server:  cd /var/www/enroll-track && ./deploy.sh
#   From your PC:   ssh -i key.pem ubuntu@3.7.123.101 'bash -s' < deploy.sh
set -euo pipefail
# Wrapped in { } so bash reads the whole file first: git reset below may rewrite this script.
{

REPO="${REPO:-https://github.com/hemanth-ekluvya/enroll-track.git}"
BRANCH="${BRANCH:-main}"
# Run from inside a checkout -> deploy that checkout; piped over ssh -> /var/www/enroll-track.
HERE="$(cd "$(dirname "${BASH_SOURCE[0]:-.}")" && pwd)"
if [ -d "$HERE/.git" ]; then DIR="$HERE"; else DIR="${DIR:-/var/www/enroll-track}"; fi
PUBLIC_IP="3.7.123.101"
DOMAIN="leadz.sreducationalacademy.com"   # DNS A record must point to PUBLIC_IP

# 2 GB swap: t3.small's 2 GB RAM is not enough for the frontend npm install.
if ! swapon --show | grep -q /swapfile; then
  echo ">> Adding swap"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
fi

if ! command -v docker >/dev/null; then
  echo ">> Installing Docker"
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi
command -v git >/dev/null || { sudo apt-get update -y && sudo apt-get install -y git; }

if [ -d "$DIR/.git" ]; then
  echo ">> Pulling latest code"
  git -C "$DIR" fetch origin "$BRANCH"
  git -C "$DIR" reset --hard "origin/$BRANCH"
else
  echo ">> Cloning $REPO"
  sudo mkdir -p "$DIR" && sudo chown "$USER" "$DIR"
  git clone -b "$BRANCH" "$REPO" "$DIR"
fi
cd "$DIR"

# backend/.env holds the Atlas URI and JWT secret; it is not in git, so copy it up once:
#   scp -i key.pem backend/.env ubuntu@3.7.123.101:/var/www/enroll-track/backend/.env
if [ ! -f backend/.env ]; then
  echo "!! Missing $DIR/backend/.env — copy it from your PC with scp (see comment above), then re-run." >&2
  exit 1
fi

echo ">> Building and starting containers"
# Root .env (not in git) is read by docker compose, so manual `docker compose up` keeps HTTPS too.
printf 'DOMAIN=%s\nCOOKIE_SECURE=true\n' "$DOMAIN" > .env

sudo docker compose up -d --build --remove-orphans
sudo docker image prune -f >/dev/null

echo ">> Waiting for the app"
for _ in $(seq 1 40); do
  # Checks nginx -> backend inside the stack; the certificate may still be issuing.
  if sudo docker compose exec -T frontend wget -qO- http://127.0.0.1/api/ >/dev/null 2>&1; then
    sudo docker compose ps
    echo ">> LeadZ is live: https://$DOMAIN"
    exit 0
  fi
  sleep 3
done
echo "!! App did not respond. Check: sudo docker compose logs" >&2
exit 1
}
