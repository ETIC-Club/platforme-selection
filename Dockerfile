# Production image: Express + Next.js custom server (server.ts) run with tsx.
FROM node:24-slim AS base
WORKDIR /app
# Prisma needs OpenSSL at runtime.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Inlined into the client bundle at build time, so it must be a build argument.
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID=""
ENV NEXT_PUBLIC_GOOGLE_CLIENT_ID=$NEXT_PUBLIC_GOOGLE_CLIENT_ID
# Importing the Prisma client requires a URL; no connection is opened during the build.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npx prisma generate \
  && DATABASE_URL="postgresql://build:build@localhost:5432/build" npm run build

FROM base AS runtime
ENV NODE_ENV=production HOSTNAME_BIND=0.0.0.0 PORT=3000
COPY --from=build /app /app
EXPOSE 3000
# Apply pending migrations, then start the server.
CMD ["sh", "-c", "npx prisma migrate deploy && npx tsx server.ts"]
