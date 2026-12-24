import { NextRequest, NextResponse } from "next/server";
import {
  cafe24Config,
  cookieOpts,
  exchangeCode,
  sealTokens,
  STATE_COOKIE,
  TOKEN_COOKIE,
  verifyState,
} from "@/lib/cafe24";

export const dynamic = "force-dynamic";

// 카페24가 인증코드를 들고 돌아오는 자리. 코드를 토큰으로 바꿔
// 암호화 쿠키에만 저장하고, 토큰 값은 화면/로그에 남기지 않는다.
export async function GET(req: NextRequest) {
  const cfg = cafe24Config();
  if (!cfg) return NextResponse.json({ error: "cafe24_not_configured" }, { status: 500 });
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const savedState = req.cookies.get(STATE_COOKIE)?.value;
  const stateOk = Boolean(state && (verifyState(state, cfg.clientSecret) || state === savedState));
  if (!code || !stateOk) {
    // 카페24가 code 대신 보낸 파라미터 이름과 error 값만 진단에 남긴다 (값 마스킹).
    const params = [...req.nextUrl.searchParams.keys()];
    const cafeError = req.nextUrl.searchParams.get("error");
    return NextResponse.json(
      {
        error: !code ? "missing_authorization_code" : "invalid_oauth_state",
        cafe24_error: cafeError ? cafeError.slice(0, 80) : null,
        params,
        code_present: Boolean(code),
        state_present: Boolean(state),
        state_valid: stateOk,
        cookie_present: Boolean(savedState),
      },
      { status: 400 },
    );
  }
  try {
    const tokens = await exchangeCode(code, req.url);
    const res = NextResponse.redirect(new URL("/?cafe24=connected", req.url));
    res.cookies.set(TOKEN_COOKIE, sealTokens(tokens, cfg.clientSecret), {
      ...cookieOpts,
      maxAge: 14 * 24 * 60 * 60,
    });
    res.cookies.delete(STATE_COOKIE);
    return res;
  } catch {
    return NextResponse.json({ error: "cafe24_token_exchange_failed" }, { status: 502 });
  }
}
