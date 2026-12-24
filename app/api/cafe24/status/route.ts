import { NextRequest, NextResponse } from "next/server";
import { cafe24Config, TOKEN_COOKIE, unsealTokens } from "@/lib/cafe24";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  const cfg = cafe24Config();
  if (!cfg) return NextResponse.json({ configured: false, connected: false });
  const tokens = unsealTokens(req.cookies.get(TOKEN_COOKIE)?.value, cfg.clientSecret);
  return NextResponse.json({
    configured: true,
    connected: Boolean(tokens && tokens.refreshExpiresAt > Date.now()),
  });
}
