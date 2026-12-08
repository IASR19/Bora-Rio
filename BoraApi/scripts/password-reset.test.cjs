const assert = require('node:assert/strict');
const { test } = require('node:test');
require('reflect-metadata');
const bcrypt = require('bcrypt');
const { AuthService } = require('../dist/modules/auth/services/auth.service');
const { User } = require('../dist/modules/users/entities/user.entity');

/** Banco em memória com o mínimo que o serviço usa: um usuário e os códigos de recuperação. */
function buildService({ mailFails = false, resendKey } = {}) {
  const user = {
    id: 'u1',
    email: 'pessoa@exemplo.com',
    name: 'Pessoa Teste',
    language: 'pt',
    emailVerified: false,
    passwordHash: 'hash-antigo',
  };
  const codes = [];
  const sent = [];
  const matches = (row, where) => Object.entries(where).every(([key, value]) => row[key] === value);
  const repository = {
    findOne: async ({ where }) => codes.filter((row) => matches(row, where)).sort((a, b) => b.createdAt - a.createdAt)[0] ?? null,
    update: async (where, changes) => codes.filter((row) => matches(row, where)).forEach((row) => Object.assign(row, changes)),
    create: (data) => ({ attempts: 0, consumed: false, ...data }),
    save: async (row) => {
      if (!row.id) Object.assign(row, { id: `c${codes.length + 1}`, createdAt: new Date() }) && codes.push(row);
      return row;
    },
    delete: async ({ id }) => codes.splice(codes.findIndex((row) => row.id === id), 1),
  };
  const manager = {
    findOne: async () => user,
    getRepository: () => repository,
    update: async (entity, where, changes) => {
      assert.equal(entity, User);
      assert.equal(where.id, user.id);
      Object.assign(user, changes);
    },
  };
  const usersService = { findByEmail: async (email) => (email === user.email ? user : null) };
  const dataSource = { transaction: (work) => work(manager) };
  const mailService = {
    send: async (message) => {
      if (mailFails) throw new Error('falha no envio');
      sent.push(message);
    },
  };
  const configService = { get: (key) => (key === 'RESEND_API_KEY' ? resendKey : undefined) };
  const service = new AuthService(usersService, {}, {}, dataSource, {}, configService, mailService, {}, repository);
  return { service, user, codes, sent };
}

test('an unknown email gets the same answer and no email is sent', async () => {
  const { service, sent } = buildService();
  assert.deepEqual(await service.requestPasswordReset('ninguem@exemplo.com'), { retryInSeconds: 60 });
  assert.equal(sent.length, 0);
});

test('sends a 6-digit code, stores only its hash and waits 60 s before another', async () => {
  const { service, codes, sent } = buildService();
  const first = await service.requestPasswordReset('pessoa@exemplo.com');
  assert.match(first.code, /^\d{6}$/);
  assert.equal(sent[0].to, 'pessoa@exemplo.com');
  assert.ok(sent[0].text.includes(first.code));
  assert.equal(codes.length, 1);
  assert.ok(!JSON.stringify(codes[0]).includes(first.code), 'o código puro não pode ficar no banco');

  const second = await service.requestPasswordReset('pessoa@exemplo.com');
  assert.deepEqual(second, { retryInSeconds: 60 }, 'dentro da espera, a resposta é igual à de um e-mail sem conta');
  assert.equal(sent.length, 1);
});

test('with email configured the code only goes by email, never in the response (public route)', async () => {
  const { service, sent } = buildService({ resendKey: 're_test' });
  assert.deepEqual(await service.requestPasswordReset('pessoa@exemplo.com'), { retryInSeconds: 60 });
  assert.equal(sent.length, 1);
});

test('a failed send answers the same and does not lock the resend', async () => {
  const { service, codes } = buildService({ mailFails: true });
  assert.deepEqual(await service.requestPasswordReset('pessoa@exemplo.com'), { retryInSeconds: 60 });
  assert.equal(codes.length, 0);
});

test('the right code sets the new password and confirms the email', async () => {
  const { service, user, codes } = buildService();
  const { code } = await service.requestPasswordReset('pessoa@exemplo.com');
  await service.resetPassword('pessoa@exemplo.com', code, 'senhaNova123');
  assert.ok(await bcrypt.compare('senhaNova123', user.passwordHash));
  assert.equal(user.emailVerified, true);
  assert.equal(codes[0].consumed, true);
  await assert.rejects(service.resetPassword('pessoa@exemplo.com', code, 'outraSenha1'), /Invalid or expired/);
});

test('five wrong attempts invalidate the code, even if the right one comes next', async () => {
  const { service, user, codes } = buildService();
  const { code } = await service.requestPasswordReset('pessoa@exemplo.com');
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i += 1) {
    await assert.rejects(service.resetPassword('pessoa@exemplo.com', wrong, 'senhaNova123'), /Invalid or expired/);
  }
  assert.equal(codes[0].attempts, 5);
  await assert.rejects(service.resetPassword('pessoa@exemplo.com', code, 'senhaNova123'), /Invalid or expired/);
  assert.equal(user.passwordHash, 'hash-antigo');
});

test('an expired code is refused', async () => {
  const { service, user, codes } = buildService();
  const { code } = await service.requestPasswordReset('pessoa@exemplo.com');
  codes[0].expiresAt = new Date(Date.now() - 1000);
  await assert.rejects(service.resetPassword('pessoa@exemplo.com', code, 'senhaNova123'), /Invalid or expired/);
  assert.equal(user.passwordHash, 'hash-antigo');
});

test('a code for an unknown email is refused', async () => {
  const { service } = buildService();
  await assert.rejects(service.resetPassword('ninguem@exemplo.com', '123456', 'senhaNova123'), /Invalid or expired/);
});
