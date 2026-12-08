import { t, useI18n } from '@/i18n';
import { forwardRef, useImperativeHandle, useRef } from 'react';

export const CODE_LENGTH = 6;
export const emptyCode = () => Array.from({ length: CODE_LENGTH }, () => '');

export interface CodeInputHandle {
  focus: () => void;
}

/** As 6 caixinhas do código por e-mail: um dígito por caixa, colar preenche tudo, apagar volta. */
export const CodeInput = forwardRef<CodeInputHandle, { value: string[]; onChange: (digits: string[]) => void }>(
  ({ value: digits, onChange }, ref) => {
    useI18n();
    const inputsRef = useRef<(HTMLInputElement | null)[]>([]);
    useImperativeHandle(ref, () => ({ focus: () => inputsRef.current[0]?.focus() }), []);

    const fillFrom = (start: number, pasted: string) => {
      const next = [...digits];
      pasted
        .slice(0, CODE_LENGTH - start)
        .split('')
        .forEach((d, i) => {
          next[start + i] = d;
        });
      onChange(next);
      inputsRef.current[Math.min(start + pasted.length, CODE_LENGTH - 1)]?.focus();
    };

    const handleChange = (index: number, value: string) => {
      const cleaned = value.replace(/\D/g, '');
      if (cleaned.length > 1) {
        fillFrom(index, cleaned);
        return;
      }
      const next = [...digits];
      next[index] = cleaned;
      onChange(next);
      if (cleaned && index < CODE_LENGTH - 1) inputsRef.current[index + 1]?.focus();
    };

    const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Backspace' && !digits[index] && index > 0) inputsRef.current[index - 1]?.focus();
    };

    const handlePaste = (index: number, e: React.ClipboardEvent<HTMLInputElement>) => {
      const pasted = e.clipboardData.getData('text').replace(/\D/g, '');
      if (!pasted) return;
      e.preventDefault();
      fillFrom(pasted.length >= CODE_LENGTH ? 0 : index, pasted);
    };

    return (
      <div className="flex justify-between gap-2">
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputsRef.current[index] = el;
            }}
            value={digit}
            onChange={(e) => handleChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={(e) => handlePaste(index, e)}
            inputMode="numeric"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            aria-label={`${t('Dígito')} ${index + 1}`}
            className="h-14 w-11 rounded-xl border border-border bg-surface text-center text-xl font-bold outline-none focus:border-destaque"
          />
        ))}
      </div>
    );
  },
);
CodeInput.displayName = 'CodeInput';
