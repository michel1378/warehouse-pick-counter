import type { SizeProduct } from "./sizes";

export type DetailedFit = "closer" | "regular" | "relaxed";
export type GarmentMeasures = {
  shoulders?: number; chest?: number; halfWaist?: number; length?: number; sleeve?: number;
};
export type DetailedSizeInput = {
  height: number; weight: number; fit: DetailedFit;
  lengthPreference: "standard" | "cropped";
  reference?: GarmentMeasures;
  measurementSubject?: "garment" | "body";
};
export type SizeVariant = { id: string; name: string; aliases?: string[] };
export type MeasureRow = {
  // Hem width describes the garment only. It is not a body measurement or a fit input.
  tag: string; measures: Partial<Record<keyof GarmentMeasures | "hemWidth", [number, number]>>;
  estimated: boolean; relaxedWaist?: number; stretchedWaist?: number;
  unreliableMeasures?: (keyof GarmentMeasures)[];
};
export type ReviewedSizeRule = {
  id: string; height: number; weight: number; fit: DetailedFit;
  lengthPreference: "standard" | "cropped";
  colors: string[]; reference: GarmentMeasures;
  size: string | null; manual: boolean; reason?: string;
  source?: "owner" | "catalog" | "inference" | "fitting" | "editor";
};
export type DetailedSizeDefinition = {
  id: string; key: string; name: string; kind: "top" | "pants";
  variants: SizeVariant[]; sizes: string[]; unavailableSizes: string[];
  stretch: "none" | "low" | "moderate" | "unknown";
  buttoned: boolean; rows: MeasureRow[]; rules: ReviewedSizeRule[];
  checkWaistBeforeShipping: boolean;
  sharedSizeAcrossColors?: boolean;
  acceptedEstimatedGrading?: boolean;
  catalogAnchors?: boolean;
  fitPolicy?: { closerStep: number; relaxedStep: number; shouldersWeight?: number };
};
export type SizeCalibration = { version: number; products: DetailedSizeDefinition[] };
export type DetailedSizeProduct = SizeProduct & {
  catalogRows?: MeasureRow[];
  stock_details?: { colors?: { name: string; sizes?: string[] | null }[] };
};
export type VariantSizeResult = {
  colorId: string; colorName: string; size: string | null;
  basis: "owner" | "measurements" | "estimate" | "legacy" | "clarification" | "incompatible" | "fitting";
  message: string; checks: string[]; requiresCheck: boolean;
};
