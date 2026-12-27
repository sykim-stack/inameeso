import { NextRequest, NextResponse } from "next/server";
import {
  cafe24Config,
  Cafe24ApiError,
  cookieOpts,
  refreshTokens,
  registerVietnamSet,
  sealTokens,
  TOKEN_COOKIE,
  unsealTokens,
} from "@/lib/cafe24";

export const dynamic = "force-dynamic";

// 베트남 집밥 5종 세트 등록. 여리 등록 확인 게이트 — 운영자 브라우저의 토큰 쿠키가
// 있어야만 동작하고, POST만 받는다. 진열안함+판매안함으로 등록된다.
export async function POST(req: NextRequest) {
  const cfg = cafe24Config();
  if (!cfg) return NextResponse.json({ error: "cafe24_not_configured" }, { status: 500 });
  let tokens = unsealTokens(req.cookies.get(TOKEN_COOKIE)?.value, cfg.clientSecret);
  if (!tokens) {
    return NextResponse.json(
      {
        error: "not_connected",
        message: "카페24 연결이 없습니다. 먼저 상품 쓰기 승인을 해 주세요.",
        connect: "/api/cafe24/connect?step=2",
      },
      { status: 401 },
    );
  }
  const res = new NextResponse();
  try {
    if (tokens.expiresAt - Date.now() < 5 * 60 * 1000) {
      tokens = await refreshTokens(tokens.refreshToken);
      res.cookies.set(TOKEN_COOKIE, sealTokens(tokens, cfg.clientSecret), {
        ...cookieOpts,
        maxAge: 14 * 24 * 60 * 60,
      });
    }
    const result = await registerVietnamSet(tokens.accessToken);
    return NextResponse.json(result, { headers: res.headers });
  } catch (e) {
    if (e instanceof Cafe24ApiError) {
      return NextResponse.json(
        { error: "cafe24_register_failed", cafe24_status: e.status, cafe24_code: e.code, message: e.message },
        { status: 502, headers: res.headers },
      );
    }
    return NextResponse.json(
      { error: "cafe24_register_failed", message: "등록 중 알 수 없는 오류가 났습니다. 관리자에서 중복 여부를 확인해 주세요." },
      { status: 502, headers: res.headers },
    );
  }
}
