import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { cafe24Config, cookieOpts, redirectUri, SCOPES, STATE_COOKIE } from "@/lib/cafe24";

export const dynamic = "force-dynamic";

// 운영자가 여는 승인 시작점. 카페24 로그인/권한 동의 화면으로 보낸다.
export function GET(req: NextRequest) {
  const cfg = cafe24Config();
  if (!cfg) return NextResponse.json({ error: "cafe24_not_configured" }, { status: 500 });
  const state = randomBytes(24).toString("base64url");
  const url = new URL(`https://${cfg.mallId}.cafe24api.com/api/v2/oauth/authorize`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("state", state);
  url.searchParams.set("redirect_uri", redirectUri(req.url));
  url.searchParams.set("scope", SCOPES);
  const res = NextResponse.redirect(url);
  res.cookies.set(STATE_COOKIE, state, { ...cookieOpts, maxAge: 600 });
  return res;
}
