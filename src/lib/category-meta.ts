import {
  Banknote,
  Car,
  CircleDashed,
  Clapperboard,
  GraduationCap,
  HeartPulse,
  House,
  Plane,
  Plug,
  Repeat,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import type { Category } from "./types";

/** Colour follows the category everywhere. Listed in chart order. */
export const CATEGORY_META: Record<Category, { icon: LucideIcon; color: string }> = {
  Transport: { icon: Car, color: "var(--cat-blue)" },
  "Food and Dining": { icon: UtensilsCrossed, color: "var(--cat-orange)" },
  Education: { icon: GraduationCap, color: "var(--cat-aqua)" },
  Utilities: { icon: Plug, color: "var(--cat-yellow)" },
  Shopping: { icon: ShoppingBag, color: "var(--cat-magenta)" },
  Health: { icon: HeartPulse, color: "var(--cat-green)" },
  Entertainment: { icon: Clapperboard, color: "var(--cat-violet)" },
  Subscriptions: { icon: Repeat, color: "var(--cat-red)" },
  Rent: { icon: House, color: "var(--cat-slate)" },
  Travel: { icon: Plane, color: "var(--cat-gray)" },
  "Personal Care": { icon: Sparkles, color: "var(--cat-gray)" },
  Other: { icon: CircleDashed, color: "var(--cat-gray)" },
  Income: { icon: Banknote, color: "var(--positive)" },
};

export const CATEGORY_ORDER = Object.keys(CATEGORY_META) as Category[];
