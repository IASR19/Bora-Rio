/** Mesma regra da API (auth.dto.ts: `@MinLength(8)`). Mudou lá, muda aqui. */
export const PASSWORD_MIN_LENGTH = 8;

export const PASSWORD_RULES: { label: string; test: (password: string) => boolean }[] = [
  { label: 'Pelo menos 8 caracteres', test: (password) => password.length >= PASSWORD_MIN_LENGTH },
];

export const passwordMeetsRules = (password: string) => PASSWORD_RULES.every((rule) => rule.test(password));

/** Erros de senha nova + confirmação, pra mostrar embaixo de cada campo. */
export function passwordErrors(password: string, confirmation: string): { password?: string; confirmation?: string } {
  if (!passwordMeetsRules(password)) return { password: 'A senha precisa ter pelo menos 8 caracteres.' };
  if (password !== confirmation) return { confirmation: 'As senhas não conferem.' };
  return {};
}
