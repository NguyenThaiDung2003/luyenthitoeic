import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    // Các file e2e dùng chung một CSDL test nên phải chạy tuần tự
    fileParallelism: false,
    // Lần đầu nạp app và kết nối CSDL có thể vượt mức mặc định 10 giây
    hookTimeout: 60_000,
    testTimeout: 30_000,
    // Độ phủ chỉ tính mã ứng dụng: bỏ mã Prisma sinh tự động, file test và điểm khởi động
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/generated/**', 'src/**/*.spec.ts', 'src/main.ts'],
      reporter: ['text-summary', 'json-summary'],
    },
  },
});
