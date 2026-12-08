# Cairnhold Console: a small container serving the static files with nginx (non-root, port 8080).
# Build from the repository root:
#   docker build -f deploy/container/Dockerfile -t cairnhold-console .
# Run:
#   docker run --rm -p 127.0.0.1:8080:8080 --read-only --tmpfs /tmp cairnhold-console
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY deploy/nginx/console.conf /etc/nginx/conf.d/default.conf
# Only the page's own files; nothing else from the repository goes into the image.
COPY index.html app.js logic.js data.js style.css /usr/share/nginx/html/
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
