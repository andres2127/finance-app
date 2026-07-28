import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { UsersModule } from 'src/users/users.module';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  imports: [
    UsersModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (ConfigService: ConfigService) => {
        const expiresIn = Number(
          ConfigService.getOrThrow<string>('JWT_ACCESS_EXPIRES_IN'),
        );

        return {
          secret: ConfigService.getOrThrow<string>('JWT_SECRET'),
          signOptions: {
            expiresIn: expiresIn,
          },
        };
      },
    }),
  ],
})
export class AuthModule {}
