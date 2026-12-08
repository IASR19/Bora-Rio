import { t, useI18n } from '@/i18n';
import { Check, Circle } from 'lucide-react';

import { cn } from '@/utils/cn';
import { PASSWORD_RULES } from '@/utils/password';

/** Regras da senha nova, visíveis enquanto a pessoa digita; cada uma fica verde quando atendida. */
export function PasswordRules({ password }: { password: string }) {
  useI18n();
  return (
    <ul className="space-y-1 text-xs" aria-live="polite">
      {PASSWORD_RULES.map((rule) => {
        const ok = rule.test(password);
        return (
          <li key={rule.label} className={cn('flex items-center gap-1.5', ok ? 'text-emerald-400' : 'text-muted')}>
            {ok ? <Check className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
            {t(rule.label)}
          </li>
        );
      })}
    </ul>
  );
}
