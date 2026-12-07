# syntax=docker/dockerfile:1.7
# docs/openapi.yaml is a copy of the repo-root openapi.yaml (scripts/sync_openapi.sh; a
# core-service test fails when they differ), because the build context is this folder.
FROM nginx:1.28-alpine
COPY nginx.conf /etc/nginx/nginx.conf
COPY docs /usr/share/nginx/html/docs
# Trusted proxy list, generated at container start; the empty default keeps `nginx -t` valid.
COPY --chmod=0755 entrypoint/40-trusted-proxies.sh /docker-entrypoint.d/40-trusted-proxies.sh
COPY trusted_proxies.conf /etc/nginx/trusted_proxies.conf
