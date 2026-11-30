// Photos a model can't read as they are (an iPhone's HEIC) converted to JPEG with Cloudflare
// Images (owner, 2026-11-30). Only where the `IMAGES` binding is set; without it, such a photo is
// refused when it is filed (`conversations/media.ts`).

/** The longest side a converted photo keeps: enough to read a receipt, small enough to send. */
const MAX_SIDE = 3000;

export function jpegConverter(
  images: ImagesBinding,
): (bytes: Uint8Array, contentType: string) => Promise<Uint8Array | null> {
  return async (bytes) => {
    try {
      const stream = new Response(bytes).body;
      if (!stream) return null;
      const out = await images
        .input(stream)
        .transform({ width: MAX_SIDE, height: MAX_SIDE, fit: "scale-down" })
        .output({ format: "image/jpeg", quality: 90 });
      return new Uint8Array(await out.response().arrayBuffer());
    } catch {
      // Not an image Cloudflare can read, or Images unavailable: refused, never guessed.
      return null;
    }
  };
}
