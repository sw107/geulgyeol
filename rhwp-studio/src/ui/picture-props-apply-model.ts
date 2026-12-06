import type { CellPathLike, PictureProperties, ShapeProperties } from '@/core/types';
import { hexToColorRef } from './color-ref.ts';

export type PicturePropsObjectType = 'image' | 'shape' | 'line' | 'group' | 'ole';

export type PicturePropsPatch = Record<string, unknown>;

export interface PicturePropsApplyTargetContext {
  sec: number;
  para: number;
  ci: number;
  headerFooter?: {
    outerParaIdx: number;
    outerControlIdx: number;
  };
  cellPath?: CellPathLike;
  innerControlIdx: number;
}

export type PicturePropsApplyTarget =
  | {
      kind: 'cell-shape';
      sec: number;
      para: number;
      cellPath: CellPathLike;
      innerControlIdx: number;
    }
  | {
      kind: 'body-shape';
      sec: number;
      para: number;
      ci: number;
    }
  | {
      kind: 'header-footer-picture';
      sec: number;
      outerParaIdx: number;
      outerControlIdx: number;
      para: number;
      ci: number;
    }
  | {
      kind: 'cell-picture';
      sec: number;
      para: number;
      cellPath: CellPathLike;
      innerControlIdx: number;
    }
  | {
      kind: 'body-picture';
      sec: number;
      para: number;
      ci: number;
    };

interface RawRotationControl {
  value: string;
  disabled: boolean;
}

interface RawFlipControl {
  value: boolean;
  disabled: boolean;
}

interface RawBoxValues {
  left: string;
  top: string;
  right: string;
  bottom: string;
}

export interface PicturePropsApplyForm {
  common: {
    sizeProtect: boolean;
    width: string;
    height: string;
    treatAsChar: boolean;
    textWrap: string;
    horzRelTo: string;
    horzAlign: string;
    horzOffset: string;
    vertRelTo: string;
    vertAlign: string;
    vertOffset: string;
    restrictInPage: boolean;
    allowOverlap: boolean;
    description: string;
  };
  transform: {
    rotation?: RawRotationControl;
    horzFlip?: RawFlipControl;
    vertFlip?: RawFlipControl;
  };
  outerMargin: {
    left?: string;
    top?: string;
    right?: string;
    bottom?: string;
  };
  caption: {
    present: boolean;
    activeIndex: number;
    size: string;
    gap: string;
    includeMargin: boolean;
  };
  line: {
    color?: string;
    width?: string;
    type?: string;
    end?: string;
    arrowStart?: string;
    arrowEnd?: string;
    arrowStartSize?: string;
    arrowEndSize?: string;
  };
  shapeTextBox: {
    marginLeft?: string;
    marginTop?: string;
    marginRight?: string;
    marginBottom?: string;
    verticalAlign?: string;
  };
  shapeCorner: {
    customChecked: boolean;
    customValue?: string;
    activeIndex: number;
  };
  shapeFill: {
    solidChecked?: boolean;
    gradientChecked?: boolean;
    solidColors?: { face: string; pattern: string };
    patternType?: string;
    gradientColors?: {present: boolean; editable: boolean; start: string; end: string};
    gradientType?: string;
    gradientAngle?: string;
    gradientCenterX?: string;
    gradientCenterY?: string;
    gradientBlur?: string;
    transparency?: string;
  };
  shapeShadow: {
    present: boolean;
    activeIndex: number;
    color: string;
    offsetX: string;
    offsetY: string;
    transparency?: string;
    transparencyEditable?: boolean;
  };
  arcOutline?: {present: boolean; activeIndex: number; editable: boolean};
  pictureBorderTransparency?: {present: boolean; value: string; editable: boolean};
  image: {
    scale?: { x: string; y: string };
    crop?: RawBoxValues;
    padding?: RawBoxValues;
    effectControlsPresent: boolean;
    selectedEffect?: string;
    brightness?: string;
    contrast?: string;
    transparency?: string;
  };
}

const HWP_PER_MM = 7200 / 25.4;

function numberOr(raw: string | undefined, fallback: number): number {
  return parseFloat(raw ?? '') || fallback;
}

function integerOr(raw: string | undefined, fallback: number): number {
  return parseInt(raw ?? '') || fallback;
}

function mmToHwp(raw: string | undefined): number {
  return Math.round(numberOr(raw, 0) * HWP_PER_MM);
}

