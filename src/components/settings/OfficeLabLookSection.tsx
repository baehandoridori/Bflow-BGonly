/**
 * 설정 › 실험 › 밤 사무실 — 밤 사무실 실험실의 도트 명암(명암 단 · 점 섞기). 한솔 계정에게만 보인다(canAccessOfficeLab).
 * 값은 이 PC 에만 기억하고(실험실과 같은 자리), 실험실을 다음에 열 때부터 쓴다.
 */
import { useState } from 'react';
import { FlaskConical, RotateCcw } from 'lucide-react';
import { SettingsSection } from './SettingsSection';
import { cn } from '@/utils/cn';
import { LAB_BANDS_MAX, LAB_DITHER_MAX, LAB_LOOK_DEFAULT, loadLabLook, saveLabLook } from '@/features/office-lab/labLook';

interface RowProps {
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  value: number;
  base: number;
  shown: string;
  baseShown: string;
  onChange: (value: number) => void;
}

function LookRow({ label, hint, min, max, step, value, base, shown, baseShown, onChange }: RowProps) {
  const basePct = ((base - min) / (max - min)) * 100;
  return (
    <div className="flex items-center gap-3">
      <div className="w-20 shrink-0">
        <span className="text-xs font-medium text-text-primary">{label}</span>
        <p className="text-[10px] text-text-secondary/50">{hint}</p>
      </div>
      <div className="flex-1 relative">
        <input
          type="range"
          min={min} max={max} step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={label}
          className="w-full h-1.5 cursor-pointer"
        />
        <div className="absolute top-[14px] w-px h-2 bg-accent-sub/60 pointer-events-none" style={{ left: `${basePct}%` }} />
        <div
          className="absolute top-[18px] -translate-x-1/2 text-[9px] text-accent-sub/70 pointer-events-none whitespace-nowrap"
          style={{ left: `${basePct}%` }}
        >
          기본 {baseShown}
        </div>
      </div>
      <span className={cn(
        'w-12 text-right text-xs font-mono tabular-nums',
        Math.abs(value - base) < 1e-6 ? 'text-text-secondary/50' : 'text-accent',
      )}>
        {shown}
      </span>
    </div>
  );
}

export function OfficeLabLookSection() {
  const [look, setLook] = useState(() => ({ ...LAB_LOOK_DEFAULT, ...loadLabLook() }));
  const isBase = look.bands === LAB_LOOK_DEFAULT.bands && Math.abs(look.dither - LAB_LOOK_DEFAULT.dither) < 1e-6;

  const change = (patch: { bands?: number; dither?: number }) => {
    setLook((prev) => ({ ...prev, ...patch }));
    saveLabLook(patch);
  };

  return (
    <SettingsSection
      icon={<FlaskConical size={18} className="text-accent" />}
      title="밤 사무실 — 도트 명암"
      action={
        !isBase ? (
          <button
            onClick={() => change({ bands: LAB_LOOK_DEFAULT.bands, dither: LAB_LOOK_DEFAULT.dither })}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-text-secondary hover:text-text-primary hover:bg-bg-border/30 transition-colors cursor-pointer"
          >
            <RotateCcw size={12} />
            기본값 복원
          </button>
        ) : null
      }
    >
      <p className="text-[11px] text-text-secondary/60 mb-5">
        빛의 밝기를 몇 단으로 끊을지, 단과 단 사이를 점으로 얼마나 섞을지 정해요. 이 PC 에만 기억하고, 실험실을 다음에 열 때부터 적용돼요.
      </p>
      <div className="space-y-6">
        <LookRow
          label="명암 단"
          hint="0 이면 매끈하게"
          min={0} max={LAB_BANDS_MAX} step={1}
          value={look.bands}
          base={LAB_LOOK_DEFAULT.bands}
          shown={look.bands === 0 ? '매끈' : String(look.bands)}
          baseShown={String(LAB_LOOK_DEFAULT.bands)}
          onChange={(bands) => change({ bands })}
        />
        <LookRow
          label="점 섞기"
          hint="많으면 점박이처럼"
          min={0} max={LAB_DITHER_MAX} step={0.05}
          value={look.dither}
          base={LAB_LOOK_DEFAULT.dither}
          shown={look.dither.toFixed(2)}
          baseShown={LAB_LOOK_DEFAULT.dither.toFixed(2)}
          onChange={(dither) => change({ dither })}
        />
      </div>
    </SettingsSection>
  );
}
