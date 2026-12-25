import { NextRequest, NextResponse } from "next/server";
import {
  cafe24Config,
  cookieOpts,
  redirectUri,
  SCOPE_STEPS,
  scopeStep,
  signState,
  STATE_COOKIE,
  STEP_COOKIE,
} from "@/lib/cafe24";

export const dynamic = "force-dynamic";

// 운영자가 여는 승인 시작점. 카페24 로그인/권한 동의 화면으로 보낸다.
// invalid_scope 진단용으로 최소 권한(1단계: 상품 읽기만)부터 시작하고
// ?step=2..3 으로 한 단계씩 넓힌다 (2단계 = 상품 쓰기, 자동 등록 핵심.
// 상품분류 포함 요청이 2026-12-25 invalid_scope라 보조 권한은 3단계로 미뤘다).
// ?diag=1 이면 리다이렉트 없이
// 요청 내용(시크릿 제외)과 단계 목록을 JSON으로 보여준다.
export function GET(req: NextRequest) {
  const cfg = cafe24Config();
  if (!cfg) return NextResponse.json({ error: "cafe24_not_configured" }, { status: 500 });

  const stepParam = req.nextUrl.searchParams.get("step");
  const step = stepParam === null ? 1 : Number(stepParam);
  const preset = Number.isInteger(step) ? scopeStep(step) : null;
  if (!preset) {
    return NextResponse.json(
      {
        error: "invalid_step",
        steps: SCOPE_STEPS.map((s) => ({
          step: s.step,
          label: s.label,
          scopes: s.scopes,
          connect_path: `/api/cafe24/connect?step=${s.step}`,
        })),
      },
      { status: 400 },
    );
  }

  if (req.nextUrl.searchParams.get("diag") === "1") {
    return NextResponse.json({
      mall_id: cfg.mallId,
      client_id_len: cfg.clientId.length,
      client_id_suffix: cfg.clientId.slice(-4),
      redirect_uri: redirectUri(req.url),
      authorize_host: `${cfg.mallId}.cafe24api.com`,
      default_step: 1,
      steps: SCOPE_STEPS.map((s) => ({
        step: s.step,
        label: s.label,
        scopes: s.scopes,
        connect_path: `/api/cafe24/connect?step=${s.step}`,
      })),
      developer_center_checks: [
        "앱 개발정보를 저장 완료했는지 (STEP 02 화면의 저장 버튼)",
        "권한선택 표가 단계 scope와 같은지, 저장 뒤 다시 열어 반영됐는지",
        "Client ID 끝 4자리가 client_id_suffix와 같은 앱인지",
        "Redirect URI가 redirect_uri와 글자 그대로 같은지",
        "앱 상태(테스트/판매)와 설치 대상 쇼핑몰이 inameeso인지",
      ],
    });
  }

  const state = signState(cfg.clientSecret);
  const url = new URL(`https://${cfg.mallId}.cafe24api.com/api/v2/oauth/authorize`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("state", state);
  url.searchParams.set("redirect_uri", redirectUri(req.url));
  url.searchParams.set("scope", preset.scopes.join(" "));
  const res = NextResponse.redirect(url);
  res.cookies.set(STATE_COOKIE, state, { ...cookieOpts, maxAge: 600 });
  res.cookies.set(STEP_COOKIE, String(preset.step), { ...cookieOpts, maxAge: 600 });
  return res;
}
