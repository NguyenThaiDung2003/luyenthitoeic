import { lockedMessage, lockoutConfig, secondsLeft } from './login-lockout.js';

describe('lockoutConfig', () => {
  it('mặc định khóa 15 phút sau 5 lần sai trong 15 phút', () => {
    expect(lockoutConfig({})).toEqual({ maxFailures: 5, windowMinutes: 15, lockMinutes: 15 });
  });

  it('đọc giá trị từ biến môi trường', () => {
    expect(
      lockoutConfig({ LOGIN_MAX_FAILURES: '3', LOGIN_FAILURE_WINDOW_MINUTES: '10', LOGIN_LOCK_MINUTES: '30' }),
    ).toEqual({ maxFailures: 3, windowMinutes: 10, lockMinutes: 30 });
  });

  it('bỏ qua giá trị không phải số nguyên dương', () => {
    expect(
      lockoutConfig({ LOGIN_MAX_FAILURES: '0', LOGIN_FAILURE_WINDOW_MINUTES: 'abc', LOGIN_LOCK_MINUTES: '2.5' }),
    ).toEqual({ maxFailures: 5, windowMinutes: 15, lockMinutes: 15 });
  });
});

describe('secondsLeft và lockedMessage', () => {
  const now = new Date('2026-12-11T10:00:00Z');

  it('làm tròn lên số giây còn lại', () => {
    expect(secondsLeft(new Date('2026-12-11T10:00:00.200Z'), now)).toBe(1);
    expect(secondsLeft(new Date('2026-12-11T10:15:00Z'), now)).toBe(900);
  });

  it('không trả số âm khi khóa vừa hết', () => {
    expect(secondsLeft(new Date('2026-12-11T09:59:00Z'), now)).toBe(1);
  });

  it('báo số phút làm tròn lên', () => {
    expect(lockedMessage(900)).toBe('Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.');
    expect(lockedMessage(61)).toContain('sau 2 phút');
  });
});
