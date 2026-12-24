FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/app/data PORT=3000
RUN mkdir /app/data && chown node:node /app/data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY backend ./backend
COPY frontend ./frontend
USER node
EXPOSE 3000
CMD ["node","backend/server.js"]
