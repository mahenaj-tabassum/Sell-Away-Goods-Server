import PDFDocument from "pdfkit";

// Built-in PDF fonts only cover Latin characters, so anything else becomes "?"
const safe = (value) =>
  String(value ?? "-").replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "?");

const formatDate = (date) =>
  date
    ? new Date(date).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })
    : "-";

const formatMoney = (amount, currency) =>
  `${currency} ${Number(amount ?? 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export const renderReceiptPdf = (receipt) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 50,
      info: { Title: `Receipt ${receipt.receiptNo}`, Author: "Sell Away Goods" },
    });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const row = (label, value) => {
      const y = doc.y;
      doc
        .font("Helvetica-Bold")
        .fontSize(10)
        .text(label, 50, y, { width: 150 });
      const afterLabel = doc.y;
      doc.font("Helvetica").text(safe(value), 210, y, { width: 335 });
      doc.y = Math.max(afterLabel, doc.y) + 6;
    };
    const section = (title) => {
      doc.moveDown(0.8);
      doc.font("Helvetica-Bold").fontSize(12).text(title, 50);
      doc
        .moveTo(50, doc.y + 2)
        .lineTo(545, doc.y + 2)
        .stroke("#cccccc");
      doc.moveDown(0.6);
    };

    doc.font("Helvetica-Bold").fontSize(22).text("Sell Away Goods", 50);
    doc.font("Helvetica").fontSize(11).text("Payment Receipt");
    if (receipt.paymentStatus === "refunded") {
      doc.fillColor("#b91c1c").font("Helvetica-Bold").text("REFUNDED");
      doc.fillColor("black");
    }

    section("Receipt");
    row("Receipt no.", receipt.receiptNo);
    row("Order ID", String(receipt.orderId));
    row("Order date", formatDate(receipt.orderDate));
    row("Paid at", formatDate(receipt.paidAt));
    row("Transaction ID", receipt.transactionId);
    row("Payment method", receipt.paymentMethod);

    section("Item");
    row("Title", receipt.item?.title);
    row("Amount", formatMoney(receipt.amount, receipt.currency));
    row("Order status", receipt.orderStatus);
    row("Payment status", receipt.paymentStatus);

    section("Buyer");
    row("Name", receipt.buyer?.name);
    row("Email", receipt.buyer?.email);
    row("Phone", receipt.buyer?.phone);

    section("Seller");
    row("Name", receipt.seller?.businessName || receipt.seller?.name);

    section("Shipping address");
    const a = receipt.shippingAddress ?? {};
    row("Name", a.fullName);
    row("Phone", a.phone);
    row(
      "Address",
      [a.address, a.city, a.postalCode].filter(Boolean).join(", "),
    );

    doc.moveDown(2);
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#666666")
      .text("This receipt was generated automatically by Sell Away Goods", 50);

    doc.end();
  });
