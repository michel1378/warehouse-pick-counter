"use client";
import { useEffect, useRef, useState } from "react";
import { interpret, type DraftLine } from "./dictation";
import type { StockProduct } from "@/lib/inventory";

type Speech = {lang:string; interimResults:boolean; onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;
  onerror:(()=>void)|null; onend:(()=>void)|null; start:()=>void; abort:()=>void};
export function VoiceDraft({products,onAdd}:{products:StockProduct[];onAdd:(rows:DraftLine[])=>void}) {
  const [text,setText] = useState("");
  const [notice,setNotice] = useState("");
  const [listening,setListening] = useState(false);
  const active = useRef<Speech|null>(null);
  useEffect(()=>()=>{if (active.current) {active.current.onend=null; active.current.onerror=null; active.current.onresult=null;active.current.abort();}},[]);
  function listen() {
    if (listening) { active.current?.abort(); return; }
    const w=window as typeof window & {SpeechRecognition?:new()=>Speech;webkitSpeechRecognition?:new()=>Speech};
    const Engine=w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Engine) {setNotice("В этом браузере нет распознавания. Используйте диктовку клавиатуры или введите текст.");return;}
    const r=new Engine(); active.current=r; r.lang="ru-RU";r.interimResults=false;
    r.onresult=e=>setText(old=>[old,Array.from(e.results).map(row=>row[0].transcript).join(" ")].filter(Boolean).join(", "));
    r.onerror=()=>setNotice("Диктовка прервалась. Проверьте микрофон или введите текст.");
    r.onend=()=>setListening(false);
    try {setNotice("");r.start();setListening(true);} catch {setNotice("Не удалось открыть микрофон.");}
  }
  return <div className="stock-voice"><label>Список возвратов<textarea value={text} onChange={e=>setText(e.target.value)}
    placeholder="20 серых альпак размера M, 5 брюк Маржелы размера XL"/></label>
    <div className="stock-buttons"><button type="button" className="secondary" onClick={listen}>{listening?"Остановить":"Диктовать"}</button>
    <button type="button" className="secondary" disabled={!text.trim() || listening} onClick={()=>{onAdd(interpret(text,products));setText("");}}>Разобрать список</button></div>
    {notice && <p role="status">{notice}</p>}</div>;
}
