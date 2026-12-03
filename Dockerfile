FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && node scripts/package.mjs

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/release/modelscope-static/index.html /usr/share/nginx/html/index.html
COPY --from=build /app/release/modelscope-static/THIRD_PARTY_NOTICES.txt /usr/share/nginx/html/THIRD_PARTY_NOTICES.txt
EXPOSE 7860
CMD ["nginx", "-g", "daemon off;"]
