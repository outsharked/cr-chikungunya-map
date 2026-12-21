FROM ubuntu:24.04 AS web

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates python3 poppler-utils nginx gettext-base \
    && rm -rf /var/lib/apt/lists/* \
    && rm -f /etc/nginx/sites-enabled/default \
    && ln -sf /dev/stdout /var/log/nginx/access.log \
    && ln -sf /dev/stderr /var/log/nginx/error.log

COPY nginx/nginx.conf.template /etc/nginx/nginx.conf.template
COPY geo/cantons.json /app/geo/cantons.json
COPY scripts/update.py scripts/fetch.py scripts/profiles.py /app/scripts/
COPY bulletins/ /app/bulletins/
COPY site/ /app/site/
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENV PYTHONUNBUFFERED=1
EXPOSE 8080
VOLUME ["/data"]

LABEL org.opencontainers.image.source="https://github.com/outsharked/cr-chikungunya-map"

ENTRYPOINT ["/entrypoint.sh"]

# Fetches bulletins and publishes them to a git branch, for web hosts the Ministry's site refuses
FROM web AS publisher
RUN apt-get update && apt-get install -y --no-install-recommends git openssh-client && rm -rf /var/lib/apt/lists/*
COPY scripts/publish.sh scripts/github_known_hosts /app/
ENTRYPOINT ["/app/publish.sh"]
