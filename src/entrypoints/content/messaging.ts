import { extensionApi } from '../../shared/browser';
import { appError, toAppError } from '../../shared/result';
import type {
  BroadcastMessage,
  MessageRequest,
  MessageResponse,
  MessageType,
} from '../../shared/protocol';

/** Typed request to the background. Never throws: transport failures become Results. */
export async function send<K extends MessageType>(
  type: K,
  request: MessageRequest<K>,
): Promise<MessageResponse<K>> {
  try {
    const response: unknown = await extensionApi().runtime.sendMessage({ type, ...request });
    if (typeof response !== 'object' || response === null || !('ok' in response)) {
      return {
        ok: false,
        error: appError('unknown', 'The background worker did not answer'),
      };
    }
    return response as MessageResponse<K>;
  } catch (cause) {
    return { ok: false, error: toAppError(cause, 'unknown') };
  }
}

/** Subscribes to background broadcasts; returns an unsubscribe function. */
export function onBroadcast(handler: (message: BroadcastMessage) => void): () => void {
  const listener = (raw: unknown) => {
    if (typeof raw === 'object' && raw !== null && (raw as { type?: unknown }).type === 'SettingsChanged') {
      handler(raw as BroadcastMessage);
    }
  };
  extensionApi().runtime.onMessage.addListener(listener);
  return () => extensionApi().runtime.onMessage.removeListener(listener);
}
