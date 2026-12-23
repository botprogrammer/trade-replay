/** Canvas colours. The same values are declared for CSS in src/ui/styles.css. */
export const COLOR = {
  ground: "#0b1112",
  unknown: "#080c0d",
  price: "#ece6d8",
  priceRgb: "236,230,216",
  ghostRgb: "174,245,205",
  gainRgb: "98,176,255",
  lossRgb: "255,140,74",
  mutedRgb: "150,163,160",
} as const;

export const FONT = '"Archivo Variable", "Helvetica Neue", Arial, sans-serif';
export const rgba = (rgb: string, alpha: number) => `rgba(${rgb},${alpha})`;
/** Result colours: blue against orange stays distinct with every common colour blindness. */
export const resultRgb = (profit: number) => (profit >= 0 ? COLOR.gainRgb : COLOR.lossRgb);

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function smoothstep(edge0: number, edge1: number, v: number): number {
  const t = clamp((v - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
