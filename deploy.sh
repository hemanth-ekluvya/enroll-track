#!/usr/bin/env bash
# Deploy LeadZ on an Ubuntu EC2 host. Safe to re-run: first run installs, later runs update.
#   On the server:  bash deploy.sh
#   From your PC:   ssh -i key.pem ubuntu@13.233.246.1 'bash -s' < deploy.sh
set -euo pipefail

REPO="${REPO:-https://github.com/hemanth-ekluvya/enroll-track.git}"
BRANCH="${BRANCH:-main}"
DIR="$HOME/enroll-track"
PUBLIC_IP="13.233.246.1"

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
  git clone -b "$BRANCH" "$REPO" "$DIR"
fi
cd "$DIR"

# Generate the JWT secret once; keep it on later deploys so users stay logged in.
[ -f .env ] || echo "JWT_SECRET=$(openssl rand -hex 32)" > .env

echo ">> Building and starting containers"
sudo docker compose up -d --build --remove-orphans
sudo docker image prune -f >/dev/null

echo ">> Waiting for the app"
for _ in $(seq 1 30); do
  if curl -fs http://localhost:3000/api/ >/dev/null; then
    sudo docker compose ps
    echo ">> LeadZ is live: http://$PUBLIC_IP:3000"
    exit 0
  fi
  sleep 3
done
echo "!! App did not respond. Check: sudo docker compose logs" >&2
exit 1
