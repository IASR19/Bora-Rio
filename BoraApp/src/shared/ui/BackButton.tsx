import { t, useI18n } from '@/i18n';
import { ArrowLeft, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { cn } from '@/utils/cn';

/** Posição da tela atual no histórico desta aba. O roteador (BrowserRouter) guarda `idx` em
 * `history.state`: 0 = primeira tela aberta no app (link, QR, PWA recém-aberto). */
function hasInAppHistory(): boolean {
  const state = window.history.state as { idx?: number } | null;
  return (state?.idx ?? 0) > 0;
}

/**
 * Voltar que sempre leva a algum lugar: com tela anterior no app, volta pra ela; sem (aberta
 * direto por link/QR, ou o app instalado recém-aberto), vai pro `fallback`. Sem isso o
 * `navigate(-1)` não faz nada no PWA e, no navegador, sai do BORA.
 */
export function useSafeBack(fallback: string) {
  const navigate = useNavigate();
  return () => {
    if (hasInAppHistory()) navigate(-1);
    else navigate(fallback, { replace: true });
  };
}

const variants = {
  /** Botão redondo das páginas comuns. */
  surface: 'bg-surface',
  /** Escuro e translúcido, por cima de foto/câmera. */
  overlay: 'bg-black/40 text-white backdrop-blur',
};

export function BackButton({
  fallback = '/home',
  onClick,
  variant = 'surface',
  icon = 'back',
  className,
}: {
  /** Pra onde ir quando não há tela anterior no app. */
  fallback?: string;
  /** Substitui o voltar (ex.: passo anterior de um formulário de várias etapas). */
  onClick?: () => void;
  variant?: keyof typeof variants;
  /** `close` (X) pra telas que se "fecham", como um passo final. */
  icon?: 'back' | 'close';
  className?: string;
}) {
  useI18n();
  const goBack = useSafeBack(fallback);
  const Icon = icon === 'close' ? X : ArrowLeft;
  return (
    <button
      type="button"
      onClick={onClick ?? goBack}
      aria-label={icon === 'close' ? t('Fechar') : t('Voltar')}
      className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', variants[variant], className)}
    >
      <Icon className="h-5 w-5" />
    </button>
  );
}
