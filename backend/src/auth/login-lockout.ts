// Khóa tạm đăng nhập theo email khi sai nhiều lần; phần đọc ghi CSDL nằm ở AuthService

export interface LockoutConfig {
  // Số lần sai tối đa trong một cửa sổ trước khi bị khóa
  maxFailures: number;
  windowMinutes: number;
  lockMinutes: number;
}

const DEFAULTS: LockoutConfig = { maxFailures: 5, windowMinutes: 15, lockMinutes: 15 };

// Đọc số nguyên dương từ biến môi trường, giá trị sai thì dùng mặc định
function positiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function lockoutConfig(env: NodeJS.ProcessEnv = process.env): LockoutConfig {
  return {
    maxFailures: positiveInt(env.LOGIN_MAX_FAILURES, DEFAULTS.maxFailures),
    windowMinutes: positiveInt(env.LOGIN_FAILURE_WINDOW_MINUTES, DEFAULTS.windowMinutes),
    lockMinutes: positiveInt(env.LOGIN_LOCK_MINUTES, DEFAULTS.lockMinutes),
  };
}

// Số giây còn bị khóa, làm tròn lên để header Retry-After không báo sớm
export function secondsLeft(lockedUntil: Date, now: Date = new Date()) {
  return Math.max(1, Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000));
}

// Thông báo dùng chung cho mọi email, có thật hay không
export function lockedMessage(seconds: number) {
  const minutes = Math.ceil(seconds / 60);
  return `Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau ${minutes} phút.`;
}
