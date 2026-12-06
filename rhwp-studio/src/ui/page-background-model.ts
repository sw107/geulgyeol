import type { PageBorderFillSettings, PageGradientFill } from '../core/types';

export interface PageBackgroundForm {
  mode: 'none' | 'solid' | 'gradient' | 'preserve';
  color: string;
  patternColor: string;
  patternType: string;
  gradientStart: string;
  gradientEnd: string;
  gradientAngle: string;
}

function editableGradient(gradient: PageGradientFill | undefined): boolean {
  return !!gradient && gradient.gradientType === 1 && [0, 90].includes(gradient.angle)
    && gradient.colors.length === 2 && gradient.centerX === 0 && gradient.centerY === 0
    && gradient.blur === 100 && gradient.stepCenter === 50 && gradient.alpha === 0
    && gradient.positions.length === 0;
}

/** Complex imported brushes are retained until the user explicitly replaces them. */
export function pageBackgroundForm(settings: Pick<PageBorderFillSettings,
  'fillType' | 'fillColor' | 'patternColor' | 'patternType' | 'gradient'>): PageBackgroundForm {
  const gradient = editableGradient(settings.gradient) ? settings.gradient : undefined;
  return {
    mode: settings.fillType === 'solid' ? 'solid' : settings.fillType === 'none' ? 'none'
      : settings.fillType === 'gradient' && gradient ? 'gradient' : 'preserve',
    color: settings.fillColor || '#ffffff',
    patternColor: settings.patternColor || '#000000',
    patternType: String(settings.patternType ?? 0),
    gradientStart: gradient?.colors[0] ?? '#ffffff',
    gradientEnd: gradient?.colors[1] ?? '#000000',
    gradientAngle: String(gradient?.angle ?? 90),
  };
}

export function buildPageBackgroundPatch(
  initial: PageBackgroundForm,
  current: PageBackgroundForm,
  supportsLinearGradient: boolean,
): Partial<PageBorderFillSettings> {
  if (JSON.stringify(initial) === JSON.stringify(current) || current.mode === 'preserve') return {};
  if (current.mode === 'none') return { fillType: 'none' };
  if (current.mode === 'solid') return {
    fillType: 'solid', fillColor: current.color, patternColor: current.patternColor,
    patternType: parseInt(current.patternType, 10),
  };
  if (!supportsLinearGradient || !['0', '90'].includes(current.gradientAngle)
    || !/^#[\da-f]{6}$/i.test(current.gradientStart) || !/^#[\da-f]{6}$/i.test(current.gradientEnd)) {
    throw new Error('이 환경에서는 선택한 그러데이션 배경을 적용할 수 없습니다.');
  }
  return {
    fillType: 'gradient',
    gradient: {
      gradientType: 1, angle: Number(current.gradientAngle), centerX: 0, centerY: 0,
      blur: 100, stepCenter: 50, colors: [current.gradientStart, current.gradientEnd], positions: [], alpha: 0,
    },
  };
}
