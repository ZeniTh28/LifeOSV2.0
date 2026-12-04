import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { ExerciseItem, LifeOSState } from '../types';
import { SvgBarChart, SvgLineChart } from './Charts';
import { Modal } from './Modal';

type MuscuSubTab = 'workouts' | 'body' | 'settings';

interface MuscuScreenProps {
  state: LifeOSState;
  onUpdate: (updater: (prev: LifeOSState) => LifeOSState) => void;
  onToast: (msg: string) => void;
}

export const MuscuScreen: React.FC<MuscuScreenProps> = ({ state, onUpdate, onToast }) => {
  const [sub, setSub] = useState<MuscuSubTab>('workouts');
  const [addExOpen, setAddExOpen] = useState(false);
  const [exName, setExName] = useState('');
  const [exSession, setExSession] = useState(state.muscu.sessions[0] || 'PEC');
  const [exMuscle, setExMuscle] = useState('');
  const [exWeight, setExWeight] = useState('');
  const [exNext, setExNext] = useState('');

  const [editEx, setEditEx] = useState<ExerciseItem | null>(null);
  const [eeWeight, setEeWeight] = useState('');
  const [eeNext, setEeNext] = useState('');
  const [eeStep, setEeStep] = useState('2.5');
  const [eeNote, setEeNote] = useState('');

  const [bodyModalOpen, setBodyModalOpen] = useState(false);
  const [blDate, setBlDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [blWeight, setBlWeight] = useState('70');
  const [blBf, setBlBf] = useState('15');
  const [blWaist, setBlWaist] = useState('80');
  const [blArm, setBlArm] = useState('35');

  const noE = state.settings.noEmojis;
  const ico = (em: string) => (noE ? '' : `${em} `);

  const getProgressionAdvice = (ex: ExerciseItem) => {
    if (ex.assisted) {
      const diff = Math.abs(ex.nextWeight - ex.weight);
      return {
        pctLabel: `-${diff.toFixed(1)} kg d'aide`,
        rule:
          diff >= 2.5
            ? '3-4×12-14 propres (2 séances)'
            : '3-4×10-12 propres (2 séances)',
      };
    }
    const pct = ((ex.nextWeight - ex.weight) / (Math.abs(ex.weight) || 1)) * 100;
    const lo = state.muscu.pctLow || 8;
    const hi = state.muscu.pctHigh || 15;
    let rule = '3-4×10-12 reps (2 séances)';
    if (pct >= hi) rule = '4×14-15 reps (ou 1 série test lourde) × 2 séances';
    else if (pct >= lo) rule = '4×12-13 reps propres (2 séances)';
    return { pctLabel: `+${pct.toFixed(1)}%`, rule };
  };

  const adjustExWeight = (id: string, delta: number) => {
    let msg = '';
    onUpdate((prev) => ({
      ...prev,
      muscu: {
        ...prev.muscu,
        exercises: prev.muscu.exercises.map((ex) => {
          if (ex.id !== id) return ex;
          let w = Math.round((ex.weight + delta) * 10) / 10;
          if (ex.assisted && w > 0) w = 0;
          let nw =
            Math.round((w + (ex.step || prev.muscu.defaultStep || 2.5)) * 10) / 10;
          if (ex.assisted && nw > 0) nw = 0;
          msg = `${ex.name} → ${w}kg (S1/S2 reset)`;
          return { ...ex, weight: w, nextWeight: nw, sessionsDone: [false, false] };
        }),
      },
    }));
    if (msg) onToast(msg);
  };

  const toggleExSession = (id: string, idx: 0 | 1) => {
    onUpdate((prev) => ({
      ...prev,
      muscu: {
        ...prev.muscu,
        exercises: prev.muscu.exercises.map((ex) => {
          if (ex.id !== id) return ex;
          const nextDone: [boolean, boolean] = [ex.sessionsDone[0], ex.sessionsDone[1]];
          nextDone[idx] = !nextDone[idx];
          return { ...ex, sessionsDone: nextDone };
        }),
      },
    }));
  };

  const levelUpEx = (id: string) => {
    let msg = '';
    onUpdate((prev) => {
      const target = prev.muscu.exercises.find((x) => x.id === id);
      if (!target) return prev;
      const old = target.weight;
      const newW = target.nextWeight;
      let nextW = Math.round((newW + (target.step || 2.5)) * 10) / 10;
      if (target.assisted && nextW > 0) nextW = 0;
      msg = `Bravo ! ${target.name} : ${old} ➔ ${newW}kg`;
      return {
        ...prev,
        muscu: {
          ...prev.muscu,
          exercises: prev.muscu.exercises.map((ex) =>
            ex.id === id
              ? { ...ex, weight: newW, nextWeight: nextW, sessionsDone: [false, false] }
              : ex
          ),
          history: [
            ...prev.muscu.history,
            {
              id: `mh_${Date.now()}`,
              date: new Date().toISOString().slice(0, 10),
              name: target.name,
              from: old,
              to: newW,
              unit: target.unitSuffix || 'kg',
            },
          ],
        },
      };
    });
    if (msg) onToast(msg);
  };

  const renderWorkouts = () => {
    const f = state.muscu.filter;
    const list =
      f === 'ALL'
        ? state.muscu.exercises
        : state.muscu.exercises.filter((x) => x.session === f);
    const std = list.filter((x) => !x.assisted);

    return (
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <div className="life-card p-3">
            <div className="text-[11px] font-bold text-[var(--muted)]">Exos</div>
            <div className="mt-0.5 text-xl font-extrabold tabular-nums">{list.length}</div>
          </div>
          <div className="life-card p-3">
            <div className="text-[11px] font-bold text-[var(--muted)]">Prêts +kg</div>
            <div
              className="mt-0.5 text-xl font-extrabold tabular-nums"
              style={{ color: 'var(--pastel-amber)' }}
            >
              {list.filter((x) => x.sessionsDone[0] && x.sessionsDone[1]).length}
            </div>
          </div>
          <div className="life-card p-3">
            <div className="text-[11px] font-bold text-[var(--muted)]">Paliers</div>
            <div
              className="mt-0.5 text-xl font-extrabold tabular-nums"
              style={{ color: 'var(--pastel-mint)' }}
            >
              {state.muscu.history.length}
            </div>
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {['ALL', ...state.muscu.sessions].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() =>
                onUpdate((prev) => ({
                  ...prev,
                  muscu: { ...prev.muscu, filter: k },
                }))
              }
              className="min-h-[38px] rounded-full border px-3.5 text-xs font-bold whitespace-nowrap cursor-pointer"
              style={
                f === k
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
              {k === 'ALL' ? 'Tout' : k}
            </button>
          ))}
        </div>

        <div className="life-card p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <strong className="text-sm font-extrabold">Charges vs Cible (kg)</strong>
            <button
              type="button"
              onClick={() => {
                setExName('');
                setExSession(state.muscu.sessions[0] || 'PEC');
                setExMuscle('');
                setExWeight('');
                setExNext('');
                setAddExOpen(true);
              }}
              className="min-h-[36px] rounded-xl px-3 text-xs font-extrabold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              + Exo
            </button>
          </div>
          <SvgBarChart
            labels={std.map((x) => x.name.split('(')[0].trim())}
            val1={std.map((x) => x.weight)}
            val2={std.map((x) => x.nextWeight)}
            col1="var(--pastel-sky)"
            col2="rgba(253,230,138,0.45)"
            unit="kg"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {list.map((ex) => {
            const adv = getProgressionAdvice(ex);
            const ready = ex.sessionsDone[0] && ex.sessionsDone[1];
            const u = ex.unitSuffix || 'kg';
            return (
              <div
                key={ex.id}
                className="life-card p-4"
                style={{ borderColor: ready ? 'var(--pastel-amber)' : 'var(--border)' }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <strong className="block truncate text-sm font-extrabold">{ex.name}</strong>
                    <div className="text-xs text-[var(--muted)]">
                      {ex.muscle} · <span style={{ color: 'var(--pastel-lav)' }}>{ex.session}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        adjustExWeight(ex.id, -(ex.step || state.muscu.defaultStep || 2.5))
                      }
                      className="min-h-[34px] min-w-[32px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditEx(ex);
                        setEeWeight(String(ex.weight));
                        setEeNext(String(ex.nextWeight));
                        setEeStep(String(ex.step || 2.5));
                        setEeNote(ex.note || '');
                      }}
                      className="min-h-[34px] min-w-[66px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 text-xs font-extrabold tabular-nums cursor-pointer"
                    >
                      {ex.weight} {u}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adjustExWeight(ex.id, ex.step || state.muscu.defaultStep || 2.5)
                      }
                      className="min-h-[34px] min-w-[32px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="mt-3 rounded-xl bg-[var(--surface-2)] p-3 text-xs">
                  <div>
                    {ico('🎯')}Saut{' '}
                    <strong className="tabular-nums">
                      {ex.nextWeight} {u}
                    </strong>{' '}
                    (
                    <span className="font-extrabold tabular-nums" style={{ color: 'var(--pastel-mint)' }}>
                      {adv.pctLabel}
                    </span>
                    )
                  </div>
                  <div className="mt-0.5 font-bold" style={{ color: 'var(--pastel-amber)' }}>
                    ➔ {adv.rule}
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex gap-1.5">
                      {([0, 1] as const).map((i) => {
                        const done = ex.sessionsDone[i];
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => toggleExSession(ex.id, i)}
                            className="min-h-[34px] rounded-lg border px-2.5 text-xs font-bold cursor-pointer"
                            style={
                              done
                                ? {
                                    backgroundColor:
                                      'color-mix(in srgb, var(--pastel-mint) 18%, transparent)',
                                    borderColor: 'var(--pastel-mint)',
                                    color: 'var(--pastel-mint)',
                                  }
                                : {
                                    backgroundColor: 'var(--surface)',
                                    borderColor: 'var(--border)',
                                    color: 'var(--text)',
                                  }
                            }
                          >
                            {done ? '✓' : '○'} S{i + 1}
                          </button>
                        );
                      })}
                    </div>
                    {ready && (
                      <button
                        type="button"
                        onClick={() => levelUpEx(ex.id)}
                        className="min-h-[34px] rounded-lg px-3 text-xs font-extrabold whitespace-nowrap cursor-pointer"
                        style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
                      >
                        {ico('🚀')}Passer à {ex.nextWeight} {u}
                      </button>
                    )}
                  </div>
                </div>

                {ex.note && (
                  <div className="mt-2 text-xs text-[var(--muted)]">
                    {ico('💡')}
                    {ex.note}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="life-card p-4">
          <div className="mb-2 text-xs font-extrabold text-[var(--muted)]">
            {ico('🏆')}Historique des paliers validés
          </div>
          {state.muscu.history.length === 0 ? (
            <div className="text-xs text-[var(--muted)]">
              Valide S1 + S2 puis clique sur Passer pour enregistrer ton premier palier !
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {[...state.muscu.history]
                .reverse()
                .slice(0, 12)
                .map((h) => (
                  <div key={h.id} className="flex items-center justify-between py-2 text-xs">
                    <span className="tabular-nums">
                      <strong>{h.name}</strong> ({h.from} ➔{' '}
                      <strong style={{ color: 'var(--pastel-mint)' }}>
                        {h.to} {h.unit}
                      </strong>
                      )
                    </span>
                    <span className="text-[var(--muted)] tabular-nums">{h.date}</span>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderBody = () => {
    const b = state.muscu.body;
    const logs = b.logs || [];
    const last = logs[logs.length - 1] || { weight: 70, bf: 15, waist: 80, arm: 35 };
    const hM = (b.heightCm || 175) / 100;
    const bmi = last.weight / (hM * hM);
    const lean = last.weight * (1 - (last.bf || 0) / 100);
    const ffmi = lean / (hM * hM);
    const dcPR = state.muscu.exercises.find((x) => x.id === 'dc')?.pr || 55;
    const tdee = Math.round(
      (10 * last.weight + 6.25 * b.heightCm - 5 * b.age + (b.sex === 'M' ? 5 : -161)) *
        (b.activity || 1.55)
    );

    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="life-card p-3.5">
            <div className="text-[11px] font-bold text-[var(--muted)]">Poids / IMC</div>
            <div className="mt-1 text-xl font-extrabold tabular-nums">{last.weight} kg</div>
            <div className="text-xs text-[var(--muted)] tabular-nums">IMC : {bmi.toFixed(1)}</div>
          </div>
          <div className="life-card p-3.5">
            <div className="text-[11px] font-bold text-[var(--muted)]">Masse Maigre / FFMI</div>
            <div
              className="mt-1 text-xl font-extrabold tabular-nums"
              style={{ color: 'var(--pastel-mint)' }}
            >
              {lean.toFixed(1)} kg
            </div>
            <div className="text-xs text-[var(--muted)] tabular-nums">
              FFMI : {ffmi.toFixed(1)} ({last.bf || 0}% MG)
            </div>
          </div>
          <div className="life-card p-3.5">
            <div className="text-[11px] font-bold text-[var(--muted)]">Ratio Force (DC PR)</div>
            <div
              className="mt-1 text-xl font-extrabold tabular-nums"
              style={{ color: 'var(--pastel-sky)' }}
            >
              {(dcPR / last.weight).toFixed(2)}×
            </div>
            <div className="text-xs text-[var(--muted)] tabular-nums">
              {dcPR}kg / {last.weight}kg
            </div>
          </div>
          <div className="life-card p-3.5">
            <div className="text-[11px] font-bold text-[var(--muted)]">Besoin (TDEE)</div>
            <div
              className="mt-1 text-xl font-extrabold tabular-nums"
              style={{ color: 'var(--pastel-peach)' }}
            >
              {tdee} kcal
            </div>
            <button
              type="button"
              onClick={() => {
                onUpdate((prev) => ({
                  ...prev,
                  meals: { ...prev.meals, goals: { ...prev.meals.goals, kcal: tdee } },
                }));
                onToast(`Objectif Repas : ${tdee} kcal !`);
              }}
              className="text-xs font-bold underline cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              Envoyer vers Repas
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-start">
          <div className="life-card p-4 lg:col-span-7">
            <div className="mb-2 flex items-center justify-between">
              <strong className="text-sm font-extrabold">Évolution poids (kg)</strong>
              <button
                type="button"
                onClick={() => {
                  setBlDate(new Date().toISOString().slice(0, 10));
                  setBlWeight(String(last.weight || 70));
                  setBlBf(String(last.bf || 15));
                  setBlWaist(String(last.waist || 80));
                  setBlArm(String(last.arm || 35));
                  setBodyModalOpen(true);
                }}
                className="min-h-[36px] rounded-xl px-3 text-xs font-extrabold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                + Pesée
              </button>
            </div>
            <SvgLineChart
              points={logs.map((l) => ({ lbl: l.date.slice(5), v: l.weight }))}
              unit="kg"
            />
          </div>

          <div className="space-y-2 lg:col-span-5">
            {[...logs].reverse().map((l) => (
              <div key={l.id} className="life-card flex items-center justify-between gap-2 p-3">
                <div>
                  <strong className="text-sm tabular-nums">{l.date}</strong> —{' '}
                  <span className="tabular-nums">
                    {l.weight} kg {l.bf ? `(${l.bf}% MG)` : ''}
                  </span>
                  <div className="text-xs text-[var(--muted)] tabular-nums">
                    Taille : {l.waist || '—'}cm · Bras : {l.arm || '—'}cm
                  </div>
                </div>
                {logs.length > 1 && (
                  <button
                    type="button"
                    aria-label="Supprimer"
                    onClick={() =>
                      onUpdate((prev) => ({
                        ...prev,
                        muscu: {
                          ...prev.muscu,
                          body: {
                            ...prev.muscu.body,
                            logs: prev.muscu.body.logs.filter((x) => x.id !== l.id),
                          },
                        },
                      }))
                    }
                    className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-[var(--danger)] cursor-pointer"
                    style={{ backgroundColor: 'color-mix(in srgb, var(--danger) 14%, transparent)' }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderSettings = () => {
    const b = state.muscu.body;
    return (
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="life-card space-y-3 p-4">
          <div className="text-xs font-extrabold text-[var(--muted)]">Règles de surcharge (%)</div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Seuil moyen (%)
              </label>
              <input
                type="number"
                value={state.muscu.pctLow}
                onChange={(ev) =>
                  onUpdate((prev) => ({
                    ...prev,
                    muscu: { ...prev.muscu, pctLow: Number(ev.target.value) || 8 },
                  }))
                }
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Seuil élevé (%)
              </label>
              <input
                type="number"
                value={state.muscu.pctHigh}
                onChange={(ev) =>
                  onUpdate((prev) => ({
                    ...prev,
                    muscu: { ...prev.muscu, pctHigh: Number(ev.target.value) || 15 },
                  }))
                }
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Pas défaut (kg)
              </label>
              <input
                type="number"
                step="0.5"
                value={state.muscu.defaultStep}
                onChange={(ev) =>
                  onUpdate((prev) => ({
                    ...prev,
                    muscu: { ...prev.muscu, defaultStep: Number(ev.target.value) || 2.5 },
                  }))
                }
                className="life-input tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
              Noms des séances (séparés par virgule)
            </label>
            <input
              defaultValue={state.muscu.sessions.join(', ')}
              onBlur={(ev) => {
                const next = ev.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
                if (next.length) {
                  onUpdate((prev) => ({
                    ...prev,
                    muscu: { ...prev.muscu, sessions: next },
                  }));
                  onToast('Séances mises à jour !');
                }
              }}
              className="life-input"
            />
          </div>
        </div>

        <div className="life-card space-y-3 p-4">
          <div className="text-xs font-extrabold text-[var(--muted)]">Profil corporel</div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Taille (cm)
              </label>
              <input
                type="number"
                value={b.heightCm}
                onChange={(ev) =>
                  onUpdate((prev) => ({
                    ...prev,
                    muscu: {
                      ...prev.muscu,
                      body: { ...prev.muscu.body, heightCm: Number(ev.target.value) || 175 },
                    },
                  }))
                }
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Âge</label>
              <input
                type="number"
                value={b.age}
                onChange={(ev) =>
                  onUpdate((prev) => ({
                    ...prev,
                    muscu: {
                      ...prev.muscu,
                      body: { ...prev.muscu.body, age: Number(ev.target.value) || 23 },
                    },
                  }))
                }
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Sexe</label>
              <select
                value={b.sex}
                onChange={(ev) =>
                  onUpdate((prev) => ({
                    ...prev,
                    muscu: {
                      ...prev.muscu,
                      body: { ...prev.muscu.body, sex: ev.target.value as 'M' | 'F' },
                    },
                  }))
                }
                className="life-input"
              >
                <option value="M">Homme</option>
                <option value="F">Femme</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Activité</label>
              <select
                value={b.activity}
                onChange={(ev) =>
                  onUpdate((prev) => ({
                    ...prev,
                    muscu: {
                      ...prev.muscu,
                      body: { ...prev.muscu.body, activity: Number(ev.target.value) },
                    },
                  }))
                }
                className="life-input"
              >
                <option value={1.35}>Sédentaire</option>
                <option value={1.55}>Muscu 3-4×/sem</option>
                <option value={1.72}>Intense 5-6×</option>
              </select>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {(
          [
            ['workouts', `${ico('🏋️')}Séances`],
            ['body', `${ico('📏')}Corps`],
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

      {sub === 'workouts' && renderWorkouts()}
      {sub === 'body' && renderBody()}
      {sub === 'settings' && renderSettings()}

      {/* Add Exercise Modal */}
      <Modal open={addExOpen} title="Nouvel exercice" onClose={() => setAddExOpen(false)}>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Nom</label>
            <input
              value={exName}
              onChange={(ev) => setExName(ev.target.value)}
              className="life-input"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Séance</label>
              <select
                value={exSession}
                onChange={(ev) => setExSession(ev.target.value)}
                className="life-input"
              >
                {state.muscu.sessions.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Muscle</label>
              <input
                value={exMuscle}
                onChange={(ev) => setExMuscle(ev.target.value)}
                className="life-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Poids (kg)
              </label>
              <input
                type="number"
                step="0.5"
                value={exWeight}
                onChange={(ev) => setExWeight(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Cible (kg)
              </label>
              <input
                type="number"
                step="0.5"
                value={exNext}
                onChange={(ev) => setExNext(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const w = parseFloat(exWeight);
              const nw = parseFloat(exNext);
              if (!exName.trim() || isNaN(w) || isNaN(nw)) return;
              onUpdate((prev) => ({
                ...prev,
                muscu: {
                  ...prev.muscu,
                  exercises: [
                    ...prev.muscu.exercises,
                    {
                      id: `ex_${Date.now()}`,
                      name: exName.trim(),
                      session: exSession,
                      muscle: exMuscle.trim() || 'Autre',
                      weight: w,
                      nextWeight: nw,
                      step: Math.abs(nw - w) || 2.5,
                      assisted: w < 0,
                      sessionsDone: [false, false],
                      note: '',
                    },
                  ],
                },
              }));
              setAddExOpen(false);
            }}
            className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            Ajouter
          </button>
        </div>
      </Modal>

      {/* Edit Exercise Modal */}
      <Modal
        open={Boolean(editEx)}
        title={editEx ? `Modifier ${editEx.name}` : ''}
        onClose={() => setEditEx(null)}
      >
        {editEx && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                  Poids actuel exact (kg)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={eeWeight}
                  onChange={(ev) => setEeWeight(ev.target.value)}
                  className="life-input tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                  Prochain palier (kg)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={eeNext}
                  onChange={(ev) => setEeNext(ev.target.value)}
                  className="life-input tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Pas des boutons - / +
              </label>
              <select
                value={eeStep}
                onChange={(ev) => setEeStep(ev.target.value)}
                className="life-input"
              >
                <option value="2.27">5 lbs (2.27 kg)</option>
                <option value="4.54">10 lbs (4.54 kg)</option>
                <option value="2.5">2.5 kg</option>
                <option value="2">2 kg</option>
                <option value="1">1 kg</option>
                <option value="5">5 kg</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Note technique
              </label>
              <input
                value={eeNote}
                onChange={(ev) => setEeNote(ev.target.value)}
                className="life-input"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const nw = parseFloat(eeWeight);
                const nt = parseFloat(eeNext);
                if (isNaN(nw) || isNaN(nt)) return;
                const changedWeight = nw !== editEx.weight;
                onUpdate((prev) => ({
                  ...prev,
                  muscu: {
                    ...prev.muscu,
                    exercises: prev.muscu.exercises.map((x) =>
                      x.id === editEx.id
                        ? {
                            ...x,
                            weight: nw,
                            nextWeight: nt,
                            step: parseFloat(eeStep) || 2.5,
                            note: eeNote,
                            sessionsDone: changedWeight ? [false, false] : x.sessionsDone,
                          }
                        : x
                    ),
                  },
                }));
                if (changedWeight) onToast('Poids mis à jour (S1/S2 reset)');
                setEditEx(null);
              }}
              className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              Enregistrer
            </button>
          </div>
        )}
      </Modal>

      {/* Add Body Log Modal */}
      <Modal
        open={bodyModalOpen}
        title="Nouvelle mesure"
        onClose={() => setBodyModalOpen(false)}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Date</label>
              <input
                type="date"
                value={blDate}
                onChange={(ev) => setBlDate(ev.target.value)}
                className="life-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Poids (kg)
              </label>
              <input
                type="number"
                step="0.1"
                value={blWeight}
                onChange={(ev) => setBlWeight(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">% Gras</label>
              <input
                type="number"
                step="0.1"
                value={blBf}
                onChange={(ev) => setBlBf(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Taille (cm)
              </label>
              <input
                type="number"
                step="0.5"
                value={blWaist}
                onChange={(ev) => setBlWaist(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Bras (cm)
              </label>
              <input
                type="number"
                step="0.5"
                value={blArm}
                onChange={(ev) => setBlArm(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const w = parseFloat(blWeight);
              if (isNaN(w)) return;
              onUpdate((prev) => ({
                ...prev,
                muscu: {
                  ...prev.muscu,
                  body: {
                    ...prev.muscu.body,
                    logs: [
                      ...prev.muscu.body.logs,
                      {
                        id: `bl_${Date.now()}`,
                        date: blDate,
                        weight: w,
                        bf: parseFloat(blBf) || 0,
                        waist: parseFloat(blWaist) || 0,
                        arm: parseFloat(blArm) || 0,
                      },
                    ],
                  },
                },
              }));
              setBodyModalOpen(false);
            }}
            className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            Ajouter
          </button>
        </div>
      </Modal>
    </div>
  );
};
