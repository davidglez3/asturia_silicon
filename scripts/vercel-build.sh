#!/usr/bin/env bash
set -euo pipefail

# Each command runs in its own shell, without the PATH of the installation.
if [ -f "$HOME/.cargo/env" ]; then
  . "$HOME/.cargo/env"
fi

cd apps/web
npm run wasm
npm run build
