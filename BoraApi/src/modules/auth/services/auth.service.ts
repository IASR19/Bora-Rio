import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { OAuth2Client } from 'google-auth-library';
import { DataSource, Repository } from 'typeorm';

import { BusinessException } from '../../../common/exceptions/business.exception';
import { isUniqueViolation } from '../../../common/utils/database.utils';
import { MailService } from '../../../shared/services/mail.service';
import { AdminAudit } from '../../admin/entities/admin-audit.entity';
import {
  BUSINESS_PENDING_NOTE,
  BusinessVerificationService,
  cnpjTakenException,
} from '../../users/business-verification.service';
import { BusinessVerificationStatus, User } from '../../users/entities/user.entity';
import { cpfTakenException, UsersService } from '../../users/users.service';
import { VenuesService } from '../../venues/venues.service';
import {
  EMAIL_CODE_COOLDOWN_SECONDS,
  EMAIL_CODE_MAX_ATTEMPTS,
  IMPERSONATION_TTL_SECONDS,
  VERIFICATION_CODE_TTL_MINUTES,
} from '../auth.constants';
import {
  EmailAlreadyRegisteredException,
  GoogleAccountNotFoundException,
  GoogleLoginNotConfiguredException,
  InvalidCredentialsException,
  InvalidGoogleTokenException,
  InvalidVerificationCodeException,
  NoPasswordSetException,
} from '../auth-errors';
import { LoginDto, RegisterBusinessDto, RegisterDto } from '../dto/auth.dto';
import { EmailVerification } from '../entities/email-verification.entity';
import { PasswordResetCode } from '../entities/password-reset-code.entity';
import { JwtPayload } from '../types/jwt-payload.type';
import { buildPasswordResetEmail, buildVerificationEmail } from '../verification-email';

interface GoogleIdentity {
  email: string;
  googleId: string;
  name?: string;
  picture?: string;
}

export interface EmailVerificationRequest {
  sent: boolean;
  /** Segundos até poder pedir outro código (0 quando a conta já está verificada). */
  retryInSeconds: number;
  /** Só para o controller devolver fora de produção. */
  code?: string;
}

/** Resposta do "Esqueci minha senha": a mesma exista ou não a conta (ninguém descobre e-mails
 * cadastrados por ela). `code` só serve para o controller devolver fora de produção. */
export interface PasswordResetRequest {
  retryInSeconds: number;
  code?: string;
}

/** Impressão do código guardada no banco; o `userId` entra pra o mesmo código não dar o mesmo hash em contas diferentes. */
function hashResetCode(userId: string, code: string): string {
  return createHash('sha256').update(`${userId}:${code}`).digest('hex');
}

