import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronRight,
  ClipboardCopy,
  Image as ImageIcon,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { ALL_SLOTS, DAYS } from '../data/defaults';
import type {
  ArchivedMealWeek,
  FoodItem,
  LifeOSState,
  MacroValues,
  MealEntry,
  MealSlotId,
  RecipeIngredient,
  RecipeItem,
} from '../types';
import { callServerAI, extractJsonFromAi, NUTRITION_SYS } from '../utils/ai';
import {
  buildWeekReportText,
  calcDayMacros,
  calcEntryMacros,
  calcRecipeTotals,
  copyTextSafe,
  emptyMacros,
  MACRO_KEYS,
  normalizeStr,
} from '../utils/nutrition';
import { SvgBarChart, SvgRing } from './Charts';
import { ConfirmState } from './ConfirmDialog';
import { Modal } from './Modal';

type MealsSubTab = 'planner' | 'week' | 'bank' | 'groceries' | 'settings';
type BankFilter = 'ALL' | 'FOODS' | 'RECIPES' | 'SAUCES';

interface MealsScreenProps {
  state: LifeOSState;
  onUpdate: (updater: (prev: LifeOSState) => LifeOSState) => void;
  onToast: (msg: string) => void;
  onConfirm: (cfg: ConfirmState) => void;
}

interface OffItem extends MacroValues {
  name: string;
}

export const MealsScreen: React.FC<MealsScreenProps> = ({
  state,
  onUpdate,
  onToast,
  onConfirm,
}) => {
  const [sub, setSub] = useState<MealsSubTab>('planner');
  const [bankFilter, setBankFilter] = useState<BankFilter>('ALL');
  const [bankQuery, setBankQuery] = useState('');

  // Add Entry Modal
  const [addModal, setAddModal] = useState<{ dayIdx: number; slotId: MealSlotId } | null>(null);
  const [addTab, setAddTab] = useState<'existing' | 'barcode' | 'ai'>('existing');
  const [meSearch, setMeSearch] = useState('');
  const [selItem, setSelItem] = useState<{
    type: 'food' | 'recipe';
    refId: string;
    name: string;
    defG: number;
    unitName: string;
    unitGrams: number;
  } | null>(null);
  const [meUnitMode, setMeUnitMode] = useState<'g' | 'qt'>('g');
  const [meQty, setMeQty] = useState('100');

  // Barcode / OFF
  const [offQuery, setOffQuery] = useState('');
  const [offGrams, setOffGrams] = useState('100');
  const [offResults, setOffResults] = useState<OffItem[]>([]);
  const [offStatus, setOffStatus] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerForMeal, setScannerForMeal] = useState(false);
  const [scanOnlyModal, setScanOnlyModal] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  // AI Photo / Text meal
  const [aiDesc, setAiDesc] = useState('');
  const [aiPortion, setAiPortion] = useState('');
  const [aiUseSearch, setAiUseSearch] = useState(false);
  const [aiPhotoUrl, setAiPhotoUrl] = useState<string | null>(null);
  const [aiPhotoB64, setAiPhotoB64] = useState<string | null>(null);
  const [aiMealLoading, setAiMealLoading] = useState(false);
  const [aiMealErr, setAiMealErr] = useState('');
  const [aiMealRes, setAiMealRes] = useState<{
    name: string;
    grams: number;
    macros: MacroValues;
  } | null>(null);

  // Detail entry modal
  const [detCtx, setDetCtx] = useState<{
    dayIdx: number;
    slotId: MealSlotId;
    idx: number;
  } | null>(null);
  const [detUnitMode, setDetUnitMode] = useState<'g' | 'qt'>('g');
  const [detQty, setDetQty] = useState('100');
  const [detSlot, setDetSlot] = useState<MealSlotId>('midi');
  const [detCustom, setDetCustom] = useState<{ name: string; grams: number; macros: MacroValues }>({
    name: '',
    grams: 100,
    macros: emptyMacros(),
  });
  const [detBaseG, setDetBaseG] = useState(100);
  const [detAiMsg, setDetAiMsg] = useState('');
  const [detAiSearch, setDetAiSearch] = useState(false);
  const [detAiStatus, setDetAiStatus] = useState('');
  const [detAiLoading, setDetAiLoading] = useState(false);

  // Copy Day modal
  const [copyDaySrc, setCopyDaySrc] = useState<number | null>(null);

  // AI Suggest modal
  const [sugDay, setSugDay] = useState<number | null>(null);
  const [sugLoading, setSugLoading] = useState(false);
  const [sugErr, setSugErr] = useState('');
  const [sugIdeas, setSugIdeas] = useState<
    Array<{
      name: string;
      desc: string;
      grams: number;
      kcal: number;
      prot: number;
      carb: number;
      sugar: number;
      fat: number;
      sat: number;
      fiber: number;
      salt: number;
    }>
  >([]);

  // Food Modal
  const [foodModal, setFoodModal] = useState<{
    open: boolean;
    editId: string | null;
    data: Partial<FoodItem>;
  }>({ open: false, editId: null, data: {} });

  // Recipe Modal
  const [recipeModal, setRecipeModal] = useState<{
    open: boolean;
    editId: string | null;
    name: string;
    items: RecipeIngredient[];
    selFoodId: string;
    grams: string;
  }>({ open: false, editId: null, name: '', items: [], selFoodId: '', grams: '100' });

  // Sauce Assistant Modal
  const [sauceOpen, setSauceOpen] = useState(false);
  const [sauceTxt, setSauceTxt] = useState('');
  const [sauceName, setSauceName] = useState('Ma Sauce Maison');
  const [saucePortion, setSaucePortion] = useState('20');
  const [sauceLocalItems, setSauceLocalItems] = useState<RecipeIngredient[]>([]);
  const [sauceAiRes, setSauceAiRes] = useState<{
    name: string;
    grams: number;
    macros: MacroValues;
  } | null>(null);
  const [sauceAiStatus, setSauceAiStatus] = useState('');

  // Week AI & Archive Modals
  const [weekAiModal, setWeekAiModal] = useState<{
    open: boolean;
    loading: boolean;
    text: string;
    err: string;
  }>({ open: false, loading: false, text: '', err: '' });
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [archiveLabel, setArchiveLabel] = useState('');
  const [viewArchive, setViewArchive] = useState<ArchivedMealWeek | null>(null);

  // Goals local edit buffer
  const [goalsDraft, setGoalsDraft] = useState(() => state.meals.goals);
  useEffect(() => {
    setGoalsDraft(state.meals.goals);
  }, [state.meals.goals]);

  const noE = state.settings.noEmojis;
  const ico = (em: string) => (noE ? '' : `${em} `);

  const stopScanner = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScannerOpen(false);
  };

  useEffect(() => {
    return () => stopScanner();
  }, []);

  const pushMealEntry = (dayIdx: number, slotId: MealSlotId, entry: MealEntry) => {
    onUpdate((prev) => {
      const dKey = String(dayIdx);
      const dayPlan = { ...(prev.meals.plan[dKey] || {}) };
      const list = [...(dayPlan[slotId] || []), entry];
      return {
        ...prev,
        meals: {
          ...prev.meals,
          plan: { ...prev.meals.plan, [dKey]: { ...dayPlan, [slotId]: list } },
        },
      };
    });
    setAddModal(null);
    stopScanner();
    onToast('Ajouté !');
  };

  const openAddMeal = (dayIdx: number, slotId: MealSlotId) => {
    setAddModal({ dayIdx, slotId });
    setAddTab('existing');
    setMeSearch('');
    setMeUnitMode('g');
    setAiPhotoB64(null);
    setAiPhotoUrl(null);
    setAiMealRes(null);
    setAiMealErr('');
    setOffResults([]);
    setOffStatus('');
    const firstFood = state.meals.foods[0];
    if (firstFood) {
      setSelItem({
        type: 'food',
        refId: firstFood.id,
        name: firstFood.name,
        defG: 100,
        unitName: firstFood.unitName || 'unité',
        unitGrams: firstFood.unitGrams || 100,
      });
      setMeQty('100');
    } else {
      setSelItem(null);
    }
  };

  const handleMealPhoto = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const max = 800;
        const ratio = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = img.width * ratio;
        cv.height = img.height * ratio;
        cv.getContext('2d')?.drawImage(img, 0, 0, cv.width, cv.height);
        const dUrl = cv.toDataURL('image/jpeg', 0.75);
        setAiPhotoUrl(dUrl);
        setAiPhotoB64(dUrl.split(',')[1] || null);
      };
      img.src = String(ev.target?.result || '');
    };
    reader.readAsDataURL(file);
  };

  const analyzeMealWithAI = async () => {
    if (!aiDesc.trim() && !aiPhotoB64) {
      setAiMealErr('Décris ton plat ou ajoute une photo.');
      return;
    }
    setAiMealLoading(true);
    setAiMealErr('');
    setAiMealRes(null);
    const prompt = `${
      aiPhotoB64
        ? `Identifie ce repas (portion France)${aiDesc.trim() ? ` (${aiDesc.trim()})` : ''}`
        : `Valeurs nutritionnelles officielles France pour: "${aiDesc.trim()}"`
    }. JSON strict: {"name":"...","grams":160,"kcal":270,"prot":4,"carb":40,"sugar":34,"fat":10,"sat":6,"fiber":1,"salt":0.3}`;
    try {
      const { text } = await callServerAI(prompt, {
        imageBase64: aiPhotoB64,
        jsonMode: true,
        systemInstruction: NUTRITION_SYS,
        useSearch: aiUseSearch,
      });
      const d = extractJsonFromAi<Record<string, unknown>>(text);
      const totG = Number(d.grams) || 100;
      const pInp = parseFloat(aiPortion);
      const finalG = !isNaN(pInp) && pInp > 0 ? pInp : totG;
      const ratio = finalG / totG;
      setAiMealRes({
        name: String(d.name || (aiDesc.trim() ? aiDesc.trim().slice(0, 28) : 'Repas photo')),
        grams: Math.round(finalG),
        macros: {
          kcal: Math.round((Number(d.kcal) || 0) * ratio),
          prot: +((Number(d.prot) || 0) * ratio).toFixed(1),
          carb: +((Number(d.carb) || 0) * ratio).toFixed(1),
          sugar: +((Number(d.sugar) || 0) * ratio).toFixed(1),
          fat: +((Number(d.fat) || 0) * ratio).toFixed(1),
          sat: +((Number(d.sat) || 0) * ratio).toFixed(1),
          fiber: +((Number(d.fiber) || 0) * ratio).toFixed(1),
          salt: +((Number(d.salt) || 0) * ratio).toFixed(2),
        },
      });
    } catch (err) {
      setAiMealErr(err instanceof Error ? err.message : 'Erreur IA');
    } finally {
      setAiMealLoading(false);
    }
  };

  const mapOFFProduct = (p: Record<string, unknown>): OffItem => {
    const n = (p.nutriments || {}) as Record<string, number>;
    const saltVal =
      n.salt_100g !== undefined ? n.salt_100g : n.sodium_100g ? n.sodium_100g * 2.5 : 0;
    const rawName = String(p.product_name_fr || p.product_name || 'Produit').trim();
    const brands = typeof p.brands === 'string' && p.brands ? ` (${p.brands.split(',')[0]})` : '';
    return {
      name: `${rawName}${brands}`,
      kcal: Math.round(n['energy-kcal_100g'] || (n.energy_100g ? n.energy_100g / 4.184 : 0)),
      prot: +(n.proteins_100g || 0).toFixed(1),
      carb: +(n.carbohydrates_100g || 0).toFixed(1),
      sugar: +(n.sugars_100g || 0).toFixed(1),
      fat: +(n.fat_100g || 0).toFixed(1),
      sat: +(n['saturated-fat_100g'] || 0).toFixed(1),
      fiber: +(n.fiber_100g || 0).toFixed(1),
      salt: +Number(saltVal || 0).toFixed(2),
    };
  };

  const fetchOFFByBarcode = async (code: string) => {
    setOffStatus('Recherche en cours...');
    setOffResults([]);
    try {
      const r = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`
      );
      const j = await r.json();
      if (j.status !== 1 || !j.product) {
        setOffStatus('Produit introuvable sur OpenFoodFacts.');
        return;
      }
      setOffResults([mapOFFProduct(j.product)]);
      setOffStatus('');
    } catch {
      setOffStatus('Erreur réseau OpenFoodFacts.');
    }
  };

  const searchOFF = async () => {
    const q = offQuery.trim();
    if (!q) return;
    if (/^\d{8,14}$/.test(q)) {
      await fetchOFFByBarcode(q);
      return;
    }
    setOffStatus('Recherche en cours...');
    setOffResults([]);
    try {
      const r = await fetch(
        `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
          q
        )}&search_simple=1&action=process&json=1&page_size=6`
      );
      const j = await r.json();
      const prods = ((j.products || []) as Array<Record<string, unknown>>).filter(
        (p) => p.product_name || p.product_name_fr
      );
      if (!prods.length) {
        setOffStatus('Aucun résultat trouvé.');
        return;
      }
      setOffResults(prods.map(mapOFFProduct));
      setOffStatus('');
    } catch {
      setOffStatus('Erreur réseau OpenFoodFacts.');
    }
  };

  const startScanner = async (forMeal: boolean) => {
    setScannerForMeal(forMeal);
    if (!('BarcodeDetector' in window)) {
      setOffStatus('Caméra code-barres directe non supportée ici. Saisis le code manuellement.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScannerOpen(true);
      window.setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 60);
      const Detector = (window as unknown as { BarcodeDetector: new (opts: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
      const det = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a', 'qr_code'] });
      timerRef.current = window.setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const codes = await det.detect(videoRef.current);
          if (codes.length) {
            stopScanner();
            setOffQuery(codes[0].rawValue);
            await fetchOFFByBarcode(codes[0].rawValue);
          }
        } catch {
          // Ignore single-frame decode error
        }
      }, 350);
    } catch (err) {
      setOffStatus(`Caméra bloquée (${err instanceof Error ? err.message : 'refusée'}).`);
    }
  };

  const importOffItem = (item: OffItem, forMeal: boolean) => {
    if (!forMeal) {
      setScanOnlyModal(false);
      setFoodModal({ open: true, editId: null, data: item });
      return;
    }
    if (!addModal) return;
    const food: FoodItem = { id: `f_${Date.now()}`, ...item };
    onUpdate((prev) => ({
      ...prev,
      meals: { ...prev.meals, foods: [food, ...prev.meals.foods] },
    }));
    const grams = parseFloat(offGrams) || 100;
    pushMealEntry(addModal.dayIdx, addModal.slotId, {
      type: 'food',
      refId: food.id,
      grams,
    });
  };

  const openEntryDetail = (dayIdx: number, slotId: MealSlotId, idx: number) => {
    const en = (state.meals.plan[String(dayIdx)] || {})[slotId]?.[idx];
    if (!en) return;
    setDetCtx({ dayIdx, slotId, idx });
    setDetSlot(slotId);
    setDetAiMsg('');
    setDetAiStatus('');
    if (en.type === 'custom') {
      const m = calcEntryMacros(en, state.meals.foods, state.meals.recipes);
      setDetCustom({ name: en.name || 'Plat', grams: Math.round(en.grams || 100), macros: m });
      setDetBaseG(Math.round(en.grams || 100));
    } else {
      const hasQt = Boolean(en.qtyLabel);
      setDetUnitMode(hasQt ? 'qt' : 'g');
      setDetQty(String(hasQt ? parseFloat(en.qtyLabel || '1') || 1 : Math.round(en.grams || 100)));
    }
  };

  const recalcDetWithAI = async () => {
    if (!detCtx) return;
    const en = (state.meals.plan[String(detCtx.dayIdx)] || {})[detCtx.slotId]?.[detCtx.idx];
    if (!en) return;
    const msg =
      detAiMsg.trim() || 'Revois tes calculs à la baisse/réalité France pour ce plat';
    setDetAiLoading(true);
    setDetAiStatus('Recalcul IA en cours...');

    const f = en.type === 'food' ? state.meals.foods.find((x) => x.id === en.refId) : undefined;
    const r = en.type === 'recipe' ? state.meals.recipes.find((x) => x.id === en.refId) : undefined;
    const curName = en.type === 'custom' ? detCustom.name : f?.name || r?.name || en.name || 'Plat';
    const curG = en.type === 'custom' ? detCustom.grams : Math.round(en.grams || 100);
    const curM =
      en.type === 'custom'
        ? detCustom.macros
        : calcEntryMacros(en, state.meals.foods, state.meals.recipes);

    const prompt = `Plat actuel: "${curName}" (${curG}g) estimé à ${Math.round(
      curM.kcal
    )}kcal, P:${curM.prot}g, G:${curM.carb}g, Sucre:${curM.sugar}g, L:${curM.fat}g, Sat:${
      curM.sat
    }g, Fib:${curM.fiber}g, Sel:${curM.salt}g.
