import { NextRequest, NextResponse } from "next/server";
import {
  cafe24Config,
  cookieOpts,
  exchangeCode,
  scopeStep,
  sealTokens,
  STATE_COOKIE,
  STEP_COOKIE,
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
  const attemptedStep = Number(req.cookies.get(STEP_COOKIE)?.value ?? "1");
  const preset = scopeStep(attemptedStep);
  const stateOk = Boolean(state && (verifyState(state, cfg.clientSecret) || state === savedState));
  if (!code || !stateOk) {
    // 카페24가 code 대신 보낸 파라미터 이름과 error 값만 진단에 남긴다 (값 마스킹).
    const params = [...req.nextUrl.searchParams.keys()];
    const cafeError = req.nextUrl.searchParams.get("error");
    const cafeErrorDescription = req.nextUrl.searchParams.get("error_description");
    return NextResponse.json(
      {
        error: !code ? "missing_authorization_code" : "invalid_oauth_state",
        cafe24_error: cafeError ? cafeError.slice(0, 80) : null,
        cafe24_error_description: cafeErrorDescription
          ? cafeErrorDescription.slice(0, 200)
          : null,
        params,
        code_present: Boolean(code),
        state_present: Boolean(state),
        state_valid: stateOk,
        cookie_present: Boolean(savedState),
        attempted_step: preset ? preset.step : attemptedStep,
        attempted_scopes: preset ? preset.scopes : null,
        diagnosis:
          preset?.step === 1
            ? "상품 읽기 하나도 invalid_scope면 scope 이름 문제가 아니라 앱 저장/권한 반영, Client ID가 다른 앱, 또는 앱 상태·설치 몰 제한을 의심한다"
            : "직전 단계가 성공했다면 이번에 새로 더한 권한이 앱 등록에 없거나 반영되지 않은 것이다",
        retry_path: `/api/cafe24/connect?step=${preset ? preset.step : 1}`,
        diag_path: "/api/cafe24/connect?diag=1",
      },
      { status: 400 },
    );
  }
  try {
    const tokens = await exchangeCode(code, req.url);
    const res = NextResponse.redirect(
      new URL(`/?cafe24=connected&cafe24_step=${preset ? preset.step : 1}`, req.url),
    );
    res.cookies.set(TOKEN_COOKIE, sealTokens(tokens, cfg.clientSecret), {
      ...cookieOpts,
      maxAge: 14 * 24 * 60 * 60,
    });
    res.cookies.delete(STATE_COOKIE);
    res.cookies.delete(STEP_COOKIE);
    return res;
  } catch {
    return NextResponse.json(
      {
        error: "cafe24_token_exchange_failed",
        attempted_step: preset ? preset.step : attemptedStep,
        attempted_scopes: preset ? preset.scopes : null,
      },
      { status: 502 },
    );
  }
}
