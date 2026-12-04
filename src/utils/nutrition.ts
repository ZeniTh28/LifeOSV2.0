import { DAYS } from '../data/defaults';
import type {
  BudgetState,
  DayPlan,
  FoodItem,
  LifeOSState,
  MacroValues,
  MealEntry,
  MealSlotId,
  RecipeItem,
} from '../types';

export const MACRO_KEYS: Array<keyof MacroValues> = [
  'kcal',
  'prot',
  'carb',
  'sugar',
  'fat',
  'sat',
  'fiber',
  'salt',
];

export function emptyMacros(): MacroValues {
  return { kcal: 0, prot: 0, carb: 0, sugar: 0, fat: 0, sat: 0, fiber: 0, salt: 0 };
}

export function normalizeStr(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function calcRecipeTotals(
  recipe: Pick<RecipeItem, 'items'>,
  foods: FoodItem[]
): MacroValues & { grams: number } {
  const tot = { grams: 0, ...emptyMacros() };
  for (const it of recipe.items || []) {
    const f = foods.find((x) => x.id === it.foodId);
    if (!f) continue;
    const k = (it.grams || 0) / 100;
    tot.grams += it.grams || 0;
    for (const m of MACRO_KEYS) {
      tot[m] += (f[m] || 0) * k;
    }
  }
  return tot;
}

export function calcEntryMacros(
  entry: MealEntry,
  foods: FoodItem[],
  recipes: RecipeItem[]
): MacroValues {
  const res = emptyMacros();
  if (entry.type === 'food') {
    const f = foods.find((x) => x.id === entry.refId);
    if (!f) return res;
    const k = (entry.grams || 0) / 100;
    for (const m of MACRO_KEYS) {
      res[m] = (f[m] || 0) * k;
    }
    return res;
  }
  if (entry.type === 'recipe') {
    const r = recipes.find((x) => x.id === entry.refId);
    if (!r) return res;
    const tot = calcRecipeTotals(r, foods);
    const ratio = tot.grams > 0 ? (entry.grams || tot.grams) / tot.grams : 0;
    for (const m of MACRO_KEYS) {
      res[m] = tot[m] * ratio;
    }
    return res;
  }
  if (entry.type === 'custom' && entry.macros) {
    for (const m of MACRO_KEYS) {
      res[m] = entry.macros[m] || 0;
    }
  }
  return res;
}

export function calcDayMacros(
  dayIdx: number,
  meals: LifeOSState['meals'],
  customPlan?: Record<string, DayPlan>
): MacroValues {
  const tot = emptyMacros();
  const dp = (customPlan || meals.plan)[String(dayIdx)] || {};
  for (const sId of Object.keys(dp) as MealSlotId[]) {
    if (!customPlan && !meals.activeSlots.includes(sId)) continue;
    for (const en of dp[sId] || []) {
      const m = calcEntryMacros(en, meals.foods, meals.recipes);
      for (const k of MACRO_KEYS) {
        tot[k] += m[k];
      }
    }
  }
  return tot;
}

export function buildWeekReportText(
  meals: LifeOSState['meals'],
  customPlan: Record<string, DayPlan> | null = null,
  label = 'Semaine en cours'
): string {
  const planObj = customPlan || meals.plan;
  const g = meals.goals;
  const dm = DAYS.map((_, i) => calcDayMacros(i, meals, planObj));
  const act = dm.filter((x) => x.kcal > 0).length || 1;
  const tot = emptyMacros();
  for (const x of dm) {
    for (const k of MACRO_KEYS) tot[k] += x[k];
  }
  const lines = [
    `=== BILAN ${label.toUpperCase()} (${act}j remplis) ===`,
    `Objectifs: ${g.kcal}kcal | P:${g.protMin}-${g.prot}g | G:${g.carb}g | L:${g.fat}g | Sat<${g.sat || 25}g | Sucre<${g.sugar}g | Fib>${g.fiberMin}g | Sel<${g.salt}g`,
    `Moy/jour: ${Math.round(tot.kcal / act)}kcal | P:${(tot.prot / act).toFixed(0)}g | G:${(tot.carb / act).toFixed(0)}g | L:${(tot.fat / act).toFixed(0)}g | Sat:${(tot.sat / act).toFixed(0)}g | Sucre:${(tot.sugar / act).toFixed(0)}g | Fib:${(tot.fiber / act).toFixed(0)}g | Sel:${(tot.salt / act).toFixed(1)}g`,
  ];
  DAYS.forEach((dN, i) => {
    const m = dm[i];
    if (!m.kcal) return;
    const foods: string[] = [];
    Object.values(planObj[String(i)] || {}).forEach((arr) =>
      (arr || []).forEach((en) => {
        const n =
          en.type === 'food'
            ? meals.foods.find((f) => f.id === en.refId)?.name
            : en.type === 'recipe'
              ? meals.recipes.find((r) => r.id === en.refId)?.name
              : en.name;
        if (n) foods.push(`${n}(${Math.round(en.grams)}g)`);
      })
    );
    lines.push(
      `${dN}: ${Math.round(m.kcal)}kcal P${Math.round(m.prot)}/G${Math.round(m.carb)}/L${Math.round(m.fat)}/Sat${Math.round(m.sat)} | ${foods.join(', ')}`
    );
  });
  return lines.join('\n');
}

export function calcBudgetStats(budget: BudgetState) {
  const subsMonthly = budget.subs
    .filter((s) => s.active)
    .reduce((sum, s) => sum + (s.cycle === 'yearly' ? s.price / 12 : s.price), 0);
  const allOps = [...(budget.items || []), ...(budget.recurring || [])];
  const pendingIncome = allOps
    .filter((i) => i.type === 'income' && !i.done)
    .reduce((s, i) => s + i.amount, 0);
  const pendingOut = allOps
    .filter((i) => i.type !== 'income' && !i.done)
    .reduce((s, i) => s + i.amount, 0);
  const projectedEnd = budget.currentBalance + pendingIncome - pendingOut - subsMonthly;
  const now = new Date();
  const curD = now.getDate();
  const sd = budget.startDay || 1;
  let nextC = new Date(now.getFullYear(), now.getMonth(), sd);
  if (curD >= sd) nextC = new Date(now.getFullYear(), now.getMonth() + 1, sd);
  const daysLeft = Math.max(1, Math.ceil((nextC.getTime() - now.getTime()) / 86400000));
  return {
    subsMonthly,
    pendingIncome,
    pendingOut,
    projectedEnd,
    daysLeft,
    perDay: projectedEnd / daysLeft,
  };
}

export async function copyTextSafe(str: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(str);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.style.cssText = 'position:fixed;opacity:0;';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
