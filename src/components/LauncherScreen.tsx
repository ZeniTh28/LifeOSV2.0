import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, Send, Trash2 } from 'lucide-react';
import { ALL_APPS, DAYS } from '../data/defaults';
import type { AppKey, LifeOSState, ScreenId } from '../types';
import { callServerAI } from '../utils/ai';
import { calcBudgetStats, calcDayMacros } from '../utils/nutrition';
import { SvgRing } from './Charts';

interface LauncherScreenProps {
  state: LifeOSState;
  onUpdate: (updater: (prev: LifeOSState) => LifeOSState) => void;
  onNavigate: (screen: ScreenId) => void;
}

export const LauncherScreen: React.FC<LauncherScreenProps> = ({
  state,
  onUpdate,
  onNavigate,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [dismissed, setDismissed] = useState<Record<string, boolean>>({});
  const [coachInput, setCoachInput] = useState('');
  const [coachLoading, setCoachLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state.settings.coachHistory.length]);

  const noE = state.settings.noEmojis;
  const icoPrefix = (ico: string) => (noE ? '' : `${ico} `);

  const h = now.getHours();
  const dayIdx = (now.getDay() + 6) % 7;
  const todayStr = now.toISOString().slice(0, 10);
  const dayM = calcDayMacros(dayIdx, state.meals);
  const g = state.meals.goals;

  const planToday = (state.planning.items || [])
    .filter((p) => p.day === dayIdx)
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''));

  const activeRems = (state.planning.reminders || []).filter(
    (r) =>
      !dismissed[`${todayStr}_${r.id}`] &&
      (r.days || []).includes(dayIdx) &&
      h >= r.startH &&
      h <= r.endH
  );

  const budgetStats = calcBudgetStats(state.budget);
  const readyExercises = state.muscu.exercises.filter(
    (x) => x.sessionsDone[0] && x.sessionsDone[1]
  ).length;

  const cardKeys = (Object.keys(ALL_APPS) as AppKey[]).filter(
    (k) => !state.settings.hideNavCardsOnHome || !state.settings.navTabs.includes(k)
  );

  const getAppSub = (k: AppKey): string => {
    switch (k) {
      case 'wallet':
        return 'Documents sécurisés (PIN)';
      case 'meals':
        return `${Math.round(dayM.kcal)} / ${g.kcal} kcal`;
      case 'budget':
        return `Fin mois : ${budgetStats.projectedEnd.toFixed(0)} ${state.budget.currency}`;
      case 'muscu':
        return `${readyExercises} prêt(s) à monter`;
      case 'anime':
        return `${state.anime.seen.length} animés vus`;
      case 'planning':
        return `${planToday.length} prévu(s) aujourd'hui`;
    }
  };

  const askCoach = async () => {
    const q = coachInput.trim();
    if (!q || coachLoading) return;
    setCoachInput('');
    const nextHistory = [...state.settings.coachHistory, { role: 'u' as const, text: q }].slice(-6);
    onUpdate((prev) => ({
      ...prev,
      settings: { ...prev.settings, coachHistory: nextHistory },
    }));

    setCoachLoading(true);
    try {
      const exSum = state.muscu.exercises
        .slice(0, 8)
        .map((x) => `${x.name}:${x.weight}kg`)
        .join(', ');
      const histTxt = nextHistory
        .slice(-4)
        .map((x) => `${x.role === 'u' ? 'Moi' : 'Coach'}: ${x.text}`)
        .join('\n');
      const prompt = `Tu es un coach nutrition & musculation direct et concis (3-5 phrases max, en français). Si la question n'a aucun rapport avec le sport/alimentation, recadre gentiment. Contexte léger: Reste auj ${Math.round(
        g.kcal - dayM.kcal
      )}kcal et ${Math.round(g.prot - dayM.prot)}g prot. Exos: ${exSum}.\n${histTxt}`;
      const { text } = await callServerAI(prompt, { jsonMode: false });
      onUpdate((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          coachHistory: [
            ...prev.settings.coachHistory,
            { role: 'a' as const, text: text.trim() },
          ].slice(-6),
        },
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur IA';
      onUpdate((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          coachHistory: [
            ...prev.settings.coachHistory,
            { role: 'a' as const, text: `Erreur : ${msg}` },
          ].slice(-6),
        },
      }));
    } finally {
      setCoachLoading(false);
    }
  };

  const renderBanner = () => (
    <div
      key="banner"
      className="life-card p-4"
      style={{
        background:
          'linear-gradient(135deg, color-mix(in srgb, var(--accent) 11%, var(--surface)), var(--surface-2))',
        borderColor: 'color-mix(in srgb, var(--accent) 32%, var(--border))',
      }}
    >
      <div className="mb-3 flex items-center justify-around gap-4">
        <SvgRing
          val={dayM.kcal}
          target={g.kcal}
          label="Calories"
          minVal={g.kcalMin || 0}
          maxVal={g.kcalMax || 0}
        />
        <SvgRing
          val={dayM.prot}
          target={g.prot}
          label="Protéines"
          unit="g"
          minVal={g.protMin || 125}
        />
      </div>

      <div className="border-t border-[var(--border)] pt-3 text-xs leading-relaxed">
        <div>
          <strong className="text-[var(--text)]">
            {icoPrefix('📅')}Aujourd'hui ({DAYS[dayIdx]}) :{' '}
          </strong>
          {planToday.length ? (
            <span className="text-[var(--text)]">
              {planToday.map((p) => `${p.time ? `${p.time} ` : ''}${p.title}`).join(' · ')}
            </span>
          ) : (
            <span className="text-[var(--muted)]">Rien de noté</span>
          )}
        </div>

        {activeRems.length > 0 && (
          <div className="mt-2.5 space-y-1.5">
            {activeRems.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--pastel-amber) 14%, transparent)',
                  color: 'var(--pastel-amber)',
                }}
              >
                <span className="font-semibold">
                  {icoPrefix('⏰')}
                  {r.text}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setDismissed((prev) => ({ ...prev, [`${todayStr}_${r.id}`]: true }))
                  }
                  className="min-h-[32px] rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs font-bold text-[var(--text)] cursor-pointer"
                >
                  OK
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const renderCoach = () => (
    <div key="coach" className="life-card flex flex-col p-4">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <strong className="text-sm font-extrabold">
          {icoPrefix('🤖')}Coach IA (Nutrition & Muscu)
        </strong>
        {state.settings.coachHistory.length > 0 && (
          <button
            type="button"
            onClick={() =>
              onUpdate((prev) => ({
                ...prev,
                settings: { ...prev.settings, coachHistory: [] },
              }))
            }
            className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs font-bold text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Vider
          </button>
        )}
      </div>

      {state.settings.coachHistory.length > 0 && (
        <div className="mb-3 flex max-h-52 flex-col gap-2 overflow-y-auto pr-1">
          {state.settings.coachHistory.map((m, idx) => (
            <div
              key={idx}
              className={`max-w-[90%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                m.role === 'u'
                  ? 'self-end font-semibold'
                  : 'self-start border border-[var(--border)] bg-[var(--surface-2)]'
              }`}
              style={
                m.role === 'u'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }
                  : undefined
              }
            >
              {m.text}
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>
      )}

      <div className="mt-auto flex gap-2">
        <input
          value={coachInput}
          onChange={(ev) => setCoachInput(ev.target.value)}
          onKeyDown={(ev) => {
            if (ev.key === 'Enter') askCoach();
          }}
          placeholder="Ex: Je stagne au curl / Idée dîner..."
          className="life-input"
          disabled={coachLoading}
        />
        <button
          type="button"
          onClick={askCoach}
          disabled={coachLoading || !coachInput.trim()}
          className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold whitespace-nowrap transition-opacity disabled:opacity-50 cursor-pointer"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
        >
          <Send className="h-3.5 w-3.5" />
          {coachLoading ? '...' : 'Envoyer'}
        </button>
      </div>
    </div>
  );

  const renderCards = () => (
    <div key="cards" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {cardKeys.map((k) => {
        const a = ALL_APPS[k];
        return (
          <button
            key={k}
            type="button"
            onClick={() => onNavigate(k)}
            className="life-card flex min-h-[126px] flex-col justify-between p-4 text-left transition-transform duration-150 active:scale-[0.98] hover:border-[var(--accent)] cursor-pointer"
          >
            {!noE && (
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl text-xl"
                style={{
                  backgroundColor: `color-mix(in srgb, ${a.bg} 20%, transparent)`,
                  color: a.bg,
                }}
              >
                {a.ico}
              </div>
            )}
            <div className="mt-2">
              <div className="text-sm font-extrabold">{a.title}</div>
              <div className="mt-0.5 text-xs text-[var(--muted)] tabular-nums">{getAppSub(k)}</div>
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-1 pt-1">
        <h1 className="text-3xl font-extrabold tracking-tight tabular-nums">
          {now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
        </h1>
        <span className="text-sm font-bold capitalize text-[var(--muted)]">
          {now.toLocaleDateString('fr-FR', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </span>
      </div>

      <div className="space-y-3">
        {state.settings.homeBlocks
          .filter((b) => b.show)
          .map((b) => {
            if (b.id === 'banner') return renderBanner();
            if (b.id === 'coach') return renderCoach();
            return renderCards();
          })}

        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="life-card flex w-full items-center justify-between gap-3 p-4 text-left transition-transform duration-150 active:scale-[0.99] hover:border-[var(--accent)] cursor-pointer"
        >
          <div className="flex items-center gap-3">
            {!noE && (
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xl"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--pastel-rose) 20%, transparent)',
                  color: 'var(--pastel-rose)',
                }}
              >
                🎨
              </div>
            )}
            <div>
              <div className="text-sm font-extrabold">Apparence, Menus & Sauvegarde</div>
              <div className="text-xs text-[var(--muted)]">
                Ordre des onglets · Accueil · Sauvegarde JSON
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--muted)]" />
        </button>
      </div>
    </div>
  );
};
