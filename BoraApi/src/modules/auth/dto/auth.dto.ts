import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsDefined,
  IsEmail,
  IsEnum,
  IsOptional,
  IsPhoneNumber,
  IsString,
  Length,
  Matches,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { IsMinAge } from '../../../shared/validators/min-age.validator';
import { Gender } from '../../users/entities/user.entity';
import { CreateVenueDto } from '../../venues/dto/create-venue.dto';
import { MIN_AGE } from '../auth.constants';

/** Tira espaço sobrando no começo/fim antes de validar: teclado de celular e autopreenchimento
 * costumam deixar um, e o `@IsPhoneNumber` recusa qualquer espaço nas pontas. */
const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** Mensagens mostradas embaixo de cada campo no app (traduzidas lá, em i18n/error-messages.ts). */
export const AUTH_FIELD_MESSAGES = {
  name: 'Informe seu nome (de 2 a 120 caracteres).',
  birthDate: 'Informe uma data de nascimento válida.',
  gender: 'Escolha uma opção de gênero.',
  phone: 'Telefone inválido. Informe DDD e número.',
  email: 'Informe um e-mail válido.',
  password: 'A senha precisa ter pelo menos 8 caracteres.',
  cpf: 'Informe o CPF.',
  code: 'O código tem 6 dígitos',
} as const;

export class RegisterDto {
  @IsOptional()
  @IsEnum(['pt', 'es', 'en'])
  language?: 'pt' | 'es' | 'en';

  @Trim()
  @IsString({ message: AUTH_FIELD_MESSAGES.name })
  @Length(2, 120, { message: AUTH_FIELD_MESSAGES.name })
  name: string;

  @IsDateString({}, { message: AUTH_FIELD_MESSAGES.birthDate })
  @IsMinAge(MIN_AGE)
  birthDate: string;

  @IsEnum(Gender, { message: AUTH_FIELD_MESSAGES.gender })
  gender: Gender;

  @Trim()
  @IsPhoneNumber('BR', { message: AUTH_FIELD_MESSAGES.phone })
  phone: string;

  @Trim()
  @IsEmail({}, { message: AUTH_FIELD_MESSAGES.email })
  email: string;

  @IsString({ message: AUTH_FIELD_MESSAGES.password })
  @MinLength(8, { message: AUTH_FIELD_MESSAGES.password })
  password: string;

  /** Obrigatório e único (uma conta de usuário por CPF); dígito verificador conferido no service. */
  @IsString({ message: AUTH_FIELD_MESSAGES.cpf })
  cpf: string;

  @IsOptional()
  @IsString()
  avatarUrl?: string;
}

/** Cadastro de conta de comércio: dados de acesso do responsável + CNPJ + contrato social +
 * local. Sem nascimento, gênero nem CPF (a conta é do estabelecimento). */
export class RegisterBusinessDto {
  @IsOptional()
  @IsEnum(['pt', 'es', 'en'])
  language?: 'pt' | 'es' | 'en';

  /** Nome do responsável pela conta. */
  @Trim()
  @IsString({ message: AUTH_FIELD_MESSAGES.name })
  @Length(2, 120, { message: AUTH_FIELD_MESSAGES.name })
  name: string;

  /** Cadastro pelo Google: substitui e-mail e senha (o e-mail vem do token verificado). */
  @IsOptional()
  @IsString()
  googleIdToken?: string;

  @Trim()
  @ValidateIf((dto: RegisterBusinessDto) => !dto.googleIdToken)
  @IsEmail({}, { message: AUTH_FIELD_MESSAGES.email })
  email?: string;

  @ValidateIf((dto: RegisterBusinessDto) => !dto.googleIdToken)
  @IsString({ message: AUTH_FIELD_MESSAGES.password })
  @MinLength(8, { message: AUTH_FIELD_MESSAGES.password })
  password?: string;

  @Trim()
  @IsPhoneNumber('BR', { message: AUTH_FIELD_MESSAGES.phone })
  phone: string;

  @IsString()
  cnpj: string;

  /** Contrato social como data URL base64 (PDF ou imagem); validado no service. */
  @IsString()
  @Matches(/^data:[\w/+.-]+;base64,/, { message: 'Arquivo do contrato social inválido' })
  contractFile: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => CreateVenueDto)
  venue: CreateVenueDto;
}

export class LoginDto {
  @Trim()
  @IsEmail({}, { message: AUTH_FIELD_MESSAGES.email })
  email: string;

  @IsString()
  password: string;
}

export class ConfirmEmailVerificationDto {
  @Matches(/^\d{6}$/, { message: AUTH_FIELD_MESSAGES.code })
  code: string;
}

export class GoogleLoginDto {
  @IsOptional()
  @IsEnum(['pt', 'es', 'en'])
  language?: 'pt' | 'es' | 'en';

  /** ID token (JWT) retornado pelo Google Identity Services no front. */
  @IsString()
  idToken: string;

  /** `false`: não cria conta se o Google ainda não tiver cadastro (o app pergunta o tipo de conta
   * antes). Omitido mantém o comportamento antigo (cria conta de usuário), para versões do app em cache. */
  @IsOptional()
  @IsBoolean()
  createAccount?: boolean;
}

export class ChangePasswordDto {
  @IsString()
  currentPassword: string;

  @IsString({ message: AUTH_FIELD_MESSAGES.password })
  @MinLength(8, { message: AUTH_FIELD_MESSAGES.password })
  newPassword: string;
}

/** "Esqueci minha senha", passo 1: pede o código por e-mail. */
export class ForgotPasswordDto {
  @Trim()
  @IsEmail({}, { message: AUTH_FIELD_MESSAGES.email })
  email: string;
}

/** "Esqueci minha senha", passo 2: código recebido + senha nova. */
export class ResetPasswordDto {
  @Trim()
  @IsEmail({}, { message: AUTH_FIELD_MESSAGES.email })
  email: string;

  @Matches(/^\d{6}$/, { message: AUTH_FIELD_MESSAGES.code })
  code: string;

  @IsString({ message: AUTH_FIELD_MESSAGES.password })
  @MinLength(8, { message: AUTH_FIELD_MESSAGES.password })
  newPassword: string;
}
