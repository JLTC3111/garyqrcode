import "server-only";
import jsQR from "jsqr";
import sharp from "sharp";
import { normalizeQrDestination, validateQrPng } from "./qr";

const unreadable = "Upload a PNG containing one readable QR code.";

// Reject animated PNGs and incomplete streams even if a decoder can recover the first frame.
function isSinglePng(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = 8; offset + 12 <= bytes.length; ) {
    const length = view.getUint32(offset);
    const type = view.getUint32(offset + 4);
    offset += length + 12;
    if (type === 0x6163544c) return false; // acTL
    if (type === 0x49454e44) return length === 0 && offset === bytes.length; // IEND
  }
  return false;
}

export async function validateQrUpload(bytes: Uint8Array, destination: string) {
  validateQrPng(bytes);
  if (!isSinglePng(bytes)) throw new Error("Upload a valid PNG image.");
  const { data, info } = await sharp(bytes, { limitInputPixels: 2048 ** 2, failOn: "warning" })
    .flatten({ background: "#fff" }).toColourspace("srgb").ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true })
    .catch(() => { throw new Error("Upload a valid PNG image."); });
  const { width, height } = info;
  const pixels = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
  const code = jsQR(pixels, width, height);
  if (!code) throw new Error(unreadable);
  if (normalizeQrDestination(code.data) !== destination) {
    throw new Error("The QR code does not match the destination you entered.");
  }

  // jsQR returns one result at a time. Blank its region and check for another code.
  const { topLeftCorner, topRightCorner, bottomLeftCorner, bottomRightCorner } = code.location;
  const corners = [topLeftCorner, topRightCorner, bottomLeftCorner, bottomRightCorner];
  const left = Math.max(0, Math.floor(Math.min(...corners.map(p => p.x))));
  const right = Math.min(width, Math.ceil(Math.max(...corners.map(p => p.x))));
  const top = Math.max(0, Math.floor(Math.min(...corners.map(p => p.y))));
  const bottom = Math.min(height, Math.ceil(Math.max(...corners.map(p => p.y))));
  for (let y = top; y < bottom; y++) pixels.fill(255, (y * width + left) * 4, (y * width + right) * 4);
  if (jsQR(pixels, width, height)) throw new Error(unreadable);
}
