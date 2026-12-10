// src/ui/download.ts
// Saving and opening files on the person's own device. No network: a file is made in memory and handed
// to the browser's own download, and a chosen file is read in the page.
export function saveTextFile(name: string, text: string, mime = "text/plain"): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function readTextFile(file: File): Promise<string> {
  return file.text();
}
