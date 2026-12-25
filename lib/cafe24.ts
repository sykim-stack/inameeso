import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";

// 카페24 OAuth + 상품 읽기 전용 연결.
// 토큰은 코드/DB/로그에 남기지 않고, Client Secret에서 파생한 키로
// AES-256-GCM 암호화한 httpOnly 쿠키에만 보관한다 (운영자 브라우저 전용).
export const TOKEN_COOKIE = "cafe24_tokens";
export const STATE_COOKIE = "cafe24_oauth_state";
export const STEP_COOKIE = "cafe24_oauth_step";
// 카페24 공식 문서(apidocs.cafe24.com Admin API 인증 + Admin API scope 목록):
// scope는 공백 구분이고, 등록 권한의 부분집합만 요청할 수 있다.
// 최소 권한 사다리: 상품 읽기(1) -> +상품 쓰기(2, 자동 등록 핵심)
// -> +상품분류·상점 읽기(3, 보조).
// 순서 우회 이유: 2026-12-25 상품분류 읽기를 앱에 추가·저장·재확인한 뒤에도
// 상품분류 포함 요청이 invalid_scope로 돌아왔다 (반영 지연인지 다른 원인인지
// 미확인). 상품 읽기·쓰기와 상점 읽기는 원래부터 등록돼 있었으므로,
// 막힌 보조 권한을 뒤로 미루고 자동 등록 핵심인 상품 쓰기부터 연다.
// 상품분류 반영이 확인되면 3단계로 넓힌다.
// 주문·게시판·앱 권한은 지금 필요 없어 요청하지 않는다 (2026-12-25 여리 승인,
// 목표는 샤워기 세트 자동 등록).
export const SCOPE_STEPS = [
  { step: 1, label: "상품 읽기만", scopes: ["mall.read_product"] },
  {
    step: 2,
    label: "+ 상품 쓰기 (자동 등록 핵심)",
    scopes: ["mall.read_product", "mall.write_product"],
  },
  {
    step: 3,
    label: "+ 상품분류·상점 읽기 (보조, 반영 확인 뒤)",
    scopes: [
      "mall.read_product",
      "mall.write_product",
      "mall.read_category",
      "mall.read_store",
    ],
  },
] as const;

export function scopeStep(step: number) {
  return SCOPE_STEPS.find((s) => s.step === step) ?? null;
}

// 최종 단계(3단계) 권한. 기본 연결은 1단계 최소 권한부터 시작한다.
export const SCOPES = SCOPE_STEPS[SCOPE_STEPS.length - 1].scopes.join(" ");

export type Cafe24Tokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch ms
  refreshExpiresAt: number;
};

export function cafe24Config() {
  const mallId = process.env.CAFE24_MALL_ID;
  const clientId = process.env.CAFE24_CLIENT_ID;
  const clientSecret = process.env.CAFE24_CLIENT_SECRET;
  if (!mallId || !clientId || !clientSecret) return null;
  return { mallId, clientId, clientSecret };
}

export function redirectUri(reqUrl: string) {
  return new URL("/api/cafe24/oauth/callback", reqUrl).toString();
}

function key(secret: string) {
  return createHash("sha256").update("inameeso-cafe24:" + secret).digest();
}

export function sealTokens(tokens: Cafe24Tokens, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(secret), iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(tokens), "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}

export function unsealTokens(value: string | undefined, secret: string): Cafe24Tokens | null {
  if (!value) return null;
  try {
    const [iv, tag, enc] = value.split(".").map((s) => Buffer.from(s, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", key(secret), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
    const t = JSON.parse(plain) as Cafe24Tokens;
    return t.accessToken && t.refreshToken ? t : null;
  } catch {
    return null;
  }
}

async function tokenRequest(body: URLSearchParams): Promise<Cafe24Tokens> {
  const cfg = cafe24Config();
  if (!cfg) throw new Error("cafe24_not_configured");
  const res = await fetch(`https://${cfg.mallId}.cafe24api.com/api/v2/oauth/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization:
        "Basic " + Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64"),
    },
    body,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`cafe24_token_${res.status}`);
  const j = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_at?: string;
    refresh_token_expires_at?: string;
  };
  const now = Date.now();
  return {
    accessToken: j.access_token,
    refreshToken: j.refresh_token,
    expiresAt: j.expires_at ? Date.parse(j.expires_at) : now + 2 * 60 * 60 * 1000,
    refreshExpiresAt: j.refresh_token_expires_at
      ? Date.parse(j.refresh_token_expires_at)
      : now + 14 * 24 * 60 * 60 * 1000,
  };
}

export function exchangeCode(code: string, reqUrl: string) {
  return tokenRequest(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(reqUrl),
    }),
  );
}

export function refreshTokens(refreshToken: string) {
  return tokenRequest(
    new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
  );
}

// 상품 읽기 전용. 필요한 필드만 골라 반환한다.
export async function fetchProducts(accessToken: string) {
  const cfg = cafe24Config();
  if (!cfg) throw new Error("cafe24_not_configured");
  const res = await fetch(
    `https://${cfg.mallId}.cafe24api.com/api/v2/admin/products?limit=100`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "X-Cafe24-Api-Version": "2026-03-01",
      },
      cache: "no-store",
    },
  );
  if (!res.ok) throw new Error(`cafe24_products_${res.status}`);
  const j = (await res.json()) as { products?: Array<Record<string, unknown>> };
  return (j.products ?? []).map((p) => ({
    productNo: p.product_no,
    productCode: p.product_code,
    name: p.product_name,
    price: p.price,
    display: p.display,
    selling: p.selling,
  }));
}

export const cookieOpts = {
  httpOnly: true,
  secure: true,
  sameSite: "lax" as const,
  path: "/",
};

// 쿠키에 기대지 않는 서명 state. 카페24 공식 예시(random_string, hex)와
// 같은 결로 짧은 hex만 쓴다 — 점·긴 base64url이 승인 화면을 거치며
// 변형/절단될 가능성을 없앤다. 형식: 만료초(8hex)+nonce(16hex)+서명(32hex)
export function signState(secret: string): string {
  const exp = Math.floor((Date.now() + 10 * 60 * 1000) / 1000)
    .toString(16).padStart(8, "0");
  const nonce = randomBytes(8).toString("hex");
  const body = exp + nonce;
  const sig = createHmac("sha256", key(secret)).update(body).digest("hex").slice(0, 32);
  return body + sig;
}

export function verifyState(state: string | null, secret: string): boolean {
  if (!state || !/^[0-9a-f]{56}$/.test(state)) return false;
  const body = state.slice(0, 24);
  const sig = state.slice(24);
  const expected = createHmac("sha256", key(secret)).update(body).digest("hex").slice(0, 32);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  return parseInt(state.slice(0, 8), 16) * 1000 > Date.now();
}
