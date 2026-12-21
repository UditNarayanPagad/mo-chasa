FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=npm_ca \
    if [ -s /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi && \
    npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --offline --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=5173 DATA_DIR=/var/lib/mo-chasa
WORKDIR /app
RUN mkdir -p /var/lib/mo-chasa && chown node:node /var/lib/mo-chasa && chmod 700 /var/lib/mo-chasa
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json mobile.mjs schemas.mjs supplies.mjs server.mjs accounts.mjs commerce.mjs ledger.mjs transfer.mjs forecast.mjs weather-api.mjs ./
RUN chmod -R a+rX /app
USER node
EXPOSE 5173
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
