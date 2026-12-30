import "./globals.css";
import Link from "next/link";
import { CartProvider } from "@/components/Cart";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "아이나미소 — 생활필수품 묶음 가게",
  description: "매일 쓰는 생활필수품을 묶음으로, 아이나미소.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <CartProvider>
          <header className="top">
            <Link href="/" className="brand" aria-label="아이나미소 홈"><img src="/images/logo.png" alt="Ina Meeso 아이나미소" className="brand-logo" /></Link>
            <nav>
              <Link href="/cart">장바구니</Link>
            </nav>
          </header>
          <main>{children}</main>
          <footer className="foot">
            <p>아이나미소 · 배송비 3,500원 · 배송기간 3~7일</p>
            <p>
              <a href="https://corering.meesomall.co.kr">코어링</a> ·{" "}
              <a href="https://corenull.meesomall.co.kr">코어널</a>
            </p>
          </footer>
        </CartProvider>
      </body>
    </html>
  );
}
