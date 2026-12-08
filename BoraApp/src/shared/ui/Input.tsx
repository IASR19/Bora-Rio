import { forwardRef, type InputHTMLAttributes } from 'react';

import { cn } from '@/utils/cn';

export const inputClassName =
  'h-14 w-full rounded-xl border border-border bg-surface px-4 text-base text-foreground placeholder:text-muted outline-none transition-colors focus:border-destaque';

/** Texto do erro embaixo de um campo (já traduzido por quem chama). */
export function FieldError({ id, message }: { id?: string; message?: string | null }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1.5 text-sm text-destaque">
      {message}
    </p>
  );
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  /** Passando `error` (mesmo vazio), o campo ganha espaço pra mensagem embaixo dele. */
  error?: string | null;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(({ className, error, ...props }, ref) => {
  const errorId = error && props.id ? `${props.id}-error` : undefined;
  const input = (
    <input
      ref={ref}
      aria-invalid={error ? true : undefined}
      aria-describedby={errorId}
      className={cn(inputClassName, error && 'border-destaque', className)}
      {...props}
    />
  );
  if (error === undefined) return input;
  return (
    <div>
      {input}
      <FieldError id={errorId} message={error} />
    </div>
  );
});
Input.displayName = 'Input';
