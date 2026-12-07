export type ToastTone = 'ok' | 'err' | 'neutral';

export interface ToastMessage {
  id: number;
  text: string;
  tone: ToastTone;
}

let nextId = 1;
let timer: ReturnType<typeof setTimeout> | undefined;

export const toastState = $state<{ current: ToastMessage | null }>({ current: null });

export function toast(text: string, tone: ToastTone = 'neutral'): void {
  toastState.current = { id: nextId++, text, tone };
  if (timer) {
    clearTimeout(timer);
  }
  timer = setTimeout(() => {
    toastState.current = null;
  }, 2400);
}
