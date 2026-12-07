FROM node:22-alpine

WORKDIR /app

# Git is required for repository cloning and branch/diff operations
RUN apk add --no-cache git

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

RUN mkdir -p /app/repositories

ENV NODE_ENV=production
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://localhost:5000/health || exit 1

CMD ["node", "server.js"]
