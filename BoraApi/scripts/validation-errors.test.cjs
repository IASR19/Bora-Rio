const assert = require('node:assert/strict');
const { test } = require('node:test');
require('reflect-metadata');
const { ValidationPipe } = require('@nestjs/common');
const { validationExceptionFactory } = require('../dist/common/utils/validation-errors');
const { RegisterDto } = require('../dist/modules/auth/dto/auth.dto');
const { BusinessException } = require('../dist/common/exceptions/business.exception');

const pipe = new ValidationPipe({
  whitelist: true,
  transform: true,
  forbidNonWhitelisted: true,
  exceptionFactory: validationExceptionFactory,
});
const validate = (body) => pipe.transform(body, { type: 'body', metatype: RegisterDto });

const validBody = {
  name: 'Pessoa Teste',
  birthDate: '1990-05-10',
  gender: 'undisclosed',
  phone: '(21) 99999-9999',
  email: 'pessoa@exemplo.com',
  password: 'senha1234',
  cpf: '52998224725',
};

test('a phone with spaces at the ends is accepted (trimmed before validation)', async () => {
  const dto = await validate({ ...validBody, phone: ' 21 99999-9999 ', email: ' pessoa@exemplo.com ' });
  assert.equal(dto.phone, '21 99999-9999');
  assert.equal(dto.email, 'pessoa@exemplo.com');
});

test('invalid fields come back one by one, in Portuguese, under fieldErrors', async () => {
  await assert.rejects(validate({ ...validBody, phone: '99999-9999', password: 'abc123' }), (err) => {
    const body = err.getResponse();
    assert.equal(err.getStatus(), 400);
    assert.equal(body.message, 'Verifique os dados informados.');
    assert.equal(body.errorCode, 'VALIDATION_ERROR');
    assert.deepEqual(body.fieldErrors, [
      { field: 'phone', message: 'Telefone inválido. Informe DDD e número.' },
      { field: 'password', message: 'A senha precisa ter pelo menos 8 caracteres.' },
    ]);
    return true;
  });
});

test('an under-age birth date points at birthDate', async () => {
  const year = new Date().getFullYear() - 10;
  await assert.rejects(validate({ ...validBody, birthDate: `${year}-01-01` }), (err) => {
    assert.deepEqual(err.getResponse().fieldErrors, [{ field: 'birthDate', message: 'Você precisa ter pelo menos 18 anos' }]);
    return true;
  });
});

test('a business rule error can point at a field', () => {
  const body = new BusinessException('CPF inválido. Confira os números digitados.', undefined, 'cpf').getResponse();
  assert.deepEqual(body.fieldErrors, [{ field: 'cpf', message: 'CPF inválido. Confira os números digitados.' }]);
  assert.equal(body.errorCode, 'BUSINESS_RULE_VIOLATION');
  assert.equal(new BusinessException('Sem campo').getResponse().fieldErrors, undefined);
});
