import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import { Prisma, Role, type User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LoginDto, RegisterDto } from './auth.dto.js';
import { lockedMessage, lockoutConfig, secondsLeft } from './login-lockout.js';

const BCRYPT_ROUNDS = 12;
// Hash giả để email không tồn tại vẫn tốn thời gian như email có thật
const DUMMY_HASH = bcrypt.hashSync('khong-phai-mat-khau-that', BCRYPT_ROUNDS);

// Lỗi 429 khi email đang bị khóa; controller đọc retryAfterSeconds để đặt header Retry-After
export class LoginLockedException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(lockedMessage(retryAfterSeconds), HttpStatus.TOO_MANY_REQUESTS);
  }
}

function toPublicUser(user: User) {
  return { id: user.id, email: user.email, fullName: user.fullName, role: user.role };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    try {
      // Vai trò cố định là học viên, không nhận từ yêu cầu
      const user = await this.prisma.user.create({
        data: {
          email: dto.email,
          passwordHash,
          fullName: dto.fullName,
          role: Role.STUDENT,
        },
      });
      return this.issueSession(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Email đã được sử dụng');
      }
      throw error;
    }
  }

  async login(dto: LoginDto) {
    // Kiểm tra khóa trước khi tìm người dùng, nên email có thật hay không đều đi cùng một đường
    await this.ensureNotLocked(dto.email);
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    const passwordMatches = await bcrypt.compare(dto.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !passwordMatches) {
      await this.recordFailure(dto.email);
      // Cùng một thông báo để không lộ email nào đã đăng ký
      throw new UnauthorizedException('Email hoặc mật khẩu không đúng');
    }
    await this.prisma.loginFailure.deleteMany({ where: { email: dto.email } });
    return this.issueSession(user);
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Không tìm thấy người dùng');
    return toPublicUser(user);
  }

  // Cấp lại token theo dữ liệu hiện tại trong CSDL, phòng thi gọi định kỳ để phiên không hết hạn giữa bài
  async refresh(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('Phiên đăng nhập không hợp lệ');
    return this.issueSession(user);
  }

  private async ensureNotLocked(email: string) {
    const record = await this.prisma.loginFailure.findUnique({ where: { email } });
    const now = new Date();
    if (record?.lockedUntil && record.lockedUntil > now) {
      throw new LoginLockedException(secondsLeft(record.lockedUntil, now));
    }
  }

  // Ghi một lần sai bằng một câu lệnh nguyên tử, nhiều yêu cầu sai cùng lúc không bị đếm hụt
  private async recordFailure(email: string) {
    const { maxFailures, windowMinutes, lockMinutes } = lockoutConfig();
    const [row] = await this.prisma.$queryRaw<{ fail_count: number }[]>`
      INSERT INTO login_failures (email, fail_count, window_start)
      VALUES (${email}, 1, now())
      ON CONFLICT (email) DO UPDATE SET
        fail_count = CASE
          WHEN login_failures.window_start <= now() - make_interval(mins => ${windowMinutes}::int) THEN 1
          ELSE login_failures.fail_count + 1
        END,
        window_start = CASE
          WHEN login_failures.window_start <= now() - make_interval(mins => ${windowMinutes}::int) THEN now()
          ELSE login_failures.window_start
        END
      RETURNING fail_count
    `;
    if (row.fail_count >= maxFailures) {
      // Đủ số lần sai: khóa và đếm lại từ đầu để sau khi mở khóa có đủ số lần thử mới
      await this.prisma.$executeRaw`
        UPDATE login_failures
        SET locked_until = now() + make_interval(mins => ${lockMinutes}::int), fail_count = 0, window_start = now()
        WHERE email = ${email}
      `;
    }
    // Dọn các dòng cũ để bảng không phình khi bị thử bằng email ngẫu nhiên
    await this.prisma.$executeRaw`
      DELETE FROM login_failures
      WHERE window_start < now() - interval '1 day' AND (locked_until IS NULL OR locked_until < now())
    `;
  }

  private async issueSession(user: User) {
    const token = await this.jwt.signAsync({ sub: user.id, role: user.role });
    return { token, user: toPublicUser(user) };
  }
}
