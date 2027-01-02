#!/bin/sh
# Install this from the Linux account that runs Terminal SahamLens.
set -eu
export LC_ALL=C

usage() {
    printf '%s\n' 'Usage: deploy/install-fundamental-cron.sh [--print]' >&2
    exit 2
}

mode=install
case "${1:-}" in
    --print) mode=print ;;
    "") ;;
    *) usage ;;
esac
[ "$#" -le 1 ] || usage

repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
# The path appears in a crontab command. Cron handles percent signs specially.
case "$repo" in
    *[!a-zA-Z0-9_./\ -]*) printf '%s\n' "Unsupported character in repository path: $repo" >&2; exit 1 ;;
esac

tag='# terminal-sahamlens-fundamental'
entry="* * * * * umask 077; /bin/sh \"$repo/deploy/run-fundamental-sync.sh\" >> \"$repo/.local/fundamental-sync.log\" 2>&1 $tag"
if [ "$mode" = print ]; then
    printf '%s\n' "$entry"
    exit 0
fi

if [ "$(id -u)" = 0 ]; then
    printf '%s\n' "Run this installer as the account that runs Terminal SahamLens." >&2
    exit 1
fi
command -v crontab >/dev/null
command -v timeout >/dev/null
[ -x "$repo/.venv/bin/python" ] || {
    printf '%s\n' "Missing $repo/.venv/bin/python. Install the server dependencies first." >&2
    exit 1
}
mkdir -p -- "$repo/.local"
[ -w "$repo/.local" ] || {
    printf '%s\n' "The Terminal SahamLens data directory must be writable." >&2
    exit 1
}

old=$(mktemp)
err=$(mktemp)
new=$(mktemp)
trap 'rm -f -- "$old" "$err" "$new"' EXIT HUP INT TERM
if ! crontab -l >"$old" 2>"$err"; then
    case "$(cat -- "$err")" in
        "no crontab for "*) ;;
        *) cat -- "$err" >&2; exit 1 ;;
    esac
fi
awk -v tag="$tag" 'substr($0, length($0)-length(tag)+1) != tag' "$old" >"$new"
printf '%s\n' "$entry" >>"$new"
crontab "$new"
printf '%s\n' "$entry"
