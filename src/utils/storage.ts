import { APP_KEY, DEFAULT_STATE } from '../data/defaults';
import type { LifeOSState } from '../types';

export function ensureDefaults(raw: Partial<LifeOSState> | null | undefined): LifeOSState {
  const base = JSON.parse(JSON.stringify(DEFAULT_STATE)) as LifeOSState;
  const s = (raw || {}) as Partial<LifeOSState>;

  const settings = {
    ...base.settings,
    ...(s.settings || {}),
  };
  if (!Array.isArray(settings.navTabs) || !settings.navTabs.length) {
    settings.navTabs = [...base.settings.navTabs];
  }
  if (!Array.isArray(settings.coachHistory)) {
    settings.coachHistory = [];
  }
  if (!Array.isArray(settings.homeBlocks) || !settings.homeBlocks.length) {
    settings.homeBlocks = [...base.settings.homeBlocks];
  }

  const meals = {
    ...base.meals,
    ...(s.meals || {}),
    goals: {
      ...base.meals.goals,
      ...(s.meals?.goals || {}),
    },
  };
  if (meals.goals.fiberMin && !meals.goals.fiber) {
    meals.goals.fiber = meals.goals.fiberMin + 10;
  }
  if (!Array.isArray(meals.archives)) meals.archives = [];
  if (!Array.isArray(meals.favorites)) meals.favorites = [];
  if (!Array.isArray(meals.foods) || !meals.foods.length) meals.foods = [...base.meals.foods];
  if (!Array.isArray(meals.recipes)) meals.recipes = [...base.meals.recipes];
  if (!meals.plan) meals.plan = { ...base.meals.plan };
  if (!meals.groceriesChecked) meals.groceriesChecked = {};

  const defUnits: Record<string, [string, number]> = {
    f_oeuf: ['œuf', 60],
    f_banane: ['banane', 120],
    f_pomme: ['pomme', 150],
    f_whey: ['scoop', 30],
    f_yaourt: ['pot', 125],
    f_skyr: ['pot', 150],
  };
  const defSat: Record<string, number> = {
    f_riz_cru: 0.2, f_riz_cuit: 0.1, f_pates: 0.3, f_poulet: 0.5, f_steak5: 2,
    f_saumon: 2.8, f_thon: 0.2, f_oeuf: 2.8, f_avoine: 1.2, f_pain: 0.6,
    f_skyr: 0.1, f_fb0: 0.1, f_lait: 0.9, f_whey: 2.5, f_banane: 0.1,
    f_pomme: 0, f_brocoli: 0.1, f_haricots: 0, f_avocat: 2.1, f_huile: 14,
    f_beurre: 51, f_creme15: 9.8, f_moutarde: 0.7, f_vinaigre: 0, f_soja: 0,
    f_miel: 0, f_emmental: 19, f_citron: 0, f_yaourt: 1.6,
  };
  meals.foods = meals.foods.map((f) => {
    const next = { ...f };
    if (!next.unitGrams && defUnits[next.id]) {
      next.unitName = defUnits[next.id][0];
      next.unitGrams = defUnits[next.id][1];
    }
    if (next.sat === undefined) {
      next.sat = defSat[next.id] ?? 0;
    }
    return next;
  });

  const todayStr = new Date().toISOString().slice(0, 10);
  if (meals.waterDate !== todayStr) {
    meals.waterDate = todayStr;
    meals.waterMl = 0;
  }

  const budget = {
    ...base.budget,
    ...(s.budget || {}),
  };
  if (!Array.isArray(budget.items)) budget.items = [...base.budget.items];
  if (!Array.isArray(budget.subs)) budget.subs = [...base.budget.subs];
  if (!Array.isArray(budget.recurring)) budget.recurring = [...base.budget.recurring];
  if (!Array.isArray(budget.goals)) budget.goals = [...base.budget.goals];
  if (!Array.isArray(budget.archives)) budget.archives = [];

  const muscu = {
    ...base.muscu,
    ...(s.muscu || {}),
    body: {
      ...base.muscu.body,
      ...(s.muscu?.body || {}),
    },
  };
  if (!Array.isArray(muscu.sessions)) muscu.sessions = [...base.muscu.sessions];
  if (!Array.isArray(muscu.exercises)) muscu.exercises = [...base.muscu.exercises];
  if (!Array.isArray(muscu.history)) muscu.history = [];
  if (!Array.isArray(muscu.body.logs) || !muscu.body.logs.length) {
    muscu.body.logs = [...base.muscu.body.logs];
  }

  const anime = {
    ...base.anime,
    ...(s.anime || {}),
  };

  const planning = {
    ...base.planning,
    ...(s.planning || {}),
  };
  if (!planning.viewMode) planning.viewMode = 'list';
  if (!Array.isArray(planning.items)) planning.items = [...base.planning.items];
  if (!Array.isArray(planning.reminders)) planning.reminders = [...base.planning.reminders];

  return {
    settings,
    meals,
    budget,
    muscu,
    anime,
    planning,
  };
}

export function loadState(): LifeOSState {
  let parsed: Partial<LifeOSState> | null = null;
  try {
    const raw = localStorage.getItem(APP_KEY);
    if (raw) parsed = JSON.parse(raw) as Partial<LifeOSState>;
  } catch {
    parsed = null;
  }
  const state = ensureDefaults(parsed);
  state.meals.selectedDay = (new Date().getDay() + 6) % 7;
  return state;
}

export function saveState(state: LifeOSState): void {
  try {
    localStorage.setItem(APP_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues silently
  }
}
