export type ScreenId =
  | 'launcher'
  | 'meals'
  | 'budget'
  | 'muscu'
  | 'planning'
  | 'wallet'
  | 'anime'
  | 'settings';

export type AppKey = 'meals' | 'budget' | 'muscu' | 'planning' | 'wallet' | 'anime';

export type ThemeId = 'amoled' | 'sakura' | 'matcha' | 'cyber' | 'ocean' | 'slate' | 'light';

export type TextSize = 'compact' | 'normal' | 'large';

export interface HomeBlockConfig {
  id: 'banner' | 'coach' | 'cards';
  lbl: string;
  show: boolean;
}

export interface CoachMessage {
  role: 'u' | 'a';
  text: string;
}

export interface LifeSettings {
  theme: ThemeId;
  accent: string;
  noEmojis: boolean;
  textSize: TextSize;
  cardRadius: number;
  navTabs: AppKey[];
  hideNavCardsOnHome: boolean;
  coachHistory: CoachMessage[];
  homeBlocks: HomeBlockConfig[];
  walletPin?: string;
}

export interface MacroValues {
  kcal: number;
  prot: number;
  carb: number;
  sugar: number;
  fat: number;
  sat: number;
  fiber: number;
  salt: number;
}

export interface FoodItem extends MacroValues {
  id: string;
  name: string;
  unitName?: string | null;
  unitGrams?: number | null;
}

export interface RecipeIngredient {
  foodId: string;
  grams: number;
}

export interface RecipeItem {
  id: string;
  name: string;
  isSauce: boolean;
  items: RecipeIngredient[];
}

export type MealSlotId = 'matin' | 'midi' | 'gouter' | 'soir' | 'collation';

export interface MealEntry {
  type: 'food' | 'recipe' | 'custom';
  refId?: string;
  name?: string;
  grams: number;
  qtyLabel?: string | null;
  macros?: MacroValues;
}

export type DayPlan = Partial<Record<MealSlotId, MealEntry[]>>;

export interface MealFavorite {
  id: string;
  type: 'food' | 'recipe';
  refId: string;
  grams: number;
  name: string;
  slot: MealSlotId;
}

export interface ArchivedMealWeek {
  id: string;
  label: string;
  date: string;
  plan: Record<string, DayPlan>;
  avg: { kcal: number; prot: number; carb: number; fat: number };
  aiReview: string;
}

export interface MealGoals extends MacroValues {
  kcalMin: number;
  kcalMax: number;
  protMin: number;
  carbMin: number;
  fatMin: number;
  fiberMin: number;
  sugarWarn?: number;
  saltWarn?: number;
}

export interface MealsState {
  activeSlots: MealSlotId[];
  selectedDay: number;
  showMicros: boolean;
  waterMl: number;
  waterDate: string;
  waterGoalMl: number;
  waterUnitMl: number;
  favorites: MealFavorite[];
  archives: ArchivedMealWeek[];
  goals: MealGoals;
  foods: FoodItem[];
  recipes: RecipeItem[];
  plan: Record<string, DayPlan>;
  groceriesChecked: Record<string, boolean>;
}

export type BudgetOpType = 'income' | 'fixed' | 'expense' | 'saving';

export interface BudgetOperation {
  id: string;
  title: string;
  amount: number;
  type: BudgetOpType;
  category: string;
  done: boolean;
  day: number;
}

export interface SubscriptionItem {
  id: string;
  name: string;
  price: number;
  cycle: 'monthly' | 'yearly';
  day: number;
  active: boolean;
}

export interface SavingsGoal {
  id: string;
  title: string;
  current: number;
  target: number;
}

export interface BudgetArchive {
  id: string;
  label: string;
  spent: number;
  saved: number;
  inc: number;
  endBal: number;
}

export interface BudgetState {
  currentBalance: number;
  savingsBalance: number;
  startDay: number;
  currency: '€' | '$' | 'CHF';
  items: BudgetOperation[];
  recurring: BudgetOperation[];
  subs: SubscriptionItem[];
  goals: SavingsGoal[];
  archives: BudgetArchive[];
}

export interface ExerciseItem {
  id: string;
  session: string;
  name: string;
  muscle: string;
  weight: number;
  pr?: number;
  nextWeight: number;
  step: number;
  assisted?: boolean;
  unitSuffix?: string;
  sessionsDone: [boolean, boolean];
  note: string;
}

export interface ExerciseLevelLog {
  id: string;
  date: string;
  name: string;
  from: number;
  to: number;
  unit: string;
}

export interface BodyLog {
  id: string;
  date: string;
  weight: number;
  bf: number;
  waist: number;
  arm: number;
}

export interface BodyProfile {
  heightCm: number;
  age: number;
  sex: 'M' | 'F';
  activity: number;
  logs: BodyLog[];
}

export interface MuscuState {
  filter: string;
  pctLow: number;
  pctHigh: number;
  defaultStep: number;
  sessions: string[];
  exercises: ExerciseItem[];
  history: ExerciseLevelLog[];
  body: BodyProfile;
}

export type AnimeTier = 'S+' | 'S' | 'A' | 'B' | 'C' | 'Non Noté';
export type AnimeStatus =
  | 'Terminé'
  | 'Pas Fini'
  | 'Commencé'
  | 'Anime en Attente'
  | 'Film en Attente'
  | 'Film et Anime en Attente';

export interface AnimeSeenItem {
  id: string;
  order: number;
  name: string;
  date: string;
  tier: AnimeTier;
  score: number | null;
  status: AnimeStatus;
  ep?: number;
  epTotal?: number | null;
}

export interface AnimeSequelItem {
  id: string;
  name: string;
  platforms: string[];
  eta: string;
}

export interface AnimeWatchlistItem {
  id: string;
  name: string;
  platforms: string[];
}

export interface AnimeState {
  classics: Array<{ id: string; name: string; tier: AnimeTier; score: number; note: string }>;
  seen: AnimeSeenItem[];
  toFinish: AnimeSequelItem[];
  ideas: Array<{ id: string; name: string }>;
  watchlist: AnimeWatchlistItem[];
}

export interface PlanningItem {
  id: string;
  day: number;
  time: string;
  title: string;
  cat: string;
}

export interface PlanningReminder {
  id: string;
  text: string;
  startH: number;
  endH: number;
  days: number[];
}

export interface PlanningState {
  viewMode: 'list' | 'grid';
  items: PlanningItem[];
  reminders: PlanningReminder[];
}

export interface LifeOSState {
  settings: LifeSettings;
  meals: MealsState;
  budget: BudgetState;
  muscu: MuscuState;
  anime: AnimeState;
  planning: PlanningState;
}

export interface WalletDoc {
  id: string;
  cat: string;
  title: string;
  note: string;
  front: string | null;
  back: string | null;
}
