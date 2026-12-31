/**
 * Shrinks a picture in the browser before it is uploaded (phone cameras make files bigger than the
 * limit, and re-drawing also drops the location data). Returns null if the browser cannot read it.
 * The server checks and re-encodes everything again.
 */
export async function shrinkImage(
  file: Blob,
  {
    maxSide,
    type,
    quality,
  }: { maxSide: number; type: 'image/webp' | 'image/jpeg'; quality: number },
): Promise<Blob | null> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return null;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encode = (mime: string) =>
    new Promise<Blob | null>((done) => canvas.toBlob(done, mime, quality));
  const result = await encode(type);
  // Safari cannot write WebP from a canvas and hands back PNG instead.
  return result?.type === type ? result : encode('image/jpeg');
}
