#!/bin/sh
set -eu
umask 077
PATH=/usr/bin:/bin
export PATH
repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
cd -- "$repo"
if [ -f .local/fundamental-cron.env ]; then
    set -a
    . ./.local/fundamental-cron.env
    set +a
fi
exec timeout 15m "$repo/.venv/bin/python" "$repo/fundamental_sync.py"
