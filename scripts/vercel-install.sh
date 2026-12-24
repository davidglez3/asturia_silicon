#!/usr/bin/env bash
# Vercel's build image has Node.js and gcc, but not Rust.
set -euo pipefail

if ! command -v rustup >/dev/null; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs |
    sh -s -- -y --profile minimal --default-toolchain stable --no-modify-path
  . "$HOME/.cargo/env"
fi
rustup target add wasm32-unknown-unknown

cd apps/web
npm ci
