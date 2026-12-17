"use client";
import { useEffect, useRef, useState } from "react";

// 텍스트가 바뀔 때 왼쪽부터 글자가 "해독"되듯 확정되는 전환 효과 — 한글→코드 붕괴 순간이 눈에 보임
const GL_H = "가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허";
const GL_L = "abcdefghijklmnopqrstuvwxyz{}();=<>_[]";

export function useMorph(text, enabled) {
  const [shown, setShown] = useState(text);
  const prev = useRef(text);
  useEffect(() => {
    if (!enabled || text === prev.current) {
      setShown(text);
      prev.current = text;
      return;
    }
    prev.current = text;
    const target = text || "";
    const start = performance.now();
    const dur = Math.min(700, 260 + target.length * 3);
    let raf;
    let last = 0;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / dur);
      if (now - last > 45 || p === 1) {
        last = now;
        let o = "";
        for (let i = 0; i < target.length; i++) {
          const ch = target[i];
          if (i / target.length < p || /\s/.test(ch)) o += ch;
          else {
            o +=
              ch >= "가" && ch <= "힣"
                ? GL_H[(Math.random() * GL_H.length) | 0]
                : GL_L[(Math.random() * GL_L.length) | 0];
          }
        }
        setShown(o);
      }
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, enabled]);
  return shown;
}
