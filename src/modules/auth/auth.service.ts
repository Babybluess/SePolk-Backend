import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';

// In production, store admin credentials in DB with proper hashing
// This is a minimal implementation for demo purposes
const ADMIN_USERS = [
  {
    id: '1',
    username: 'admin',
    // bcrypt hash of 'guardian-admin-2024'
    passwordHash: '$2a$10$somehashedpassword',
    role: 'admin',
  },
];

export interface TokenPayload {
  sub: string;
  username: string;
  role: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  async login(username: string, password: string): Promise<{ accessToken: string; expiresIn: string }> {
    const user = ADMIN_USERS.find((u) => u.username === username);

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // In production: use bcrypt.compare against DB-stored hash
    // const valid = await bcrypt.compare(password, user.passwordHash);
    const valid = password === 'guardian-admin-2024'; // Demo only

    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const payload: TokenPayload = {
      sub: user.id,
      username: user.username,
      role: user.role,
    };

    const expiresIn = this.config.get<string>('JWT_EXPIRATION', '24h');

    return {
      accessToken: this.jwtService.sign(payload),
      expiresIn,
    };
  }

  async validateToken(payload: TokenPayload) {
    return payload;
  }
}
