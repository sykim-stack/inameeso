import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";

// 카페24 OAuth + 상품 읽기 전용 연결.
// 토큰은 코드/DB/로그에 남기지 않고, Client Secret에서 파생한 키로
// AES-256-GCM 암호화한 httpOnly 쿠키에만 보관한다 (운영자 브라우저 전용).
// 카페24 앱(아이나미소_통합모듈)에 등록된 API 버전. 헤더가 앱 버전과
// 다르면 400으로 거절된다 (2026-12-25 실확인: 2026-03-01 요청 거절,
// 앱 기본값 2026-12-01). 개발자센터에서 앱 버전을 올리면 여기도 같이 올린다.
export const CAFE24_API_VERSION = "2026-12-01";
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
        "X-Cafe24-Api-Version": CAFE24_API_VERSION,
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

// ---- 샤워기 세트 등록 (여리 등록 확인 게이트) ----
// 2026-12-25 콘텐츠 확인 승인 완료, 등록대기방. 등록은 진열안함+판매안함으로
// 강제하고, 판매 개시는 여리 등록 확인 뒤 별도 단계다.
// 카테고리(욕실)는 상품분류 읽기 권한 반영이 확인되지 않아 category_no를
// 알 수 없으므로 붙이지 않는다. 진열안함이면 분류 없이 등록 가능하다.
// 배송비는 상품별 필드 형식이 문서로 확정되지 않아 몰 기본 배송 설정을
// 따르고, 안내 문구만 상세에 넣는다. 판매 개시 전 관리자에서 확인할 것.
// 금액 필드(price·supply_price 등)는 정수 문자열로 보내야 한다
// (2026-12-25 실확인: supply_price 누락 시 422 "can only contain integers
// and should be in strings"). 공급가(원가)는 실제 도매가를 코드에 박지
// 않고 "0"으로 등록한다 — 판매 개시 전 관리자에서 실제 원가로 고칠 것.
export const SHOWER_SET = {
  productName: "정수 샤워기 헤드 리필 15개 1년 세트 녹물제거",
  customProductCode: "INAMEESO-SHOWER-SET-01",
  price: 29900,
  imageUrl:
    "https://onimg.onch3.co.kr/products/2025/04/25/1745559046_5K8J8Y5C7S.jpg",
} as const;

