# syntax=docker/dockerfile:1

# ---- Build stage: produce the static bundle (architecture independent) ----
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html compare.html charts.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

# ---- Runtime stage: tiny unprivileged nginx (multi-arch, runs on arm64 / Pi 5) ----
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1
