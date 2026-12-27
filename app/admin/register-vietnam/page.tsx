"use client";

import { useState } from "react";

// 운영자 전용 등록 확인 페이지. 공개 앞면에 진입점은 없고 주소로 직접 연다.
// 버튼을 누르면 카페24에 진열안함+판매안함으로 등록된다. 판매 개시는 별도.
type Result = {
  created?: boolean;
  productNo?: number;
  productCode?: string | null;
  display?: string | null;
  selling?: string | null;
  imageUploaded?: boolean | null;
  error?: string;
  message?: string;
  cafe24_status?: number;
  cafe24_code?: string | null;
  connect?: string;
};

export default function RegisterVietnamPage() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function register() {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/cafe24/register-vietnam", { method: "POST" });
      setResult((await res.json()) as Result);
    } catch {
      setResult({ error: "network", message: "요청이 닿지 않았습니다. 다시 눌러도 중복 등록은 막혀 있습니다." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h1>베트남 집밥 5종 세트 등록 확인</h1>
      <div className="card" style={{ padding: 18 }}>
        <p><strong>상품명</strong> 베트남 집밥 5종 세트 쌀국수 월남쌈 재료 피쉬소스 해선장 라이스페이퍼</p>
        <p><strong>구성</strong> 쌀국수면 250g · 피쉬소스 700ml · 해선장 240g · 라이스페이퍼 300g · 스위트칠리 295ml</p>
        <p><strong>판매가</strong> 29,900원</p>
        <p><strong>배송 안내</strong> 배송비 3,500원 · 50,000원 이상 무료 · 주문 후 3일 이내 발송</p>
        <p><strong>등록 상태</strong> 진열안함 + 판매안함 (판매 개시는 등록 확인 뒤 따로)</p>
        <p style={{ color: "#6b7186" }}>
          이미 같은 상품이 있으면 새로 만들지 않고 기존 상품번호를 보여줍니다.
          카테고리(식품)와 배송비, 공급가(원가, 등록 시 0)는 판매 개시 전에
          카페24 관리자에서 실제 값으로 확인·수정합니다.
        </p>
        <div className="row">
          <button className="btn" onClick={register} disabled={busy}>
            {busy ? "등록 중…" : "판매안함으로 등록"}
          </button>
        </div>
      </div>

      {result && !result.error && (
        <div className="card" style={{ padding: 18, marginTop: 16 }}>
          <p>
            <strong>{result.created ? "등록됐습니다." : "이미 등록된 상품이 있습니다."}</strong>
          </p>
          <p>상품번호 {result.productNo} · 상품코드 {result.productCode ?? "-"}</p>
          <p>
            진열 {result.display === "T" ? "함" : "안함"} · 판매 {result.selling === "T" ? "함" : "안함"}
            {result.created &&
              (result.imageUploaded ? " · 대표 이미지 등록됨" : " · 대표 이미지 등록 실패(관리자에서 추가 필요)")}
          </p>
          <p style={{ color: "#6b7186" }}>
            이 상품번호를 뮤에게 알려주면 창고 카드와 앞면 바로구매 링크에 기록합니다.
          </p>
        </div>
      )}
      {result?.error && (
        <div className="card" style={{ padding: 18, marginTop: 16 }}>
          <p><strong>등록되지 않았습니다.</strong></p>
          <p>{result.message ?? result.error}</p>
          {result.cafe24_status && (
            <p style={{ color: "#6b7186" }}>
              카페24 응답 {result.cafe24_status}
              {result.cafe24_code ? ` · 코드 ${result.cafe24_code}` : ""}
            </p>
          )}
          {result.connect && (
            <p>
              <a href={result.connect} style={{ textDecoration: "underline" }}>
                카페24 상품 쓰기 승인하러 가기
              </a>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