function addChanged(
  patch: PicturePropsPatch,
  key: string,
  next: unknown,
  current: unknown,
): void {
  if (next !== current) patch[key] = next;
}

function addAlways(patch: PicturePropsPatch, key: string, value: unknown): void {
  patch[key] = value;
}

function addChangedMm(patch: PicturePropsPatch, key: string, raw: string | undefined, current: number): void {
  const value = raw?.trim();
  if (!value || !Number.isFinite(Number(value))) return;
  if (Number(value) === Number((current * 25.4 / 7200).toFixed(2))) return;
  addChanged(patch, key, mmToHwp(value), current);
}

function captionFromGrid(index: number): { direction: string; vertAlign: string } {
  const column = index % 3;
  const row = Math.floor(index / 3);
  if (column === 0) {
    return { direction: 'Left', vertAlign: row === 0 ? 'Top' : row === 1 ? 'Center' : 'Bottom' };
  }
  if (column === 2) {
    return { direction: 'Right', vertAlign: row === 0 ? 'Top' : row === 1 ? 'Center' : 'Bottom' };
  }
  return { direction: row <= 1 ? 'Top' : 'Bottom', vertAlign: 'Top' };
}

function appendCommonSize(
  patch: PicturePropsPatch,
  props: PictureProperties,
  form: PicturePropsApplyForm['common'],
): void {
  addChanged(patch, 'sizeProtect', form.sizeProtect, props.sizeProtect ?? false);
  if (form.sizeProtect) return;
  // An empty/incomplete number field is not a request to erase geometry.
  for (const key of ['width', 'height'] as const) {
    const raw = form[key].trim();
    if (raw === '' || !Number.isFinite(Number(raw))) continue;
    // Preserve HWPUNIT precision when the displayed dimension was not edited.
    if (Number(raw) === Number((props[key] * 25.4 / 7200).toFixed(2))) continue;
    addChanged(patch, key, Math.max(0, mmToHwp(raw)), props[key]);
  }
}

function appendCommonPosition(
  patch: PicturePropsPatch,
  props: PictureProperties,
  form: PicturePropsApplyForm['common'],
): void {
  addChanged(patch, 'treatAsChar', form.treatAsChar, props.treatAsChar);
  if (form.treatAsChar) return;

  const textWrap = form.horzRelTo === 'TakePlace' ? 'TopAndBottom' : form.textWrap;
  addChanged(patch, 'textWrap', textWrap, props.textWrap);
  if (form.horzRelTo !== 'TakePlace') {
    addChanged(patch, 'horzRelTo', form.horzRelTo, props.horzRelTo);
  }
  addChanged(patch, 'horzAlign', form.horzAlign, props.horzAlign);
  addChangedMm(patch, 'horzOffset', form.horzOffset, props.horzOffset);
  addChanged(patch, 'vertRelTo', form.vertRelTo, props.vertRelTo);
  addChanged(patch, 'vertAlign', form.vertAlign, props.vertAlign);
  addChangedMm(patch, 'vertOffset', form.vertOffset, props.vertOffset);
  addChanged(patch, 'restrictInPage', form.restrictInPage, props.restrictInPage ?? true);
  addChanged(patch, 'allowOverlap', form.allowOverlap, props.allowOverlap ?? false);
}

function appendTransform(
  patch: PicturePropsPatch,
  props: Pick<PictureProperties, 'rotationAngle' | 'horzFlip' | 'vertFlip'> | ShapeProperties,
  form: PicturePropsApplyForm['transform'],
): void {
  if (form.rotation && !form.rotation.disabled) {
    addChanged(patch, 'rotationAngle', integerOr(form.rotation.value, 0), props.rotationAngle ?? 0);
  }
  if (form.horzFlip && !form.horzFlip.disabled) {
    addChanged(patch, 'horzFlip', form.horzFlip.value, Boolean(props.horzFlip));
  }
  if (form.vertFlip && !form.vertFlip.disabled) {
    addChanged(patch, 'vertFlip', form.vertFlip.value, Boolean(props.vertFlip));
  }
}

function appendOuterMargin(
  patch: PicturePropsPatch,
  props: PictureProperties,
  form: PicturePropsApplyForm['outerMargin'],
): void {
  addChangedMm(patch, 'outerMarginLeft', form.left, props.outerMarginLeft ?? 0);
  addChangedMm(patch, 'outerMarginRight', form.right, props.outerMarginRight ?? 0);
  addChangedMm(patch, 'outerMarginTop', form.top, props.outerMarginTop ?? 0);
  addChangedMm(patch, 'outerMarginBottom', form.bottom, props.outerMarginBottom ?? 0);
}