function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  private readonly googleClient = new OAuth2Client();

  constructor(
    private readonly usersService: UsersService,
    private readonly businessVerificationService: BusinessVerificationService,
    private readonly venuesService: VenuesService,
    private readonly dataSource: DataSource,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly mailService: MailService,
    @InjectRepository(EmailVerification)
    private readonly verificationRepository: Repository<EmailVerification>,
    @InjectRepository(PasswordResetCode)
    private readonly passwordResetRepository: Repository<PasswordResetCode>,
  ) {}

  /** Cadastro de conta `user`. CPF obrigatório, válido e único (uma conta por pessoa). */
  async register(dto: RegisterDto): Promise<User> {
    if (await this.usersService.isEmailTaken(dto.email)) throw new EmailAlreadyRegisteredException();

    const cpf = this.usersService.normalizeCpf(dto.cpf);
    await this.usersService.assertCpfAvailable(cpf);

    const passwordHash = await bcrypt.hash(dto.password, 10);
    try {
      return await this.usersService.create({ ...dto, cpf, passwordHash });
    } catch (err) {
      // Corrida entre dois cadastros: o índice único pega o que as checagens acima não pegaram.
      if (isUniqueViolation(err)) throw await this.duplicatedAccountException(dto.email, cpfTakenException());
      throw err;
    }
  }

  /**
   * Cadastro de conta de comércio. Primeiro as checagens baratas (e-mail livre, CNPJ válido e
   * livre, arquivo do contrato), só depois a consulta à Receita e o parecer pago da IA; então cria,
   * numa transação só, a conta (`business`, em análise) e o local dela (não verificado, invisível
   * até o admin aprovar). A IA só deixa nota pro admin: quem aprova é sempre ele. Consulta à
   * Receita fora do ar não bloqueia (vai com nota pra revisão manual); CNPJ inexistente bloqueia.
   */
  async registerBusiness(dto: RegisterBusinessDto): Promise<User> {
    // Pelo Google, o e-mail vem do token verificado (nunca do corpo) e a conta fica sem senha.
    const google = dto.googleIdToken ? await this.verifyGoogleToken(dto.googleIdToken) : null;
    const email = google?.email ?? dto.email!;
    if (await this.usersService.isEmailTaken(email)) throw new EmailAlreadyRegisteredException();
    if (google && (await this.usersService.findByGoogleId(google.googleId))) throw new EmailAlreadyRegisteredException();

    const cnpj = this.businessVerificationService.normalizeCnpj(dto.cnpj);
    await this.businessVerificationService.assertCnpjAvailable(cnpj);
    // `review` confere o arquivo antes de qualquer consulta externa.
    const { company, decision } = await this.businessVerificationService.review(cnpj, dto.contractFile);

    const passwordHash = google ? null : await bcrypt.hash(dto.password!, 10);
    let userId: string;
    try {
      userId = await this.dataSource.transaction(async (manager) => {
        const user = await manager.save(
          manager.create(User, {
            accountType: 'business',
            name: dto.name,
            email,
            googleId: google?.googleId ?? null,
            avatarUrl: google?.picture ?? null,
            emailVerified: Boolean(google),
            phone: dto.phone,
            language: dto.language ?? 'pt',
            passwordHash,
            city: dto.venue.city ?? null,
            businessCnpj: cnpj,
            businessName: company?.legalName || dto.venue.name,
            businessVerificationStatus: BusinessVerificationStatus.PENDING,
            businessVerificationNote: BUSINESS_PENDING_NOTE,
            businessAiNote: decision.note,
            businessContractFile: dto.contractFile,
            businessVerifiedAt: null,
          }),
        );
        await this.venuesService.createForBusiness(dto.venue, { ownerUserId: user.id, cnpj }, manager);
        return user.id;
      });
    } catch (err) {
      if (isUniqueViolation(err))
        throw await this.duplicatedAccountException(email, cnpjTakenException());
      throw err;
    }
    // Recarrega sem passwordHash, contrato social nem parecer da IA (colunas `select: false`).
    return this.usersService.findById(userId);
  }

  /** Violação de índice único no cadastro: e-mail (se já existe, inclusive em conta excluída)
   * ou o documento (CPF/CNPJ). */
  private async duplicatedAccountException(
    email: string,
    documentTaken: BusinessException,
  ): Promise<BusinessException> {
    return (await this.usersService.isEmailTaken(email))
      ? new EmailAlreadyRegisteredException()
      : documentTaken;
  }

  async validateCredentials(dto: LoginDto): Promise<User> {
    const user = await this.usersService.findByEmailWithPassword(dto.email);
    if (!user?.passwordHash) throw new InvalidCredentialsException();

    const isValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isValid) throw new InvalidCredentialsException();

    // Devolve o usuário sem o passwordHash (vai na resposta do login).
    return this.usersService.findById(user.id);
  }

  issueTokens(user: User): TokenPair {
    if (!user.isActive) throw new UnauthorizedException('Conta suspensa.');
    const payload = { sub: user.id, email: user.email };
    const accessToken = this.jwtService.sign(payload, {
      secret: this.configService.get<string>('JWT_SECRET'),
      expiresIn: this.configService.get<string>('JWT_ACCESS_EXPIRES_IN', '15m') as any,
    });
    const refreshToken = this.jwtService.sign(payload, {
      secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
      expiresIn: this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '10d') as any,
    });
    return { accessToken, refreshToken };
  }

  /**
   * Tokens do acesso de suporte: valem para a conta `target`, mas carregam o id do admin real
   * (`impersonatorId`). O refresh nasce com prazo curto e `refreshTokens` não o estende.
   */
  issueImpersonationTokens(target: User, impersonatorId: string): TokenPair {
    if (!target.isActive) throw new UnauthorizedException('Conta suspensa.');
    const payload: JwtPayload = { sub: target.id, email: target.email, impersonatorId };
    return {
      accessToken: this.signAccessToken(payload),
      refreshToken: this.jwtService.sign(payload, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
        expiresIn: IMPERSONATION_TTL_SECONDS,
      }),
    };
  }

  private signAccessToken(payload: JwtPayload): string {
    return this.jwtService.sign(payload, {
      secret: this.configService.get<string>('JWT_SECRET'),
      expiresIn: this.configService.get<string>('JWT_ACCESS_EXPIRES_IN', '15m') as any,
    });
  }

  /** Lê um refresh token sem renovar nada (ex.: saber de qual conta o admin está saindo). */
  readRefreshToken(refreshToken: string): JwtPayload | null {
    try {
      return this.jwtService.verify<JwtPayload>(refreshToken, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      return null;
    }
  }

  /** O acesso de suporte só vale enquanto quem o abriu continua sendo admin ativo. */
  private async assertImpersonatorStillAdmin(impersonatorId: string): Promise<void> {
    const admin = await this.usersService.findById(impersonatorId).catch(() => null);
    if (!admin?.isActive || admin.role !== 'admin') throw new UnauthorizedException();
  }

  async refreshTokens(refreshToken: string): Promise<TokenPair> {
    const payload = this.jwtService.verify<JwtPayload & { exp: number }>(refreshToken, {
      secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
    });
    const user = await this.usersService.findById(payload.sub).catch(() => null);
    if (!user?.isActive) throw new UnauthorizedException('Conta suspensa.');

    if (payload.impersonatorId) {
      await this.assertImpersonatorStillAdmin(payload.impersonatorId);
      // Mantém o vencimento original: renovar não prolonga o acesso de suporte.
      const remainingSeconds = payload.exp - Math.floor(Date.now() / 1000);
      if (remainingSeconds <= 0) throw new UnauthorizedException();
      const claims: JwtPayload = { sub: payload.sub, email: payload.email, impersonatorId: payload.impersonatorId };
      return {
        accessToken: this.signAccessToken(claims),
        refreshToken: this.jwtService.sign(claims, {
          secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
          expiresIn: remainingSeconds,
        }),
      };
    }

    const claims: JwtPayload = { sub: payload.sub, email: payload.email };
    const newRefreshToken = this.jwtService.sign(claims, {
      secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
      expiresIn: this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '10d') as any,
    });
    return { accessToken: this.signAccessToken(claims), refreshToken: newRefreshToken };
  }

  /**
   * Fim do acesso de suporte: troca a sessão guardada do admin por tokens novos dele.
   * `currentRefreshToken` (o da conta acessada) só serve para registrar de qual conta ele saiu.
   */
  async stopImpersonation(adminRefreshToken: string, currentRefreshToken?: string): Promise<TokenPair & { user: User }> {
    const tokens = await this.refreshTokens(adminRefreshToken);
    const admin = this.readRefreshToken(tokens.refreshToken)!;
    const current = currentRefreshToken ? this.readRefreshToken(currentRefreshToken) : null;
    if (current?.impersonatorId === admin.sub) {
      await this.dataSource
        .getRepository(AdminAudit)
        .save({ actorId: admin.sub, targetId: current.sub, action: 'user.impersonate.stop', changes: {} });
    }
    return { ...tokens, user: await this.usersService.findById(admin.sub) };
  }

  /**
   * Entra com Google. Conta já existente (pelo Google ou pelo mesmo e-mail) sempre entra.
   * Sem conta: com `createAccount=false` responde GOOGLE_ACCOUNT_NOT_FOUND, para o app perguntar
   * se a pessoa quer conta de usuário ou de comércio; senão cria conta de usuário.
   */
  async loginWithGoogle(
    idToken: string,
    language: 'pt' | 'es' | 'en' = 'pt',
    createAccount = true,
  ): Promise<User> {
    const google = await this.verifyGoogleToken(idToken);

    // O Google só entrega e-mail confirmado (`verifyGoogleToken`), então a conta fica com o e-mail verificado.
    const existingByGoogleId = await this.usersService.findByGoogleId(google.googleId);
    if (existingByGoogleId) {
      if (existingByGoogleId.emailVerified) return existingByGoogleId;
      await this.usersService.markEmailVerified(existingByGoogleId.id);
      return this.usersService.findById(existingByGoogleId.id);
    }

    const existingByEmail = await this.usersService.findByEmail(google.email);
    if (existingByEmail) {
      await this.usersService.linkGoogleId(existingByEmail.id, google.googleId);
      await this.usersService.markEmailVerified(existingByEmail.id);
      return this.usersService.findById(existingByEmail.id);
    }

    if (!createAccount) throw new GoogleAccountNotFoundException();

    return this.usersService.createFromGoogle({
      language,
      name: google.name ?? google.email.split('@')[0],
      email: google.email,
      googleId: google.googleId,
      avatarUrl: google.picture,
    });
  }

  private async verifyGoogleToken(idToken: string): Promise<GoogleIdentity> {
    const audience = this.configService.get<string>('GOOGLE_CLIENT_ID');
    if (!audience) throw new GoogleLoginNotConfiguredException();

    let payload;
    try {
      const ticket = await this.googleClient.verifyIdToken({ idToken, audience });
      payload = ticket.getPayload();
    } catch {
      throw new InvalidGoogleTokenException();
    }

    if (!payload?.email || !payload.sub) throw new InvalidGoogleTokenException();
    if (payload.email_verified === false) throw new InvalidGoogleTokenException();
    return { email: payload.email, googleId: payload.sub, name: payload.name, picture: payload.picture };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.usersService.findByIdWithPassword(userId);
    if (!user?.passwordHash) throw new NoPasswordSetException();

    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) throw new InvalidCredentialsException();

    const newHash = await bcrypt.hash(newPassword, 10);
    await this.usersService.setPasswordHash(userId, newHash);
  }

  /**
   * Envia um código de 6 dígitos ao e-mail da conta logada. Pedido repetido dentro de
   * `EMAIL_CODE_COOLDOWN_SECONDS` não reenvia: devolve quanto falta (o app mostra a contagem).
   * A trava na linha do usuário serializa pedidos simultâneos (ex.: dois cliques, StrictMode).
   */
  async requestEmailVerification(userId: string): Promise<EmailVerificationRequest> {
    const pending = await this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      if (!user) throw new UnauthorizedException();
      if (user.emailVerified) return { kind: 'wait' as const, retryInSeconds: 0 };

      const repository = manager.getRepository(EmailVerification);
      const last = await repository.findOne({ where: { userId, consumed: false }, order: { createdAt: 'DESC' } });
      const elapsedMs = last ? Date.now() - last.createdAt.getTime() : Infinity;
      if (elapsedMs < EMAIL_CODE_COOLDOWN_SECONDS * 1000) {
        return { kind: 'wait' as const, retryInSeconds: Math.ceil(EMAIL_CODE_COOLDOWN_SECONDS - elapsedMs / 1000) };
      }

      // Só o código mais novo vale.
      await repository.update({ userId, consumed: false }, { consumed: true });
      const code = randomInt(100000, 1000000).toString();
      const expiresAt = new Date(Date.now() + VERIFICATION_CODE_TTL_MINUTES * 60_000);
      const verification = await repository.save(repository.create({ userId, code, expiresAt }));
      return { kind: 'send' as const, user, code, verificationId: verification.id };
    });

    if (pending.kind === 'wait') return { sent: false, retryInSeconds: pending.retryInSeconds };

    try {
      await this.mailService.send(
        buildVerificationEmail(pending.user.email, pending.user.name, pending.code, pending.user.language),
      );
    } catch (err) {
      // Envio falhou: apaga o código para não travar o "reenviar" pela espera.
      await this.verificationRepository.delete({ id: pending.verificationId });
      throw err;
    }
    return { sent: true, retryInSeconds: EMAIL_CODE_COOLDOWN_SECONDS, code: pending.code };
  }

  /** Confere o código mais recente da conta. Erros contam tentativa; no limite, o código é invalidado. */
  async confirmEmailVerification(userId: string, code: string): Promise<void> {
    // A tentativa errada precisa ser gravada, então a transação devolve o resultado e o erro é lançado depois.
    const confirmed = await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(EmailVerification);
      const verification = await repository.findOne({
        where: { userId, consumed: false },
        order: { createdAt: 'DESC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!verification || verification.expiresAt.getTime() < Date.now()) return false;

      if (verification.code !== code) {
        verification.attempts += 1;
        if (verification.attempts >= EMAIL_CODE_MAX_ATTEMPTS) verification.consumed = true;
        await repository.save(verification);
        return false;
      }

      verification.consumed = true;
      await repository.save(verification);
      await manager.update(User, { id: userId }, { emailVerified: true });
      return true;
    });

    if (!confirmed) throw new InvalidVerificationCodeException();
  }

  /**
   * "Esqueci minha senha", passo 1: manda um código de 6 dígitos ao e-mail, se ele tiver conta.
   * A resposta é sempre a mesma (inclusive dentro da espera de 60 s) para a tela não revelar quais
   * e-mails estão cadastrados. Falha no envio também não aparece pra quem pediu: o código é apagado
   * (não trava o "reenviar") e o erro fica no log do MailService.
   */
  async requestPasswordReset(email: string): Promise<PasswordResetRequest> {
    const response: PasswordResetRequest = { retryInSeconds: EMAIL_CODE_COOLDOWN_SECONDS };
    const account = await this.usersService.findByEmail(email);
    if (!account) return response;

    const pending = await this.dataSource.transaction(async (manager) => {
      // Trava a linha do usuário: dois pedidos simultâneos não geram dois códigos.
      const user = await manager.findOne(User, { where: { id: account.id }, lock: { mode: 'pessimistic_write' } });
      if (!user) return null;

      const repository = manager.getRepository(PasswordResetCode);
      const last = await repository.findOne({ where: { userId: user.id, consumed: false }, order: { createdAt: 'DESC' } });
      if (last && Date.now() - last.createdAt.getTime() < EMAIL_CODE_COOLDOWN_SECONDS * 1000) return null;

      // Só o código mais novo vale.
      await repository.update({ userId: user.id, consumed: false }, { consumed: true });
      const code = randomInt(100000, 1000000).toString();
      const expiresAt = new Date(Date.now() + VERIFICATION_CODE_TTL_MINUTES * 60_000);
      const row = await repository.save(repository.create({ userId: user.id, codeHash: hashResetCode(user.id, code), expiresAt }));
      return { user, code, rowId: row.id };
    });
    if (!pending) return response;

    try {
      await this.mailService.send(
        buildPasswordResetEmail(pending.user.email, pending.user.name, pending.code, pending.user.language),
      );
    } catch {
      await this.passwordResetRepository.delete({ id: pending.rowId });
      return response;
    }
    return this.exposesDevResetCode() ? { ...response, code: pending.code } : response;
  }

  /**
   * A rota é pública: devolver o código na resposta deixaria qualquer um redefinir a senha de
   * qualquer conta. Só vale no desenvolvimento local, onde não há e-mail configurado e o código
   * não chegaria de outro jeito. Um ambiente de teste com Resend recebe o código só por e-mail.
   */
  private exposesDevResetCode(): boolean {
    return process.env.NODE_ENV !== 'production' && !this.configService.get<string>('RESEND_API_KEY');
  }

  /**
   * "Esqueci minha senha", passo 2: confere o código mais recente e troca a senha. Erro conta
   * tentativa; no limite o código é invalidado. Acertar o código prova que a pessoa é dona do
   * e-mail, então ele fica confirmado. Conta só-Google também pode: passa a ter senha.
   */
  async resetPassword(email: string, code: string, newPassword: string): Promise<void> {
    const account = await this.usersService.findByEmail(email);
    if (!account) throw new InvalidVerificationCodeException();

    // A tentativa errada precisa ser gravada, então a transação devolve o resultado e o erro é lançado depois.
    const reset = await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(PasswordResetCode);
      const row = await repository.findOne({
        where: { userId: account.id, consumed: false },
        order: { createdAt: 'DESC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row || row.expiresAt.getTime() < Date.now()) return false;

      if (!sameHash(row.codeHash, hashResetCode(account.id, code))) {
        row.attempts += 1;
        if (row.attempts >= EMAIL_CODE_MAX_ATTEMPTS) row.consumed = true;
        await repository.save(row);
        return false;
      }

      // O hash (caro) só depois de o código bater: tentativa errada na rota pública não custa bcrypt.
      const passwordHash = await bcrypt.hash(newPassword, 10);
      row.consumed = true;
      await repository.save(row);
      await manager.update(User, { id: account.id }, { passwordHash, emailVerified: true });
      return true;
    });

    if (!reset) throw new InvalidVerificationCodeException();
  }
}
