FROM node:24-alpine
ENV NODE_ENV=production PORT=4444 CONTACT_DB=/app/data/contact.db
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server.js ./
COPY lib ./lib
COPY public ./public
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 4444
HEALTHCHECK --interval=60s --timeout=3s CMD wget -qO- http://127.0.0.1:4444/privacy.html >/dev/null || exit 1
CMD ["node", "server.js"]
