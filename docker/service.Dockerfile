# Image commune : le site ou un service, choisi par SERVICE (web, gateway, identite, patrimoine, budget, immobilier, conseil, assistant).
FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/web/package.json apps/web/
COPY packages/domain/package.json packages/domain/
COPY packages/service-kit/package.json packages/service-kit/
COPY services/gateway/package.json services/gateway/
COPY services/identite/package.json services/identite/
COPY services/patrimoine/package.json services/patrimoine/
COPY services/budget/package.json services/budget/
COPY services/immobilier/package.json services/immobilier/
COPY services/conseil/package.json services/conseil/
COPY services/assistant/package.json services/assistant/
RUN npm ci
COPY . .
ARG SERVICE
ARG CF_GATEWAY_URL=http://gateway:4000
ENV SERVICE=${SERVICE} CF_HOST=0.0.0.0 CF_DATA_DIR=/data
RUN if [ "$SERVICE" = "web" ]; then CF_GATEWAY_URL=${CF_GATEWAY_URL} npm run build -w @cf/web; fi
CMD npm run start -w @cf/${SERVICE}
