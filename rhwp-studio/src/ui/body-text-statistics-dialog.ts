import type { CommandServices } from '../command/types';
import { countBodyText } from '../core/body-text-statistics';

type StatisticsServices = Pick<CommandServices, 'wasm' | 'getInputHandler'>;
let activeDialog: BodyTextStatisticsDialog | null = null;

/** Close before document load/new transitions, without focusing the old editor. */
export function closeBodyTextStatistics(): void {
  activeDialog?.hide(false);
}

/** A fresh snapshot on each opening, without editing or serializing the document. */
export function showBodyTextStatistics(services: StatisticsServices): void {
  if (!services.wasm.hasLoadedDocument()) {
    activeDialog?.hide(false);
    return;
  }
  if (activeDialog?.isCurrent(services)) {
    activeDialog.focus();
    return;
  }
  activeDialog?.hide(false);
  new BodyTextStatisticsDialog(services).show();
}

/** Uses the document diagnostics modal's keyboard isolation and focus pattern. */
class BodyTextStatisticsDialog {
  private overlay: HTMLDivElement;
  private dialog: HTMLDivElement;
  private content: HTMLDivElement;
  private closeButton: HTMLButtonElement;
  private previousFocus: HTMLElement | null;
  private generation: number;

  constructor(private services: StatisticsServices) {
    this.generation = services.wasm.documentGeneration;
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.overlay = document.createElement('div');
    this.overlay.className = 'modal-overlay';
    this.dialog = document.createElement('div');
    this.dialog.className = 'dialog-wrap';
    this.dialog.style.cssText = 'width:480px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);display:flex;flex-direction:column';
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.setAttribute('aria-modal', 'true');
    this.dialog.setAttribute('aria-label', '본문 글자 수');
    const title = document.createElement('div');
    title.className = 'dialog-title';
    title.textContent = '본문 글자 수';
    title.style.cssText = 'flex:0 0 auto;cursor:default';
    this.dialog.appendChild(title);

    const content = this.content = document.createElement('div');
    content.className = 'dialog-body';
    content.tabIndex = 0;
    content.setAttribute('role', 'region');
    content.setAttribute('aria-label', '본문 글자 수 결과');
    content.style.cssText = 'padding:16px 20px;overflow:auto;min-height:0;line-height:1.6;overflow-wrap:anywhere';
    const paragraph = (text: string) => {
      const p = document.createElement('p');
      p.textContent = text;
      content.appendChild(p);
    };
    paragraph('창을 연 시점의 최상위 본문 문단만 집계합니다. 표(중첩 표 포함)·캡션·글상자·머리말/꼬리말·각주/미주 안의 글은 제외합니다.');
    try {
      const statistics = countBodyText(services.wasm);
      const list = document.createElement('dl');
      for (const [label, count] of [
        ['글자 수 (공백 포함)', statistics.charactersWithSpaces],
        ['글자 수 (공백 제외)', statistics.charactersWithoutSpaces],
        ['본문 문단 수', statistics.paragraphs],
      ] as const) {
        const term = document.createElement('dt');
        term.textContent = label;
        const value = document.createElement('dd');
        value.textContent = count.toLocaleString('ko-KR');
        list.append(term, value);
      }
      content.appendChild(list);
    } catch {
      paragraph('본문 글자 수를 집계하지 못했습니다. 창을 닫고 다시 열어 주세요.');
    }
    paragraph('Unicode 코드 포인트 단위로 셉니다. 결합 문자·조합 이모지는 보이는 한 글자와 다를 수 있습니다.');
    paragraph('문단 사이(구역 경계 포함)의 줄바꿈은 공백 포함 수에 1자씩 더하며 마지막 문단 뒤에는 더하지 않습니다. 빈 문단도 셉니다. 공백 제외 수는 스페이스·탭·줄바꿈·전각 공백 등의 공백 문자를 뺍니다.');
    this.dialog.appendChild(content);
    const footer = document.createElement('div');
    footer.className = 'dialog-footer';
    footer.style.flex = '0 0 auto';
    this.closeButton = document.createElement('button');
    this.closeButton.type = 'button';
    this.closeButton.className = 'dialog-btn dialog-btn-primary';
    this.closeButton.textContent = '닫기';
    this.closeButton.addEventListener('click', () => this.hide());
    footer.appendChild(this.closeButton);
    this.dialog.appendChild(footer);
    this.overlay.appendChild(this.dialog);
  }

  isCurrent(services: StatisticsServices = this.services): boolean {
    return services.wasm === this.services.wasm
      && this.generation === services.wasm.documentGeneration
      && services.wasm.hasLoadedDocument();
  }

  show(): void {
    activeDialog = this;
    document.body.appendChild(this.overlay);
    document.addEventListener('keydown', this.onKeyDown, true);
    document.addEventListener('focusin', this.onFocusIn);
    this.focus();
  }

  focus(): void {
    this.closeButton.focus();
  }

  hide(restoreFocus = true): void {
    document.removeEventListener('keydown', this.onKeyDown, true);
    document.removeEventListener('focusin', this.onFocusIn);
    this.overlay.remove();
    if (activeDialog === this) activeDialog = null;
    if (restoreFocus && this.isCurrent()) {
      if (this.previousFocus?.isConnected && this.previousFocus !== document.body
        && !this.previousFocus.closest('[inert]')) this.previousFocus.focus();
      else this.services.getInputHandler()?.focus();
    }
    this.previousFocus = null;
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    event.stopPropagation();
    if (!this.isCurrent()) {
      event.preventDefault();
      this.hide(false);
      return;
    }
    const plainKey = !event.ctrlKey && !event.metaKey && !event.altKey;
    // Preserve native keyboard scrolling of overflowing results, while keeping
    // every key inside the modal and away from editor shortcuts/text input.
    if (document.activeElement === this.content && plainKey
      && ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) return;
    event.preventDefault();
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Tab') {
      const targets: HTMLElement[] = [this.content, this.closeButton];
      const index = targets.indexOf(document.activeElement as HTMLElement);
      targets[(index + (event.shiftKey ? -1 : 1) + targets.length) % targets.length].focus();
    } else if (event.key === 'Escape'
      || ((event.key === 'Enter' || event.key === ' ') && plainKey
        && document.activeElement === this.closeButton)) this.hide();
  };

  private onFocusIn = (): void => {
    if (!this.isCurrent()) this.hide(false);
    else if (!this.dialog.contains(document.activeElement)) this.focus();
  };
}
