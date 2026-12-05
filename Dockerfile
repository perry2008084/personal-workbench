# Personal Workbench production image: build the SPA, serve it + the API
# from the zero-dependency Node backend (SQLite via node:sqlite).
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV PORT=8080
# SQLite database + JSON backups live here; mount a volume to persist them.
VOLUME /app/data
EXPOSE 8080
CMD ["node", "server/server.mjs"]