Instruction de l'utilisateur: "${msg}".
Corrige les valeurs selon les références officielles françaises. JSON strict: {"name":"...","grams":160,"kcal":260,"prot":4,"carb":38,"sugar":32,"fat":10,"sat":6,"fiber":1,"salt":0.3}`;

    try {
      const { text } = await callServerAI(prompt, {
        jsonMode: true,
        systemInstruction: NUTRITION_SYS,
        useSearch: detAiSearch,
      });
      const d = extractJsonFromAi<Record<string, unknown>>(text);
      const nextEntry = {
        name: String(d.name || curName),
        grams: Math.round(Number(d.grams) || curG),
        macros: {
          kcal: Number(d.kcal) || 0,
          prot: Number(d.prot) || 0,
          carb: Number(d.carb) || 0,
          sugar: Number(d.sugar) || 0,
          fat: Number(d.fat) || 0,
          sat: Number(d.sat) || 0,
          fiber: Number(d.fiber) || 0,
          salt: Number(d.salt) || 0,
        },
      };
      if (en.type !== 'custom') {
        onUpdate((prev) => {
          const dKey = String(detCtx.dayIdx);
          const list = [...((prev.meals.plan[dKey] || {})[detCtx.slotId] || [])];
          list[detCtx.idx] = { type: 'custom', ...nextEntry };
          return {
            ...prev,
            meals: {
              ...prev.meals,
              plan: {
                ...prev.meals.plan,
                [dKey]: { ...(prev.meals.plan[dKey] || {}), [detCtx.slotId]: list },
              },
            },
          };
        });
        setDetCustom(nextEntry);
        setDetBaseG(nextEntry.grams);
        onToast("Converti et recalculé par l'IA !");
      } else {
        setDetCustom(nextEntry);
        setDetBaseG(nextEntry.grams);
        setDetAiStatus('Recalculé ! Clique sur Enregistrer pour valider.');
      }
    } catch (err) {
      setDetAiStatus(`Erreur : ${err instanceof Error ? err.message : 'IA indisponible'}`);
    } finally {
      setDetAiLoading(false);
    }
  };

  const openAISuggest = async (dayIdx: number) => {
    setSugDay(dayIdx);
    setSugLoading(true);
    setSugErr('');
    setSugIdeas([]);
    const m = calcDayMacros(dayIdx, state.meals);
    const g = state.meals.goals;
    const remK = Math.max(0, Math.round(g.kcal - m.kcal));
    const remP = Math.max(0, Math.round(g.prot - m.prot));
    try {
      const { text } = await callServerAI(
        `Reste ${remK} kcal et ${remP}g prot. Aliments: ${state.meals.foods
          .slice(0, 18)
          .map((f) => f.name)
          .join(
            ', '
          )}. Propose 2 idées réalistes en français. JSON strict: {"ideas":[{"name":"...","desc":"...","grams":300,"kcal":500,"prot":35,"carb":50,"sugar":5,"fat":15,"sat":4,"fiber":5,"salt":1}]}`,
        { jsonMode: true }
      );
      const d = extractJsonFromAi<{ ideas?: typeof sugIdeas }>(text);
      setSugIdeas(Array.isArray(d.ideas) ? d.ideas : []);
    } catch (err) {
      setSugErr(err instanceof Error ? err.message : 'Erreur IA');
    } finally {
      setSugLoading(false);
    }
  };

  const analyzeSauceLocal = (txtVal: string) => {
    if (!txtVal.trim()) {
      setSauceLocalItems([]);
      return;
    }
    const parsed: RecipeIngredient[] = [];
    txtVal
      .split(/[,;\n+]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((part) => {
        const m = normalizeStr(part).match(
          /(\d+(?:[.,]\d+)?)\s*(cas|c\.a\.s|cs|cuillere[s]? a soupe|cac|c\.a\.c|cc|cuillere[s]? a cafe|g|gr|ml|cl)?\s*(.*)/
        );
        if (!m) return;
        const qty = parseFloat(m[1].replace(',', '.'));
        const unit = (m[2] || 'g').toLowerCase();
        const words = m[3]
          .replace(/^(de |d'|du |des )/, '')
          .trim()
          .split(/\s+/)
          .filter((w) => w.length >= 3);
        let best: FoodItem | null = null;
        let bs = 0;
        state.meals.foods.forEach((f) => {
          let sc = 0;
          words.forEach((w) => {
            if (normalizeStr(f.name).includes(w)) sc++;
          });
          if (sc > bs) {
            bs = sc;
            best = f;
          }
        });
        if (!best) return;
        const found = best as FoodItem;
        let g = qty;
        const fn = normalizeStr(found.name);
        const isOil = fn.includes('huile');
        const isHon = fn.includes('miel');
        if (unit.includes('cas') || unit === 'cs' || unit.includes('soupe')) {
          g = qty * (isOil ? 13.5 : isHon ? 20 : 15);
        } else if (unit.includes('cac') || unit === 'cc' || unit.includes('cafe')) {
          g = qty * (isOil ? 4.5 : isHon ? 7 : 5);
        } else if (unit === 'cl') {
          g = qty * 10;
        }
        parsed.push({ foodId: found.id, grams: Math.round(g * 10) / 10 });
      });
    setSauceLocalItems(parsed);
  };

  const analyzeSauceAI = async () => {
    if (!sauceTxt.trim()) return;
    setSauceAiStatus('Analyse IA...');
    setSauceAiRes(null);
    try {
      const { text } = await callServerAI(
        `Macros totales de cette sauce: "${sauceTxt.trim()}". JSON strict: {"grams":100,"kcal":300,"prot":2,"carb":10,"sugar":5,"fat":25,"sat":4,"fiber":1,"salt":2}`,
        { jsonMode: true, systemInstruction: NUTRITION_SYS }
      );
      const d = extractJsonFromAi<Record<string, number>>(text);
      const pg = parseFloat(saucePortion) || d.grams || 20;
      const ratio = d.grams > 0 ? pg / d.grams : 1;
      setSauceAiRes({
        name: sauceName.trim() || 'Sauce IA',
        grams: pg,
        macros: {
          kcal: (d.kcal || 0) * ratio,
          prot: (d.prot || 0) * ratio,
          carb: (d.carb || 0) * ratio,
          sugar: (d.sugar || 0) * ratio,
          fat: (d.fat || 0) * ratio,
          sat: (d.sat || 0) * ratio,
          fiber: (d.fiber || 0) * ratio,
          salt: (d.salt || 0) * ratio,
        },
      });
      setSauceAiStatus('');
    } catch (err) {
      setSauceAiStatus(err instanceof Error ? err.message : 'Erreur IA');
    }
  };

  const askWeekAIReview = async (arch: ArchivedMealWeek | null) => {
    const txt = buildWeekReportText(
      state.meals,
      arch ? arch.plan : null,
      arch ? arch.label : 'Semaine en cours'
    );
    setWeekAiModal({ open: true, loading: true, text: '', err: '' });
    try {
      const { text } = await callServerAI(
        `Voici mon bilan alimentaire compact:\n${txt}\nDonne 3 points précis (points forts, manques ou excès dont saturés/sucre/sel/fibres, et 1 ajustement concret) en français, style concis.`,
        { jsonMode: false }
      );
      const clean = text.trim();
      if (arch) {
        onUpdate((prev) => ({
          ...prev,
          meals: {
            ...prev.meals,
            archives: prev.meals.archives.map((a) =>
              a.id === arch.id ? { ...a, aiReview: clean } : a
            ),
          },
        }));
        setViewArchive((prev) => (prev && prev.id === arch.id ? { ...prev, aiReview: clean } : prev));
      }
      setWeekAiModal({ open: true, loading: false, text: clean, err: '' });
    } catch (err) {
      setWeekAiModal({
        open: true,
        loading: false,
        text: '',
        err: err instanceof Error ? err.message : 'Erreur IA',
      });
    }
  };

  const renderPbarMax = (label: string, val: number, mx: number, unit: string) => {
    const tol = mx * 1.15;
    const pct = Math.min(100, tol > 0 ? (val / tol) * 100 : 0);
    const diff = (val - mx).toFixed(1);
    const col = val <= mx ? '#4ade80' : val <= tol ? '#fde047' : '#f87171';
    const rightTxt =
      val <= mx
        ? `${val.toFixed(1)}/${mx}${unit} OK`
        : `+${diff}${unit} (${val <= tol ? '+≤15%' : 'dépassé'})`;

    return (
      <div className="mb-2">
        <div className="mb-1 flex justify-between text-xs font-bold">
          <span style={{ color: val > tol ? '#f87171' : 'var(--text)' }}>
            {label} (Max {mx}
            {unit})
          </span>
          <span className="tabular-nums" style={{ color: col }}>
            {rightTxt}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
          <div
            className="h-full rounded-full transition-all duration-200"
            style={{ width: `${pct}%`, backgroundColor: col }}
          />
        </div>
      </div>
    );
  };

  const renderPbarMin = (label: string, val: number, mn: number, tg: number, unit: string) => {
    const t = tg || mn;
    const pct = Math.min(100, t > 0 ? (val / t) * 100 : 0);
    const col = val < mn ? '#7dd3fc' : val < t ? '#bef264' : '#4ade80';
    return (
      <div className="mb-2">
        <div className="mb-1 flex justify-between text-xs font-bold">
          <span>
            {label} (Min {mn}
            {unit})
          </span>
          <span className="tabular-nums" style={{ color: col }}>
            {val.toFixed(1)}/{t}
            {unit} {val >= t ? 'OK' : ''}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
          <div
            className="h-full rounded-full transition-all duration-200"
            style={{ width: `${pct}%`, backgroundColor: col }}
          />
        </div>
      </div>
    );
  };

  const renderPlanner = () => {
    const d = state.meals.selectedDay;
    const m = calcDayMacros(d, state.meals);
    const g = state.meals.goals;
    const unitMl = state.meals.waterUnitMl || 0;

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCopyDaySrc(d)}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <ClipboardCopy className="h-3.5 w-3.5" />
            Copier {DAYS[d]}
          </button>
          <button
            type="button"
            onClick={() => openAISuggest(d)}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer"
            style={{
              borderColor: 'var(--pastel-lav)',
              color: 'var(--pastel-lav)',
              backgroundColor: 'var(--surface)',
            }}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Je mange quoi ?
          </button>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {DAYS.map((n, i) => (
            <button
              key={n}
              type="button"
              onClick={() =>
                onUpdate((prev) => ({
                  ...prev,
                  meals: { ...prev.meals, selectedDay: i },
                }))
              }
              className="min-h-[40px] min-w-[46px] flex-1 rounded-xl border px-2 py-2 text-center text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
              style={
                d === i
                  ? {
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-text)',
                      borderColor: 'var(--accent)',
                    }
                  : {
                      backgroundColor: 'var(--surface)',
                      color: 'var(--muted)',
                      borderColor: 'var(--border)',
                    }
              }
            >
              {n}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-start">
          <div className="space-y-3 lg:col-span-5">
            <div className="life-card p-4">
              <div className="grid grid-cols-4 gap-2">
                <SvgRing
                  val={m.kcal}
                  target={g.kcal}
                  label="Kcal"
                  minVal={g.kcalMin || 0}
                  maxVal={g.kcalMax || 0}
                />
                <SvgRing val={m.prot} target={g.prot} label="Prot" unit="g" minVal={g.protMin || 0} />
                <SvgRing val={m.carb} target={g.carb} label="Gluc" unit="g" minVal={g.carbMin || 0} />
                <SvgRing val={m.fat} target={g.fat} label="Lip" unit="g" minVal={g.fatMin || 0} />
              </div>

              {state.meals.showMicros && (
                <div className="mt-3 border-t border-[var(--border)] pt-3">
                  {renderPbarMax(`${ico('🧈')}Saturés`, m.sat, g.sat || 25, 'g')}
                  {renderPbarMax(`${ico('🍬')}Sucre`, m.sugar, g.sugar, 'g')}
                  {renderPbarMin(`${ico('🥦')}Fibres`, m.fiber, g.fiberMin || 25, g.fiber || 35, 'g')}
                  {renderPbarMax(`${ico('🧂')}Sel`, m.salt, g.salt, 'g')}
                </div>
              )}
            </div>

            {unitMl > 0 && (
              <div className="life-card flex items-center justify-between gap-3 px-4 py-3">
                <div className="text-sm tabular-nums">
                  <strong>{ico('💧')}Eau :</strong>{' '}
                  {(state.meals.waterMl / 1000).toFixed(2)} /{' '}
                  {(state.meals.waterGoalMl / 1000).toFixed(2)} L
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate((prev) => ({
                        ...prev,
                        meals: {
                          ...prev.meals,
                          waterMl: Math.max(0, prev.meals.waterMl - unitMl),
                        },
                      }))
                    }
                    className="min-h-[36px] min-w-[36px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs font-bold cursor-pointer"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate((prev) => ({
                        ...prev,
                        meals: { ...prev.meals, waterMl: prev.meals.waterMl + unitMl },
                      }))
                    }
                    className="min-h-[36px] rounded-lg px-3 text-xs font-extrabold whitespace-nowrap cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
                  >
                    +{unitMl >= 1000 ? `${unitMl / 1000}L` : `${unitMl}ml`}
                  </button>
                </div>
              </div>
            )}

            {state.meals.favorites.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {state.meals.favorites.map((fv) => (
                  <button
                    key={fv.id}
                    type="button"
                    onClick={() => {
                      const slot = state.meals.activeSlots.includes(fv.slot)
                        ? fv.slot
                        : state.meals.activeSlots[0];
                      pushMealEntry(d, slot, {
                        type: fv.type,
                        refId: fv.refId,
                        grams: fv.grams,
                      });
                    }}
                    className="min-h-[36px] shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    + {fv.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3 lg:col-span-7">
            {state.meals.activeSlots.map((sId) => {
              const meta = ALL_SLOTS.find((s) => s.id === sId);
              const lbl = noE ? meta?.plainLabel || sId : meta?.label || sId;
              const entries = (state.meals.plan[String(d)] || {})[sId] || [];
              const sKcal = entries.reduce(
                (acc, en) =>
                  acc + calcEntryMacros(en, state.meals.foods, state.meals.recipes).kcal,
                0
              );

              return (
                <div key={sId} className="life-card p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-extrabold">
                      {lbl}{' '}
                      <span className="font-semibold text-[var(--muted)] tabular-nums">
                        ({Math.round(sKcal)} kcal)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAddMeal(d, sId)}
                      className="flex min-h-[38px] items-center gap-1 rounded-xl px-3 text-xs font-extrabold whitespace-nowrap cursor-pointer"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Ajouter
                    </button>
                  </div>

                  {entries.length > 0 && (
                    <div className="mt-2.5 divide-y divide-[var(--border)] border-t border-[var(--border)]">
                      {entries.map((en, idx) => {
                        const em = calcEntryMacros(en, state.meals.foods, state.meals.recipes);
                        const name =
                          en.type === 'food'
                            ? state.meals.foods.find((f) => f.id === en.refId)?.name || 'Aliment'
                            : en.type === 'recipe'
                              ? state.meals.recipes.find((r) => r.id === en.refId)?.name ||
                                'Recette'
                              : en.name || 'Plat';
                        const qtyTxt = en.qtyLabel
                          ? `${en.qtyLabel} · ${Math.round(en.grams)}g`
                          : en.grams
                            ? `${Math.round(en.grams)}g`
                            : 'portion';
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => openEntryDetail(d, sId, idx)}
                            className="flex w-full items-center justify-between gap-2 py-2.5 text-left transition-opacity hover:opacity-85 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-sm font-bold">
                                {name}{' '}
                                <span className="font-normal text-[var(--muted)] tabular-nums">
                                  ({qtyTxt})
                                </span>
                              </div>
                              <div className="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
                                {Math.round(em.kcal)} kcal · P:{em.prot.toFixed(0)}g G:
                                {em.carb.toFixed(0)}g L:{em.fat.toFixed(0)}g
                              </div>
                            </div>
                            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--muted)]" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderWeek = () => {
    const dm = DAYS.map((_, i) => calcDayMacros(i, state.meals));
    const tot = emptyMacros();
    dm.forEach((x) => {
      for (const k of MACRO_KEYS) tot[k] += x[k];
    });
    const act = dm.filter((x) => x.kcal > 0).length || 1;
    const arch = state.meals.archives || [];

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              copyTextSafe(buildWeekReportText(state.meals)).then((ok) =>
                onToast(ok ? 'Bilan semaine copié !' : 'Copie impossible')
              )
            }
            className="min-h-[40px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            {ico('📋')}Copier bilan
          </button>
          <button
            type="button"
            onClick={() => askWeekAIReview(null)}
            className="min-h-[40px] rounded-xl border px-3 text-xs font-bold whitespace-nowrap cursor-pointer"
            style={{ borderColor: 'var(--pastel-lav)', color: 'var(--pastel-lav)' }}
          >
            {ico('✨')}Avis IA
          </button>
          <button
            type="button"
            onClick={() => {
              setArchiveLabel(
                `Semaine du ${new Date().toLocaleDateString('fr-FR', {
                  day: '2-digit',
                  month: '2-digit',
                })}`
              );
              setArchiveModalOpen(true);
            }}
            className="min-h-[40px] rounded-xl px-3 text-xs font-extrabold whitespace-nowrap cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            {ico('📦')}Archiver
          </button>
        </div>

        <div className="life-card p-4">
          <div className="mb-2 text-xs font-bold tracking-wide text-[var(--muted)]">
            Calories semaine (cible {state.meals.goals.kcal} kcal)
          </div>
          <SvgBarChart
            labels={[...DAYS]}
            val1={dm.map((d) => Math.round(d.kcal))}
            val2={DAYS.map(() => state.meals.goals.kcal)}
            col1="var(--pastel-mint)"
            col2="rgba(255,255,255,0.16)"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="life-card p-3.5">
            <div className="text-xs font-bold text-[var(--muted)]">Moyenne / jour actif</div>
            <div className="mt-1 text-xl font-extrabold tabular-nums">
              {Math.round(tot.kcal / act)} kcal
            </div>
            <div className="text-xs text-[var(--muted)] tabular-nums">{act} jour(s)</div>
          </div>
          <div className="life-card p-3.5">
            <div className="text-xs font-bold text-[var(--muted)]">Total semaine</div>
            <div className="mt-1 text-xl font-extrabold tabular-nums">
              {Math.round(tot.kcal)} kcal
            </div>
            <div className="text-xs text-[var(--muted)] tabular-nums">
              Prot moy : {Math.round(tot.prot / act)}g/j
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="life-card divide-y divide-[var(--border)] p-4">
            {[
              ['Protéines', tot.prot, 'g'],
              ['Glucides', tot.carb, 'g'],
              ['dont Sucres', tot.sugar, 'g'],
              ['Lipides', tot.fat, 'g'],
              ['dont Saturés', tot.sat, 'g'],
              ['Fibres', tot.fiber, 'g'],
              ['Sel', tot.salt, 'g'],
            ].map(([lbl, v, u]) => (
              <div key={String(lbl)} className="flex items-center justify-between py-2 text-sm">
                <span>{lbl}</span>
                <span className="tabular-nums">
                  <strong>
                    {Number(v).toFixed(1)} {u}
                  </strong>{' '}
                  <span className="text-xs text-[var(--muted)]">
                    ({(Number(v) / act).toFixed(1)} {u}/j)
                  </span>
                </span>
              </div>
            ))}
          </div>

          <div className="life-card p-4">
            <div className="mb-2.5 text-xs font-extrabold text-[var(--muted)]">
              Semaines archivées ({arch.length})
            </div>
            {arch.length === 0 ? (
              <div className="text-sm text-[var(--muted)]">
                Archive ta semaine pour garder ton historique et comparer tes progrès.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {arch.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setViewArchive(a)}
                    className="flex w-full items-center justify-between gap-2 py-2.5 text-left cursor-pointer"
                  >
                    <div>
                      <div className="text-sm font-bold">{a.label}</div>
                      <div className="text-xs text-[var(--muted)] tabular-nums">
                        Moy : {a.avg.kcal} kcal · P:{a.avg.prot}g G:{a.avg.carb}g L:{a.avg.fat}g
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[var(--accent)] whitespace-nowrap">
                      {a.aiReview ? 'Avis IA · Ouvrir' : 'Ouvrir'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderBank = () => {
    const ql = normalizeStr(bankQuery);
    const recipes = state.meals.recipes.filter(
      (r) =>
        normalizeStr(r.name).includes(ql) &&
        (bankFilter === 'ALL' || (bankFilter === 'SAUCES' ? r.isSauce : !r.isSauce))
    );
    const foods = state.meals.foods.filter((f) => normalizeStr(f.name).includes(ql));

    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => setFoodModal({ open: true, editId: null, data: {} })}
            className="min-h-[42px] rounded-xl px-3 text-xs font-extrabold whitespace-nowrap cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            + Aliment
          </button>
          <button
            type="button"
            onClick={() => {
              setOffResults([]);
              setOffStatus('');
              setScanOnlyModal(true);
            }}
            className="min-h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            {ico('📷')}Scan / OFF
          </button>
          <button
            type="button"
            onClick={() =>
              setRecipeModal({
                open: true,
                editId: null,
                name: '',
                items: [],
                selFoodId: state.meals.foods[0]?.id || '',
                grams: '100',
              })
            }
            className="min-h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            + Recette
          </button>
          <button
            type="button"
            onClick={() => {
              setSauceTxt('');
              setSauceLocalItems([]);
              setSauceAiRes(null);
              setSauceAiStatus('');
              setSauceOpen(true);
            }}
            className="min-h-[42px] rounded-xl border px-3 text-xs font-bold whitespace-nowrap cursor-pointer"
            style={{ borderColor: 'var(--pastel-lav)', color: 'var(--pastel-lav)' }}
          >
            {ico('🧪')}Sauce
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1.5 overflow-x-auto scrollbar-none">
            {(
              [
                ['ALL', 'Tout'],
                ['FOODS', 'Aliments'],
                ['RECIPES', 'Recettes'],
                ['SAUCES', 'Sauces'],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => setBankFilter(k)}
                className="min-h-[38px] rounded-full border px-3.5 text-xs font-bold whitespace-nowrap cursor-pointer"
                style={
                  bankFilter === k
                    ? {
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-text)',
                        borderColor: 'var(--accent)',
                      }
                    : {
                        backgroundColor: 'var(--surface)',
                        color: 'var(--muted)',
                        borderColor: 'var(--border)',
                      }
                }
              >
                {l}
              </button>
            ))}
          </div>

          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
            <input
              value={bankQuery}
              onChange={(ev) => setBankQuery(ev.target.value)}
              placeholder="Filtrer la banque..."
              className="life-input pl-9"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {(bankFilter === 'ALL' || bankFilter === 'RECIPES' || bankFilter === 'SAUCES') &&
            recipes.map((r) => {
              const t = calcRecipeTotals(r, state.meals.foods);
              return (
                <div key={r.id} className="life-card flex items-center justify-between gap-2 p-3.5">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold">
                      {r.isSauce ? 'Sauce · ' : 'Recette · '}
                      {r.name}
                    </div>
                    <div className="text-xs text-[var(--muted)] tabular-nums">
                      {Math.round(t.grams)}g · {Math.round(t.kcal)} kcal · P:{t.prot.toFixed(0)}g G:
                      {t.carb.toFixed(0)}g L:{t.fat.toFixed(0)}g
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      aria-label="Éditer"
                      onClick={() =>
                        setRecipeModal({
                          open: true,
                          editId: r.id,
                          name: r.name,
                          items: [...r.items],
                          selFoodId: state.meals.foods[0]?.id || '',
                          grams: '100',
                        })
                      }
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Épingler favori"
                      onClick={() => {
                        const slot = state.meals.activeSlots[0] || 'matin';
                        onUpdate((prev) => ({
                          ...prev,
                          meals: {
                            ...prev.meals,
                            favorites: [
                              ...prev.meals.favorites,
                              {
                                id: `fav_${Date.now()}`,
                                type: 'recipe',
                                refId: r.id,
                                grams: Math.round(t.grams) || 100,
                                name: r.name,
                                slot,
                              },
                            ],
                          },
                        }));
                        onToast(`${r.name} épinglé en favori !`);
                      }}
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] cursor-pointer"
                    >
                      <Star className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Supprimer"
                      onClick={() =>
                        onUpdate((prev) => ({
                          ...prev,
                          meals: {
                            ...prev.meals,
                            recipes: prev.meals.recipes.filter((x) => x.id !== r.id),
                          },
                        }))
                      }
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[var(--danger)] cursor-pointer"
                      style={{
                        backgroundColor: 'color-mix(in srgb, var(--danger) 14%, transparent)',
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}

          {(bankFilter === 'ALL' || bankFilter === 'FOODS') &&
            foods.map((f) => (
              <div key={f.id} className="life-card flex items-center justify-between gap-2 p-3.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">
                    {f.name}{' '}
                    <span className="font-normal text-xs text-[var(--muted)]">(100g)</span>
                  </div>
                  <div className="text-xs text-[var(--muted)] tabular-nums">
                    {Math.round(f.kcal)} kcal · P:{f.prot}g G:{f.carb}g L:{f.fat}g (Sat:
                    {f.sat || 0}g)
                  </div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    aria-label="Éditer"
                    onClick={() => setFoodModal({ open: true, editId: f.id, data: { ...f } })}
                    className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Épingler favori"
                    onClick={() => {
                      const slot = state.meals.activeSlots[0] || 'matin';
                      onUpdate((prev) => ({
                        ...prev,
                        meals: {
                          ...prev.meals,
                          favorites: [
                            ...prev.meals.favorites,
                            {
                              id: `fav_${Date.now()}`,
                              type: 'food',
                              refId: f.id,
                              grams: 100,
                              name: f.name,
                              slot,
                            },
                          ],
                        },
                      }));
                      onToast(`${f.name} épinglé en favori !`);
                    }}
                    className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] cursor-pointer"
                  >
                    <Star className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Supprimer"
                    onClick={() =>
                      onUpdate((prev) => ({
                        ...prev,
                        meals: {
                          ...prev.meals,
                          foods: prev.meals.foods.filter((x) => x.id !== f.id),
                        },
                      }))
                    }
                    className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[var(--danger)] cursor-pointer"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--danger) 14%, transparent)',
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
        </div>
      </div>
    );
  };

  const renderGroceries = () => {
    const need: Record<string, number> = {};
    Object.values(state.meals.plan).forEach((dObj) => {
      Object.entries(dObj || {}).forEach(([sId, entries]) => {
        if (!state.meals.activeSlots.includes(sId as MealSlotId)) return;
        (entries || []).forEach((en) => {
          if (en.type === 'food' && en.refId) {
            need[en.refId] = (need[en.refId] || 0) + (en.grams || 0);
          } else if (en.type === 'recipe' && en.refId) {
            const r = state.meals.recipes.find((x) => x.id === en.refId);
            if (!r) return;
            const tg = calcRecipeTotals(r, state.meals.foods).grams || 1;
            const ratio = (en.grams || tg) / tg;
            r.items.forEach((it) => {
              need[it.foodId] = (need[it.foodId] || 0) + it.grams * ratio;
            });
          }
        });
      });
    });

    const ks = Object.keys(need);
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm text-[var(--muted)]">Générée depuis ton planning actif</span>
          <button
            type="button"
            onClick={() =>
              onUpdate((prev) => ({
                ...prev,
                meals: { ...prev.meals, groceriesChecked: {} },
              }))
            }
            className="min-h-[36px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-bold cursor-pointer"
          >
            Tout décocher
          </button>
        </div>

        <div className="life-card divide-y divide-[var(--border)] p-4">
          {ks.length === 0 ? (
            <div className="text-sm text-[var(--muted)]">
              Planifie des repas pour remplir ta liste de courses !
            </div>
          ) : (
            ks.map((fid) => {
              const f = state.meals.foods.find((x) => x.id === fid);
              const chk = Boolean(state.meals.groceriesChecked[fid]);
              return (
                <button
                  key={fid}
                  type="button"
                  onClick={() =>
                    onUpdate((prev) => ({
                      ...prev,
                      meals: {
                        ...prev.meals,
                        groceriesChecked: {
                          ...prev.meals.groceriesChecked,
                          [fid]: !prev.meals.groceriesChecked[fid],
                        },
                      },
                    }))
                  }
                  className="flex w-full items-center justify-between py-2.5 text-left text-sm cursor-pointer"
                >
                  <span className={chk ? 'line-through text-[var(--muted)]' : 'font-semibold'}>
                    {chk ? '[✓] ' : '[ ] '}
                    {f?.name || 'Aliment'}
                  </span>
                  <strong className="tabular-nums">{Math.round(need[fid])} g</strong>
                </button>
              );
            })
          )}
        </div>
      </div>
    );
  };

  const renderMealsSettings = () => {
    const units = [
      [0, 'Désactivé'],
      [250, 'Verre 250 mL'],
      [330, 'Canette 33 cL'],
      [500, 'Gourde 0,5 L'],
      [800, 'Gourde 0,8 L'],
      [1000, 'Gourde 1 L'],
      [1500, 'Bouteille 1,5 L'],
    ];

    return (
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="life-card p-4">
          <div className="mb-3 text-xs font-extrabold tracking-wide text-[var(--muted)]">
            Objectifs & Limites nutritionnelles
          </div>
          <div className="mb-2 grid grid-cols-[1fr_80px_80px] gap-2 text-xs font-extrabold text-[var(--muted)]">
            <span>Nutriment</span>
            <span className="text-center">Min</span>
            <span className="text-center">Cible / Max</span>
          </div>

          {[
            { label: 'Calories', minKey: 'kcalMin' as const, maxKey: 'kcal' as const },
            { label: 'Protéines (g)', minKey: 'protMin' as const, maxKey: 'prot' as const },
            { label: 'Glucides (g)', minKey: 'carbMin' as const, maxKey: 'carb' as const },
            { label: 'Lipides (g)', minKey: 'fatMin' as const, maxKey: 'fat' as const },
            { label: 'Fibres (g)', minKey: 'fiberMin' as const, maxKey: 'fiber' as const },
          ].map((row) => (
            <div
              key={row.label}
              className="mb-2 grid grid-cols-[1fr_80px_80px] items-center gap-2 text-xs"
            >
              <strong>{row.label}</strong>
              <input
                type="number"
                value={goalsDraft[row.minKey]}
                onChange={(ev) =>
                  setGoalsDraft((prev) => ({
                    ...prev,
                    [row.minKey]: parseFloat(ev.target.value) || 0,
                  }))
                }
                className="life-input py-1.5 text-center tabular-nums"
              />
              <input
                type="number"
                value={goalsDraft[row.maxKey]}
                onChange={(ev) =>
                  setGoalsDraft((prev) => ({
                    ...prev,
                    [row.maxKey]: parseFloat(ev.target.value) || 0,
                  }))
                }
                className="life-input py-1.5 text-center tabular-nums"
              />
            </div>
          ))}

          <div className="mb-2 grid grid-cols-[1fr_80px_80px] items-center gap-2 text-xs">
            <span className="text-[var(--muted)]">Plafond Kcal max (0=off)</span>
            <span />
            <input
              type="number"
              value={goalsDraft.kcalMax}
              onChange={(ev) =>
                setGoalsDraft((prev) => ({ ...prev, kcalMax: parseFloat(ev.target.value) || 0 }))
              }
              className="life-input py-1.5 text-center tabular-nums"
            />
          </div>

          {[
            { label: 'Saturés MAX (g)', key: 'sat' as const, step: '1' },
            { label: 'Sucres MAX (g)', key: 'sugar' as const, step: '1' },
            { label: 'Sel MAX (g)', key: 'salt' as const, step: '0.5' },
          ].map((row) => (
            <div
              key={row.key}
              className="mb-2 grid grid-cols-[1fr_80px_80px] items-center gap-2 text-xs"
            >
              <strong style={{ color: 'var(--pastel-rose)' }}>{row.label}</strong>
              <span className="text-center text-[11px] text-[var(--muted)]">+15% jaune</span>
              <input
                type="number"
                step={row.step}
                value={goalsDraft[row.key]}
                onChange={(ev) =>
                  setGoalsDraft((prev) => ({
                    ...prev,
                    [row.key]: parseFloat(ev.target.value) || 0,
                  }))
                }
                className="life-input py-1.5 text-center tabular-nums"
              />
            </div>
          ))}

          <div className="my-3 flex items-center justify-between text-sm">
            <span>Afficher Saturés / Sucre / Fibres / Sel</span>
            <button
              type="button"
              onClick={() =>
                onUpdate((prev) => ({
                  ...prev,
                  meals: { ...prev.meals, showMicros: !prev.meals.showMicros },
                }))
              }
              className="min-h-[36px] rounded-lg px-3 text-xs font-extrabold cursor-pointer"
              style={
                state.meals.showMicros
                  ? { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }
                  : {
                      backgroundColor: 'var(--surface-2)',
                      color: 'var(--text)',
                      border: '1px solid var(--border)',
                    }
              }
            >
              {state.meals.showMicros ? 'Oui' : 'Non'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onUpdate((prev) => ({
                ...prev,
                meals: { ...prev.meals, goals: goalsDraft },
              }));
              onToast('Objectifs sauvés !');
            }}
            className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            Sauvegarder objectifs
          </button>
        </div>

        <div className="space-y-3">
          <div className="life-card p-4">
            <div className="mb-2.5 text-xs font-extrabold tracking-wide text-[var(--muted)]">
              Créneaux actifs
            </div>
            <div className="flex flex-wrap gap-2">
              {ALL_SLOTS.map((s) => {
                const on = state.meals.activeSlots.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      if (on && state.meals.activeSlots.length <= 1) {
                        onToast('Garde au moins 1 créneau !');
                        return;
                      }
                      onUpdate((prev) => {
                        const next = on
                          ? prev.meals.activeSlots.filter((x) => x !== s.id)
                          : [...prev.meals.activeSlots, s.id].sort(
                              (a, b) =>
                                ALL_SLOTS.findIndex((x) => x.id === a) -
                                ALL_SLOTS.findIndex((x) => x.id === b)
                            );
                        return { ...prev, meals: { ...prev.meals, activeSlots: next } };
                      });
                    }}
                    className="min-h-[38px] rounded-xl border px-3 text-xs font-bold whitespace-nowrap cursor-pointer"
                    style={
                      on
                        ? {
                            backgroundColor: 'color-mix(in srgb, var(--pastel-mint) 18%, transparent)',
                            borderColor: 'var(--pastel-mint)',
                            color: 'var(--pastel-mint)',
                          }
                        : {
                            backgroundColor: 'var(--surface-2)',
                            borderColor: 'var(--border)',
                            color: 'var(--text)',
                          }
                    }
                  >
                    {on ? '✓ ' : '○ '}
                    {noE ? s.plainLabel : s.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="life-card p-4">
            <div className="mb-2.5 text-xs font-extrabold tracking-wide text-[var(--muted)]">
              Hydratation
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Contenant</label>
                <select
                  value={state.meals.waterUnitMl}
                  onChange={(ev) =>
                    onUpdate((prev) => ({
                      ...prev,
                      meals: { ...prev.meals, waterUnitMl: Number(ev.target.value) },
                    }))
                  }
                  className="life-input"
                >
                  {units.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                  Objectif (mL)
                </label>
                <input
                  type="number"
                  step="250"
                  value={state.meals.waterGoalMl}
                  onChange={(ev) =>
                    onUpdate((prev) => ({
                      ...prev,
                      meals: { ...prev.meals, waterGoalMl: Number(ev.target.value) || 2000 },
                    }))
                  }
                  className="life-input tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="life-card p-4">
            <div className="mb-2 text-xs font-extrabold tracking-wide text-[var(--muted)]">
              Favoris 1-tap ({state.meals.favorites.length})
            </div>
            {state.meals.favorites.length === 0 ? (
              <div className="text-xs text-[var(--muted)]">
                Ajoute un favori depuis la Banque ou le modal + Ajouter.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {state.meals.favorites.map((fv) => (
                  <div key={fv.id} className="flex items-center justify-between py-2 text-xs">
                    <span>
                      {fv.name} ({fv.grams}g → {fv.slot})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate((prev) => ({
                          ...prev,
                          meals: {
                            ...prev.meals,
                            favorites: prev.meals.favorites.filter((x) => x.id !== fv.id),
                          },
                        }))
                      }
                      className="rounded-lg px-2 py-1 text-[var(--danger)] cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Auto-list items for Add Modal
  const qlMe = normalizeStr(meSearch);
  const autoItems = [
    ...state.meals.recipes.map((r) => {
      const tot = calcRecipeTotals(r, state.meals.foods);
      return {
        type: 'recipe' as const,
        refId: r.id,
        name: r.name,
        unitName: 'portion',
        unitGrams: Math.round(tot.grams) || 100,
        defG: Math.round(tot.grams) || 100,
        sub: `${r.isSauce ? 'Sauce' : 'Recette'} · ${Math.round(tot.kcal)} kcal`,
      };
    }),
    ...state.meals.foods.map((f) => ({
      type: 'food' as const,
      refId: f.id,
      name: f.name,
      unitName: f.unitName || 'unité',
      unitGrams: f.unitGrams || 100,
      defG: 100,
      sub: `${Math.round(f.kcal)} kcal/100g${
        f.unitGrams ? ` · 1 ${f.unitName || 'u'}=${f.unitGrams}g` : ''
      }`,
    })),
  ].filter((x) => normalizeStr(x.name).includes(qlMe));

  const computedAddGrams = (() => {
    const val = parseFloat(meQty) || 0;
    if (!selItem) return { grams: 0, qtyLabel: null as string | null };
    if (meUnitMode === 'qt') {
      return { grams: val * (selItem.unitGrams || 100), qtyLabel: `${val} ${selItem.unitName}` };
    }
    return { grams: val, qtyLabel: null };
  })();

  const detEntry = detCtx
    ? (state.meals.plan[String(detCtx.dayIdx)] || {})[detCtx.slotId]?.[detCtx.idx]
    : null;

  const sauceLocalTotals = calcRecipeTotals({ items: sauceLocalItems }, state.meals.foods);
  const saucePg = Math.min(
    sauceLocalTotals.grams || 0,
    parseFloat(saucePortion) || sauceLocalTotals.grams
  );
  const sauceRatio = sauceLocalTotals.grams > 0 ? saucePg / sauceLocalTotals.grams : 0;

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {(
          [
            ['planner', `${ico('📅')}Jour`],
            ['week', `${ico('📊')}Semaine`],
            ['bank', `${ico('🥫')}Banque`],
            ['groceries', `${ico('🛒')}Courses`],
            ['settings', noE ? 'Réglages' : '⚙️'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSub(k)}
            className="min-h-[40px] rounded-full border px-4 text-xs font-bold whitespace-nowrap cursor-pointer"
            style={
              sub === k
                ? {
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-text)',
                    borderColor: 'var(--accent)',
                  }
                : {
                    backgroundColor: 'var(--surface)',
                    color: 'var(--muted)',
                    borderColor: 'var(--border)',
                  }
            }
          >
            {l}
          </button>
        ))}
      </div>

      {sub === 'planner' && renderPlanner()}
      {sub === 'week' && renderWeek()}
      {sub === 'bank' && renderBank()}
      {sub === 'groceries' && renderGroceries()}
      {sub === 'settings' && renderMealsSettings()}

      {/* Add Meal Modal */}
      <Modal
        open={Boolean(addModal)}
        title={addModal ? `Ajouter (${DAYS[addModal.dayIdx]} · ${addModal.slotId})` : ''}
        onClose={() => {
          stopScanner();
          setAddModal(null);
        }}
      >
        <div className="mb-3 flex gap-1.5 overflow-x-auto scrollbar-none">
          {(
            [
              ['existing', `${ico('🥫')}Chercher`],
              ['barcode', `${ico('📷')}Code-barres`],
              ['ai', `${ico('✨')}IA / Photo`],
            ] as const
          ).map(([t, l]) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                stopScanner();
                setAddTab(t);
              }}
              className="min-h-[38px] rounded-full border px-3.5 text-xs font-bold whitespace-nowrap cursor-pointer"
              style={
                addTab === t
                  ? {
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-text)',
                      borderColor: 'var(--accent)',
                    }
                  : {
                      backgroundColor: 'var(--surface)',
                      color: 'var(--muted)',
                      borderColor: 'var(--border)',
                    }
              }
            >
              {l}
            </button>
          ))}
        </div>

        {addTab === 'existing' && (
          <div className="space-y-3">
            <input
              value={meSearch}
              onChange={(ev) => setMeSearch(ev.target.value)}
              placeholder="Commence à taper (ex: riz, yaourt, œuf...)"
              className="life-input"
              autoFocus
            />
            <div className="max-h-44 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg)] divide-y divide-[var(--border)]">
              {autoItems.slice(0, 25).map((x) => {
                const isSel = selItem?.refId === x.refId;
                return (
                  <button
                    key={`${x.type}-${x.refId}`}
                    type="button"
                    onClick={() => {
                      setSelItem(x);
                      setMeQty(String(meUnitMode === 'qt' ? 1 : x.defG));
                    }}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs cursor-pointer"
                    style={
                      isSel
                        ? { backgroundColor: 'color-mix(in srgb, var(--accent) 18%, transparent)' }
                        : undefined
                    }
                  >
                    <strong className="truncate">{x.name}</strong>
                    <span className="shrink-0 text-[var(--muted)] tabular-nums">{x.sub}</span>
                  </button>
                );
              })}
              {autoItems.length === 0 && (
                <div className="p-3 text-xs text-[var(--muted)]">Aucun résultat.</div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex overflow-hidden rounded-xl border border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => {
                    setMeUnitMode('g');
                    setMeQty(String(selItem?.defG || 100));
                  }}
                  className="px-3 py-1.5 text-xs font-extrabold cursor-pointer"
                  style={
                    meUnitMode === 'g'
                      ? { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }
                      : { backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }
                  }
                >
                  g
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMeUnitMode('qt');
                    setMeQty('1');
                  }}
                  className="px-3 py-1.5 text-xs font-extrabold cursor-pointer"
                  style={
                    meUnitMode === 'qt'
                      ? { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }
                      : { backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }
                  }
                >
                  qt ({selItem?.unitName || 'unité'})
                </button>
              </div>
              <input
                type="number"
                step="0.5"
                value={meQty}
                onChange={(ev) => setMeQty(ev.target.value)}
                className="life-input max-w-[130px] text-center font-extrabold tabular-nums"
              />
            </div>

            {selItem && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs tabular-nums">
                {(() => {
                  const previewM = calcEntryMacros(
                    { type: selItem.type, refId: selItem.refId, grams: computedAddGrams.grams },
                    state.meals.foods,
                    state.meals.recipes
                  );
                  return (
                    <span>
                      <strong>
                        {selItem.name} (
                        {computedAddGrams.qtyLabel ? `${computedAddGrams.qtyLabel} = ` : ''}
                        {Math.round(computedAddGrams.grams)}g) :
                      </strong>{' '}
                      {Math.round(previewM.kcal)} kcal · P:{previewM.prot.toFixed(1)}g G:
                      {previewM.carb.toFixed(1)}g L:{previewM.fat.toFixed(1)}g
                    </span>
                  );
                })()}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!selItem || !addModal) return;
                  onUpdate((prev) => ({
                    ...prev,
                    meals: {
                      ...prev.meals,
                      favorites: [
                        ...prev.meals.favorites,
                        {
                          id: `fav_${Date.now()}`,
                          type: selItem.type,
                          refId: selItem.refId,
                          grams: computedAddGrams.grams || 100,
                          name: selItem.name,
                          slot: addModal.slotId,
                        },
                      ],
                    },
                  }));
                  onToast('Ajouté aux favoris 1-tap !');
                }}
                className="min-h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
              >
                ⭐ Favori
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!selItem || !addModal || computedAddGrams.grams <= 0) {
                    onToast('Choisis un aliment et une quantité valide.');
                    return;
                  }
                  pushMealEntry(addModal.dayIdx, addModal.slotId, {
                    type: selItem.type,
                    refId: selItem.refId,
                    grams: computedAddGrams.grams,
                    qtyLabel: computedAddGrams.qtyLabel,
                  });
                }}
                className="min-h-[42px] rounded-xl text-xs font-extrabold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                + Ajouter
              </button>
            </div>
          </div>
        )}

        {addTab === 'barcode' && (
          <div className="space-y-3">
            {scannerOpen && (
              <div className="overflow-hidden rounded-xl border border-[var(--border)]">
                <video
                  ref={videoRef}
                  playsInline
                  autoPlay
                  muted
                  className="max-h-52 w-full bg-black object-cover"
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => startScanner(true)}
              className="min-h-[42px] w-full rounded-xl text-xs font-extrabold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              Scanner caméra
            </button>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Code-barres ou nom
              </label>
              <div className="flex gap-2">
                <input
                  value={offQuery}
                  onChange={(ev) => setOffQuery(ev.target.value)}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter') searchOFF();
                  }}
                  placeholder="3017620422003 ou Skyr"
                  className="life-input"
                />
                <button
                  type="button"
                  onClick={searchOFF}
                  className="min-h-[42px] shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 text-xs font-bold cursor-pointer"
                >
                  Chercher
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Grammage (g)
              </label>
              <input
                type="number"
                value={offGrams}
                onChange={(ev) => setOffGrams(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
            {offStatus && <div className="text-xs text-[var(--muted)]">{offStatus}</div>}
            <div className="max-h-52 space-y-2 overflow-y-auto">
              {offResults.map((it, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold">{it.name}</div>
                    <div className="text-[11px] text-[var(--muted)] tabular-nums">
                      {it.kcal} kcal · P:{it.prot}g L:{it.fat}g (Sat:{it.sat}g)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => importOffItem(it, true)}
                    className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-extrabold cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
                  >
                    + Ajouter
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {addTab === 'ai' && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <label className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer">
                <Camera className="h-4 w-4" />
                Appareil photo
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(ev) => handleMealPhoto(ev.target.files?.[0])}
                />
              </label>
              <label className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer">
                <ImageIcon className="h-4 w-4" />
                Galerie
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(ev) => handleMealPhoto(ev.target.files?.[0])}
                />
              </label>
              {aiPhotoUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setAiPhotoUrl(null);
                    setAiPhotoB64(null);
                  }}
                  className="min-h-[42px] rounded-xl px-3 text-xs font-bold text-[var(--danger)] cursor-pointer"
                  style={{ backgroundColor: 'color-mix(in srgb, var(--danger) 15%, transparent)' }}
                >
                  ✕
                </button>
              )}
            </div>

            {aiPhotoUrl && (
              <img
                src={aiPhotoUrl}
                alt="Aperçu du repas"
                className="max-h-40 w-full rounded-xl border border-[var(--border)] object-cover"
              />
            )}

            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Description (précise l'enseigne / taille France si besoin)
              </label>
              <textarea
                rows={2}
                value={aiDesc}
                onChange={(ev) => setAiDesc(ev.target.value)}
                placeholder="Ex: Sundae vanille praliné McDo France"
                className="life-input"
              />
            </div>

            <div className="flex items-end justify-between gap-3">
              <div className="flex-1">
                <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                  Portion mangée en g (opt)
                </label>
                <input
                  type="number"
                  value={aiPortion}
                  onChange={(ev) => setAiPortion(ev.target.value)}
                  placeholder="Vide = entier"
                  className="life-input tabular-nums"
                />
              </div>
              <label className="flex items-center gap-2 pb-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiUseSearch}
                  onChange={(ev) => setAiUseSearch(ev.target.checked)}
                />
                Vérifier Google
              </label>
            </div>

            <button
              type="button"
              onClick={analyzeMealWithAI}
              disabled={aiMealLoading}
              className="min-h-[44px] w-full rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              {aiMealLoading ? 'Analyse en cours...' : 'Analyser (références FR)'}
            </button>

            {aiMealErr && (
              <div className="rounded-xl border border-[var(--danger)] p-3 text-xs text-[var(--danger)]">
                {aiMealErr}
              </div>
            )}

            {aiMealRes && addModal && (
              <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                <div>
                  <label className="mb-1 block font-bold text-[var(--muted)]">Nom</label>
                  <input
                    value={aiMealRes.name}
                    onChange={(ev) =>
                      setAiMealRes((prev) => (prev ? { ...prev, name: ev.target.value } : prev))
                    }
                    className="life-input"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block font-bold text-[var(--muted)]">Poids(g)</label>
                    <input
                      type="number"
                      value={aiMealRes.grams}
                      onChange={(ev) =>
                        setAiMealRes((prev) =>
                          prev ? { ...prev, grams: Number(ev.target.value) || 0 } : prev
                        )
                      }
                      className="life-input tabular-nums"
                    />
                  </div>
                  {(
                    [
                      ['kcal', 'Kcal'],
                      ['prot', 'Prot(g)'],
                      ['carb', 'Gluc(g)'],
                      ['sugar', 'Sucre(g)'],
                      ['fat', 'Lip(g)'],
                      ['sat', 'Sat(g)'],
                      ['fiber', 'Fib(g)'],
                      ['salt', 'Sel(g)'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <div key={k}>
                      <label className="mb-1 block font-bold text-[var(--muted)]">{lbl}</label>
                      <input
                        type="number"
                        step={k === 'salt' ? '0.01' : '0.1'}
                        value={aiMealRes.macros[k]}
                        onChange={(ev) =>
                          setAiMealRes((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  macros: {
                                    ...prev.macros,
                                    [k]: parseFloat(ev.target.value) || 0,
                                  },
                                }
                              : prev
                          )
                        }
                        className="life-input tabular-nums"
                      />
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!aiMealRes.grams) return;
                      const k = 100 / aiMealRes.grams;
                      const food: FoodItem = {
                        id: `f_${Date.now()}`,
                        name: aiMealRes.name,
                        kcal: Math.round(aiMealRes.macros.kcal * k),
                        prot: +(aiMealRes.macros.prot * k).toFixed(1),
                        carb: +(aiMealRes.macros.carb * k).toFixed(1),
                        sugar: +(aiMealRes.macros.sugar * k).toFixed(1),
                        fat: +(aiMealRes.macros.fat * k).toFixed(1),
                        sat: +(aiMealRes.macros.sat * k).toFixed(1),
                        fiber: +(aiMealRes.macros.fiber * k).toFixed(1),
                        salt: +(aiMealRes.macros.salt * k).toFixed(2),
                      };
                      onUpdate((prev) => ({
                        ...prev,
                        meals: { ...prev.meals, foods: [food, ...prev.meals.foods] },
                      }));
                      pushMealEntry(addModal.dayIdx, addModal.slotId, {
                        type: 'food',
                        refId: food.id,
                        grams: aiMealRes.grams,
                      });
                    }}
                    className="min-h-[38px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
                  >
                    Sauver (100g)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      pushMealEntry(addModal.dayIdx, addModal.slotId, {
                        type: 'custom',
                        ...aiMealRes,
                      })
                    }
                    className="min-h-[38px] rounded-xl text-xs font-extrabold cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
                  >
                    + Ajouter
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Detail Entry Modal */}
      <Modal
        open={Boolean(detCtx && detEntry)}
        title={
          detEntry
            ? detEntry.type === 'food'
              ? state.meals.foods.find((f) => f.id === detEntry.refId)?.name || 'Aliment'
              : detEntry.type === 'recipe'
                ? state.meals.recipes.find((r) => r.id === detEntry.refId)?.name || 'Recette'
                : detCustom.name || 'Plat'
            : ''
        }
        onClose={() => setDetCtx(null)}
      >
        {detCtx && detEntry && (
          <div className="space-y-3">
            {detEntry.type !== 'custom' ? (
              (() => {
                const f =
                  detEntry.type === 'food'
                    ? state.meals.foods.find((x) => x.id === detEntry.refId)
                    : undefined;
                const r =
                  detEntry.type === 'recipe'
                    ? state.meals.recipes.find((x) => x.id === detEntry.refId)
                    : undefined;
                const unitName = f?.unitName || (detEntry.type === 'recipe' ? 'portion' : 'unité');
                const unitGrams =
                  f?.unitGrams ||
                  (r ? Math.round(calcRecipeTotals(r, state.meals.foods).grams) || 100 : 100);
                const val = parseFloat(detQty) || 0;
                const grams = detUnitMode === 'qt' ? val * unitGrams : val;
                const m = calcEntryMacros(
                  { ...detEntry, grams },
                  state.meals.foods,
                  state.meals.recipes
                );
                const g = state.meals.goals;
                const pct = (k: keyof MacroValues) =>
                  g[k] > 0 ? `${Math.round((m[k] / g[k]) * 100)}%` : '—';

                return (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex overflow-hidden rounded-xl border border-[var(--border)]">
                        <button
                          type="button"
                          onClick={() => {
                            setDetUnitMode('g');
                            setDetQty(String(unitGrams));
                          }}
                          className="px-3 py-1.5 text-xs font-extrabold cursor-pointer"
                          style={
                            detUnitMode === 'g'
                              ? { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }
                              : { backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }
                          }
                        >
                          g
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDetUnitMode('qt');
                            setDetQty('1');
                          }}
                          className="px-3 py-1.5 text-xs font-extrabold cursor-pointer"
                          style={
                            detUnitMode === 'qt'
                              ? { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }
                              : { backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }
                          }
                        >
                          qt ({unitName})
                        </button>
                      </div>
                      <input
                        type="number"
                        step="0.5"
                        value={detQty}
                        onChange={(ev) => setDetQty(ev.target.value)}
                        className="life-input max-w-[130px] text-center font-extrabold tabular-nums"
                      />
                    </div>
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs tabular-nums">
                      <div className="mb-1.5 font-extrabold" style={{ color: 'var(--pastel-mint)' }}>
                        Portion ({Math.round(grams)}g) — % objectif jour
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        <div>
                          Kcal : <strong>{Math.round(m.kcal)}</strong> ({pct('kcal')})
                        </div>
                        <div>
                          Prot : <strong>{m.prot.toFixed(1)}g</strong> ({pct('prot')})
                        </div>
                        <div>
                          Gluc : <strong>{m.carb.toFixed(1)}g</strong> ({pct('carb')})
                        </div>
                        <div>
                          Lip : <strong>{m.fat.toFixed(1)}g</strong> ({pct('fat')})
                        </div>
                        <div>
                          Saturés : <strong>{m.sat.toFixed(1)}g</strong> ({pct('sat')})
                        </div>
                        <div>
                          Sucre : <strong>{m.sugar.toFixed(1)}g</strong> ({pct('sugar')})
                        </div>
                        <div>
                          Fibres : <strong>{m.fiber.toFixed(1)}g</strong>
                        </div>
                        <div>
                          Sel : <strong>{m.salt.toFixed(2)}g</strong> ({pct('salt')})
                        </div>
                      </div>
                    </div>
                  </>
                );
              })()
            ) : (
              <>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                    Nom du plat
                  </label>
                  <input
                    value={detCustom.name}
                    onChange={(ev) =>
                      setDetCustom((prev) => ({ ...prev, name: ev.target.value }))
                    }
                    className="life-input"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                      Poids (g)
                    </label>
                    <input
                      type="number"
                      value={detCustom.grams}
                      onChange={(ev) =>
                        setDetCustom((prev) => ({ ...prev, grams: Number(ev.target.value) || 0 }))
                      }
                      className="life-input tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (detCustom.grams <= 0 || detBaseG <= 0) return;
                      const r = detCustom.grams / detBaseG;
                      const nextM = { ...detCustom.macros };
                      for (const k of MACRO_KEYS) {
                        const v = nextM[k] * r;
                        nextM[k] = k === 'kcal' ? Math.round(v) : k === 'salt' ? +v.toFixed(2) : +v.toFixed(1);
                      }
                      setDetCustom((prev) => ({ ...prev, macros: nextM }));
                      setDetBaseG(detCustom.grams);
                      onToast(`Macros proportionnées à ${Math.round(detCustom.grams)}g`);
                    }}
                    className="min-h-[42px] shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-bold cursor-pointer"
                  >
                    ⚖️ Proportionner
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['kcal', 'Kcal'],
                      ['prot', 'Prot(g)'],
                      ['carb', 'Gluc(g)'],
                      ['sugar', 'Sucre(g)'],
                      ['fat', 'Lip(g)'],
                      ['sat', 'Sat(g)'],
                      ['fiber', 'Fib(g)'],
                      ['salt', 'Sel(g)'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <div key={k}>
                      <label className="mb-1 block text-xs font-bold text-[var(--muted)]">{lbl}</label>
                      <input
                        type="number"
                        step={k === 'salt' ? '0.01' : '0.1'}
                        value={detCustom.macros[k]}
                        onChange={(ev) =>
                          setDetCustom((prev) => ({
                            ...prev,
                            macros: { ...prev.macros, [k]: parseFloat(ev.target.value) || 0 },
                          }))
                        }
                        className="life-input tabular-nums"
                      />
                    </div>
                  ))}
                </div>
              </>
            )}

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <div
                className="mb-2 text-xs font-extrabold"
                style={{ color: 'var(--pastel-lav)' }}
              >
                {ico('✨')}Modifier / Revoir avec l'IA
              </div>
              <div className="mb-2 flex gap-2">
                <input
                  value={detAiMsg}
                  onChange={(ev) => setDetAiMsg(ev.target.value)}
                  placeholder="Ex: revois tes calculs, petit format, sans sauce..."
                  className="life-input"
                />
                <button
                  type="button"
                  disabled={detAiLoading}
                  onClick={recalcDetWithAI}
                  className="shrink-0 rounded-xl border px-3 text-xs font-bold cursor-pointer disabled:opacity-50"
                  style={{ borderColor: 'var(--pastel-lav)', color: 'var(--pastel-lav)' }}
                >
                  {detAiLoading ? '...' : 'Recalculer'}
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--muted)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={detAiSearch}
                  onChange={(ev) => setDetAiSearch(ev.target.checked)}
                />
                Vérifier sur Google
              </label>
              {detAiStatus && (
                <div className="mt-1.5 text-xs text-[var(--pastel-mint)]">{detAiStatus}</div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Créneau</label>
              <select
                value={detSlot}
                onChange={(ev) => setDetSlot(ev.target.value as MealSlotId)}
                className="life-input"
              >
                {state.meals.activeSlots.map((s) => (
                  <option key={s} value={s}>
                    {ALL_SLOTS.find((x) => x.id === s)?.label || s}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdate((prev) => {
                    const dKey = String(detCtx.dayIdx);
                    const dayObj = { ...(prev.meals.plan[dKey] || {}) };
                    const srcArr = [...(dayObj[detCtx.slotId] || [])];
                    const existing = srcArr[detCtx.idx];
                    if (!existing) return prev;

                    let updated: MealEntry;
                    if (existing.type === 'custom') {
                      updated = {
                        type: 'custom',
                        name: detCustom.name.trim() || 'Plat',
                        grams: detCustom.grams || 100,
                        macros: detCustom.macros,
                      };
                    } else {
                      const f =
                        existing.type === 'food'
                          ? prev.meals.foods.find((x) => x.id === existing.refId)
                          : undefined;
                      const r =
                        existing.type === 'recipe'
                          ? prev.meals.recipes.find((x) => x.id === existing.refId)
                          : undefined;
                      const unitName = f?.unitName || (existing.type === 'recipe' ? 'portion' : 'unité');
                      const unitGrams =
                        f?.unitGrams ||
                        (r ? Math.round(calcRecipeTotals(r, prev.meals.foods).grams) || 100 : 100);
                      const v = parseFloat(detQty) || 0;
                      if (v <= 0) return prev;
                      updated =
                        detUnitMode === 'qt'
                          ? { ...existing, grams: v * unitGrams, qtyLabel: `${v} ${unitName}` }
                          : { ...existing, grams: v, qtyLabel: undefined };
                    }

                    if (detSlot !== detCtx.slotId) {
                      srcArr.splice(detCtx.idx, 1);
                      const dstArr = [...(dayObj[detSlot] || []), updated];
                      dayObj[detCtx.slotId] = srcArr;
                      dayObj[detSlot] = dstArr;
                    } else {
                      srcArr[detCtx.idx] = updated;
                      dayObj[detCtx.slotId] = srcArr;
                    }

                    return {
                      ...prev,
                      meals: { ...prev.meals, plan: { ...prev.meals.plan, [dKey]: dayObj } },
                    };
                  });
                  setDetCtx(null);
                  onToast('Mis à jour !');
                }}
                className="min-h-[42px] rounded-xl text-xs font-extrabold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                Enregistrer
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdate((prev) => {
                    const dKey = String(detCtx.dayIdx);
                    const dayObj = { ...(prev.meals.plan[dKey] || {}) };
                    const arr = [...(dayObj[detCtx.slotId] || [])];
                    arr.splice(detCtx.idx, 1);
                    dayObj[detCtx.slotId] = arr;
                    return {
                      ...prev,
                      meals: { ...prev.meals, plan: { ...prev.meals.plan, [dKey]: dayObj } },
                    };
                  });
                  setDetCtx(null);
                }}
                className="min-h-[42px] rounded-xl text-xs font-bold text-[var(--danger)] cursor-pointer"
                style={{ backgroundColor: 'color-mix(in srgb, var(--danger) 15%, transparent)' }}
              >
                Supprimer
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {detEntry.type === 'custom' ? (
                <button
                  type="button"
                  onClick={() => {
                    const g = detCustom.grams || 100;
                    const k = 100 / g;
                    const food: FoodItem = {
                      id: `f_${Date.now()}`,
                      name: detCustom.name.trim() || 'Plat IA',
                      kcal: Math.round(detCustom.macros.kcal * k),
                      prot: +(detCustom.macros.prot * k).toFixed(1),
                      carb: +(detCustom.macros.carb * k).toFixed(1),
                      sugar: +(detCustom.macros.sugar * k).toFixed(1),
                      fat: +(detCustom.macros.fat * k).toFixed(1),
                      sat: +(detCustom.macros.sat * k).toFixed(1),
                      fiber: +(detCustom.macros.fiber * k).toFixed(1),
                      salt: +(detCustom.macros.salt * k).toFixed(2),
                    };
                    onUpdate((prev) => {
                      const dKey = String(detCtx.dayIdx);
                      const dayObj = { ...(prev.meals.plan[dKey] || {}) };
                      const arr = [...(dayObj[detCtx.slotId] || [])];
                      arr[detCtx.idx] = { type: 'food', refId: food.id, grams: g };
                      dayObj[detCtx.slotId] = arr;
                      return {
                        ...prev,
                        meals: {
                          ...prev.meals,
                          foods: [food, ...prev.meals.foods],
                          plan: { ...prev.meals.plan, [dKey]: dayObj },
                        },
                      };
                    });
                    setDetCtx(null);
                    onToast(`${food.name} sauvegardé dans ta Banque !`);
                  }}
                  className="min-h-[38px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
                >
                  💾 Sauver (100g)
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setDetCtx(null);
                      if (detEntry.type === 'food' && detEntry.refId) {
                        const f = state.meals.foods.find((x) => x.id === detEntry.refId);
                        if (f) setFoodModal({ open: true, editId: f.id, data: { ...f } });
                      } else if (detEntry.type === 'recipe' && detEntry.refId) {
                        const r = state.meals.recipes.find((x) => x.id === detEntry.refId);
                        if (r) {
                          setRecipeModal({
                            open: true,
                            editId: r.id,
                            name: r.name,
                            items: [...r.items],
                            selFoodId: state.meals.foods[0]?.id || '',
                            grams: '100',
                          });
                        }
                      }
                    }}
                    className="min-h-[38px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
                  >
                    ✏️ Éditer source
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!detEntry.refId) return;
                      const name =
                        detEntry.type === 'food'
                          ? state.meals.foods.find((x) => x.id === detEntry.refId)?.name || 'Aliment'
                          : state.meals.recipes.find((x) => x.id === detEntry.refId)?.name ||
                            'Recette';
                      onUpdate((prev) => ({
                        ...prev,
                        meals: {
                          ...prev.meals,
                          favorites: [
                            ...prev.meals.favorites,
                            {
                              id: `fav_${Date.now()}`,
                              type: detEntry.type as 'food' | 'recipe',
                              refId: detEntry.refId!,
                              grams: detEntry.grams,
                              name,
                              slot: detCtx.slotId,
                            },
                          ],
                        },
                      }));
                      onToast('Épinglé en favori !');
                    }}
                    className="min-h-[38px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
                  >
                    ⭐ Favori 1-tap
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Copy Day Modal */}
      <Modal
        open={copyDaySrc !== null}
        title={copyDaySrc !== null ? `Copier ${DAYS[copyDaySrc]} vers...` : ''}
        onClose={() => setCopyDaySrc(null)}
      >
        <div className="grid grid-cols-3 gap-2">
          {DAYS.map((n, i) =>
            i === copyDaySrc ? null : (
              <button
                key={n}
                type="button"
                onClick={() => {
                  if (copyDaySrc === null) return;
                  onUpdate((prev) => ({
                    ...prev,
                    meals: {
                      ...prev.meals,
                      plan: {
                        ...prev.meals.plan,
                        [String(i)]: JSON.parse(
                          JSON.stringify(prev.meals.plan[String(copyDaySrc)] || {})
                        ),
                      },
                    },
                  }));
                  onToast(`${DAYS[copyDaySrc]} copié sur ${n} !`);
                  setCopyDaySrc(null);
                }}
                className="min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-sm font-bold cursor-pointer"
              >
                {n}
              </button>
            )
          )}
        </div>
      </Modal>

      {/* AI Suggest Modal */}
      <Modal
        open={sugDay !== null}
        title={`${ico('✨')}Idées repas IA`}
        onClose={() => setSugDay(null)}
      >
        {sugDay !== null && (
          <div className="space-y-3">
            {(() => {
              const m = calcDayMacros(sugDay, state.meals);
              const g = state.meals.goals;
              return (
                <div className="text-xs text-[var(--muted)] tabular-nums">
                  Reste : <strong>{Math.max(0, Math.round(g.kcal - m.kcal))} kcal</strong> ·{' '}
                  <strong>{Math.max(0, Math.round(g.prot - m.prot))}g prot</strong>
                </div>
              );
            })()}
            {sugLoading && <div className="text-sm text-[var(--muted)]">Recherche d'idées...</div>}
            {sugErr && <div className="text-sm text-[var(--danger)]">{sugErr}</div>}
            {sugIdeas.map((it, i) => (
              <div
                key={i}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
              >
                <div className="text-sm font-extrabold">{it.name}</div>
                <div className="my-1 text-xs text-[var(--muted)]">{it.desc}</div>
                <div
                  className="mb-2 text-xs font-bold tabular-nums"
                  style={{ color: 'var(--pastel-mint)' }}
                >
                  {Math.round(it.kcal)} kcal · P:{Math.round(it.prot)}g G:{Math.round(it.carb)}g L:
                  {Math.round(it.fat)}g
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const targetSlot =
                      state.meals.activeSlots[state.meals.activeSlots.length - 1] || 'soir';
                    pushMealEntry(sugDay, targetSlot, {
                      type: 'custom',
                      name: it.name,
                      grams: it.grams || 250,
                      macros: it,
                    });
                    setSugDay(null);
                  }}
                  className="min-h-[38px] w-full rounded-xl text-xs font-extrabold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
                >
                  + Ajouter
                </button>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Scan / OFF Standalone Modal */}
      <Modal
        open={scanOnlyModal}
        title="Scanner / OpenFoodFacts"
        onClose={() => {
          stopScanner();
          setScanOnlyModal(false);
        }}
      >
        <div className="space-y-3">
          {scannerOpen && !scannerForMeal && (
            <div className="overflow-hidden rounded-xl border border-[var(--border)]">
              <video
                ref={videoRef}
                playsInline
                autoPlay
                muted
                className="max-h-52 w-full bg-black object-cover"
              />
            </div>
          )}
          <button
            type="button"
            onClick={() => startScanner(false)}
            className="min-h-[42px] w-full rounded-xl text-xs font-extrabold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            Activer caméra
          </button>
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
              Code-barres ou nom
            </label>
            <div className="flex gap-2">
              <input
                value={offQuery}
                onChange={(ev) => setOffQuery(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter') searchOFF();
                }}
                placeholder="3017620422003 ou Skyr"
                className="life-input"
              />
              <button
                type="button"
                onClick={searchOFF}
                className="min-h-[42px] shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 text-xs font-bold cursor-pointer"
              >
                Chercher
              </button>
            </div>
          </div>
          {offStatus && <div className="text-xs text-[var(--muted)]">{offStatus}</div>}
          <div className="max-h-60 space-y-2 overflow-y-auto">
            {offResults.map((it, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold">{it.name}</div>
                  <div className="text-[11px] text-[var(--muted)] tabular-nums">
                    {it.kcal} kcal · P:{it.prot}g L:{it.fat}g (Sat:{it.sat}g)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => importOffItem(it, false)}
                  className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-extrabold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
                >
                  + Banque
                </button>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      {/* Food Add / Edit Modal */}
      <Modal
        open={foodModal.open}
        title={foodModal.editId ? 'Modifier aliment' : 'Nouvel aliment (100g)'}
        onClose={() => setFoodModal({ open: false, editId: null, data: {} })}
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Nom</label>
            <input
              value={foodModal.data.name || ''}
              onChange={(ev) =>
                setFoodModal((prev) => ({
                  ...prev,
                  data: { ...prev.data, name: ev.target.value },
                }))
              }
              className="life-input"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['kcal', 'Kcal / 100g'],
                ['prot', 'Prot (g)'],
                ['carb', 'Gluc (g)'],
                ['sugar', 'dont Sucres (g)'],
                ['fat', 'Lip (g)'],
                ['sat', 'dont Saturés (g)'],
                ['fiber', 'Fibres (g)'],
                ['salt', 'Sel (g)'],
              ] as const
            ).map(([k, lbl]) => (
              <div key={k}>
                <label className="mb-1 block text-xs font-bold text-[var(--muted)]">{lbl}</label>
                <input
                  type="number"
                  step={k === 'salt' ? '0.01' : '0.1'}
                  value={foodModal.data[k] ?? ''}
                  onChange={(ev) =>
                    setFoodModal((prev) => ({
                      ...prev,
                      data: { ...prev.data, [k]: parseFloat(ev.target.value) || 0 },
                    }))
                  }
                  className="life-input tabular-nums"
                />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Nom unité (opt)
              </label>
              <input
                value={foodModal.data.unitName || ''}
                onChange={(ev) =>
                  setFoodModal((prev) => ({
                    ...prev,
                    data: { ...prev.data, unitName: ev.target.value },
                  }))
                }
                placeholder="yaourt, pot..."
                className="life-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Poids d'1 unité (g)
              </label>
              <input
                type="number"
                value={foodModal.data.unitGrams ?? ''}
                onChange={(ev) =>
                  setFoodModal((prev) => ({
                    ...prev,
                    data: { ...prev.data, unitGrams: parseFloat(ev.target.value) || null },
                  }))
                }
                placeholder="Ex: 115"
                className="life-input tabular-nums"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const n = (foodModal.data.name || '').trim();
              if (!n) {
                onToast('Nom requis.');
                return;
              }
              const obj: Omit<FoodItem, 'id'> = {
                name: n,
                kcal: Number(foodModal.data.kcal) || 0,
                prot: Number(foodModal.data.prot) || 0,
                carb: Number(foodModal.data.carb) || 0,
                sugar: Number(foodModal.data.sugar) || 0,
                fat: Number(foodModal.data.fat) || 0,
                sat: Number(foodModal.data.sat) || 0,
                fiber: Number(foodModal.data.fiber) || 0,
                salt: Number(foodModal.data.salt) || 0,
                unitName: foodModal.data.unitName?.trim() || null,
                unitGrams: foodModal.data.unitGrams || null,
              };
              onUpdate((prev) => ({
                ...prev,
                meals: {
                  ...prev.meals,
                  foods: foodModal.editId
                    ? prev.meals.foods.map((f) =>
                        f.id === foodModal.editId ? { ...f, ...obj } : f
                      )
                    : [{ id: `f_${Date.now()}`, ...obj }, ...prev.meals.foods],
                },
              }));
              onToast(foodModal.editId ? 'Aliment modifié !' : 'Aliment ajouté !');
              setFoodModal({ open: false, editId: null, data: {} });
            }}
            className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            Enregistrer
          </button>
        </div>
      </Modal>

      {/* Recipe Modal */}
      <Modal
        open={recipeModal.open}
        title={recipeModal.editId ? 'Modifier recette' : 'Créer une recette'}
        onClose={() => setRecipeModal((prev) => ({ ...prev, open: false }))}
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Nom</label>
            <input
              value={recipeModal.name}
              onChange={(ev) => setRecipeModal((prev) => ({ ...prev, name: ev.target.value }))}
              placeholder="Ex: Bowl Riz Poulet"
              className="life-input"
            />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <select
              value={recipeModal.selFoodId}
              onChange={(ev) => setRecipeModal((prev) => ({ ...prev, selFoodId: ev.target.value }))}
              className="life-input"
            >
              {state.meals.foods.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                value={recipeModal.grams}
                onChange={(ev) => setRecipeModal((prev) => ({ ...prev, grams: ev.target.value }))}
                className="life-input tabular-nums"
              />
              <button
                type="button"
                onClick={() => {
                  const g = parseFloat(recipeModal.grams) || 0;
                  if (!recipeModal.selFoodId || g <= 0) return;
                  setRecipeModal((prev) => ({
                    ...prev,
                    items: [...prev.items, { foodId: prev.selFoodId, grams: g }],
                  }));
                }}
                className="min-h-[42px] shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 font-bold cursor-pointer"
              >
                +
              </button>
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
            {recipeModal.items.length === 0 ? (
              <span className="text-[var(--muted)]">Ajoute des ingrédients...</span>
            ) : (
              <>
                <div className="space-y-1.5">
                  {recipeModal.items.map((it, idx) => (
                    <div key={idx} className="flex items-center justify-between">
                      <span>
                        {state.meals.foods.find((f) => f.id === it.foodId)?.name} ({it.grams}g)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRecipeModal((prev) => ({
                            ...prev,
                            items: prev.items.filter((_, i) => i !== idx),
                          }))
                        }
                        className="rounded-md px-2 py-0.5 text-[var(--danger)] cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
                {(() => {
                  const tot = calcRecipeTotals({ items: recipeModal.items }, state.meals.foods);
                  return (
                    <div
                      className="mt-2 border-t border-[var(--border)] pt-2 font-extrabold tabular-nums"
                      style={{ color: 'var(--pastel-mint)' }}
                    >
                      Total ({Math.round(tot.grams)}g) : {Math.round(tot.kcal)} kcal
                    </div>
                  );
                })()}
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              const n = recipeModal.name.trim();
              if (!n || !recipeModal.items.length) {
                onToast('Nom et ingrédients requis.');
                return;
              }
              onUpdate((prev) => ({
                ...prev,
                meals: {
                  ...prev.meals,
                  recipes: recipeModal.editId
                    ? prev.meals.recipes.map((r) =>
                        r.id === recipeModal.editId ? { ...r, name: n, items: recipeModal.items } : r
                      )
                    : [
                        {
                          id: `r_${Date.now()}`,
                          name: n,
                          isSauce: false,
                          items: recipeModal.items,
                        },
                        ...prev.meals.recipes,
                      ],
                },
              }));
              onToast(recipeModal.editId ? 'Recette modifiée !' : 'Recette créée !');
              setRecipeModal((prev) => ({ ...prev, open: false }));
            }}
            className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            Enregistrer
          </button>
        </div>
      </Modal>

      {/* Sauce Assistant Modal */}
      <Modal open={sauceOpen} title="Assistant Sauces" onClose={() => setSauceOpen(false)}>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
              Ingrédients (càs, càc, g, ml)
            </label>
            <textarea
              rows={3}
              value={sauceTxt}
              onChange={(ev) => setSauceTxt(ev.target.value)}
              placeholder="Ex: 2 cas huile d'olive, 1 cas vinaigre, 1 cac moutarde"
              className="life-input"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Nom</label>
              <input
                value={sauceName}
                onChange={(ev) => setSauceName(ev.target.value)}
                className="life-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Dose prise (g)
              </label>
              <input
                type="number"
                value={saucePortion}
                onChange={(ev) => setSaucePortion(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => analyzeSauceLocal(sauceTxt)}
              className="min-h-[42px] rounded-xl text-xs font-extrabold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              Calcul local
            </button>
            <button
              type="button"
              onClick={analyzeSauceAI}
              className="min-h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
            >
              IA En Ligne
            </button>
          </div>

          {sauceLocalItems.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs tabular-nums">
              <div>
                <strong>Total ({Math.round(sauceLocalTotals.grams)}g) :</strong>{' '}
                {Math.round(sauceLocalTotals.kcal)} kcal
              </div>
              <div className="font-extrabold" style={{ color: 'var(--pastel-mint)' }}>
                Portion {Math.round(saucePg)}g : {Math.round(sauceLocalTotals.kcal * sauceRatio)}{' '}
                kcal · P:{(sauceLocalTotals.prot * sauceRatio).toFixed(1)}g G:
                {(sauceLocalTotals.carb * sauceRatio).toFixed(1)}g L:
                {(sauceLocalTotals.fat * sauceRatio).toFixed(1)}g
              </div>
              <button
                type="button"
                onClick={() => {
                  const rec: RecipeItem = {
                    id: `r_${Date.now()}`,
                    name: sauceName.trim() || 'Sauce',
                    isSauce: true,
                    items: sauceLocalItems,
                  };
                  onUpdate((prev) => ({
                    ...prev,
                    meals: { ...prev.meals, recipes: [rec, ...prev.meals.recipes] },
                  }));
                  pushMealEntry(
                    state.meals.selectedDay,
                    state.meals.activeSlots[0] || 'midi',
                    { type: 'recipe', refId: rec.id, grams: Math.round(saucePg) || 20 }
                  );
                  setSauceOpen(false);
                }}
                className="min-h-[38px] w-full rounded-xl text-xs font-extrabold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                + Sauver & Ajouter
              </button>
            </div>
          )}

          {sauceAiStatus && <div className="text-xs text-[var(--muted)]">{sauceAiStatus}</div>}

          {sauceAiRes && (
            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
              <div className="font-extrabold tabular-nums" style={{ color: 'var(--pastel-lav)' }}>
                Portion {Math.round(sauceAiRes.grams)}g : {Math.round(sauceAiRes.macros.kcal)} kcal
              </div>
              <button
                type="button"
                onClick={() => {
                  pushMealEntry(
                    state.meals.selectedDay,
                    state.meals.activeSlots[0] || 'midi',
                    { type: 'custom', ...sauceAiRes }
                  );
                  setSauceOpen(false);
                }}
                className="min-h-[38px] w-full rounded-xl text-xs font-extrabold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                + Ajouter
              </button>
            </div>
          )}
        </div>
      </Modal>

      {/* Week AI Modal */}
      <Modal
        open={weekAiModal.open}
        title={`${ico('✨')}Avis IA Semaine`}
        onClose={() => setWeekAiModal((prev) => ({ ...prev, open: false }))}
      >
        {weekAiModal.loading && (
          <div className="text-sm text-[var(--muted)]">Analyse en cours...</div>
        )}
        {weekAiModal.err && <div className="text-sm text-[var(--danger)]">{weekAiModal.err}</div>}
        {weekAiModal.text && (
          <div className="whitespace-pre-line text-sm leading-relaxed">{weekAiModal.text}</div>
        )}
      </Modal>

      {/* Archive Week Modal */}
      <Modal
        open={archiveModalOpen}
        title="Archiver cette semaine"
        onClose={() => setArchiveModalOpen(false)}
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
              Nom de la semaine
            </label>
            <input
              value={archiveLabel}
              onChange={(ev) => setArchiveLabel(ev.target.value)}
              className="life-input"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                const dm = DAYS.map((_, i) => calcDayMacros(i, state.meals));
                const act = dm.filter((x) => x.kcal > 0).length || 1;
                const tot = { kcal: 0, prot: 0, carb: 0, fat: 0 };
                dm.forEach((x) => {
                  tot.kcal += x.kcal;
                  tot.prot += x.prot;
                  tot.carb += x.carb;
                  tot.fat += x.fat;
                });
                const archived: ArchivedMealWeek = {
                  id: `wa_${Date.now()}`,
                  label: archiveLabel.trim() || 'Semaine',
                  date: new Date().toISOString().slice(0, 10),
                  plan: JSON.parse(JSON.stringify(state.meals.plan)),
                  avg: {
                    kcal: Math.round(tot.kcal / act),
                    prot: Math.round(tot.prot / act),
                    carb: Math.round(tot.carb / act),
                    fat: Math.round(tot.fat / act),
                  },
                  aiReview: '',
                };
                onUpdate((prev) => ({
                  ...prev,
                  meals: { ...prev.meals, archives: [archived, ...prev.meals.archives] },
                }));
                setArchiveModalOpen(false);
                onToast('Semaine archivée !');
              }}
              className="min-h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
            >
              Archiver & Garder
            </button>
            <button
              type="button"
              onClick={() => {
                const dm = DAYS.map((_, i) => calcDayMacros(i, state.meals));
                const act = dm.filter((x) => x.kcal > 0).length || 1;
                const tot = { kcal: 0, prot: 0, carb: 0, fat: 0 };
                dm.forEach((x) => {
                  tot.kcal += x.kcal;
                  tot.prot += x.prot;
                  tot.carb += x.carb;
                  tot.fat += x.fat;
                });
                const archived: ArchivedMealWeek = {
                  id: `wa_${Date.now()}`,
                  label: archiveLabel.trim() || 'Semaine',
                  date: new Date().toISOString().slice(0, 10),
                  plan: JSON.parse(JSON.stringify(state.meals.plan)),
                  avg: {
                    kcal: Math.round(tot.kcal / act),
                    prot: Math.round(tot.prot / act),
                    carb: Math.round(tot.carb / act),
                    fat: Math.round(tot.fat / act),
                  },
                  aiReview: '',
                };
                onUpdate((prev) => ({
                  ...prev,
                  meals: {
                    ...prev.meals,
                    archives: [archived, ...prev.meals.archives],
                    plan: { '0': {}, '1': {}, '2': {}, '3': {}, '4': {}, '5': {}, '6': {} },
                  },
                }));
                setArchiveModalOpen(false);
                onToast('Semaine archivée et planning vidé !');
              }}
              className="min-h-[42px] rounded-xl text-xs font-extrabold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              Archiver & Vider
            </button>
          </div>
        </div>
      </Modal>

      {/* View Archive Modal */}
      <Modal
        open={Boolean(viewArchive)}
        title={viewArchive?.label || ''}
        onClose={() => setViewArchive(null)}
      >
        {viewArchive && (
          <div className="space-y-3">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs tabular-nums">
              <strong>Moyenne / jour :</strong> {viewArchive.avg.kcal} kcal · P:{viewArchive.avg.prot}
              g G:{viewArchive.avg.carb}g L:{viewArchive.avg.fat}g
              {viewArchive.aiReview && (
                <div
                  className="mt-2 border-t border-[var(--border)] pt-2 whitespace-pre-line"
                  style={{ color: 'var(--pastel-lav)' }}
                >
                  {viewArchive.aiReview}
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  copyTextSafe(
                    buildWeekReportText(state.meals, viewArchive.plan, viewArchive.label)
                  ).then((ok) => onToast(ok ? 'Bilan copié !' : 'Copie impossible'))
                }
                className="min-h-[38px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
              >
                📋 Copier bilan
              </button>
              <button
                type="button"
                onClick={() => askWeekAIReview(viewArchive)}
                className="min-h-[38px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
              >
                ✨ Avis IA
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  onConfirm({
                    title: 'Recharger cette semaine',
                    message: 'Remplacer ton planning actuel par cette semaine archivée ?',
                    confirmLabel: 'Recharger',
                    onConfirm: () => {
                      onUpdate((prev) => ({
                        ...prev,
                        meals: {
                          ...prev.meals,
                          plan: JSON.parse(JSON.stringify(viewArchive.plan)),
                        },
                      }));
                      setViewArchive(null);
                      onToast('Semaine rechargée !');
                    },
                  })
                }
                className="min-h-[38px] rounded-xl text-xs font-extrabold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                🔄 Recharger
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdate((prev) => ({
                    ...prev,
                    meals: {
                      ...prev.meals,
                      archives: prev.meals.archives.filter((x) => x.id !== viewArchive.id),
                    },
                  }));
                  setViewArchive(null);
                }}
                className="min-h-[38px] rounded-xl text-xs font-bold text-[var(--danger)] cursor-pointer"
                style={{ backgroundColor: 'color-mix(in srgb, var(--danger) 15%, transparent)' }}
              >
                Supprimer
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
