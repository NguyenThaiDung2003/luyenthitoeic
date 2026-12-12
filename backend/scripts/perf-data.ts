// Tạo hoặc dọn dữ liệu đo hiệu năng:
//   npm run perf:setup > perf-data.json   (in JSON chứa token ra stdout, thông báo ra stderr)
//   npm run perf:cleanup
// Chạy trên máy chủ trong container backend để JWT_SECRET không rời máy chủ, xem docs/DEPLOYMENT.md
import { PrismaPg } from '@prisma/adapter-pg';
import { existsSync } from 'node:fs';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { cleanupPerfData, DEFAULT_PERF_OPTIONS, setupPerfData } from '../src/perf/perf-data.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const command = process.argv[2];
if (command !== 'setup' && command !== 'cleanup') {
  console.error('Cách dùng: tsx scripts/perf-data.ts setup|cleanup');
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

try {
  if (command === 'setup') {
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error('Thiếu JWT_SECRET');
    const data = await setupPerfData(prisma, secret, DEFAULT_PERF_OPTIONS);
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    console.error(
      `Đã tạo ${data.students.length} học viên @perf.test, 2 đề [PERF] ${data.questionCount} câu, ` +
        `${DEFAULT_PERF_OPTIONS.historyPerStudent} lượt lịch sử mỗi học viên. Token hết hạn sau 2 giờ.`,
    );
  } else {
    const result = await cleanupPerfData(prisma);
    console.error(`Đã xóa ${result.attempts} lượt làm bài, ${result.exams} đề, ${result.users} tài khoản test.`);
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
