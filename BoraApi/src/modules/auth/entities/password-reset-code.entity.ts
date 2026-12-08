import { Column, Entity, Index } from 'typeorm';

import { BaseEntity } from '../../../common/entities/base.entity';

/**
 * Código de 6 dígitos do "Esqueci minha senha". Tabela separada de `email_verifications` porque
 * cada fluxo invalida os próprios códigos abertos da conta: dividindo a tabela, um cancelaria o
 * outro. Só o mais recente não consumido vale.
 */
@Entity('password_reset_codes')
export class PasswordResetCode extends BaseEntity {
  @Index()
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  /** SHA-256 de `userId:código` em hex: o código em si nunca fica no banco. */
  @Column({ name: 'code_hash', type: 'varchar', length: 64 })
  codeHash: string;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  /** Tentativas erradas; no limite o código é invalidado (evita adivinhar os 6 dígitos). */
  @Column({ type: 'int', default: 0 })
  attempts: number;

  @Column({ type: 'boolean', default: false })
  consumed: boolean;
}
