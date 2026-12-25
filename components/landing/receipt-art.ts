import { exampleReceipt as receipt } from "@/lib/example-receipt";

const ink = "#1a1147";
const soft = "#5b5480";

/** Prints the example receipt onto a canvas that the 3D paper uses as its texture. */
export function paintReceipt(canvas: HTMLCanvasElement, mono: string, display: string) {
  const width = 1024;
  const height = 2330;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return;
  const left = 84;
  const right = width - 250;

  context.fillStyle = "#fbfaff";
  context.fillRect(0, 0, width, height);

  // Keep the first line close to the slot the paper prints from.
  context.translate(0, -230);

  // Fine engraved waves behind the text.
  context.lineWidth = 1.6;
  for (let line = 0; line < 64; line++) {
    context.strokeStyle = line % 2 ? "rgba(90,49,232,.13)" : "rgba(207,52,122,.1)";
    context.beginPath();
    for (let x = 0; x <= width; x += 16) {
      const y = 900 + line * 15 + Math.sin(x / 95 + line * 0.21) * 58 + Math.sin(x / 41 - line * 0.13) * 20;
      if (x) context.lineTo(x, y); else context.moveTo(x, y);
    }
    context.stroke();
  }

  const text = (value: string, x: number, y: number, font: string, color = ink, align: CanvasTextAlign = "left") => {
    context.font = font;
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  };
  const rule = (y: number) => {
    context.strokeStyle = ink;
    context.lineWidth = 3;
    context.setLineDash([12, 10]);
    context.beginPath();
    context.moveTo(left, y);
    context.lineTo(right, y);
    context.stroke();
    context.setLineDash([]);
  };
  const row = (label: string, value: string, y: number, strong = false) => {
    text(label, left, y, `500 29px ${mono}`, soft);
    text(value, left, y + 58, `${strong ? 800 : 600} ${strong ? 47 : 37}px ${mono}`);
  };

  text("VELTRIXAE", left, 560, `800 92px ${display}`);
  text("Swap receipt", left, 628, `500 34px ${mono}`, soft);
  text("Stellar Testnet", left, 676, `500 34px ${mono}`, soft);
  rule(740);
  text("Signed", left, 822, `800 48px ${display}`);
  row("You pay", `${receipt.input} ${receipt.inputCode}`, 890);
  row("Minimum received", `${receipt.minimumOut} ${receipt.outputCode}`, 1020);
  row("Network fee limit", `${receipt.feeLimit} XLM`, 1150);
  rule(1278);
  text("Settled", left, 1362, `800 48px ${display}`);
  row("You received", receipt.settledOut, 1430, true);
  text(receipt.outputCode, left, 1550, `700 40px ${mono}`);
  row("Network fee charged", `${receipt.feeCharged} XLM`, 1640);
  rule(1768);
  row("Ledger", receipt.ledger, 1840);
  row("Closed", receipt.closed.slice(0, 10), 1970);
  text(receipt.closed.slice(11), left, 2076, `600 37px ${mono}`);
  text("Transaction hash", left, 2170, `500 29px ${mono}`, soft);
  for (let line = 0; line < 3; line++) {
    text(receipt.hash.slice(line * 22, line * 22 + 22), left, 2222 + line * 44, `600 31px ${mono}`);
  }

  // Stamp.
  context.save();
  context.translate(right - 96, 1400);
  context.rotate(-0.2);
  context.strokeStyle = "rgba(11,122,107,.85)";
  context.lineWidth = 7;
  context.strokeRect(-150, -48, 300, 96);
  text("Confirmed", 0, 17, `800 50px ${display}`, "rgba(11,122,107,.9)", "center");
  context.restore();
}
