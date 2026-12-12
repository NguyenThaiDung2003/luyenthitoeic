import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import type { Server } from 'node:http';

// Giữ kết nối rảnh lâu hơn proxy phía trước (Next.js). Mặc định của Node là 5 giây: proxy có thể dùng lại
// đúng kết nối backend vừa đóng và nhận ECONNRESET, người dùng thấy lỗi 500 ngẫu nhiên (phát hiện khi đo tải P3.3)
export const KEEP_ALIVE_TIMEOUT_MS = 65_000;

// Dùng chung cho main.ts và test để test chạy đúng cấu hình thật
export function configureApp(app: NestExpressApplication) {
  app.setGlobalPrefix('api');
  // Số proxy đứng trước backend, cần đúng để giới hạn tốc độ theo IP thật của người dùng
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));
  app.use(helmet());
  app.enableCors({
    origin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:3002',
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  const server = app.getHttpServer() as Server;
  server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT_MS;
  // headersTimeout phải lớn hơn keepAliveTimeout, nếu không Node vẫn đóng kết nối sớm
  server.headersTimeout = KEEP_ALIVE_TIMEOUT_MS + 1_000;
}
