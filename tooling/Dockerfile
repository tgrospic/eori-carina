# Build context is the repository root.

# Packages, baked into the image; any user may write the cache inside.
FROM node:24-alpine AS deps
WORKDIR /app
COPY tooling/package.json tooling/package-lock.json ./
RUN npm ci && chmod -R a+rwX node_modules

# Type check, build and test.
FROM deps AS build
COPY tooling ./
COPY src src
RUN npm run ci

# Only the built site: docker build -f tooling/Dockerfile --target dist -o dist .
FROM scratch AS dist
COPY --from=build /app/dist /

# Production: static files in nginx.
FROM nginx:1-alpine
COPY --from=build /app/dist /usr/share/nginx/html
