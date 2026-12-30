"use client";

import { useMemo, useState } from "react";
import { isPantsProduct, recommendAllColors } from "@/lib/detailed-sizes";
import type { DetailedFit, DetailedSizeProduct, GarmentMeasures, MeasureRow } from "@/lib/detailed-size-types";
import type { PickMap } from "@/lib/pick-map";
import { PickLocation } from "./PickLocation";
import { RecommendedSize } from "./RecommendedSize";

const fits: { id: DetailedFit; label: string }[] = [
  { id: "closer", label: "В облипку" },
  { id: "regular", label: "В размер" },
  { id: "relaxed", label: "Свободнее" },
];
type PickerMeasure = "chest" | "shoulders" | "length" | "halfWaist";
const labels: Record<PickerMeasure, string> = {
  chest: "Ширина по груди, см", shoulders: "Плечи, см", length: "Длина, см", halfWaist: "Полупояс, см",
};
const measureTitles: Record<PickerMeasure, string> = {
  chest: "От подмышки до подмышки на разложенной вещи", shoulders: "Плечи любимой вещи в разложенном виде",
  length: "Полная длина любимой вещи в разложенном виде",
  halfWaist: "Полупояс любимых брюк без растяжения",
};
const topFields: PickerMeasure[] = ["chest", "length", "shoulders"];
const pantsFields: PickerMeasure[] = ["halfWaist", "length"];

function garmentSummary(row: MeasureRow | undefined) {
  if (!row) return null;
  const { shoulders, chest, length, sleeve, halfWaist, hemWidth } = row.measures;
  const cm = ([lo, hi]: [number, number]) => lo === hi ? String(lo) : `${lo}–${hi}`;
  const parts = [
    halfWaist && `полупояс ${cm(halfWaist)}`,
    shoulders && `плечи ${cm(shoulders)}`, chest && `ширина по груди ${cm(chest)}`,
    length && `длина ${cm(length)}`, sleeve && `рукав ${cm(sleeve)}`,
    hemWidth && `ширина низа ${cm(hemWidth)}`,
  ].filter(Boolean);
  return <p className="size-hint">Замеры в см · {parts.join(" · ")}</p>;
}

export function DetailedSizePicker({ product, pickMap }: { product: DetailedSizeProduct; pickMap?: PickMap }) {
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [fit, setFit] = useState<DetailedFit>("regular");
  const [measures, setMeasures] = useState<Partial<Record<PickerMeasure, string>>>({});
  const pants = isPantsProduct(product);
  const fields = pants ? pantsFields : topFields;
  const results = useMemo(() => {
    if (!height.trim() || !weight.trim()) return null;
    const reference: GarmentMeasures = {};
    for (const key of fields) if (measures[key]?.trim()) reference[key] = Number(measures[key]!.replace(",", "."));
    return recommendAllColors(product, { height: Number(height.replace(",", ".")), weight: Number(weight.replace(",", ".")), fit, lengthPreference: "standard", reference, measurementSubject: "garment" });
  }, [height, weight, fit, measures, product, fields]);
  const reset = () => { setHeight(""); setWeight(""); setFit("regular"); setMeasures({}); };

  return <div className="size-picker detailed-size-picker" id={`picker-${product.id}`}>
    <div className="size-measurements">
      <label>Рост, см<input type="number" inputMode="decimal" min="100" max="230" step="0.5" value={height} onChange={e => setHeight(e.target.value)} /></label>
      <label>Вес, кг<input type="number" inputMode="decimal" min="25" max="250" step="0.5" value={weight} onChange={e => setWeight(e.target.value)} /></label>
    </div>
    <fieldset className="size-fit" aria-label="Посадка">{fits.map(f => <label key={f.id} className={fit === f.id ? "selected" : ""}>
      <input type="radio" name={`detailed-fit-${product.id}`} checked={fit === f.id} onChange={() => setFit(f.id)} />{f.label}
    </label>)}</fieldset>
    <div className="size-color-results" aria-live="polite" aria-atomic="true">
      {results?.map(result => <section key={result.colorId} className={`size-color-answer ${result.requiresCheck ? "needs-check" : ""}`}>
        <div className="size-color-answer-heading">
          <h3>{result.colorName}</h3>
          {result.size ? <div className="pick-size-row">
            <RecommendedSize size={result.size} />
            {pickMap && <PickLocation key={JSON.stringify([height, weight, fit, measures, result.size])}
              map={pickMap} product={product} colorId={result.colorId} color={result.colorName} size={result.size} />}
          </div> :
            <strong>{result.basis === "incompatible" ? "Нет размера" : "Проверить мерки"}</strong>}
        </div>
        {(!result.size || (result.requiresCheck && !result.checks.length)) && <p>{result.message}</p>}
        {!!result.checks.length && <ul>{result.checks.map(check => <li key={check}>{check}</li>)}</ul>}
      </section>)}
    </div>
    <details className="pick-details">
      <summary>Замеры и детали подбора{Object.values(measures).some(Boolean) ? " •" : ""}</summary>
      <p className="size-hint">{pants ? "Замерьте удобные брюки: пояс без растяжения и длину по боковому шву." : "Замерьте удобную вещь в разложенном виде: ширину от подмышки до подмышки и длину от плеча до низа."}</p>
      <div className="size-measurements">{fields.map(key => <label key={key}>{labels[key]}<input
        type="number" inputMode="decimal" min="1" max="160" step="0.5" title={measureTitles[key]} value={measures[key] ?? ""}
        onChange={e => setMeasures(old => ({ ...old, [key]: e.target.value }))}
      /></label>)}</div>
      {results?.map(result => result.size && <div key={result.colorId}>
        <p className="size-hint"><b>{result.colorName} · {result.size}</b> {result.message}</p>
        {garmentSummary(product.catalogRows?.find(row => row.tag === result.size))}
      </div>)}
    </details>
    {(height || weight || Object.values(measures).some(Boolean) || fit !== "regular") &&
      <button type="button" className="secondary" onClick={reset}>Новый клиент</button>}
  </div>;
}
