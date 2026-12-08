/** Mesma conta do dígito verificador da API (BoraApi/src/shared/helpers/document.helper.ts):
 * só confere que o número é bem-formado, não consulta a Receita. */
export function isValidCpf(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  const checkDigit = (base: string): number => {
    let sum = 0;
    let weight = base.length + 1;
    for (const digit of base) {
      sum += Number(digit) * weight;
      weight -= 1;
    }
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };

  const d1 = checkDigit(digits.slice(0, 9));
  const d2 = checkDigit(digits.slice(0, 9) + d1);
  return digits === `${digits.slice(0, 9)}${d1}${d2}`;
}

/** Mensagem do problema no CPF (ou null se está ok): incompleto e inválido são coisas diferentes
 * pra quem está digitando. "Já cadastrado" só a API sabe. */
export function cpfProblem(value: string): string | null {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 11) return 'CPF incompleto. Digite os 11 números.';
  if (!isValidCpf(digits)) return 'CPF inválido. Confira os números digitados.';
  return null;
}

/** Telefone brasileiro com DDD: 10 ou 11 dígitos, aceitando o +55 na frente. */
export function isValidBrazilPhone(value: string): boolean {
  const digits = value.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return digits.length >= 10 && digits.length <= 11;
}
