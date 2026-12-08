import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SharedModule } from '../../shared/shared.module';
import { AdminAudit } from '../admin/entities/admin-audit.entity';
import { User } from '../users/entities/user.entity';
import { UsersModule } from '../users/users.module';
import { VenuesModule } from '../venues/venues.module';
import { AuthController } from './controllers/auth.controller';
import { EmailVerification } from './entities/email-verification.entity';
import { PasswordResetCode } from './entities/password-reset-code.entity';
import { AuthService } from './services/auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    UsersModule,
    VenuesModule,
    PassportModule,
    SharedModule,
    TypeOrmModule.forFeature([EmailVerification, PasswordResetCode, User, AdminAudit]),
    JwtModule.registerAsync({
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: configService.get<string>('JWT_ACCESS_EXPIRES_IN', '15m') as any },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  exports: [AuthService],
})
export class AuthModule {}