function appendCaption(
  patch: PicturePropsPatch,
  form: PicturePropsApplyForm['caption'],
): void {
  if (!form.present) return;
  const hasCaption = form.activeIndex >= 0 && form.activeIndex !== 4;
  addAlways(patch, 'hasCaption', hasCaption);
  if (!hasCaption) return;

  const caption = captionFromGrid(form.activeIndex);
  addAlways(patch, 'captionDirection', caption.direction);
  addAlways(patch, 'captionVertAlign', caption.vertAlign);
  addAlways(patch, 'captionWidth', mmToHwp(form.size));
  addAlways(patch, 'captionSpacing', mmToHwp(form.gap));
  addAlways(patch, 'captionIncludeMargin', form.includeMargin);
}

function appendBorder(
  patch: PicturePropsPatch,
  props: Pick<PictureProperties, 'borderColor' | 'borderWidth'> | ShapeProperties,
  form: PicturePropsApplyForm['line'],
  preserveDisplayedColor = false,
): void {
  if (form.color !== undefined && (!preserveDisplayedColor
    || hexToColorRef(form.color) !== ((props.borderColor ?? 0) & 0x00ffffff))) {
    addChanged(patch, 'borderColor', hexToColorRef(form.color), props.borderColor ?? 0);
  }
  addChangedMm(patch, 'borderWidth', form.width, props.borderWidth ?? 0);
}

function appendShapeLine(
  patch: PicturePropsPatch,
  props: ShapeProperties,
  form: PicturePropsApplyForm['line'],
  includeArrows: boolean,
  preserveDisplayedColor = false,
): void {
  appendBorder(patch, props, form, preserveDisplayedColor);
  if (form.type !== undefined) addChanged(patch, 'lineType', integerOr(form.type, 0), props.lineType ?? 1);
  if (form.end !== undefined) addChanged(patch, 'lineEndShape', integerOr(form.end, 0), props.lineEndShape ?? 0);
  if (!includeArrows) return;
  if (form.arrowStart !== undefined) addChanged(patch, 'arrowStart', integerOr(form.arrowStart, 0), props.arrowStart ?? 0);
  if (form.arrowEnd !== undefined) addChanged(patch, 'arrowEnd', integerOr(form.arrowEnd, 0), props.arrowEnd ?? 0);
  if (form.arrowStartSize !== undefined) addChanged(patch, 'arrowStartSize', integerOr(form.arrowStartSize, 0), props.arrowStartSize ?? 0);
  if (form.arrowEndSize !== undefined) addChanged(patch, 'arrowEndSize', integerOr(form.arrowEndSize, 0), props.arrowEndSize ?? 0);
}

function appendShapeTextBox(
  patch: PicturePropsPatch,
  props: ShapeProperties,
  form: PicturePropsApplyForm['shapeTextBox'],
  preserveDisplay = false,
): void {
  if (preserveDisplay) addChangedMm(patch, 'tbMarginLeft', form.marginLeft, props.tbMarginLeft ?? 0);
  else addChanged(patch, 'tbMarginLeft', mmToHwp(form.marginLeft), props.tbMarginLeft ?? 0);
  if (preserveDisplay) addChangedMm(patch, 'tbMarginRight', form.marginRight, props.tbMarginRight ?? 0);
  else addChanged(patch, 'tbMarginRight', mmToHwp(form.marginRight), props.tbMarginRight ?? 0);
  if (preserveDisplay) addChangedMm(patch, 'tbMarginTop', form.marginTop, props.tbMarginTop ?? 0);
  else addChanged(patch, 'tbMarginTop', mmToHwp(form.marginTop), props.tbMarginTop ?? 0);
  if (preserveDisplay) addChangedMm(patch, 'tbMarginBottom', form.marginBottom, props.tbMarginBottom ?? 0);
  else addChanged(patch, 'tbMarginBottom', mmToHwp(form.marginBottom), props.tbMarginBottom ?? 0);
  addChanged(patch, 'tbVerticalAlign', form.verticalAlign ?? 'Top', props.tbVerticalAlign ?? 'Top');
}

