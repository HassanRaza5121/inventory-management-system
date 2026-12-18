export const maxPdfBytes = 2 * 1024 * 1024;
export type PdfUpload = { buffer: Buffer; size: number; mimetype: string };

export function isPdf(file: PdfUpload | undefined): file is PdfUpload {
  return Boolean(
    file &&
    file.size >= 16 &&
    file.size <= maxPdfBytes &&
    file.mimetype === "application/pdf" &&
    /^%PDF-\d\.\d/.test(file.buffer.subarray(0, 8).toString("ascii")) &&
    file.buffer.subarray(-128).toString("latin1").trimEnd().endsWith("%%EOF"),
  );
}
