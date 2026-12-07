FROM debian:bookworm-slim

RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y squid ca-certificates && \
    rm -rf /var/lib/apt/lists /var/cache/apt/archives

COPY docker/egress-proxy/squid.conf /etc/squid/squid.conf

EXPOSE 3128

CMD ["squid", "-N", "-f", "/etc/squid/squid.conf"]
