"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PickMap } from "@/lib/pick-map";
import { normalizeSize } from "@/lib/sizes";
import { sizeWithNumber } from "@/lib/stock-label";
import { FloorPlan, Shelves } from "./PickDrawing";
import "./PickLocation.css";

const duration = 10_000;
const tone = (s: string) => s.toLowerCase().replace(/ё/g,"е").replace(/[^а-яa-z0-9]/g, "");

type Props = {
  map: PickMap;
  product: { id: string; name: string };
  colorId: string;
  color: string;
  size: string;
};

function MapDialog({ map, product, colorId, color, size, dismiss }: Props & { dismiss: () => void }) {
  const panel = useRef<HTMLDialogElement>(null);
  const plan = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(false);
  const [selected, setSelected] = useState(0);
  const addresses = (map.locations[product.id] ?? []).flatMap(location => {
    if (colorId !== "all" && tone(color) !== tone(location.color)) return [];
    const levels = Array.isArray(location.levels) ? location.levels : location.levels[normalizeSize(size)];
    return levels ? [{ ...location, levels }] : [];
  });
  const active = addresses[selected] ?? addresses[0];
  const rack = active?.rack;
  const levels = active?.levels ?? [];
  const label = colorId === "all" ? active?.color : color;
  const target = map.racks.find(([id]) => id === rack);
  const shelfLabel = (levels.length > 1 ? "Полки " : "Полка ") + levels.join(" и ");

  useLayoutEffect(() => {
    const node = panel.current!;
    node.showModal();
    const timer = window.setTimeout(dismiss, duration);
    const expires = Date.now() + duration;
    const onResume = () => { if (Date.now() >= expires) dismiss(); };
    document.addEventListener("visibilitychange", onResume);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onResume);
      node.close();
    };
  }, [dismiss]);

  useEffect(() => {
    const area = plan.current;
    if (!area || !zoom) return;
    const x = target ? target[1] + target[3]/2 : map.start[0];
    const y = target ? target[2] + target[4]/2 : map.start[1];
    area.scrollLeft = (x / 1209) * area.scrollWidth - area.clientWidth/2;
    area.scrollTop = (y / 544) * area.scrollHeight - area.clientHeight/2;
  }, [zoom, target, map]);

  return <dialog ref={panel} className="pick-map" aria-label="Где лежит товар" onCancel={dismiss}
    onClick={e => { if (e.target === e.currentTarget) dismiss(); }}>
    <div className="pick-sheet">
      <div className="pick-timer" aria-hidden="true" style={{ animationDuration: duration + "ms" }} />
      <div className="pick-head">
        <div>
          <div className="pick-item">{product.name}{label && label !== "Единый" ? " · " + label : ""} · {sizeWithNumber(size)}</div>
          <h2>{rack ? "Стеллаж\u00a0" + rack : "Место не указано"}{!!levels.length && <span> · {shelfLabel}</span>}</h2>
        </div>
        <button type="button" className="pick-close" aria-label="Закрыть карту" onClick={dismiss}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
        </button>
      </div>
      {addresses.length > 1 && <div className="pick-options">
        {addresses.map((a, i) => <button key={a.color + a.rack} type="button" aria-pressed={a === active}
          onClick={() => setSelected(i)}>{colorId === "all" ? a.color + " · " : ""}{a.rack}
          {addresses.some(other => other !== a && other.rack === a.rack) && a.levels.length > 0
            ? " · " + (a.levels.length > 1 ? "полки " : "полка ") + a.levels.join(" и ") : ""}</button>)}
      </div>}
      <div className={"pick-layout" + (levels.length ? " has-levels" : "")}>
        <section>
          <div className="pick-subhead"><h3>{rack ? "Как пройти" : "План склада"}</h3>
            <button type="button" aria-pressed={zoom} onClick={() => setZoom(v => !v)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M7 10h6"/>{!zoom && <path d="M10 7v6"/>}
              </svg>{zoom ? "Весь план" : "Увеличить"}
            </button>
          </div>
          <div className={"pick-plan" + (zoom ? " magnified" : "")} ref={plan} tabIndex={zoom ? 0 : undefined}>
            <FloorPlan map={map} rack={rack} />
          </div>
        </section>
        {!!levels.length && <section>
          <div className="pick-subhead"><h3>Стеллаж {rack}</h3><span>Сверху вниз</span></div>
          <div className="pick-shelves"><Shelves levels={levels} /></div>
        </section>}
      </div>
    </div>
  </dialog>;
}

export function PickLocation(props: Props) {
  const [open, setOpen] = useState(false);
  const dismiss = useCallback(() => setOpen(false), []);
  if (props.colorId !== "all" && props.map.pending?.[props.product.id]?.some(c => tone(c) === tone(props.color))) {
    return <span className="size-hint">Ещё не поступил</span>;
  }
  return <>
    <button type="button" className="pick-where" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="3" />
      </svg>Где лежит?
    </button>
    {open && createPortal(<MapDialog {...props} dismiss={dismiss} />, document.body)}
  </>;
}
