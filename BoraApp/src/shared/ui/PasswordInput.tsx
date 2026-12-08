import { t, useI18n } from '@/i18n';
import { Eye, EyeOff } from 'lucide-react';
import { forwardRef, useState, type InputHTMLAttributes } from 'react';

import { cn } from '@/utils/cn';

import { FieldError, inputClassName } from './Input';

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  error?: string | null;
};

/** Campo de senha com o "olho" pra mostrar/ocultar o que foi digitado. */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ className, error, ...props }, ref) => {
    useI18n();
    const [visible, setVisible] = useState(false);
    return (
      <div>
        <div className="relative">
          <input
            ref={ref}
            type={visible ? 'text' : 'password'}
            aria-invalid={error ? true : undefined}
            className={cn(inputClassName, 'pr-12', error && 'border-destaque', className)}
            {...props}
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? t('Ocultar senha') : t('Mostrar senha')}
            aria-pressed={visible}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-muted hover:text-foreground"
          >
            {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </div>
        <FieldError message={error} />
      </div>
    );
  },
);
PasswordInput.displayName = 'PasswordInput';
