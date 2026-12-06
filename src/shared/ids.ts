/**
 * RFC 9562 UUID version 7 (time-ordered) id generation.
 *
 * The extension's card/profile/log ids are sortable by creation time, which keeps
 * Dexie inserts append-only and makes review logs read back in order for free.
 *
 * Layout: `tttttttt-tttt-7rrr-vrrr-rrrrrrrrrrrr`, where `t` is the 48-bit
 * millisecond timestamp and `r` is random.
 */

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);

  let out = '';
  for (const byte of bytes) {
    out += byte.toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * @param now injectable clock, kept explicit so specs are deterministic
 */
export function uuidv7(now: Date = new Date()): string {
  const timestamp = BigInt(now.getTime());
  const timeHex = timestamp.toString(16).padStart(12, '0').slice(-12);
  const random = randomHex(10); // 20 hex chars, consumed sequentially below

  const group3 = `7${random.slice(0, 3)}`;
  // Variant bits 10xx: the leading nibble of group 4 is always 8..b.
  const variantNibble = ((Number.parseInt(random[3] ?? '0', 16) & 0x3) | 0x8).toString(16);
  const group4 = `${variantNibble}${random.slice(4, 7)}`;
  const group5 = random.slice(7, 19);

  return `${timeHex.slice(0, 8)}-${timeHex.slice(8, 12)}-${group3}-${group4}-${group5}`;
}
