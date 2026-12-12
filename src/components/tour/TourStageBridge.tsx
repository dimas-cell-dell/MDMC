"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useMdis } from "@/components/shell/MdisProvider";
import type {
  IframeToStageMessage,
  StageToIframeMessage,
} from "@/lib/tour/chapters";

function postToParent(msg: IframeToStageMessage): void {
  if (typeof window === "undefined") return;
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(msg, window.location.origin);
  }
}

async function waitForSelector(
  selector: string,
  timeoutMs = 8000
): Promise<HTMLElement | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const el = document.querySelector(selector);
    if (el instanceof HTMLElement) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return el;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  return null;
}

type TextField = HTMLInputElement | HTMLTextAreaElement;

/** Kolom teks pada elemen itu sendiri atau di dalamnya (pembungkus komponen). */
function findTextField(el: HTMLElement): TextField | null {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el;
  const inner = el.querySelector("input, textarea");
  return inner instanceof HTMLInputElement || inner instanceof HTMLTextAreaElement ? inner : null;
}

/**
 * Mengisi kolom lewat setter bawaan lalu memicu `input`/`change` agar komponen React
 * terkontrol (onChange) ikut menerima nilainya — sama seperti pengguna mengetik.
 */
function setNativeFieldValue(field: TextField, value: string): void {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(field, value);
  else field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

/**
 * Jembatan postMessage di dalam iframe same-origin (?tourStage=1&role=...).
 * Merespons stage:ping, spotlight:focus, spotlight:clear, step:click, step:type,
 * step:exists, & step:scroll agar Stage.tsx & Spotlight.tsx sinkron tanpa fallback.
 */
export function TourStageBridge() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { activeRole, isTourStage } = useMdis();

  const activeSelectorRef = useRef<string | null>(null);
  const activeRequestIdRef = useRef<string>("live");
  const highlightedElRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isTourStage) return;

    const sendReady = () => {
      postToParent({
        type: "stage:ready",
        path: pathname,
        search: window.location.search,
        role: activeRole.id,
      });
    };

    // Kirim ready segera dan setelah frame pertama
    sendReady();
    const raf = window.requestAnimationFrame(sendReady);

    const clearHighlight = () => {
      if (highlightedElRef.current) {
        highlightedElRef.current.removeAttribute("data-mdis-spotlight");
        highlightedElRef.current = null;
      }
      activeSelectorRef.current = null;
    };

    const emitActiveRect = () => {
      const sel = activeSelectorRef.current;
      if (!sel) return;
      const el = document.querySelector(sel);
      if (!(el instanceof HTMLElement)) return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      postToParent({
        type: "spotlight:rect",
        requestId: activeRequestIdRef.current,
        found: true,
        selector: sel,
        rect: {
          top: Math.round(r.top),
          left: Math.round(r.left),
          width: Math.round(r.width),
          height: Math.round(r.height),
        },
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight,
        },
      });
    };

    const handleMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as StageToIframeMessage | null;
      if (!data || typeof data !== "object" || !("type" in data)) return;

      if (data.type === "stage:ping") {
        sendReady();
        return;
      }

      if (data.type === "stage:cursor") {
        // Presenter (G15): kursor di dalam iframe ikut disembunyikan saat pemutar diam.
        if (data.hidden) {
          document.documentElement.setAttribute("data-tour-cursor", "hidden");
        } else {
          document.documentElement.removeAttribute("data-tour-cursor");
        }
        return;
      }

      if (data.type === "spotlight:clear") {
        clearHighlight();
        return;
      }

      if (data.type === "spotlight:focus") {
        const reqId = data.requestId;
        const selector = data.selector;
        const timeoutMs = data.timeoutMs ?? 8000;

        void waitForSelector(selector, timeoutMs).then((el) => {
          if (!el) {
            clearHighlight();
            postToParent({
              type: "spotlight:rect",
              requestId: reqId,
              found: false,
              selector,
            });
            return;
          }

          clearHighlight();
          el.scrollIntoView({
            behavior: "instant",
            block: "center",
            inline: "nearest",
          });
          el.setAttribute("data-mdis-spotlight", "active");
          highlightedElRef.current = el;
          activeSelectorRef.current = selector;
          activeRequestIdRef.current = reqId;

          window.requestAnimationFrame(() => {
            const r = el.getBoundingClientRect();
            postToParent({
              type: "spotlight:rect",
              requestId: reqId,
              found: true,
              selector,
              rect: {
                top: Math.round(r.top),
                left: Math.round(r.left),
                width: Math.round(r.width),
                height: Math.round(r.height),
              },
              viewport: {
                width: window.innerWidth,
                height: window.innerHeight,
              },
            });
          });
        });
        return;
      }

      if (data.type === "step:click") {
        const reqId = data.requestId;
        const selector = data.selector;
        const timeoutMs = data.timeoutMs ?? 8000;

        void waitForSelector(selector, timeoutMs).then((el) => {
          if (!el) {
            postToParent({
              type: "step:ack",
              requestId: reqId,
              action: "click",
              ok: false,
              selector,
            });
            return;
          }
          el.scrollIntoView({ behavior: "instant", block: "center" });
          el.click();
          setTimeout(() => {
            postToParent({
              type: "step:ack",
              requestId: reqId,
              action: "click",
              ok: true,
              selector,
            });
          }, 120);
        });
        return;
      }

      if (data.type === "step:exists") {
        const reqId = data.requestId;
        const selector = data.selector;
        void waitForSelector(selector, data.timeoutMs ?? 8000).then((el) => {
          postToParent({
            type: "step:ack",
            requestId: reqId,
            action: "exists",
            ok: el !== null,
            selector,
          });
        });
        return;
      }

      if (data.type === "step:type") {
        const reqId = data.requestId;
        const selector = data.selector;
        void waitForSelector(selector, data.timeoutMs ?? 8000).then((el) => {
          const field = el ? findTextField(el) : null;
          if (field) {
            field.scrollIntoView({ behavior: "instant", block: "center" });
            setNativeFieldValue(field, data.text);
          }
          postToParent({
            type: "step:ack",
            requestId: reqId,
            action: "type",
            ok: field !== null,
            selector,
          });
        });
        return;
      }

      if (data.type === "step:scroll") {
        const reqId = data.requestId;
        if (data.selector) {
          void waitForSelector(data.selector, data.timeoutMs ?? 6000).then((el) => {
            if (!el) {
              postToParent({
                type: "step:ack",
                requestId: reqId,
                action: "scroll",
                ok: false,
                selector: data.selector,
              });
              return;
            }
            el.scrollIntoView({ behavior: "instant", block: "center" });
            postToParent({
              type: "step:ack",
              requestId: reqId,
              action: "scroll",
              ok: true,
              selector: data.selector,
            });
          });
        } else {
          window.scrollTo({ top: data.top ?? 0, behavior: "instant" });
          postToParent({
            type: "step:ack",
            requestId: reqId,
            action: "scroll",
            ok: true,
          });
        }
      }
    };

    // Sentuhan pengunjung (G13): hanya input TEPERCAYA (bukan klik sintetis skrip tur) yang menjeda tur.
    const handlePointerDown = (event: PointerEvent) => {
      if (!event.isTrusted) return;
      postToParent({ type: "stage:interact" });
    };

    // Aktivitas pointer (G15): kursor yang disembunyikan presenter muncul lagi; pemutar diberi tahu
    // (dibatasi ≤ 1 pesan per 250 ms) agar pewaktu diamnya diulang.
    let lastActivityAt = 0;
    const handlePointerMove = (event: PointerEvent) => {
      if (!event.isTrusted) return;
      if (document.documentElement.hasAttribute("data-tour-cursor")) {
        document.documentElement.removeAttribute("data-tour-cursor");
      }
      const now = performance.now();
      if (now - lastActivityAt < 250) return;
      lastActivityAt = now;
      postToParent({ type: "stage:activity" });
    };

    window.addEventListener("message", handleMessage);
    window.addEventListener("scroll", emitActiveRect, { passive: true });
    window.addEventListener("resize", emitActiveRect);
    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("pointermove", handlePointerMove, { passive: true });

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("message", handleMessage);
      window.removeEventListener("scroll", emitActiveRect);
      window.removeEventListener("resize", emitActiveRect);
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("pointermove", handlePointerMove);
      document.documentElement.removeAttribute("data-tour-cursor");
      clearHighlight();
    };
  }, [isTourStage, pathname, searchParams, activeRole.id]);

  return null;
}
