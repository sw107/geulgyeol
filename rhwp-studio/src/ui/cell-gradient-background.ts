import type { CommandServices } from '../command/types';
import type { CellProperties, PageBorderFillSettings, TableProperties } from '../core/types';
import type { WasmBridge } from '../core/wasm-bridge';
import { pageBackgroundForm, buildPageBackgroundPatch } from './page-background-model';
import type { PageBackgroundForm } from './page-background-model';

interface GradientScope {
  kind: 'cell' | 'table';
  target: { sec: number; ppi: number; ci: number };
  applyMode?: 'each' | 'asOne';
  hasSelectionRange?: boolean;
  scope?: string;
}

export function cellGradientAllowed(services: CommandServices | undefined,
  settings: Pick<CellProperties, 'supportsCellLinearGradient'>, scope: GradientScope,
  methodsAvailable: boolean): boolean {
  if (!methodsAvailable || settings.supportsCellLinearGradient !== true || !services) return false;
  const context = services.getContext();
  const input = services.getInputHandler();
  if (!input || !context.isEditable || context.isFormMode || context.inNestedTable
    || context.hasMultiCellSelection || !input.canEditRootTableBackground()) return false;
  if (scope.kind === 'cell') return input.isInBodyTableCell() && scope.applyMode === 'each'
    && !scope.hasSelectionRange && scope.scope === 'selected';
  const selected = input.getSelectedTableRef();
  return context.inTableObjectSelection && !!selected && (selected.cellPath?.length ?? 0) <= 1
    && selected.sec === scope.target.sec && selected.ppi === scope.target.ppi && selected.ci === scope.target.ci;
}

interface ExistingControls {
  none: HTMLInputElement;
  solid: HTMLInputElement;
  color: HTMLInputElement;
  patternColor: HTMLInputElement;
  patternType: HTMLSelectElement;
}

/** Shares the page fill value contract; owns only the new gradient controls. */
export class CellGradientControls {
  readonly element = document.createElement('div');
  readonly radio = document.createElement('input');
  readonly preserve = document.createElement('input');
  readonly start = document.createElement('input');
  readonly end = document.createElement('input');
  readonly direction = document.createElement('select');
  private preserveLabel = document.createElement('label');
  private initial!: PageBackgroundForm;
  private allowed = false;

  constructor(private existing: ExistingControls, private onChange: () => void) {
    this.element.style.cssText = 'display:grid;gap:8px;margin:8px 0';
    const label = document.createElement('label');
    this.radio.type = this.preserve.type = 'radio';
    this.radio.name = this.preserve.name = existing.none.name;
    label.append(this.radio, document.createTextNode(' 선형 그러데이션'));
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';
    for (const [value, text] of [['0', '세로'], ['90', '가로']]) {
      const option = document.createElement('option'); option.value = value; option.textContent = text;
      this.direction.appendChild(option);
    }
    this.direction.className = 'dialog-select'; this.direction.setAttribute('aria-label', '그러데이션 방향');
    for (const [control, name] of [[this.start, '그러데이션 시작 색'], [this.end, '그러데이션 끝 색']] as const) {
      control.type = 'color'; control.style.cssText = 'width:48px;height:24px'; control.setAttribute('aria-label', name);
    }
    row.append(this.direction, this.start, this.end);
    this.preserveLabel.append(this.preserve, document.createTextNode(' 기존 배경 유지 (이 창에서 편집하지 않는 배경)'));
    this.element.append(label, row, this.preserveLabel);
    const changed = () => { this.refresh(); this.onChange(); };
    for (const control of [existing.none, existing.solid, this.radio, this.preserve, this.direction]) control.addEventListener('change', changed);
    for (const control of [this.start, this.end, existing.color, existing.patternColor]) control.addEventListener('input', changed);
    this.setAllowed(false);
  }

  populate(properties: CellProperties | TableProperties, allowed: boolean): void {
    const form = pageBackgroundForm({ fillType: properties.fillType ?? 'none', fillColor: properties.fillColor ?? '#ffffff',
      patternColor: properties.patternColor ?? '#000000', patternType: properties.patternType ?? 0, gradient: properties.gradient });
    this.existing.none.checked = form.mode === 'none'; this.existing.solid.checked = form.mode === 'solid';
    this.radio.checked = form.mode === 'gradient'; this.preserve.checked = form.mode === 'preserve';
    this.existing.color.value = form.color; this.existing.patternColor.value = form.patternColor;
    this.existing.patternType.value = form.patternType;
    this.start.value = form.gradientStart; this.end.value = form.gradientEnd; this.direction.value = form.gradientAngle;
    this.preserveLabel.hidden = form.mode !== 'preserve';
    this.initial = this.form(); this.setAllowed(allowed);
  }

  get mode(): PageBackgroundForm['mode'] {
    return this.radio.checked ? 'gradient' : this.preserve.checked ? 'preserve' : this.existing.solid.checked ? 'solid' : 'none';
  }

  private form(): PageBackgroundForm {
    return { mode: this.mode, color: this.existing.color.value, patternColor: this.existing.patternColor.value,
      patternType: this.existing.patternType.value, gradientStart: this.start.value, gradientEnd: this.end.value,
      gradientAngle: this.direction.value };
  }

  patch(allowed: boolean): Partial<PageBorderFillSettings> {
    return buildPageBackgroundPatch(this.initial, this.form(), allowed);
  }

  setAllowed(allowed: boolean): void { this.allowed = allowed; this.refresh(); }

  private refresh(): void {
    this.radio.disabled = !this.allowed;
    for (const control of [this.start, this.end, this.direction]) control.disabled = !this.allowed || !this.radio.checked;
  }

  get preview(): string | undefined {
    if (this.mode !== 'gradient') return undefined;
    return `linear-gradient(${this.direction.value === '0' ? 'to bottom' : 'to right'}, ${this.start.value}, ${this.end.value})`;
  }
}

/** The outer editor operation is one undo entry. A temporary checkpoint also
 * restores the first stage if a later native operation rejects the combined edit. */
export function runCellGradientTransaction(wasm: Pick<WasmBridge, 'saveSnapshot' | 'restoreSnapshot' | 'discardSnapshot'>,
  ordinaryEdits: () => void, gradientEdit: () => void): void {
  const checkpoint = wasm.saveSnapshot();
  try { ordinaryEdits(); gradientEdit(); }
  catch (error) { wasm.restoreSnapshot(checkpoint); throw error; }
  finally { wasm.discardSnapshot(checkpoint); }
}
