const MAX_DIMENSION = 640;
const MAX_DATA_URL_LENGTH = 185000;

/**
 * Compresses a user-selected image file into a compact JPEG data URL
 * so it syncs reliably inside a Firestore sub-order document across devices.
 */
export function compressReferencePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (JPG, PNG, or WebP).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode the selected image.'));
      img.onload = () => {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
          const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processing is not supported in this browser.'));
          return;
        }

        // Fill warm white background in case PNG has transparency
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const qualities = [0.72, 0.58, 0.45, 0.34];
        for (const q of qualities) {
          const dataUrl = canvas.toDataURL('image/jpeg', q);
          if (dataUrl.length <= MAX_DATA_URL_LENGTH) {
            resolve(dataUrl);
            return;
          }
        }

        // Final fallback: downscale further to guarantee compact payload
        const smallCanvas = document.createElement('canvas');
        smallCanvas.width = Math.max(1, Math.round(width * 0.65));
        smallCanvas.height = Math.max(1, Math.round(height * 0.65));
        const smallCtx = smallCanvas.getContext('2d');
        if (!smallCtx) {
          reject(new Error('Could not resize reference photo.'));
          return;
        }
        smallCtx.fillStyle = '#FFFFFF';
        smallCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
        smallCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
        const fallbackUrl = smallCanvas.toDataURL('image/jpeg', 0.45);
        if (fallbackUrl.length <= MAX_DATA_URL_LENGTH) {
          resolve(fallbackUrl);
          return;
        }
        reject(new Error('Photo is too large to sync. Please choose a smaller image.'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
