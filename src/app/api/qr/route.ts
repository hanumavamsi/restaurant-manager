import { NextResponse } from "next/server";
import QRCode from "qrcode";

// GET /api/qr — server-rendered QR PNG for the /join URL.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const joinUrl = `${url.protocol}//${url.host}/join`;

  const png = await QRCode.toBuffer(joinUrl, {
    type: "png",
    width: 480,
    margin: 2,
    color: { dark: "#171717", light: "#FFFFFF" },
  });

  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
    },
  });
}
