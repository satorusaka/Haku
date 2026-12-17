FROM postgres:18.7-alpine3.24@sha256:ff64c9e3bdf8e2120107d3559de8db314e8305f7e38c5105903c6295876738ff

# Pin the patched Alpine BusyBox, OpenSSL, XML and Kerberos packages and use Alpine's native privilege helper.
# The package installation log records the build time, so leave it out of the image.
RUN apk add --no-cache 'busybox>=1.37.0-r32' 'busybox-binsh>=1.37.0-r32' 'ssl_client>=1.37.0-r32' \
      'libcrypto3>=3.5.10-r0' 'libssl3>=3.5.10-r0' 'libxml2>=2.13.9-r5' 'krb5-libs>=1.22.4-r0' su-exec=0.3-r0 \
    && grep -q 'exec gosu postgres' /usr/local/bin/docker-entrypoint.sh \
    && sed -i 's/exec gosu postgres/exec su-exec postgres/' /usr/local/bin/docker-entrypoint.sh \
    && rm -f /usr/local/bin/gosu /var/log/apk.log
