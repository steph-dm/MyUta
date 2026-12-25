#!/bin/bash
# Which client address reaches the backend? Starts the frontend image behind an invented proxy.
# usage: test-real-ip.sh <frontend image>
set -euo pipefail
export MSYS_NO_PATHCONV=1
image=$1
id=myuta-realip-$$
failed=0
cleanup() {
  docker ps -aq --filter "name=^$id-" | xargs -r docker rm -f >/dev/null
  docker network rm "$id" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker network create "$id" >/dev/null
# the backend answers with what nginx told it
echo_conf='pid /tmp/echo.pid; events {} http { access_log off; server { listen 4000; location / {
  return 200 "$http_x_real_ip $http_x_forwarded_proto"; } } }'
docker run -d --name "$id-backend" --network "$id" -e "CONF=$echo_conf" --entrypoint sh "$image" \
  -c 'printf %s "$CONF" > /tmp/echo.conf; exec nginx -c /tmp/echo.conf -g "daemon off;"' >/dev/null
for client in proxy stranger; do
  docker run -d --name "$id-$client" --network "$id" --entrypoint sleep "$image" 600 >/dev/null
done
address() {
  docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$id-$1"
}
web() { # name, more options
  local name=$1
  shift
  docker run -d --name "$id-$name" --network "$id" -e "BACKEND_URL=http://$id-backend:4000" \
    -e "REAL_IP_FROM=$(address proxy)/32" "$@" "$image" >/dev/null
  for _ in $(seq 1 60); do
    docker exec "$id-$name" wget -q -O /dev/null http://127.0.0.1:8080/nginx-health 2>/dev/null && return
    sleep 0.5
  done
  echo "$name did not start" >&2
  docker logs "$id-$name" >&2
  exit 1
}
web standard
web realip -e REAL_IP_HEADER=X-Real-IP

ask() { # client, web, path, X-Forwarded-For, X-Real-IP, more options
  local client=$1 to=$2 path=$3 xff=$4 real=$5
  shift 5
  docker exec "$id-$client" wget -q -O - --header "X-Forwarded-For: $xff" --header "X-Real-IP: $real" "$@" \
    "http://$id-$to:8080$path"
}
expect() { # what, wanted, got
  if [ "$2" = "$3" ]; then
    echo "ok   $1"
  else
    echo "FAIL $1: wanted '$2', got '$3'"
    failed=1
  fi
}

A=203.0.113.10
B=203.0.113.20
EDGE=198.51.100.7 # a public address of the proxy itself, the same for all visitors
FORGED=192.0.2.66
stranger=$(address stranger)

for path in /graphql /export /api/auth/google/start; do
  for visitor in $A $B; do
    expect "X-Real-IP, $path: visitor $visitor behind a shared edge address" "$visitor http" \
      "$(ask proxy realip $path "$visitor, $EDGE" $visitor)"
  done
  expect "X-Real-IP, $path: a forged X-Forwarded-For does not count" "$A http" \
    "$(ask proxy realip $path "$FORGED, $A, $EDGE" $A)"
  expect "standard, $path: the last address counts, forged headers do not" "$A http" \
    "$(ask proxy standard $path "$FORGED, $A" $FORGED)"
  for to in standard realip; do
    expect "$to, $path: without the proxy both headers are ignored" "$stranger http" \
      "$(ask stranger $to $path $FORGED $FORGED --header 'X-Forwarded-Proto: https')"
    expect "$to, $path: https is believed from the proxy" "$A https" \
      "$(ask proxy $to $path $A $A --header 'X-Forwarded-Proto: https')"
  done
done
expect "X-Real-IP: an upload" "$A http" \
  "$(ask proxy realip /graphql "$A, $EDGE" $A --header 'Content-Type: multipart/form-data; boundary=x' --post-data '--x--')"

for name in X-Client-IP ''; do
  if out=$(docker run --rm -e "REAL_IP_HEADER=$name" -e BACKEND_URL=http://127.0.0.1:4000 "$image" nginx -t 2>&1); then
    expect "refuses to start with REAL_IP_HEADER='$name'" stopped started
  else
    expect "refuses to start with REAL_IP_HEADER='$name'" 1 \
      "$(grep -c '^REAL_IP_HEADER must be X-Forwarded-For or X-Real-IP' <<<"$out")"
  fi
done
exit $failed
