import { useId } from "react";
import type { PickMap } from "@/lib/pick-map";

type Point = PickMap["start"];
const green = "#07854e";

function Route({ points }: { points: Point[] }) {
  // Round each turn without cutting corners on short aisle segments.
  const path = ["M" + points[0].join(" ")];
  const arrows = [];
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i], [ax, ay] = points[i - 1], next = points[i + 1];
    const dx = x - ax, dy = y - ay, len = Math.hypot(dx, dy);
    if (!len) continue;
    const angle = Math.atan2(dy, dx) * 180 / Math.PI;
    const count = len > 120 ? 1 + Math.floor(len / 172) : 0;
    for (let j = 1; j <= count; j++) {
      const t = j / (count + 1);
      arrows.push(<path key={i + "-" + j} d="M-3 -3.2L0.6 0 -3 3.2" stroke="white" fill="none" strokeWidth="2.7"
        transform={`translate(${ax + dx*t} ${ay + dy*t}) rotate(${angle})`} />);
    }
    const distance = next ? Math.hypot(next[0] - x, next[1] - y) : 0;
    const radius = next ? Math.min(16, len * .45, distance * .45) : Math.min(11, len * .35);
    path.push("L", String(x - dx * radius / len), String(y - dy * radius / len));
    if (next && distance) {
      path.push("Q", String(x), String(y), String(x + (next[0] - x) * radius / distance),
        String(y + (next[1] - y) * radius / distance));
    } else if (!next) {
      arrows.push(<path key="tip" d="M0 0L-18 -14Q-22 -16 -22 -11V11Q-22 16 -18 14Z" fill={green}
        transform={`translate(${x} ${y}) rotate(${angle}) scale(${Math.min(1, len / 25)})`} />);
    }
  }
  return <g strokeLinejoin="round" strokeLinecap="round">
    <path d={path.join(" ")} fill="none" stroke="white" strokeWidth="18" />
    <path d={path.join(" ")} fill="none" stroke="#0aa665" strokeWidth="11" />
    {arrows}
  </g>;
}

export function FloorPlan({ map, rack }: { map: PickMap; rack?: string }) {
  const pattern = useId().replace(/:/g, "");
  const target = map.racks.find(([id]) => id === rack);
  const [fx, fy, fw, fh] = map.fitting, [x, y, w, h] = map.closed;
  return <svg viewBox="0 0 1209 544" fontWeight="bold" textAnchor="middle" role="img"
    aria-label={rack ? "Маршрут от ПК к стеллажу " + rack : "План склада"}>
    <defs>
      <pattern id={pattern} patternUnits="userSpaceOnUse" width="13" height="13">
        <path d="M-2 2L2 -2M0 13L13 0M11 15L15 11" stroke="#dee4e5" strokeWidth="2" />
      </pattern>
      <pattern id={pattern+"dot"} width="18" height="18" patternUnits="userSpaceOnUse">
        <circle cx="9" cy="9" r="1" fill="#dce3e1" />
      </pattern>
    </defs>
    <path d={map.outline} fill="#e1e6e5" transform="translate(0 5)" />
    <path d={map.outline} fill="white" />
    <path d={map.outline} fill={`url(#${pattern}dot)`} stroke="#a9b5b3" strokeWidth="4" strokeLinejoin="round" />
    <rect x={x} y={y} width={w} height={h} fill="#f1f4f4" />
    <rect x={x} y={y} width={w} height={h} fill={`url(#${pattern})`} stroke="#c5cecb" strokeWidth="2" />
    <rect x={fx} y={fy} width={fw} height={fh} rx="9" fill="#ebefef" stroke="#d5dddb" strokeWidth="2" />
    <text transform={`translate(${fx+fw/2} ${fy+fh/2}) rotate(-90)`} y="6" fill="#697874" fontSize="18" fontWeight="400">Примерочная</text>
    {map.racks.map(([id, rx, ry, rw, rh]) => {
      const on = id === rack;
      return <g key={id} transform={`translate(${rx} ${ry})`}>
        {on && <rect x="-6" y="-6" width={rw+12} height={rh+12} rx="12" fill="#b9f4d8" />}
        <rect y="3" width={rw} height={rh} rx="7" fill={on ? "#086741" : "#cbd3d2"} />
        <rect width={rw} height={rh} rx="7" fill={on ? green : "#e8eded"} stroke={on ? "#057446" : "#c3cdcb"} strokeWidth="1.6" />
        <text x={rw/2} y={rh/2 + (on ? 9 : 7.5)} fontSize={on && id.length < 3 ? 27 : 22}
          fill={on ? "#fff" : "#3e504d"}>{id}</text>
      </g>;
    })}
    {target && <Route points={[map.start, ...target[5]]} />}
    <g transform={`translate(${map.start.join(" ")})`}>
      <rect x="-33" y="-29" width="66" height="58" rx="14" fill="#def6e9" />
      <rect x="-21" y="-18" width="42" height="30" rx="4" fill="white" stroke={green} strokeWidth="4" />
      <path d="M0 13V20M-11 20H11" stroke={green} strokeWidth="4" strokeLinecap="round" />
      <text x="43" y="9" fontSize="25" fill="#106c46" textAnchor="start">ПК</text>
    </g>
  </svg>;
}

export function Shelves({ levels }: { levels: number[] }) {
  return <svg viewBox="0 0 326 390" role="img" aria-label={"Полки сверху вниз, взять с " + levels.join(" и ")}>
    <rect x="18" y="378" width="247" height="6" rx="3" fill="#e5e9e9" />
    {[24,249].map(x => <g key={x}>
      <rect x={x} y="83" width="10" height="295" rx="2" fill="#a8b4b3" />
      <path d={`M${x+5} 93v275`} stroke="#7f9090" strokeWidth="2.4" strokeDasharray="4 6" />
      <rect x={x-4} y="373" width="18" height="6" rx="1" fill="#838f8f" />
    </g>)}
    {[1,2,3,4,5].map(level => {
      const on = levels.includes(level);
      // The first board carries stock on top. There is no roof or bay above it.
      return <g key={level} transform={`translate(0 ${83+(level-1)*70})`}>
        {level > 1 && <rect x="34" y="-63" width="215" height="63" fill={on ? "#d8f6e5" : "#f1f4f4"} />}
        {[0,1,2].map(j => <g key={j} transform={`translate(${51+j*62} 0)`}>
          {Array.from({ length: 2 + ((j+level)%2) }, (_, z) =>
            <g key={z} transform={`translate(${((z+j+level)%3-1)*1.6} ${-14-z*13})`}>
              <rect width="55" height="12" rx="4" fill={(on ? ["#61c593","#96dfb7","#b2eccc"] : ["#c8d2d2","#d7dede","#e3e8e8"])[z]}
                stroke={on ? "#26965f" : "#aebbbb"} />
              <path d="M6 4h35" stroke="white" strokeOpacity=".7" strokeWidth="1.4" strokeLinecap="round" />
            </g>)}
        </g>)}
        <rect x="21" width="241" height="7" rx="1" fill={on ? green : "#95a4a4"} />
        {on && <g fill={green}><path d="M260 3l12 -8v16z" /><rect x="269" y="-18" width="44" height="42" rx="9" /></g>}
        <text x="291" y="11" fontWeight="bold" textAnchor="middle" fontSize={on ? 25 : 23} fill={on ? "white" : "#586c66"}>{level}</text>
      </g>;
    })}
  </svg>;
}
