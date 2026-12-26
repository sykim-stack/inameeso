// 상품 진열 설정 파일. 게시 완료(listing_published) 상품만 여기에 올린다.
// 카페24 등록 뒤 cafe24ProductNo를 채우면 바로구매 링크 주소가 정해지고,
// cafe24Selling이 true가 돼야(판매 개시) 앞면에서 결제 링크가 열린다.
// 그 전에는 "판매 준비 중"으로 표시한다 — 판매안함 상품으로 손님을 보내지 않는다.
export type Product = {
  slug: string;
  name: string;
  category: string;
  bundle: string;
  price: number;
  imageUrl: string | null;
  description: string;
  cafe24ProductNo: number | null; // null이면 등록 준비 중
  cafe24Selling: boolean; // 카페24 판매함 여부. false면 판매 준비 중 표시, 결제 링크 닫힘
};

export const CATEGORIES = ["주방", "욕실", "청소", "육아", "생활"] as const;

export const SHIPPING_FEE = 3500;
export const FREE_SHIPPING_OVER = 50000;

export const products: Product[] = [
  {
    slug: "shower-filter-set",
    name: "정수 샤워기 헤드 리필 15개 1년 세트 녹물제거",
    category: "욕실",
    bundle: "헤드 1개 + 전용 리필 15개",
    price: 29900,
    imageUrl: "/images/shower-set-main.jpg",
    description:
      "샤워기 헤드 1개와 전용 리필 15개 세트입니다. 리필은 사용 환경에 따라 주기적으로 교체해 주세요.",
    // 2026-12-25 카페24 등록 완료: 상품번호 36, 상품코드 P00000BK.
    // 2026-12-26 판매 개시: 진열함+판매함.
    cafe24ProductNo: 36,
    cafe24Selling: true,
  },
];

export function checkoutUrl(p: Product): string | null {
  if (!p.cafe24ProductNo) return null;
  // 임시(2026-12-26): shop.meesomall.co.kr DNS가 와일드카드에 밀려 https가 끊겨
  // 카페24 직접 주소로 되돌림. shop 레코드 수정 후 shop.meesomall.co.kr로 복귀.
  return `https://inameeso.cafe24.com/surl/O/${p.cafe24ProductNo}`;
}

export const won = (n: number) => n.toLocaleString("ko-KR") + "원";
