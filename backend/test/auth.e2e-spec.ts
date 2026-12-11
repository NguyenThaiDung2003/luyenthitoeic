import { JwtService } from '@nestjs/jwt';
import { Role } from '../src/generated/prisma/client.js';
import { createTestApp, createUser, PASSWORD, resetDatabase, TestContext } from './helpers.js';

describe('Xác thực và phân quyền (e2e)', () => {
  let context: TestContext;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
  });

  afterAll(async () => {
    await context.app.close();
  });

  const register = (body: object) => context.http().post('/api/auth/register').send(body);

  describe('đăng ký', () => {
    const valid = { email: 'HV@Example.com', password: 'mat-khau-dai', fullName: 'Học viên' };

    it('tạo học viên, băm mật khẩu và đặt cookie HttpOnly', async () => {
      const response = await register(valid).expect(201);

      expect(response.body.user).toMatchObject({ email: 'hv@example.com', role: 'STUDENT' });
      expect(response.body.user).not.toHaveProperty('passwordHash');
      expect(response.body).not.toHaveProperty('token');
      expect(response.headers['set-cookie'][0]).toMatch(/access_token=.*HttpOnly.*SameSite=Lax/);

      const stored = await context.prisma.user.findUniqueOrThrow({
        where: { email: 'hv@example.com' },
      });
      expect(stored.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    });

    it('từ chối tự cấp vai trò giáo viên', async () => {
      await register({ ...valid, role: 'TEACHER' }).expect(400);
      expect(await context.prisma.user.count()).toBe(0);
    });

    it('từ chối email trùng', async () => {
      await register(valid).expect(201);
      await register({ ...valid, email: 'hv@example.com' }).expect(409);
    });

    it('từ chối mật khẩu quá ngắn', async () => {
      await register({ ...valid, password: 'ngan' }).expect(400);
    });
  });

  describe('đăng nhập', () => {
    it('sai mật khẩu và email không tồn tại trả cùng thông báo', async () => {
      const user = await createUser(context);

      const wrongPassword = await context
        .http()
        .post('/api/auth/login')
        .send({ email: user.email, password: 'mat-khau-sai' })
        .expect(401);
      const unknownEmail = await context
        .http()
        .post('/api/auth/login')
        .send({ email: 'khong-co@example.com', password: PASSWORD })
        .expect(401);

      expect(wrongPassword.body.message).toBe(unknownEmail.body.message);
      expect(wrongPassword.headers['set-cookie']).toBeUndefined();
    });

    it('cookie đăng nhập truy cập được /auth/me', async () => {
      const user = await createUser(context);
      const response = await context
        .http()
        .get('/api/auth/me')
        .set('Cookie', user.cookie)
        .expect(200);
      expect(response.body.user).toMatchObject({ id: user.id, role: 'STUDENT' });
    });

    it('đăng xuất xóa cookie', async () => {
      const user = await createUser(context);
      const response = await context
        .http()
        .post('/api/auth/logout')
        .set('Cookie', user.cookie)
        .expect(204);
      expect(response.headers['set-cookie'][0]).toMatch(/access_token=;/);
    });
  });

  describe('token', () => {
    it('chưa đăng nhập bị chặn', async () => {
      await context.http().get('/api/auth/me').expect(401);
    });

    it('token hết hạn bị chặn', async () => {
      const user = await createUser(context);
      const expired = await context.app
        .get(JwtService)
        .signAsync({ sub: user.id, role: user.role }, { expiresIn: -10 });

      await context
        .http()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${expired}`)
        .expect(401);
    });

    it('token ký bằng khóa khác bị chặn', async () => {
      const user = await createUser(context);
      const forged = await new JwtService({ secret: 'khoa-gia-mao' }).signAsync({
        sub: user.id,
        role: Role.TEACHER,
      });

      await context.http().get('/api/auth/me').set('Authorization', `Bearer ${forged}`).expect(401);
    });

    it('token không ký (alg none) bị chặn', async () => {
      const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
      const token = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ sub: 'x', role: 'TEACHER' })}.`;

      await context.http().get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
    });
  });

  describe('phân quyền', () => {
    it('học viên không dùng được endpoint giáo viên', async () => {
      const student = await createUser(context);
      await context
        .http()
        .post('/api/topics')
        .set('Cookie', student.cookie)
        .send({ name: 'Chủ đề mới' })
        .expect(403);
    });

    it('giáo viên dùng được endpoint giáo viên', async () => {
      const teacher = await createUser(context, Role.TEACHER);
      await context
        .http()
        .post('/api/topics')
        .set('Cookie', teacher.cookie)
        .send({ name: 'Chủ đề mới' })
        .expect(201);
    });
  });

  it('giới hạn theo email kể cả khi mỗi lần đến từ một IP khác', async () => {
    const limited = process.env.AUTH_RATE_LIMIT;
    process.env.AUTH_RATE_LIMIT = '3';
    const fresh = await createTestApp();
    try {
      const attempt = (email: string, ip: string) =>
        fresh
          .http()
          .post('/api/auth/login')
          .set('X-Forwarded-For', ip)
          .send({ email, password: PASSWORD });

      for (let i = 1; i <= 3; i += 1) await attempt('nan-nhan@example.com', `203.0.113.${i}`).expect(401);
      await attempt('NAN-NHAN@example.com', '203.0.113.4').expect(429);
      // Tài khoản khác không bị ảnh hưởng
      await attempt('nguoi-khac@example.com', '203.0.113.5').expect(401);
    } finally {
      process.env.AUTH_RATE_LIMIT = limited;
      await fresh.app.close();
    }
  });

  it('khóa đăng nhập tạm thời sau quá nhiều lần thử', async () => {
    const limited = process.env.AUTH_RATE_LIMIT;
    process.env.AUTH_RATE_LIMIT = '3';
    const fresh = await createTestApp();
    try {
      const attempt = () =>
        fresh
          .http()
          .post('/api/auth/login')
          .send({ email: 'khong-co@example.com', password: PASSWORD });

      for (let i = 0; i < 3; i += 1) await attempt().expect(401);
      await attempt().expect(429);
    } finally {
      process.env.AUTH_RATE_LIMIT = limited;
      await fresh.app.close();
    }
  });

  describe('khóa tạm theo tài khoản khi đăng nhập sai nhiều lần', () => {
    const login = (email: string, password: string) =>
      context.http().post('/api/auth/login').send({ email, password });

    // Lần sai thứ 1 đến 5 trả 401, lần thứ 6 bị khóa
    async function failTimes(email: string, times: number) {
      for (let i = 0; i < times; i += 1) await login(email, 'mat-khau-sai').expect(401);
    }

    it('khóa sau 5 lần sai, kể cả khi lần sau nhập đúng mật khẩu', async () => {
      const user = await createUser(context);
      await failTimes(user.email, 5);

      const locked = await login(user.email, PASSWORD).expect(429);
      expect(locked.body.message).toBe('Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.');
      expect(Number(locked.headers['retry-after'])).toBeGreaterThan(14 * 60);
      expect(Number(locked.headers['retry-after'])).toBeLessThanOrEqual(15 * 60);
      expect(locked.headers['set-cookie']).toBeUndefined();
    });

    it('email không tồn tại cho cùng chuỗi phản hồi, không lộ email nào đã đăng ký', async () => {
      const user = await createUser(context);
      const unknown = 'chua-dang-ky@example.com';
      const statuses = async (email: string) => {
        const result: number[] = [];
        for (let i = 0; i < 6; i += 1) result.push((await login(email, 'mat-khau-sai')).status);
        return result;
      };

      expect(await statuses(user.email)).toEqual([401, 401, 401, 401, 401, 429]);
      expect(await statuses(unknown)).toEqual([401, 401, 401, 401, 401, 429]);
      const [existing, missing] = await Promise.all([login(user.email, PASSWORD), login(unknown, PASSWORD)]);
      expect(existing.status).toBe(429);
      expect(missing.body.message).toBe(existing.body.message);
    });

    it('đăng nhập đúng trước khi bị khóa thì đếm lại từ đầu', async () => {
      const user = await createUser(context);
      await failTimes(user.email, 4);
      await login(user.email, PASSWORD).expect(200);

      await failTimes(user.email, 4);
      await login(user.email, PASSWORD).expect(200);
    });

    it('lần sai đã quá 15 phút không còn được tính', async () => {
      const user = await createUser(context);
      await failTimes(user.email, 4);
      await context.prisma.loginFailure.update({
        where: { email: user.email },
        data: { windowStart: new Date(Date.now() - 16 * 60_000) },
      });

      await failTimes(user.email, 1);
      const record = await context.prisma.loginFailure.findUniqueOrThrow({ where: { email: user.email } });
      expect(record.failCount).toBe(1);
      expect(record.lockedUntil).toBeNull();
      await login(user.email, PASSWORD).expect(200);
    });

    it('hết thời gian khóa thì đăng nhập lại được', async () => {
      const user = await createUser(context);
      await failTimes(user.email, 5);
      await login(user.email, PASSWORD).expect(429);

      await context.prisma.loginFailure.update({
        where: { email: user.email },
        data: { lockedUntil: new Date(Date.now() - 1000) },
      });
      await login(user.email, PASSWORD).expect(200);
      expect(await context.prisma.loginFailure.findUnique({ where: { email: user.email } })).toBeNull();
    });

    it('email viết hoa hoặc có khoảng trắng dùng chung bộ đếm', async () => {
      const user = await createUser(context);
      await failTimes(user.email.toUpperCase(), 3);
      await failTimes(`  ${user.email}  `, 2);

      await login(user.email, PASSWORD).expect(429);
    });

    it('nhiều lần sai gửi song song vẫn được đếm đủ', async () => {
      const user = await createUser(context);
      const responses = await Promise.all(
        Array.from({ length: 8 }, () => login(user.email, 'mat-khau-sai')),
      );
      // Tùy thứ tự xử lý, yêu cầu đến sau khi khóa đã ghi sẽ nhận 429 thay vì 401
      expect(responses.every((response) => [401, 429].includes(response.status))).toBe(true);

      await login(user.email, PASSWORD).expect(429);
    });

    it('không ảnh hưởng tới tài khoản khác', async () => {
      const victim = await createUser(context);
      const other = await createUser(context);
      await failTimes(victim.email, 5);

      await login(other.email, PASSWORD).expect(200);
    });
  });
});
