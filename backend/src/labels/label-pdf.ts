import bwip from "bwip-js";
import PDFDocument from "pdfkit";

export interface PrintedLabel {
  barcode: string;
  text: string;
  caption: string;
}

export async function labelsPdf(
  labels: PrintedLabel[],
  layout: "a4" | "single",
  companyName: string,
  format: "code128" | "qr" = "code128",
) {
  const points = (millimetres: number) => (millimetres * 72) / 25.4;
  const pageSize: "A4" | [number, number] =
    layout === "a4" ? "A4" : [points(88), points(42)];
  const page = new PDFDocument({
    size: pageSize,
    margin: 0,
    autoFirstPage: false,
    info: { Title: "Inventory labels" },
  });
  const content = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    page.on("data", (chunk: Buffer) => chunks.push(chunk));
    page.once("end", () => resolve(Buffer.concat(chunks)));
    page.once("error", reject);
  });
  const rows = layout === "a4" ? 7 : 1;
  const columns = layout === "a4" ? 2 : 1;
  const edge = layout === "a4" ? points(8) : points(2);
  for (const [index, label] of labels.entries()) {
    const position = index % (rows * columns);
    if (position === 0) page.addPage();
    const width = (page.page.width - edge * 2) / columns;
    const height = (page.page.height - edge * 2) / rows;
    const x = edge + (position % columns) * width;
    const y = edge + Math.floor(position / columns) * height;
    const inset = points(4);
    const textWidth = width - inset * 2;
    const qr = format === "qr";
    const symbol = await bwip.toBuffer({
      bcid: qr ? "qrcode" : "code128",
      text: label.barcode,
      scale: qr ? 5 : 3,
      ...(qr ? { padding: 4 } : { height: 9, paddingwidth: 12 }),
      backgroundcolor: "FFFFFF",
    });
    if (layout === "a4")
      page.rect(x, y, width, height).lineWidth(0.35).stroke("#999999");
    page
      .fillColor("#000000")
      .font("Helvetica-Bold")
      .fontSize(10)
      .text(companyName, x + inset, y + 9, {
        width: textWidth,
        align: "center",
        height: 24,
        ellipsis: true,
      });
    page.image(symbol, x + inset, y + (qr ? 29 : 34), {
      fit: [textWidth, qr ? 43 : 36],
      align: "center",
      valign: "center",
    });
    page
      .font("Helvetica-Bold")
      .fontSize(label.text.length > 45 ? 7 : 10)
      .text(label.text, x + inset, y + 75, {
        width: textWidth,
        align: "center",
        height: 20,
      });
    page
      .font("Helvetica")
      .fontSize(8)
      .text(label.caption, x + inset, y + 98, {
        width: textWidth,
        align: "center",
        lineBreak: false,
      });
  }
  page.end();
  return content;
}
