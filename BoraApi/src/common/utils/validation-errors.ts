import { BadRequestException } from '@nestjs/common';
import { ValidationError } from 'class-validator';

import { CommonErrorCodes } from '../constants/error-codes';

export interface FieldError {
  /** Caminho do campo no corpo da requisição; campos aninhados usam ponto (ex.: `venue.address`). */
  field: string;
  message: string;
}

/** Achata os erros do class-validator numa lista campo → primeira mensagem do campo. */
export function flattenValidationErrors(errors: ValidationError[], parentPath = ''): FieldError[] {
  return errors.flatMap((error) => {
    const field = parentPath ? `${parentPath}.${error.property}` : error.property;
    const messages = Object.values(error.constraints ?? {});
    const own = messages.length ? [{ field, message: messages[0] }] : [];
    return [...own, ...flattenValidationErrors(error.children ?? [], field)];
  });
}

/**
 * Resposta 400 do ValidationPipe. `message` continua a frase genérica que o app já traduz (telas
 * que não leem campo a campo seguem iguais); `fieldErrors` diz qual campo errou e por quê.
 */
export function validationExceptionFactory(errors: ValidationError[]): BadRequestException {
  return new BadRequestException({
    message: 'Verifique os dados informados.',
    errorCode: CommonErrorCodes.VALIDATION_ERROR,
    fieldErrors: flattenValidationErrors(errors),
  });
}
