"use client";
import { useState } from "react";
import Link from "next/link";
import { products, CATEGORIES, won } from "@/lib/products";

export default function Home() {
  const [cat, setCat] = useState<string>("전체");
  const [q, setQ] = useState("");
  const list = products.filter(
    (p) => (cat === "전체" || p.category === cat) && p.name.includes(q)
  );
  return (
    <>
      <section className="hero">
        <h1>매일 쓰는 것, 묶음으로</h1>
        <p>생활필수품을 한 번에 넉넉하게. 결제는 카페24 계산대에서 안전하게.</p>
      </section>
      <input className="search" placeholder="상품 검색" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips">
        {["전체", ...CATEGORIES].map((c) => (
          <button key={c} className={"chip" + (cat === c ? " on" : "")} onClick={() => setCat(c)}>{c}</button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="empty">아직 진열된 상품이 없어요. 곧 채워집니다.</p>
      ) : (
        <div className="grid">
          {list.map((p) => (
            <Link key={p.slug} href={`/product/${p.slug}`} className="card">
              {p.imageUrl && <img src={p.imageUrl} alt={p.name} />}
              <div className="body">
                <div className="bundle">{p.bundle}</div>
                <div>{p.name}</div>
                <div className="price">{won(p.price)}</div>
                {!p.cafe24Selling && (
                  <div>{p.cafe24ProductNo ? "판매 준비 중" : "등록 준비 중"}</div>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
