import { t, useI18n } from '@/i18n';
import { useNavigate } from 'react-router-dom';

import { usePreferencesDraft } from '@/hooks/usePreferencesDraft';
import { DISTANCE_OPTIONS } from '@/shared/constants/distance-options';
import { Chip } from '@/shared/ui/Chip';

import { PreferencesLayout } from './PreferencesLayout';

export function AgeDistanceStep() {
  useI18n();
  const navigate = useNavigate();
  const { draft, update } = usePreferencesDraft();

  return (
    <PreferencesLayout
      backTo="/preferences/venue-types"
      step={4}
      total={5}
      title={t('Faixa etária e distância')}
      onContinue={() => navigate('/preferences/budget')}
    >
      <p className="text-sm font-semibold text-muted">{t('Idade de interesse')}</p>
      <div className="mt-3 flex items-center gap-3">
        <input
          type="number"
          min={18}
          max={100}
          value={draft.ageInterestMin}
          onChange={(e) => update({ ageInterestMin: Number(e.target.value) })}
          className="h-12 w-20 rounded-xl border border-border bg-surface text-center text-lg font-bold outline-none"
        />
        <span className="text-muted">—</span>
        <input
          type="number"
          min={18}
          max={100}
          value={draft.ageInterestMax}
          onChange={(e) => update({ ageInterestMax: Number(e.target.value) })}
          className="h-12 w-20 rounded-xl border border-border bg-surface text-center text-lg font-bold outline-none"
        />
      </div>

      <p className="mt-8 text-sm font-semibold text-muted">{t('Distância máxima')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {DISTANCE_OPTIONS.map((option) => (
          <Chip
            key={option.value}
            selected={draft.maxDistanceKm === option.value}
            onClick={() => update({ maxDistanceKm: option.value })}
          >
            {t(option.label)}
          </Chip>
        ))}
      </div>
    </PreferencesLayout>
  );
}
