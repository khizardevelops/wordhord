/**
 * Downloads `content` as a file. The anchor is attached while it is clicked: Firefox only
 * honours `download` on an element that is in the document, Chrome does not care.
 */
export function downloadFile(content: BlobPart, filename: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  // Chrome keeps the blob alive for the download; Firefox needs it released a moment later.
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
