import { t, useI18n } from '@/i18n';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

import { BackButton } from '@/shared/ui/BackButton';
import { Button } from '@/shared/ui/Button';
import { cn } from '@/utils/cn';

export function PreferencesLayout({
  step,
  total,
  title,
  children,
  onContinue,
  continueDisabled,
  backTo,
}: {
  step: number;
  total: number;
  title: string;
  children: ReactNode;
  onContinue: () => void;
  continueDisabled?: boolean;
  /** Etapa anterior (usada quando não há histórico). Sem ela (1ª etapa), o voltar só aparece
   * quando a pessoa veio do Perfil: no primeiro cadastro, voltar cairia na verificação de e-mail. */
  backTo?: string;
}) {
  useI18n();
  const fromProfile = (useLocation().state as { from?: string } | null)?.from === 'profile';
  const backFallback = backTo ?? (fromProfile ? '/profile' : null);
  return (
    <div className="app-shell flex min-h-dvh flex-col bg-background px-6 pb-8 pt-12">
      {backFallback && <BackButton fallback={backFallback} className="mb-4" />}
      <div className="flex gap-1.5">
        {Array.from({ length: total }).map((_, index) => (
          <span key={index} className={cn('h-1.5 flex-1 rounded-full bg-border', index < step && 'bg-bora-gradient')} />
        ))}
      </div>

      <h1 className="mt-6 text-2xl font-extrabold">{t(title)}</h1>

      <div className="mt-6 flex-1 overflow-y-auto">{children}</div>

      <Button size="lg" className="mt-6 w-full" onClick={onContinue} disabled={continueDisabled}>
        {' '}
        {t('Continuar')}{' '}
      </Button>
    </div>
  );
}
