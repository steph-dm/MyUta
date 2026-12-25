#!/bin/sh
# Runs before the configuration is rendered; a failure here stops the container.
# nginx itself would accept any header name, also one that visitors can fill in themselves.
case "${REAL_IP_HEADER:-}" in
    X-Forwarded-For | X-Real-IP) ;;
    *)
        echo "REAL_IP_HEADER must be X-Forwarded-For or X-Real-IP (got \"${REAL_IP_HEADER:-}\")" >&2
        exit 1
        ;;
esac
