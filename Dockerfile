# syntax=docker/dockerfile:1

# --- Build stage ------------------------------------------------------------
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci || npm install
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# --- Runtime stage ----------------------------------------------------------
FROM node:20-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

# Install only production deps
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev || npm install --omit=dev

COPY --from=build /app/dist ./dist

# Data dir is mounted as a volume at runtime (see docker-compose.yml)
RUN mkdir -p /app/data
VOLUME ["/app/data"]

ENTRYPOINT ["node", "dist/index.js"]
CMD ["--help"]
