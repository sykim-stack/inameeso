import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";

// 카페24 OAuth + 상품 읽기 전용 연결.
// 토큰은 코드/DB/로그에 남기지 않고, Client Secret에서 파생한 키로
// AES-256-GCM 암호화한 httpOnly 쿠키에만 보관한다 (운영자 브라우저 전용).
export const TOKEN_COOKIE = "cafe24_tokens";
export const STATE_COOKIE = "cafe24_oauth_state";
export const SCOPES = "mall.read_product mall.read_category mall.read_store";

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

// 쿠키에 기대지 않는 서명 state. 승인 화면을 다른 브라우저 컨텍스트에서
// 열어도(인앱 브라우저 등) 콜백에서 검증할 수 있게 한다.
export function signState(secret: string): string {
  const payload = Buffer.from(JSON.stringify({
    n: randomBytes(16).toString("base64url"),
    exp: Date.now() + 10 * 60 * 1000,
  })).toString("base64url");
  const sig = createHmac("sha256", key(secret)).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyState(state: string | null, secret: string): boolean {
  if (!state) return false;
  const [payload, sig] = state.split(".");
  if (!payload || !sig) return false;
  const expected = createHmac("sha256", key(secret)).update(payload).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const j = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { exp?: number };
    return typeof j.exp === "number" && j.exp > Date.now();
  } catch { return false; }
}