export class Cafe24ApiError extends Error {
  status: number;
  code: string | null;
  constructor(status: number, code: string | null, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function redactLong(text: string): string {
  return text.replace(/[A-Za-z0-9_-]{24,}/g, "[가림]").slice(0, 300);
}

async function cafe24Admin(
  accessToken: string,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
): Promise<Record<string, unknown>> {
  const cfg = cafe24Config();
  if (!cfg) throw new Error("cafe24_not_configured");
  const res = await fetch(`https://${cfg.mallId}.cafe24api.com/api/v2/admin${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "X-Cafe24-Api-Version": CAFE24_API_VERSION,
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    redirect: "error",
  });
  const text = await res.text();
  let data: Record<string, unknown> | null = null;
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = (data?.error ?? {}) as Record<string, unknown>;
    const code = typeof err.code === "string" || typeof err.code === "number" ? String(err.code) : null;
    const message =
      typeof err.message === "string" ? redactLong(err.message) : `카페24 응답 ${res.status}`;
    throw new Cafe24ApiError(res.status, code, message);
  }
  return data ?? {};
}

type ExistingProduct = {
  productNo: number;
  productCode: string | null;
  display: string | null;
  selling: string | null;
};

async function findExistingShowerSet(accessToken: string): Promise<ExistingProduct | null> {
  const queries = [
    `custom_product_code=${encodeURIComponent(SHOWER_SET.customProductCode)}`,
    `product_name=${encodeURIComponent(SHOWER_SET.productName)}`,
  ];
  for (const q of queries) {
    const data = await cafe24Admin(accessToken, "GET", `/products?shop_no=1&limit=100&${q}`);
    const list = Array.isArray(data.products) ? (data.products as Record<string, unknown>[]) : [];
    const hit = list.find(
      (p) =>
        p.custom_product_code === SHOWER_SET.customProductCode ||
        p.product_name === SHOWER_SET.productName,
    );
    if (hit && typeof hit.product_no === "number") {
      return {
        productNo: hit.product_no,
        productCode: typeof hit.product_code === "string" ? hit.product_code : null,
        display: typeof hit.display === "string" ? hit.display : null,
        selling: typeof hit.selling === "string" ? hit.selling : null,
      };
    }
  }
  return null;
}

async function uploadShowerImage(accessToken: string, productNo: number): Promise<boolean> {
  try {
    const img = await fetch(SHOWER_SET.imageUrl, { cache: "no-store" });
    if (!img.ok) return false;
    const type = img.headers.get("content-type") ?? "";
    if (!/^image\/(jpeg|png|gif|webp)/.test(type)) return false;
    const buf = Buffer.from(await img.arrayBuffer());
    if (buf.length === 0 || buf.length > 5 * 1024 * 1024) return false;
    const dataUri = `data:${type.split(";")[0]};base64,${buf.toString("base64")}`;
    await cafe24Admin(accessToken, "POST", `/products/${productNo}/images`, {
      shop_no: 1,
      request: { image_upload_type: "A", detail_image: dataUri },
    });
    return true;
  } catch {
    return false;
  }
}

export type RegisterResult = {
  created: boolean;
  productNo: number;
  productCode: string | null;
  display: string | null;
  selling: string | null;
  imageUploaded: boolean | null;
};

export async function registerShowerSet(accessToken: string): Promise<RegisterResult> {
  const existing = await findExistingShowerSet(accessToken);
  if (existing) {
    return { created: false, ...existing, imageUploaded: null };
  }
  const data = await cafe24Admin(accessToken, "POST", "/products", {
    shop_no: 1,
    request: {
      product_name: SHOWER_SET.productName,
      custom_product_code: SHOWER_SET.customProductCode,
      price: String(SHOWER_SET.price),
      supply_price: "0",
      display: "F",
      selling: "F",
      product_condition: "N",
      summary_description: "맑은하루 소형 정수 샤워기 헤드 1개 + 전용 리필 15개(3개입×5) 세트",
      simple_description: "헤드 1개 + 전용 리필 15개",
      description: [
        "<h3>구성 한눈에</h3>",
        "<p>맑은하루 소형 정수 샤워기 헤드 1개 + 전용 리필 15개(3개입 × 5) 세트입니다.</p>",
        "<h3>리필 교체 주기</h3>",
        "<p>리필은 사용 환경과 수질에 따라 주기적으로 교체해 주세요.</p>",
        "<h3>전용 규격 안내</h3>",
        "<p>이 세트의 리필은 함께 제공되는 헤드 전용 규격입니다.</p>",
        "<h3>배송·교환 안내</h3>",
        "<p>배송비 3,500원, 50,000원 이상 무료배송. 배송기간 3~7일 안내.</p>",
      ].join("\n"),
    },
  });
  const product = (data.product ?? {}) as Record<string, unknown>;
  const productNo = typeof product.product_no === "number" ? product.product_no : null;
  if (!productNo) {
    throw new Cafe24ApiError(502, null, "등록 응답에 상품번호가 없습니다. 관리자에서 중복 여부를 확인해 주세요.");
  }
  const imageUploaded = await uploadShowerImage(accessToken, productNo);
  return {
    created: true,
    productNo,
    productCode: typeof product.product_code === "string" ? product.product_code : null,
    display: typeof product.display === "string" ? product.display : "F",
    selling: typeof product.selling === "string" ? product.selling : "F",
    imageUploaded,
  };
}

// ---- 베트남 집밥 5종 세트 등록 (여리 콘텐츠 확인 승인 2026-12-28) ----
// 진열안함+판매안함으로 등록. 판매 개시·앞면 게재는 등록 확인 뒤 별도.
// 카테고리(식품)는 상품분류 쓰기 권한이 앱에 없어 붙이지 않는다.
// 판매 개시 전 관리자에서 카테고리·배송비·공급가(등록 시 0) 확인·수정.
export const VIETNAM_SET = {
  productName: "베트남 집밥 5종 세트 쌀국수 월남쌈 재료 피쉬소스 해선장 라이스페이퍼",
  customProductCode: "INAMEESO-VIETNAM-SET-01",
  price: 29900,
  imageUrl: "https://meesomall.co.kr/images/vietnam-set-main.jpg",
} as const;

async function findExistingVietnamSet(accessToken: string): Promise<ExistingProduct | null> {
  const queries = [
    `custom_product_code=${encodeURIComponent(VIETNAM_SET.customProductCode)}`,
    `product_name=${encodeURIComponent(VIETNAM_SET.productName)}`,
  ];
  for (const q of queries) {
    const data = await cafe24Admin(accessToken, "GET", `/products?shop_no=1&limit=100&${q}`);
    const list = Array.isArray(data.products) ? (data.products as Record<string, unknown>[]) : [];
    const hit = list.find(
      (p) =>
        p.custom_product_code === VIETNAM_SET.customProductCode ||
        p.product_name === VIETNAM_SET.productName,
    );
    if (hit && typeof hit.product_no === "number") {
      return {
        productNo: hit.product_no,
        productCode: typeof hit.product_code === "string" ? hit.product_code : null,
        display: typeof hit.display === "string" ? hit.display : null,
        selling: typeof hit.selling === "string" ? hit.selling : null,
      };
    }
  }
  return null;
}

async function uploadVietnamImage(accessToken: string, productNo: number): Promise<boolean> {
  try {
    const img = await fetch(VIETNAM_SET.imageUrl, { cache: "no-store" });
    if (!img.ok) return false;
    const type = img.headers.get("content-type") ?? "";
    if (!/^image\/(jpeg|png|gif|webp)/.test(type)) return false;
    const buf = Buffer.from(await img.arrayBuffer());
    if (buf.length === 0 || buf.length > 5 * 1024 * 1024) return false;
    const dataUri = `data:${type.split(";")[0]};base64,${buf.toString("base64")}`;
    await cafe24Admin(accessToken, "POST", `/products/${productNo}/images`, {
      shop_no: 1,
      request: { image_upload_type: "A", detail_image: dataUri },
    });
    return true;
  } catch {
    return false;
  }
}

export async function registerVietnamSet(accessToken: string): Promise<RegisterResult> {
  const existing = await findExistingVietnamSet(accessToken);
  if (existing) {
    return { created: false, ...existing, imageUploaded: null };
  }
  const data = await cafe24Admin(accessToken, "POST", "/products", {
    shop_no: 1,
    request: {
      product_name: VIETNAM_SET.productName,
      custom_product_code: VIETNAM_SET.customProductCode,
      price: String(VIETNAM_SET.price),
      supply_price: "0",
      display: "F",
      selling: "F",
      product_condition: "N",
      summary_description: "쌀국수·월남쌈 기본 재료 5종을 한 상자에 모은 베트남 가정식 재료 세트",
      simple_description: "쌀국수면·피쉬소스·해선장·라이스페이퍼·스위트칠리 5종",
      description: [
        "<h3>베트남 집밥, 재료 찾는 것부터 막히죠</h3>",
        "<p>쌀국수면은 있는데 피쉬소스가 없고, 라이스페이퍼는 있는데 찍어 먹을 소스가 없고. 이 세트는 쌀국수와 월남쌈에 필요한 기본 재료를 한 상자에 모았습니다. 따로따로 주문할 필요 없이, 도착한 날 바로 끓이고 말 수 있게요.</p>",
        "<h3>구성품</h3>",
        "<p><strong>쌀국수면 (몬라이스 누들 3mm 250g)</strong> — 물국수용 쌀면. 끓는 물에 삶아 육수에 말아 먹는 기본 면.</p>",
        "<p><strong>피쉬소스 (스퀴드 700ml)</strong> — 쌀국수 국물의 간을 잡고, 월남쌈 소스의 베이스가 되는 재료. 한 병이면 여러 번 나눠 씁니다.</p>",
        "<p><strong>해선장 (이금기 240g)</strong> — 쌀국수에 한 숟갈 풀어 먹는 진한 소스. 볶음 요리에도.</p>",
        "<p><strong>라이스페이퍼 (몬 16cm 사각 300g)</strong> — 따뜻한 물에 적셔 채소·새우·고기를 말아 먹는 월남쌈용.</p>",
        "<p><strong>스위트 칠리소스 (몬 295ml)</strong> — 월남쌈 찍어 먹는 달콤한 소스. 튀김·구이에도 곁들일 수 있습니다.</p>",
        "<h3>쌀국수 기본 레시피</h3>",
        "<p>1. 쌀국수면을 끓는 물에 삶아 찬물에 헹궈 물기를 뺀다. (삶는 시간은 제품 표시 확인)</p>",
        "<p>2. 물에 양파·생강·고기(소고기 또는 닭)를 넣고 육수를 낸다. 시판 육수를 써도 된다.</p>",
        "<p>3. 피쉬소스로 간을 맞춘다. 처음엔 적게 넣고 맛보며 조절.</p>",
        "<p>4. 그릇에 면과 육수를 담고 숙주·양파·허브를 올린다. 해선장과 칠리소스는 취향껏 곁들인다.</p>",
        "<h3>월남쌈 기본 레시피</h3>",
        "<p>1. 채소(상추·오이·당근 등)와 새우 또는 고기를 먹기 좋게 준비한다.</p>",
        "<p>2. 라이스페이퍼를 따뜻한 물에 살짝 적셔 도마에 편다. 오래 담그면 찢어지니 빠르게.</p>",
        "<p>3. 재료를 올리고 양옆을 접은 뒤 단단히 만다.</p>",
        "<p>4. 스위트 칠리소스에 찍어 먹는다. 피쉬소스에 물·설탕·레몬을 섞으면 또 다른 소스가 된다.</p>",
        "<h3>제품 표시정보</h3>",
        "<p>몬라이스 누들 3mm 250g · 태국 · 수입원 (주)코만푸드 · 실온 보관 · 소비기한 제품 별도표기</p>",
        "<p>스퀴드 피시소스 700ml · 태국 · 코만푸드 · 실온 보관, 개봉 후 냉장 · 소비기한 제품 별도표기</p>",
        "<p>이금기 해선장 240g · 중국 · 수입판매원 오뚜기 · 서늘한 곳 보관, 개봉 후 냉장 · 소비기한 제품 별도표기</p>",
        "<p>몬 월남쌈 라이스페이퍼 16cm 사각 300g · 베트남 · 코만푸드 · 실온 보관 · 소비기한 제품 별도표기</p>",
        "<p>몬 스위트 칠리소스 295ml · 태국 · 코만푸드 · 실온 보관, 개봉 후 냉장 · 소비기한 제품 별도표기</p>",
        "<h3>배송 안내</h3>",
        "<p>배송비 3,500원, 50,000원 이상 무료배송. 주문 후 3일 이내 발송 안내.</p>",
      ].join("\n"),
    },
  });
  const product = (data.product ?? {}) as Record<string, unknown>;
  const productNo = typeof product.product_no === "number" ? product.product_no : null;
  if (!productNo) {
    throw new Cafe24ApiError(502, null, "등록 응답에 상품번호가 없습니다. 관리자에서 중복 여부를 확인해 주세요.");
  }
  const imageUploaded = await uploadVietnamImage(accessToken, productNo);
  return {
    created: true,
    productNo,
    productCode: typeof product.product_code === "string" ? product.product_code : null,
    display: typeof product.display === "string" ? product.display : "F",
    selling: typeof product.selling === "string" ? product.selling : "F",
    imageUploaded,
  };
}
