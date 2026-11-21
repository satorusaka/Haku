FROM postgres:18.7-alpine3.24@sha256:ff64c9e3bdf8e2120107d3559de8db314e8305f7e38c5105903c6295876738ff

# Keep the upstream startup and storage layout. Use the patched Alpine XML library
# and replace the bundled Go privilege helper with Alpine's native helper.
# The package installation log records the build time, so leave it out of the image.
RUN apk add --no-cache libxml2=2.13.9-r3 su-exec=0.3-r0 \
    && grep -q 'exec gosu postgres' /usr/local/bin/docker-entrypoint.sh \
    && sed -i 's/exec gosu postgres/exec su-exec postgres/' /usr/local/bin/docker-entrypoint.sh \
    && rm -f /usr/local/bin/gosu /var/log/apk.log
