import { z } from "zod";

// Private to the authenticated inventory view. A missing or invalid configuration
// must never prevent employees from getting sizing recommendations.
const point = z.tuple([z.number(), z.number()]);
const block = z.tuple([z.number(), z.number(), z.number().positive(), z.number().positive()]);
const code = z.string().regex(/^[A-Z][1-9]\d?$/);
const levels = z.array(z.number().int().min(1).max(5)).max(5);
const address = z.object({
  color: z.string().min(1),
  rack: code,
  // An empty array means the rack is known, but the shelf is not.
  // An absent key in a size table means we have no address for that size.
  levels: z.union([levels, z.record(levels)]),
});
const byProduct = z.record(z.array(address));
const updates = z.object({
  locations: byProduct,
  replaceProducts: z.array(z.string().min(1)).default([]),
  pending: z.record(z.array(z.string().min(1))).default({}),
});
const schema = z.object({
  start: point, fitting: block, closed: block,
  outline: z.string().regex(/^[MLHVQZ0-9 .,-]+$/),
  racks: z.array(z.tuple([code, ...block.items, z.array(point).min(1)])).min(1),
  locations: byProduct,
});

export type PickMap = z.infer<typeof schema> & { pending: Record<string, string[]> };

function readUpdates() {
  const raw = process.env.WAREHOUSE_PICK_ADDRESSES_V1;
  if (raw) {
    try {
      return updates.parse(JSON.parse(raw));
    } catch {
      console.warn("Invalid warehouse address updates");
    }
  }
  return updates.parse({ locations: {} });
}

const colorKey = (name: string) => name.toLowerCase().replace(/ё/g, "е").replace(/[^а-яa-z0-9]/g, "");

export function catalogMap(products: { id: string }[]): PickMap | undefined {
  const raw = process.env.WAREHOUSE_PICK_MAP_V1;
  if (!raw) return;
  try {
    const map = schema.parse(JSON.parse(raw));
    const visible = new Set(products.map(product => product.id));
    const racks = new Set(map.racks.map(([id]) => id));
    if (racks.size !== map.racks.length) return;
    const locations = Object.fromEntries(Object.entries(map.locations)
      .filter(([id]) => visible.has(id))
      .map(([id, entries]) => [id, entries.filter(loc => racks.has(loc.rack))]));
    // Shared-size cards can have legacy addresses with a generic color label.
    // Only discard those when the update covers the entire product.
    const extra = readUpdates();
    const replaceProducts = new Set(extra.replaceProducts);
    for (const [id, entries] of Object.entries(extra.locations)) {
      if (!visible.has(id) || !entries.length || entries.some(loc => !racks.has(loc.rack))) continue;
      const colors = new Set(entries.map(loc => colorKey(loc.color)));
      const keep = replaceProducts.has(id) ? [] : (locations[id] ?? []).filter(loc => !colors.has(colorKey(loc.color)));
      locations[id] = [...entries, ...keep];
    }
    const pending = Object.fromEntries(Object.entries(extra.pending).filter(([id]) => visible.has(id)));
    for (const [id, colors] of Object.entries(pending)) {
      const blocked = new Set(colors.map(colorKey));
      locations[id] = (locations[id] ?? []).filter(loc => !blocked.has(colorKey(loc.color)));
    }
    return { ...map, locations, pending };
  } catch {
    console.warn("Invalid warehouse map configuration");
    return;
  }
}
