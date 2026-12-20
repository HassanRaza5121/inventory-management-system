import PDFDocument from "pdfkit";
import type { Receipt } from "./asset-read.service";

export function handoverPdf(record: Receipt): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({
      size: "A4",
      margin: 54,
      info: { Title: `Handover ${record.asset.tag}` },
    });
    const chunks: Buffer[] = [];
    pdf.on("data", (part: Buffer) => chunks.push(part));
    pdf.once("end", () => resolve(Buffer.concat(chunks)));
    pdf.once("error", reject);

    pdf
      .font("Helvetica-Bold")
      .fontSize(20)
      .text("Asset handover receipt")
      .moveDown();
    pdf.font("Helvetica").fontSize(11);
    const field = (label: string, value: string | null | undefined) => {
      pdf.text(`${label}: ${value ?? "Not recorded"}`).moveDown(0.35);
    };
    field("Assignment", record.id);
    field("Asset tag", record.asset.tag);
    field("Item code", record.asset.itemCode);
    field("Serial number", record.asset.serial);
    field(
      "Custodian",
      record.employeeRef ?? record.departmentCode ?? record.custodyLocationCode,
    );
    field("Issued by", record.issuedBy.employeeRef ?? record.issuedBy.id);
    field("Issued at (UTC)", record.issuedAt.toISOString());
    field("Issue condition", record.issueCondition);
    field("Handover location", record.issueLocationCode);
    if (record.returnDueOn)
      field(
        "Expected return date",
        record.returnDueOn.toISOString().slice(0, 10),
      );
    field("Recipient response", record.response ?? "Pending");
    if (record.respondedAt)
      field("Response time (UTC)", record.respondedAt.toISOString());
    if (record.delegateRef)
      field("Acknowledgment delegate", record.delegateRef);
    if (record.transferredAt)
      field("Custody transferred (UTC)", record.transferredAt.toISOString());
    if (record.dispositionAt)
      field("Custody discharged (UTC)", record.dispositionAt.toISOString());
    if (record.returnedAt) {
      field("Returned at (UTC)", record.returnedAt.toISOString());
      field(
        "Accepted by",
        record.returnedBy?.employeeRef ?? record.returnedBy?.id,
      );
      field("Return condition", record.returnCondition);
      field("Return location", record.returnLocationCode);
    }
    pdf
      .moveDown()
      .fontSize(9)
      .text(
        "System record. Refer to the authorized application for full custody details.",
      );
    pdf.end();
  });
}
