// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — a photo from a phone, made small enough to send (founder, 2026-12-26: "Posting pictures doesn't yet work")
//  ------------------------------------------------------------------
//  A phone's camera makes photos of 10 to 15 MB. Sent whole they took minutes on mobile data, were refused where a photo may be
//  5 MB at most (posts, updates of an event, visitors' posts), and never reached the pictures that pass through our own server.
//    CCPhoto.shrink(file)   the same photo with its longer side at most LONGEST px, as a file. A small photo, an animation, a video, and
//                           anything this browser cannot open come back as they were: the checks after this one then decide. Never throws.
// ════════════════════════════════════════════════════════════════════
const LONGEST = 2048;                  // sharp on a full-width phone or laptop picture, twice over
const LEAVE_BYTES = 1024 * 1024;       // up to this size a photo is sent as it is
const QUALITY = 0.85;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

/** The size to draw it at: never larger than it is. */
function fit(width: number, height: number) {
  const by = Math.min(1, LONGEST / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * by)), height: Math.max(1, Math.round(height * by)) };
}

async function shrink(file: File): Promise<File> {
  if (!file || TYPES.indexOf(file.type) === -1 || file.size <= LEAVE_BYTES || typeof createImageBitmap !== 'function') return file;
  let picture: ImageBitmap | null = null;
  try {
    picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const size = fit(picture.width, picture.height);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const pen = canvas.getContext('2d');
    if (!pen) return file;
    pen.fillStyle = 'white';           // a see-through picture gets paper behind it, not black
    pen.fillRect(0, 0, size.width, size.height);
    pen.drawImage(picture, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
    if (!blob || blob.type !== 'image/jpeg' || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg', lastModified: file.lastModified });
  } catch (e) {
    return file;
  } finally {
    if (picture) picture.close();
  }
}

export const CCPhoto = { LONGEST, LEAVE_BYTES, fit, shrink };
window.CCPhoto = CCPhoto;
