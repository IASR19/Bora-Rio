import { t, useI18n } from '@/i18n';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { fieldErrorSources } from '@/i18n/errors';
import { authService } from '@/services/auth.service';
import { ApiError } from '@/shared/api/client';
import { BackButton } from '@/shared/ui/BackButton';
import { Button } from '@/shared/ui/Button';
import { CodeInput, emptyCode, type CodeInputHandle } from '@/shared/ui/CodeInput';
import { Input } from '@/shared/ui/Input';
import { PasswordInput } from '@/shared/ui/PasswordInput';
import { PasswordRules } from '@/shared/ui/PasswordRules';
import { passwordErrors } from '@/utils/password';

type FieldErrors = { email?: string; code?: string; password?: string; confirmation?: string };

/** "Esqueci minha senha": e-mail → código de 6 dígitos + senha nova. Termina no Login. */
export function ForgotPassword() {
  useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState((location.state as { email?: string } | null)?.email ?? '');
  const [digits, setDigits] = useState(emptyCode);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [devCode, setDevCode] = useState<string | null>(null);
  const codeRef = useRef<CodeInputHandle>(null);

  useEffect(() => {
    if (seconds <= 0) return;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [seconds]);

  // As caixinhas só existem no passo do código: foca quando ele aparece (e a cada reenvio).
  useEffect(() => {
    if (step === 'code') codeRef.current?.focus();
  }, [step, devCode]);

  /** Erro da API: o que tem campo vai pro campo; o resto fica na mensagem geral. */
  const showApiError = (err: unknown, fallback: string) => {
    if (!(err instanceof ApiError)) {
      setError(fallback);
      return;
    }
    const byField = fieldErrorSources(err.fieldErrors);
    const mapped: FieldErrors = { email: byField.email, code: byField.code, password: byField.newPassword };
    setFieldErrors(mapped);
    if (!mapped.email && !mapped.code && !mapped.password) setError(err.sourceMessage);
  };

  const requestCode = async () => {
    setError(null);
    setFieldErrors({});
    setLoading(true);
    try {
      const res = await authService.forgotPassword(email.trim());
      setSeconds(res.retryInSeconds);
      setDevCode(res.devCode ?? null);
      setDigits(emptyCode());
      setStep('code');
    } catch (err) {
      showApiError(err, 'Não foi possível enviar o e-mail. Tente novamente em instantes.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const local = passwordErrors(password, confirmation);
    setFieldErrors(local);
    if (local.password || local.confirmation) return;

    setLoading(true);
    try {
      await authService.resetPassword(email.trim(), digits.join(''), password);
      navigate('/login', {
        replace: true,
        state: { email: email.trim(), notice: 'Senha redefinida. Entre com a nova senha.' },
      });
    } catch (err) {
      showApiError(err, 'Não foi possível redefinir a senha.');
    } finally {
      setLoading(false);
    }
  };

  if (step === 'email') {
    return (
      <div className="app-shell flex min-h-dvh flex-col bg-background px-6 py-10">
        <BackButton fallback="/login" />
        <h1 className="mt-4 text-3xl font-extrabold">{t('Esqueci minha senha')}</h1>
        <p className="mt-2 text-sm text-muted">
          {t('Digite o e-mail da sua conta. Vamos enviar um código para você criar uma senha nova.')}
        </p>
        <form
          className="mt-8 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void requestCode();
          }}
        >
          <Input
            type="email"
            placeholder={t('E-mail')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            error={fieldErrors.email ? t(fieldErrors.email) : null}
            required
          />
          {error && <p className="text-sm text-destaque">{t(error)}</p>}
          <Button size="lg" className="w-full" type="submit" disabled={loading}>
            {loading ? t('Enviando...') : t('Enviar código')}
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="app-shell flex min-h-dvh flex-col bg-background px-6 py-10">
      <BackButton
        onClick={() => {
          setError(null);
          setFieldErrors({});
          setStep('email');
        }}
      />
      <h1 className="mt-4 text-3xl font-extrabold">{t('Crie uma senha nova')}</h1>
      <p className="mt-2 text-sm text-muted">
        {t('Se {email} tiver conta no BORA, enviamos um código de 6 dígitos para ele.', { email: email.trim() })}
      </p>

      <form className="mt-8 space-y-3" onSubmit={handleReset}>
        <CodeInput ref={codeRef} value={digits} onChange={setDigits} />
        {fieldErrors.code && (
          <p role="alert" className="text-sm text-destaque">
            {t(fieldErrors.code)}
          </p>
        )}
        {import.meta.env.DEV && devCode && (
          <p className="text-xs text-muted">
            {t('Código de teste')}: {devCode}
          </p>
        )}
        <button
          type="button"
          className="text-sm font-semibold text-muted underline disabled:no-underline disabled:opacity-60"
          onClick={() => void requestCode()}
          disabled={seconds > 0 || loading}
        >
          {seconds > 0 ? t('Reenviar em {seconds}s', { seconds }) : t('Reenviar código')}
        </button>

        <div className="pt-3">
          <PasswordInput
            placeholder={t('Nova senha')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            error={fieldErrors.password ? t(fieldErrors.password) : null}
            required
          />
        </div>
        <PasswordRules password={password} />
        <PasswordInput
          placeholder={t('Confirmar senha')}
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          autoComplete="new-password"
          error={fieldErrors.confirmation ? t(fieldErrors.confirmation) : null}
          required
        />
        {error && <p className="text-sm text-destaque">{t(error)}</p>}
        <Button size="lg" className="w-full" type="submit" disabled={loading || digits.some((d) => !d)}>
          {loading ? t('Salvando...') : t('Salvar nova senha')}
        </Button>
      </form>
    </div>
  );
}
