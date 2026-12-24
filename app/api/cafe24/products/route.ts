import { NextRequest, NextResponse } from "next/server";
import {
  cafe24Config,
  cookieOpts,
  fetchProducts,
  refreshTokens,
  sealTokens,
  TOKEN_COOKIE,
  unsealTokens,
} from "@/lib/cafe24";

export const dynamic = "force-dynamic";

// 상품 읽기 전용. 연결(승인)한 운영자 브라우저 쿠키가 있어야 동작한다.
export async function GET(req: NextRequest) {
  const cfg = cafe24Config();
  if (!cfg) return NextResponse.json({ error: "cafe24_not_configured" }, { status: 500 });
  let tokens = unsealTokens(req.cookies.get(TOKEN_COOKIE)?.value, cfg.clientSecret);
  if (!tokens) {
    return NextResponse.json(
      { error: "not_connected", connect: "/api/cafe24/connect" },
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
    const products = await fetchProducts(tokens.accessToken);
    return NextResponse.json(
      { count: products.length, products },
      { headers: res.headers },
    );
  } catch {
    return NextResponse.json({ error: "cafe24_products_failed" }, { status: 502 });
  }
}
