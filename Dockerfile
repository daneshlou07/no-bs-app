FROM mcr.microsoft.com/playwright:v1.65.1-noble

WORKDIR /app

COPY package.json ./
COPY client/package.json client/package-lock.json ./client/
COPY server/package.json server/package-lock.json ./server/

RUN npm ci --prefix client && npm ci --prefix server

COPY client ./client
COPY server ./server

RUN npm run build --prefix client

ENV PORT=8080
ENV NODE_ENV=production

CMD ["node", "server/index.js"]
