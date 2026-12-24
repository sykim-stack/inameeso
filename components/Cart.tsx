"use client";
import { createContext, useContext, useEffect, useState, ReactNode } from "react";

export type CartItem = { slug: string; qty: number };
const Ctx = createContext<{ items: CartItem[]; add: (slug: string) => void; setQty: (slug: string, qty: number) => void }>({ items: [], add: () => {}, setQty: () => {} });
export const useCart = () => useContext(Ctx);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  useEffect(() => {
    try { setItems(JSON.parse(localStorage.getItem("inameeso-cart") || "[]")); } catch {}
  }, []);
  const save = (next: CartItem[]) => { setItems(next); localStorage.setItem("inameeso-cart", JSON.stringify(next)); };
  const add = (slug: string) => save(items.some(i => i.slug === slug) ? items.map(i => i.slug === slug ? { ...i, qty: i.qty + 1 } : i) : [...items, { slug, qty: 1 }]);
  const setQty = (slug: string, qty: number) => save(qty <= 0 ? items.filter(i => i.slug !== slug) : items.map(i => i.slug === slug ? { ...i, qty } : i));
  return <Ctx.Provider value={{ items, add, setQty }}>{children}</Ctx.Provider>;
}
