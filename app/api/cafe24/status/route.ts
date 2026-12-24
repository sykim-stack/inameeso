import { NextRequest, NextResponse } from "next/server";
import {
  cafe24Config,
  redirectUri,
  SCOPE_STEPS,
  TOKEN_COOKIE,
  unsealTokens,
} from "@/lib/cafe24";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  const cfg = cafe24Config();
  if (!cfg) return NextResponse.json({ configured: false, connected: false });
  const tokens = unsealTokens(req.cookies.get(TOKEN_COOKIE)?.value, cfg.clientSecret);
  return NextResponse.json({
    configured: true,
    connected: Boolean(tokens && tokens.refreshExpiresAt > Date.now()),
    mall_id: cfg.mallId,
    client_id_len: cfg.clientId.length,
    client_id_suffix: cfg.clientId.slice(-4),
    redirect_uri: redirectUri(req.url),
    default_step: 1,
    diag_path: "/api/cafe24/connect?diag=1",
    scope_steps: SCOPE_STEPS.map((s) => ({
      step: s.step,
      label: s.label,
      scopes: s.scopes,
      connect_path: `/api/cafe24/connect?step=${s.step}`,
    })),
  });
}
