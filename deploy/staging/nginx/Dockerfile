# Staging gateway layer on top of the unchanged project Nginx image.
ARG BASE_IMAGE
FROM ${BASE_IMAGE}
USER root
COPY deploy/staging/nginx/staging-server.conf /etc/nginx/conf.d/default.conf
# Derive staging routes from the project routes so they cannot drift:
#  - every nosniff header gets X-Robots-Tag noindex next to it (location-level add_header
#    cancels server-level ones, so it must be repeated);
#  - Basic protects every route, including /api/. The staging server config
#    forwards the admin JWT only after this gate, preserving common proxy headers.
RUN set -eu; f=/etc/nginx/afisha/routes.conf; \
    sed -i 's|^\( *\)add_header X-Content-Type-Options nosniff always;$|&\n\1proxy_hide_header X-Robots-Tag;\n\1add_header X-Robots-Tag "noindex, nofollow, noarchive" always;|' $f; \
    test "$(grep -c 'X-Robots-Tag' $f)" -ge 6; \
    echo '# staging: server-level Basic Auth gate in staging-server.conf' > /etc/nginx/afisha/admin-access.conf
USER nginx
