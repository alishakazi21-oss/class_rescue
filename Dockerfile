# Multi-stage production Dockerfile for ClassRescue (React/Vite + Node/Express)
FROM node:22-alpine AS client-builder
WORKDIR /app/client
COPY client/package*.json ./
RUN npm config set fetch-retries 5 && npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build

FROM node:22-alpine AS production
WORKDIR /app
ENV NODE_ENV=production

COPY server/package*.json ./server/
RUN npm config set fetch-retries 5 && npm --prefix server ci --omit=dev --no-audit --no-fund

COPY server/ ./server/
COPY --from=client-builder /app/client/dist ./client/dist

EXPOSE 3001
CMD ["node", "server/src/index.js"]
