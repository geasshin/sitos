export interface CompressedImageResult {
  dataUrl: string;
  mimeType: string;
  base64: string;
}

/**
 * Compresse une image locale côté navigateur (canvas) avant stockage en data-URL
 * ou envoi à Gemini Vision (OCR ticket de caisse / photo de recette).
 */
export async function compressImageFileToDataUrl(
  file: File,
  options: { maxDimension?: number; quality?: number; forceJpeg?: boolean } = {},
): Promise<CompressedImageResult> {
  const maxDimension = options.maxDimension ?? 720;
  const quality = options.quality ?? 0.82;
  const forceJpeg = options.forceJpeg ?? false;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Impossible de lire ce fichier image.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Contexte graphique indisponible.');

    // Fond blanc pour éviter les zones transparentes noires si conversion JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = '';
    let mimeType = 'image/jpeg';

    if (!forceJpeg) {
      const webpUrl = canvas.toDataURL('image/webp', quality);
      if (webpUrl.startsWith('data:image/webp')) {
        dataUrl = webpUrl;
        mimeType = 'image/webp';
      }
    }

    if (!dataUrl) {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
      mimeType = 'image/jpeg';
    }

    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    return { dataUrl, mimeType, base64 };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
