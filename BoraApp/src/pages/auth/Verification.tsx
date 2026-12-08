import { t, useI18n } from '@/i18n';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '@/context/AuthContext';
import { useGoAfterLogin } from '@/hooks/useGoAfterLogin';
import { authService } from '@/services/auth.service';
import { ApiError } from '@/shared/api/client';
import { Button } from '@/shared/ui/Button';
import { CodeInput, emptyCode, type CodeInputHandle } from '@/shared/ui/CodeInput';

export function Verification() {
  useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const goAfterLogin = useGoAfterLogin();
  const { user, loading: authLoading, refreshUser, logout } = useAuth();
  const [digits, setDigits] = useState(emptyCode);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [devCode, setDevCode] = useState<string | null>(null);
  const codeRef = useRef<CodeInputHandle>(null);
  const requestedRef = useRef(false);
  const leftRef = useRef(false);
  const next = (location.state as { next?: string } | null)?.next;
  const verified = !!user?.emailVerified;

  const requestCode = async () => {
    setError(null);
    try {
      const res = await authService.requestEmailVerification();
      setSeconds(res.retryInSeconds ?? 0);
      if (res.devCode) setDevCode(res.devCode);
    } catch (err) {
      setError(err instanceof ApiError ? err.sourceMessage : 'Não foi possível enviar o e-mail. Tente novamente em instantes.');
    }
  };

  // Pede o código uma única vez ao abrir (o ref sobrevive ao efeito duplo do StrictMode).
  useEffect(() => {
    if (!user || verified || requestedRef.current) return;
    requestedRef.current = true;
    void requestCode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, verified]);

  useEffect(() => {
    if (seconds <= 0) return;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [seconds]);

  // Já verificado (ou acabou de confirmar): segue para o destino uma única vez.
  useEffect(() => {
    if (!user || !user.emailVerified || leftRef.current) return;
    leftRef.current = true;
    if (next) navigate(next, { replace: true });
    else goAfterLogin(user);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, next]);

  if (authLoading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (verified) return null;

  const handleResend = async () => {
    setDigits(emptyCode());
    codeRef.current?.focus();
    await requestCode();
  };

  const handleSubmit = async () => {
    setError(null);
    setLoading(true);
    try {
      await authService.confirmEmailVerification(digits.join(''));
      await refreshUser();
    } catch (err) {
      setError(err instanceof ApiError ? err.sourceMessage : 'Código inválido.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-shell flex min-h-dvh flex-col justify-center bg-background px-6 py-10">
      <h1 className="text-2xl font-extrabold">{t('Confirme seu e-mail')}</h1>
      <p className="mt-2 text-sm text-muted">
        {t('Enviamos um código para')} <span className="font-semibold">{user.email}</span>
      </p>

      <div className="mt-8">
        <CodeInput ref={codeRef} value={digits} onChange={setDigits} />
      </div>

      {error && <p className="mt-4 text-sm text-destaque">{t(error)}</p>}
      {import.meta.env.DEV && devCode && (
        <p className="mt-3 text-xs text-muted">
          {t('Código de teste')}: {devCode}
        </p>
      )}

      <button
        type="button"
        className="mt-6 self-start text-sm font-semibold text-muted underline disabled:no-underline disabled:opacity-60"
        onClick={() => void handleResend()}
        disabled={seconds > 0}
      >
        {seconds > 0 ? t('Reenviar em {seconds}s', { seconds }) : t('Reenviar código')}
      </button>

      <Button
        size="lg"
        className="mt-10 w-full"
        onClick={() => void handleSubmit()}
        disabled={loading || digits.some((d) => !d)}
      >
        {loading ? t('Confirmando...') : t('Continuar')}
      </Button>

      <button
        type="button"
        className="mt-6 self-center text-sm font-semibold text-muted underline"
        onClick={() => void handleLogout()}
      >
        {t('Sair')}
      </button>
    </div>
  );
}
