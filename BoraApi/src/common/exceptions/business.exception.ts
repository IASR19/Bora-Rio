import { BadRequestException } from '@nestjs/common';

import { CommonErrorCode, CommonErrorCodes } from '../constants/error-codes';

export class BusinessException extends BadRequestException {
  /** `field`: campo do formulário que causou o erro (o app mostra a mensagem embaixo dele). */
  constructor(
    message: string,
    errorCode: CommonErrorCode = CommonErrorCodes.BUSINESS_RULE_VIOLATION,
    field?: string,
  ) {
    super({ message, errorCode, ...(field ? { fieldErrors: [{ field, message }] } : {}) });
  }
}
