import { t, useI18n } from '@/i18n';
import { Bell } from 'lucide-react';

import { BackButton } from '@/shared/ui/BackButton';

export function Notifications() {
  useI18n();
  return (
    <div className="bg-background px-5 pt-6">
      <BackButton fallback="/home" />
      <h1 className="mt-4 text-2xl font-extrabold">{t('Notificações')}</h1>

      <div className="mt-10 flex flex-col items-center text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-surface">
          <Bell className="h-7 w-7 text-muted" />
        </span>
        <p className="mt-4 font-semibold">{t('Nenhuma notificação por enquanto')}</p>
        <p className="mt-1 max-w-xs text-sm text-muted">
          {' '}
          {t('Em breve você vai receber avisos de BORA Relâmpago, compatibilidade e eventos salvos aqui.')}{' '}
        </p>
      </div>
    </div>
  );
}
