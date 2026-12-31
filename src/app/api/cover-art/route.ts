import { NextResponse } from "next/server";

import { getPlayerCoverArt } from "@/lib/ferrosonic/player-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id || id.length > 512) {
    return NextResponse.json({ error: "Invalid cover-art id." }, { status: 400 });
  }
  const requestedSize = Number(url.searchParams.get("size") ?? 256);
  const size = Number.isFinite(requestedSize) ? Math.max(32, Math.min(1200, Math.round(requestedSize))) : 256;

  try {
    const image = await getPlayerCoverArt(id, size);
    return new Response(Buffer.from(image.bytes), {
      headers: {
        "content-type": image.contentType,
        "cache-control": "private, max-age=3600",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Cover art is unavailable." }, { status: 502 });
  }
}
