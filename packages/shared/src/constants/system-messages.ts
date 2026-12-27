/**
 * Messages the server posts into a delivery's chat on its own (a driver was
 * confirmed, the parcel was picked up, ...).
 *
 * They used to be stored as English sentences, so a German app showed
 * "Package picked up. Delivery is in transit." under the driver's name, as if
 * the driver had typed it. They are now stored as a token the app translates
 * into the reader's language and shows as a notice, not as anyone's bubble.
 *
 *   §sys:driverConfirmed|Dario
 *
 * Users cannot send text starting with the prefix (the server refuses it), so
 * nobody can fake a notice.
 */
export const SYSTEM_MESSAGE_PREFIX = '§sys:';

export type SystemMessageKey =
  | 'driverConfirmed'
  | 'driverWithdrew'
  | 'codesPaused'
  | 'codesLocked'
  | 'pickedUp'
  | 'delivered';

export interface SystemMessage {
  key: SystemMessageKey;
  name?: string;
  minutes?: string;
}

export function systemMessage(key: SystemMessageKey, params: { name?: string; minutes?: number } = {}): string {
  const parts = [key, params.name ?? '', params.minutes != null ? String(params.minutes) : ''];
  while (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
  return SYSTEM_MESSAGE_PREFIX + parts.map((p) => p.replace(/\|/g, ' ')).join('|');
}

// Sentences stored before the token format, so old chats read the same way.
const LEGACY: Array<[RegExp, (m: RegExpMatchArray) => SystemMessage]> = [
  [/^(.+) has been confirmed for this delivery\. You can now chat about pickup details\.$/, (m) => ({ key: 'driverConfirmed', name: m[1] })],
  [/^(.+) can no longer do this delivery\. It is open to other drivers again\.$/, (m) => ({ key: 'driverWithdrew', name: m[1] })],
  [/^Several wrong \w+ codes were entered\. Code entry is paused for (\d+) minutes\.$/, (m) => ({ key: 'codesPaused', minutes: m[1] })],
  [/^Too many wrong codes were entered for this delivery\./, () => ({ key: 'codesLocked' })],
  [/^Package picked up\. Delivery is in transit\.$/, () => ({ key: 'pickedUp' })],
  [/^Package delivered successfully!$/, () => ({ key: 'delivered' })],
];

export function parseSystemMessage(content: string): SystemMessage | null {
  if (content.startsWith(SYSTEM_MESSAGE_PREFIX)) {
    const [key, name, minutes] = content.slice(SYSTEM_MESSAGE_PREFIX.length).split('|');
    return { key: key as SystemMessageKey, name: name || undefined, minutes: minutes || undefined };
  }
  for (const [re, make] of LEGACY) {
    const m = content.match(re);
    if (m) return make(m);
  }
  return null;
}
