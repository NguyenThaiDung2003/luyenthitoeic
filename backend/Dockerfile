FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

FROM node:26-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
# postinstall chạy prisma generate, tạo lại src/generated cho seed và script nạp dữ liệu
RUN npm ci --omit=dev && chown -R node:node /app
COPY --from=build /app/dist ./dist
COPY scripts ./scripts
COPY prompts ./prompts
COPY src/questions/import-validator.ts src/questions/question-bank.ts ./src/questions/
COPY src/ai/explanation.schema.ts ./src/ai/
COPY src/attempts/scoring.ts ./src/attempts/
COPY src/perf/perf-data.ts ./src/perf/
USER node
EXPOSE 3001
# Image slim không có curl nên dùng fetch của Node. /api/health kiểm tra cả kết nối CSDL.
# start-period cho backend thời gian kết nối CSDL trước khi tính lần thử lỗi.
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3001/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/main.js"]
