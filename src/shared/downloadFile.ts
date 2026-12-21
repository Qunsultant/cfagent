/**
 * The one browser download machinery (Blob + anchor click + revoke),
 * extracted as a leaf module (#7800) so SupraExp surfaces can reuse it
 * without importing the client exporter (src/client/runExport.ts),
 * whose trading imports close an import cycle through the SupraExp
 * barrel. runExport re-exports these helpers; every export/download
 * blob URL is created here and nowhere else (census:
 * tests/run_export_s6.test.ts).
 */

/** The one text download helper (Blob + anchor click + revoke). */
export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blobUrl = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const anchor = document.createElement("a");
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(blobUrl);
}

/** The one binary download helper (bytes are copied into a fresh
 *  ArrayBuffer before the Blob is created). */
export function downloadBytesFile(filename: string, bytes: Uint8Array, mimeType: string): void {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const blob = new Blob([buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
