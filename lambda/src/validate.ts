/** Checks that the first bytes of a file match the content type the user declared. */
export function matchesMagicBytes(bytes: Uint8Array, contentType: string): boolean {
  const startsWith = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  switch (contentType) {
    case "image/jpeg":
      return startsWith([0xff, 0xd8, 0xff]);
    case "image/png":
      return startsWith([0x89, 0x50, 0x4e, 0x47]);
    case "application/pdf":
      return startsWith([0x25, 0x50, 0x44, 0x46]); // %PDF
    default:
      return false;
  }
}

export const MAX_SIZE = 10 * 1024 * 1024; // 10 MB
