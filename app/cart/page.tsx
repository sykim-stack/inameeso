"use client";
import { products, checkoutUrl, won, SHIPPING_FEE, FREE_SHIPPING_OVER } from "@/lib/products";
import { useCart } from "@/components/Cart";

export default function CartPage() {
  const { items, setQty } = useCart();
  const lines = items
    .map((i) => ({ item: i, product: products.find((p) => p.slug === i.slug) }))
    .filter((l) => l.product);
  const subtotal = lines.reduce((s, l) => s + l.product!.price * l.item.qty, 0);
  const shipping = subtotal === 0 || subtotal >= FREE_SHIPPING_OVER ? 0 : SHIPPING_FEE;
  return (
    <>
      <h1>장바구니</h1>
      {lines.length === 0 && <p className="empty">담긴 상품이 없어요.</p>}
      {lines.map(({ item, product }) => (
        <div key={item.slug} className="cartline">
          <div>
            <div>{product!.name}</div>
            <div>{won(product!.price)}</div>
          </div>
          <div className="qty">
            <button onClick={() => setQty(item.slug, item.qty - 1)}>-</button>
            <span> {item.qty} </span>
            <button onClick={() => setQty(item.slug, item.qty + 1)}>+</button>
          </div>
        </div>
      ))}
      {lines.length > 0 && (
        <>
          <p>상품 합계 {won(subtotal)} · 배송비 {won(shipping)} ({won(FREE_SHIPPING_OVER)} 이상 무료)</p>
          <p className="price">결제 예정액 {won(subtotal + shipping)}</p>
          <p>결제는 카페24 계산대에서 진행돼요. 지금은 상품별 바로구매로 넘어갑니다.</p>
          <div className="row">
            {lines.map(({ product }) => {
              const url = checkoutUrl(product!);
              return url && product!.cafe24Selling ? (
                <a key={product!.slug} className="btn" href={url}>{product!.name} 결제하기</a>
              ) : (
                <button key={product!.slug} className="btn" disabled>
                  {product!.name} {product!.cafe24ProductNo ? "판매 준비 중" : "등록 준비 중"}
                </button>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