function appendShapeCorner(
  patch: PicturePropsPatch,
  props: ShapeProperties,
  form: PicturePropsApplyForm['shapeCorner'],
): void {
  let roundRate = 0;
  if (form.customChecked && form.customValue !== undefined) {
    roundRate = integerOr(form.customValue, 0);
  } else if (form.activeIndex === 1) {
    roundRate = 20;
  } else if (form.activeIndex === 2) {
    roundRate = 50;
  }
  addChanged(patch, 'roundRate', roundRate, props.roundRate ?? 0);
}

function shapeFillType(form: PicturePropsApplyForm['shapeFill']): string {
  if (form.solidChecked) return 'solid';
  if (form.gradientChecked) return 'gradient';
  return 'none';
}

function appendSolidFill(
  patch: PicturePropsPatch,
  form: PicturePropsApplyForm['shapeFill'],
  props: ShapeProperties,
): void {
  if (!form.solidColors) return;
  const activating = props.fillType !== 'solid';
  // The color picker displays only RGB. Retain CLR_NONE/upper-byte data when
  // its displayed value was not edited; selecting solid from none is explicit.
  const face = hexToColorRef(form.solidColors.face);
  const pattern = hexToColorRef(form.solidColors.pattern);
  if (activating || props.fillBgColor === undefined || face !== (props.fillBgColor & 0xffffff)) addAlways(patch, 'fillBgColor', face);
  if (activating || props.fillPatColor === undefined || pattern !== (props.fillPatColor & 0xffffff)) addAlways(patch, 'fillPatColor', pattern);
  if (form.patternType !== undefined) {
    const next = integerOr(form.patternType, -1);
    if (activating || props.fillPatType === undefined || (next !== props.fillPatType && !(next <= 0 && props.fillPatType <= 0))) addAlways(patch, 'fillPatType', next);
  }
}

