"use client";
import { use } from "react";
import Link from "next/link";
import { products, checkoutUrl, won, SHIPPING_FEE } from "@/lib/products";
import { useCart } from "@/components/Cart";

export default function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const p = products.find((x) => x.slug === slug);
  const { add } = useCart();
  if (!p) return <p className="empty">상품을 찾을 수 없어요.</p>;
  const url = checkoutUrl(p);
  return (
    <div className="detail">
      {p.imageUrl && <img src={p.imageUrl} alt={p.name} />}
      <p className="bundle">{p.bundle}</p>
      <h1>{p.name}</h1>
      <p className="price">{won(p.price)}</p>
      <p>{p.description}</p>
      <p>배송비 {won(SHIPPING_FEE)} · 배송기간 3~7일</p>
      <div className="row">
        <button className="btn ghost" onClick={() => add(p.slug)}>장바구니 담기</button>
        {url && p.cafe24Selling ? (
          <a className="btn" href={url}>바로 구매</a>
        ) : (
          <button className="btn" disabled>
            {p.cafe24ProductNo ? "판매 준비 중" : "등록 준비 중"}
          </button>
        )}
        <Link className="btn ghost" href="/cart">장바구니 보기</Link>
      </div>
    </div>
  );
}
