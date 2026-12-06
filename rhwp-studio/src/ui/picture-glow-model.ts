import type { PictureProperties } from '@/core/types';

export interface PictureGlowForm {
  editable: boolean;
  enabled: boolean;
  color: string;
  transparency: string;
  radiusPt: string;
}

export function pictureGlowForm(props: PictureProperties, editable: boolean): PictureGlowForm {
  const glow = props.glow;
  return { editable, enabled: Boolean(glow), color: glow?.color ?? '#ffff00',
    transparency: String(glow?.transparency ?? 20), radiusPt: String((glow?.radius ?? 600) / 100) };
}

export function buildPictureGlowPatch(props: PictureProperties, form: PictureGlowForm): Record<string, unknown> {
  if (!form.editable || props.pictureGlowSupported !== true) return {};
  if (!form.enabled) return props.glow ? { glow: null } : {};
  const color = form.color.toLowerCase();
  const transparency = Number(form.transparency), rawRadius = Number(form.radiusPt) * 100;
  const radius = Math.round(rawRadius);
  if (!/^#[0-9a-f]{6}$/.test(color) || !form.transparency.trim() || !form.radiusPt.trim()
    || !Number.isInteger(transparency) || transparency < 0 || transparency > 100
    || !Number.isFinite(rawRadius) || Math.abs(rawRadius - radius) > 1e-7 || radius < 50 || radius > 3000) {
    throw new Error('네온 색, 투명도(0~100%), 크기(0.5~30pt)를 확인해 주세요.');
  }
  const glow = { color, transparency, radius };
  return props.glow?.color.toLowerCase() === color && props.glow.transparency === transparency
    && props.glow.radius === radius ? {} : { glow };
}