function appendGradientColors(patch: PicturePropsPatch, props: ShapeProperties, form: PicturePropsApplyForm['shapeFill']): void {
  const f=form.gradientColors!;
  const parse=(raw: string)=>{if (!/^#[0-9a-f]{6}$/i.test(raw)) throw new Error('그러데이션 색을 선택해 주세요.');return hexToColorRef(raw);};
  const start=parse(f.start),end=parse(f.end),colors=props.gradientColors;
  const oldStart=colors?.[0]??0xffffff,oldEnd=colors?.[colors.length-1]??0;
  if (f.editable && props.shapeGradientColorsSupported===true && form.gradientAngle!==undefined && !form.gradientAngle.trim()) throw new Error('기울임을 입력해 주세요.');
  const angle=Number(form.gradientAngle??props.gradientAngle??90),oldAngle=props.gradientAngle??90;
  const activate=props.fillType!=='gradient';
  const changed=activate||start!==(oldStart&0xffffff)||end!==(oldEnd&0xffffff)||angle!==oldAngle;
  if (!changed) return;
  if (!f.editable||props.shapeGradientColorsSupported!==true) throw new Error('현재 도형의 그러데이션 색은 편집할 수 없습니다.');
  if (!Number.isInteger(angle)||angle<0||angle>359) throw new Error('기울임은 0~359도 정수로 입력하세요.');
  const next: Record<string, unknown>={};
  if (activate) next.activate=true;
  if (activate||start!==(oldStart&0xffffff))next.startColor=start;
  if (activate||end!==(oldEnd&0xffffff))next.endColor=end;
  if (activate||angle!==oldAngle)next.angle=angle;
  patch.shapeGradient=next;
}

function appendGradientFill(
  patch: PicturePropsPatch,
  form: PicturePropsApplyForm['shapeFill'],
): void {
  if (form.gradientType !== undefined) addAlways(patch, 'gradientType', integerOr(form.gradientType, 1));
  if (form.gradientAngle !== undefined) addAlways(patch, 'gradientAngle', integerOr(form.gradientAngle, 0));
  if (form.gradientCenterX !== undefined) addAlways(patch, 'gradientCenterX', integerOr(form.gradientCenterX, 0));
  if (form.gradientCenterY !== undefined) addAlways(patch, 'gradientCenterY', integerOr(form.gradientCenterY, 0));
  if (form.gradientBlur !== undefined) addAlways(patch, 'gradientBlur', integerOr(form.gradientBlur, 0));
}

function appendShapeFill(
  patch: PicturePropsPatch,
  props: ShapeProperties,
  form: PicturePropsApplyForm['shapeFill'],
  preserveUnchangedDisplay = false,
): void {
  const fillType = shapeFillType(form);
  if (fillType === 'gradient' && form.gradientColors?.present) {
    // Retained type/centers/blur/step-center/stops are not template control defaults.
    appendGradientColors(patch, props, form);
    if (form.transparency !== undefined && Number(form.transparency) !== Math.round((props.fillAlpha ?? 0) * 100 / 255)) {
      const percent=Number(form.transparency);
      if (!Number.isInteger(percent)||percent<0||percent>100) throw new Error('투명도는 0~100% 정수로 입력하세요.');
      addChanged(patch,'fillAlpha',Math.round(percent*255/100),props.fillAlpha);
    }
    return;
  }
  addChanged(patch, 'fillType', fillType, props.fillType ?? 'none');
  if (fillType === 'solid') appendSolidFill(patch, form, props);
  if (fillType === 'gradient') appendGradientFill(patch, form);
  if (form.transparency !== undefined && (fillType === 'solid' || fillType === 'gradient')) {
    // A shadow-only operation must not normalize an unopened fill control.
    if (!preserveUnchangedDisplay || Number(form.transparency) !== Math.round((props.fillAlpha ?? 0) * 100 / 255)) {
      addAlways(patch, 'fillAlpha', Math.round(integerOr(form.transparency, 0) * 255 / 100));
    }
  }
}

function appendShapeShadow(
  patch: PicturePropsPatch,
  props: ShapeProperties,
  form: PicturePropsApplyForm['shapeShadow'],
): void {
  if (!form.present) return;
  const shadowType = form.activeIndex > 0 ? form.activeIndex : 0;
  addChanged(patch, 'shadowType', shadowType, props.shadowType);
  if (shadowType > 0) {
    // Match the dialog's display precision before converting back to HU or
    // dropping preserved COLORREF flags on an unrelated transparency edit.
    if (props.shadowColor === undefined || (props.shadowColor & 0x00ffffff) !== hexToColorRef(form.color)) {
      addAlways(patch, 'shadowColor', hexToColorRef(form.color));
    }
    for (const [key, raw] of [['shadowOffsetX', form.offsetX], ['shadowOffsetY', form.offsetY]] as const) {
      const current = props[key];
      if (current === undefined || Number(raw) !== Number((current * 25.4 / 7200).toFixed(1))) {
        addChanged(patch, key, mmToHwp(raw), current);
      }
    }
  } else {
    if (props.shadowType !== 0) {
      addAlways(patch, 'shadowOffsetX', 0);
      addAlways(patch, 'shadowOffsetY', 0);
    }
  }
  if (form.transparencyEditable && props.shadowTransparencySupported === true
    && shadowType === 1 && props.shadowType === 1 && form.transparency !== undefined) {
    const raw = form.transparency.trim(), percent = Number(raw);
    if (!raw || !Number.isInteger(percent) || percent < 0 || percent > 100) {
      throw new Error('그림자 투명도를 0~100의 정수로 입력해 주세요.');
    }
    if (percent !== Math.round((props.shadowAlpha ?? 0) * 100 / 255)) {
      addChanged(patch, 'shadowAlpha', Math.round(percent * 255 / 100), props.shadowAlpha);
    }
  }
}

function appendOlePatch(
  patch: PicturePropsPatch,
  props: PictureProperties,
  shapeProps: ShapeProperties,
  form: PicturePropsApplyForm,
): void {
  appendOuterMargin(patch, props, form.outerMargin);
  appendCaption(patch, form.caption);
  appendShapeLine(patch, shapeProps, form.line, false);
}

function appendNonOleShapePatch(
  patch: PicturePropsPatch,
  shapeProps: ShapeProperties,
  form: PicturePropsApplyForm,
): void {
  const arcEditable=shapeProps.arcOutlineTypeSupported === true && form.arcOutline?.editable === true;
  const preserveDisplay=form.shapeFill.gradientColors?.present === true || arcEditable || (shapeProps.shadowTransparencySupported === true && form.shapeShadow.transparencyEditable === true);
  if (arcEditable && form.arcOutline?.present) {
    const kind=form.arcOutline.activeIndex;
    if (!Number.isInteger(kind) || kind < 0 || kind > 2) throw new Error('호 경계선을 선택해 주세요.');
    addChanged(patch,'arcType',kind,shapeProps.arcType);
  }
  appendShapeTextBox(patch, shapeProps, form.shapeTextBox, preserveDisplay);
  appendTransform(patch, shapeProps, form.transform);
  appendShapeLine(patch, shapeProps, form.line, true,
    preserveDisplay);
  appendShapeCorner(patch, shapeProps, form.shapeCorner);
  appendShapeFill(patch, shapeProps, form.shapeFill,
    preserveDisplay);
  appendShapeShadow(patch, shapeProps, form.shapeShadow);
}

function appendImageScale(
  patch: PicturePropsPatch,
  props: PictureProperties,
  form: PicturePropsApplyForm,
): void {
  if (form.common.sizeProtect || !form.image.scale || !(props.originalWidth > 0)) return;
  const scaleX = Math.max(1, Math.min(1000, numberOr(form.image.scale.x, 100)));
  const scaleY = Math.max(1, Math.min(1000, numberOr(form.image.scale.y, 100)));
  const width = Math.round(props.originalWidth * scaleX / 100);
  const height = Math.round(props.originalHeight * scaleY / 100);
  // The dialog populates these fields to two decimals, even on an unopened
  // image tab. Unchanged scale fields must not overwrite explicit size edits
  // or introduce rounding drift when applying unrelated properties.
  const initialX = Number(((props.width / props.originalWidth) * 100).toFixed(2));
  const initialY = Number(((props.height / props.originalHeight) * 100).toFixed(2));
  if (form.image.scale.x.trim() !== '' && Number.isFinite(Number(form.image.scale.x)) && Number(form.image.scale.x) !== initialX) addChanged(patch, 'width', width, props.width);
  if (form.image.scale.y.trim() !== '' && Number.isFinite(Number(form.image.scale.y)) && Number(form.image.scale.y) !== initialY) addChanged(patch, 'height', height, props.height);
}

function appendImageBox(
  patch: PicturePropsPatch,
  values: RawBoxValues | undefined,
  keys: readonly [string, string, string, string],
  current: readonly [number, number, number, number],
): void {
  if (!values) return;
  const sides = ['left', 'top', 'right', 'bottom'] as const;
  sides.forEach((side, i) => {
    const raw = values[side]?.trim() ?? '';
    if (raw === '' || !Number.isFinite(Number(raw))) return;
    // The dialog displays two decimal mm places. Unchanged display values
    // must not quantize the original HWP coordinates on unrelated edits.
    const displayed = Number((current[i] * 25.4 / 7200).toFixed(2));
    if (Number(raw) === displayed) return;
    addChanged(patch, keys[i], Math.max(0, mmToHwp(raw)), current[i]);
  });
}

function appendImageEffects(
  patch: PicturePropsPatch,
  props: PictureProperties,
  form: PicturePropsApplyForm['image'],
): void {
  if (form.effectControlsPresent && form.selectedEffect !== undefined) {
    const effect = form.selectedEffect === 'Original' ? 'RealPic' : form.selectedEffect;
    addChanged(patch, 'effect', effect, props.effect ?? 'RealPic');
  }
  if (form.brightness !== undefined) {
    const brightness = Math.max(-100, Math.min(100, integerOr(form.brightness, 0)));
    addChanged(patch, 'brightness', brightness, props.brightness ?? 0);
  }
  if (form.contrast !== undefined) {
    const contrast = Math.max(-100, Math.min(100, integerOr(form.contrast, 0)));
    addChanged(patch, 'contrast', contrast, props.contrast ?? 0);
  }
  if (form.transparency !== undefined) {
    const transparency = Math.max(0, Math.min(100, integerOr(form.transparency, 0)));
    addChanged(patch, 'transparency', transparency, props.transparency ?? 0);
  }
}

function appendImagePatch(
  patch: PicturePropsPatch,
  props: PictureProperties,
  form: PicturePropsApplyForm,
): void {
  appendTransform(patch, props, form.transform);
  appendOuterMargin(patch, props, form.outerMargin);
  const preserveBorderDisplay = props.pictureBorderTransparencySupported === true
    && form.pictureBorderTransparency?.present === true;
  const borderEditable = preserveBorderDisplay && form.pictureBorderTransparency?.editable === true;
  if (form.pictureBorderTransparency?.present
    && Number(form.pictureBorderTransparency.value) !== Math.round((props.borderTransparency ?? 0) * 100 / 255)
    && !borderEditable) throw new Error('현재 그림의 테두리 투명도는 편집할 수 없습니다.');
  appendCaption(patch, form.caption);
  if (preserveBorderDisplay && form.caption.present) {
    const align = props.captionVertAlign === 'Center' ? 1 : props.captionVertAlign === 'Bottom' ? 2 : 0;
    const initialGrid = !props.hasCaption ? 4 : props.captionDirection === 'Left' ? align * 3
      : props.captionDirection === 'Right' ? align * 3 + 2 : props.captionDirection === 'Bottom' ? 7 : 1;
    if (form.caption.activeIndex === initialGrid) {
      delete patch.hasCaption; delete patch.captionDirection; delete patch.captionVertAlign;
    }
    for (const key of ['hasCaption', 'captionDirection', 'captionVertAlign', 'captionIncludeMargin'] as const) {
      if (patch[key] === props[key]) delete patch[key];
    }
    for (const [key, raw] of [['captionWidth', form.caption.size], ['captionSpacing', form.caption.gap]] as const) {
      if (Number(raw) === Number(((props[key] ?? 0) * 25.4 / 7200).toFixed(2))) delete patch[key];
    }
  }
  appendBorder(patch, props, form.line, preserveBorderDisplay);
  if (borderEditable && form.pictureBorderTransparency?.present) {
    const raw = form.pictureBorderTransparency.value.trim(), percent = Number(raw);
    if (!/^\d+(?:\.0+)?$/.test(raw) || !Number.isInteger(percent) || percent < 0 || percent > 100) {
      throw new Error('그림 테두리 투명도는 0~100% 정수로 입력하세요.');
    }
    // Preserve an imported byte1 displayed as0, and every other rounded byte.
    if (percent !== Math.round((props.borderTransparency ?? 0) * 100 / 255)) {
      addChanged(patch, 'borderTransparency', Math.round(percent * 255 / 100), props.borderTransparency);
    }
  }
  appendImageScale(patch, props, form);
  appendImageBox(
    patch,
    form.image.crop,
    ['cropLeft', 'cropTop', 'cropRight', 'cropBottom'],
    [props.cropLeft ?? 0, props.cropTop ?? 0, props.cropRight ?? 0, props.cropBottom ?? 0],
  );
  appendImageBox(
    patch,
    form.image.padding,
    ['paddingLeft', 'paddingTop', 'paddingRight', 'paddingBottom'],
    [props.paddingLeft ?? 0, props.paddingTop ?? 0, props.paddingRight ?? 0, props.paddingBottom ?? 0],
  );
  appendImageEffects(patch, props, form.image);
}

export function buildPicturePropsPatch(
  objectType: PicturePropsObjectType,
  props: PictureProperties,
  shapeProps: ShapeProperties | null,
  form: PicturePropsApplyForm,
): PicturePropsPatch {
  const patch: PicturePropsPatch = {};
  appendCommonSize(patch, props, form.common);
  appendCommonPosition(patch, props, form.common);
  addChanged(patch, 'description', form.common.description, props.description);

  if (objectType === 'image') {
    appendImagePatch(patch, props, form);
  } else if (shapeProps) {
    if (objectType === 'ole') appendOlePatch(patch, props, shapeProps, form);
    else appendNonOleShapePatch(patch, shapeProps, form);
  }
  return patch;
}

export function resolvePicturePropsApplyTarget(
  objectType: PicturePropsObjectType,
  context: PicturePropsApplyTargetContext,
): PicturePropsApplyTarget {
  if (objectType !== 'image') {
    if (context.cellPath) {
      return {
        kind: 'cell-shape',
        sec: context.sec,
        para: context.para,
        cellPath: context.cellPath,
        innerControlIdx: context.innerControlIdx,
      };
    }
    return {
      kind: 'body-shape',
      sec: context.sec,
      para: context.para,
      ci: context.ci,
    };
  }

  if (context.headerFooter) {
    return {
      kind: 'header-footer-picture',
      sec: context.sec,
      outerParaIdx: context.headerFooter.outerParaIdx,
      outerControlIdx: context.headerFooter.outerControlIdx,
      para: context.para,
      ci: context.ci,
    };
  }
  if (context.cellPath) {
    return {
      kind: 'cell-picture',
      sec: context.sec,
      para: context.para,
      cellPath: context.cellPath,
      innerControlIdx: context.innerControlIdx,
    };
  }
  return {
    kind: 'body-picture',
    sec: context.sec,
    para: context.para,
    ci: context.ci,
  };
}
