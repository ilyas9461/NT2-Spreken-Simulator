const encodedBlobs = new WeakMap<Blob, Promise<string>>();

export function blobToBase64(blob: Blob): Promise<string> {
  const cached = encodedBlobs.get(blob);
  if (cached) return cached;

  const encoding = new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result;
      if (typeof dataUrl !== 'string') {
        reject(new Error('Kon audio niet converteren.'));
        return;
      }
      resolve(dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl);
    };
    reader.onerror = () => reject(reader.error || new Error('Kon audio niet lezen.'));
    reader.readAsDataURL(blob);
  });

  encodedBlobs.set(blob, encoding);
  return encoding;
}
