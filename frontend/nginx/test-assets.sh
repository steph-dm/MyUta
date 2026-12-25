#!/bin/bash
# How long may browsers keep a file in /assets/, and what about one that is not there?
# usage: test-assets.sh <frontend image>
set -euo pipefail
export MSYS_NO_PATHCONV=1
image=$1
failed=0
id=$(docker run -d -e BACKEND_URL=http://127.0.0.1:4000 "$image")
trap 'docker rm -f "$id" >/dev/null' EXIT
for _ in $(seq 1 60); do
  docker exec "$id" wget -q -O /dev/null http://127.0.0.1:8080/nginx-health 2>/dev/null && break
  sleep 0.5
done
asset=$(docker exec "$id" sh -c 'ls /usr/share/nginx/html/assets/index-*.js | head -1')
asset=/assets/${asset##*/}
year='public, max-age=31536000, immutable'

check() { # what, status, cache, curl options...
  local what=$1 status=$2 cache=$3 head name
  shift 3
  head=$(docker exec "$id" curl -s -o /dev/null -D - "$@" | tr -d '\r')
  value() { sed -n "s/^$1: //Ip" <<<"$head"; }
  if [ "$(awk 'NR == 1 { print $2 }' <<<"$head")" != "$status" ] || [ "$(value cache-control)" != "$cache" ]; then
    echo "FAIL $what: wanted $status, $cache; got:"
    echo "$head"
    failed=1
    return
  fi
  for name in content-security-policy strict-transport-security x-frame-options \
    x-content-type-options referrer-policy permissions-policy; do
    if [ "$(value "$name" | wc -l)" != 1 ]; then
      echo "FAIL $what: $name is not there exactly once"
      failed=1
    fi
  done
  echo "done $what: $status, $cache"
}

web=http://127.0.0.1:8080
etag=$(docker exec "$id" curl -s -o /dev/null -D - "$web$asset" | tr -d '\r' | sed -n 's/^etag: //Ip')
check "a file" 200 "$year" "$web$asset"
check "a file, compressed" 200 "$year" -H 'Accept-Encoding: gzip' "$web$asset"
check "a file the browser has already" 304 "$year" -H "If-None-Match: $etag" "$web$asset"
check "a part of a file" 206 "$year" -r 0-9 "$web$asset"
check "a missing file" 404 no-store "$web/assets/Dashboard-00000000.js"
check "the folder" 404 no-store "$web/assets/"
check "a page of the app" 200 no-cache "$web/index.html"
exit $failed
