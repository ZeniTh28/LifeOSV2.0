import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { BudgetOpType, BudgetOperation, LifeOSState } from '../types';
import { calcBudgetStats } from '../utils/nutrition';
import { SvgDonut } from './Charts';
import { ConfirmState } from './ConfirmDialog';
import { Modal } from './Modal';

type BudgetSubTab = 'forecast' | 'monthly' | 'savings' | 'settings';

interface BudgetScreenProps {
  state: LifeOSState;
  onUpdate: (updater: (prev: LifeOSState) => LifeOSState) => void;
  onToast: (msg: string) => void;
  onConfirm: (cfg: ConfirmState) => void;
}

export const BudgetScreen: React.FC<BudgetScreenProps> = ({
  state,
  onUpdate,
  onToast,
  onConfirm,
}) => {
  const [sub, setSub] = useState<BudgetSubTab>('forecast');
  const [balModal, setBalModal] = useState(false);
  const [balVal, setBalVal] = useState('');
  const [savModal, setSavModal] = useState(false);
  const [savVal, setSavVal] = useState('');
  const [goalModal, setGoalModal] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalCur, setGoalCur] = useState('0');
  const [goalTarget, setGoalTarget] = useState('1000');

  const [opModal, setOpModal] = useState<{ open: boolean; isRec: boolean }>({
    open: false,
    isRec: false,
  });
  const [opTitle, setOpTitle] = useState('');
  const [opAmount, setOpAmount] = useState('');
  const [opType, setOpType] = useState<BudgetOpType>('expense');
  const [opCat, setOpCat] = useState('Besoins');
  const [opDay, setOpDay] = useState('15');

  const [subModal, setSubModal] = useState(false);
  const [subName, setSubName] = useState('');
  const [subPrice, setSubPrice] = useState('');
  const [subCycle, setSubCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [subDay, setSubDay] = useState('1');

  const noE = state.settings.noEmojis;
  const ico = (em: string) => (noE ? '' : `${em} `);
  const cur = state.budget.currency || '€';
  const st = calcBudgetStats(state.budget);

  const toggleDone = (listKey: 'items' | 'recurring', id: string) => {
    let toastMsg = '';
    onUpdate((prev) => {
      const list = prev.budget[listKey].map((item) => {
        if (item.id !== id) return item;
        return { ...item, done: !item.done };
      });
      const toggled = list.find((item) => item.id === id);
      let nextSavings = prev.budget.savingsBalance || 0;
      let nextBalance = prev.budget.currentBalance;
      if (toggled && toggled.type === 'saving') {
        nextSavings += toggled.done ? toggled.amount : -toggled.amount;
        nextBalance += toggled.done ? -toggled.amount : toggled.amount;
        if (toggled.done) {
          toastMsg = `+${toggled.amount}${cur} viré sur ton Compte Épargne !`;
        }
      }
      return {
        ...prev,
        budget: {
          ...prev.budget,
          [listKey]: list,
          savingsBalance: nextSavings,
          currentBalance: nextBalance,
        },
      };
    });
    if (toastMsg) onToast(toastMsg);
  };

  const renderOpRow = (listKey: 'items' | 'recurring', it: BudgetOperation) => {
    const isInc = it.type === 'income';
    return (
      <div key={it.id} className="life-card flex items-center justify-between gap-3 px-3.5 py-3">
        <button
          type="button"
          onClick={() => toggleDone(listKey, it.id)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
        >
          <span
            className="font-mono-num text-xs font-extrabold shrink-0"
            style={{ color: it.done ? 'var(--pastel-mint)' : 'var(--muted)' }}
          >
            {it.done ? '[OK]' : '[..]'}
          </span>
          <div className="min-w-0">
            <div className={`truncate text-sm font-bold ${it.done ? 'opacity-65' : ''}`}>
              {it.title}
            </div>
            <div className="text-xs text-[var(--muted)] tabular-nums">
              {it.category} · Le {it.day || 1} · {it.done ? 'Passé' : 'Prévu'}
            </div>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-2">
          <strong
            className="text-sm tabular-nums"
            style={{
              color: isInc
                ? 'var(--pastel-mint)'
                : it.type === 'saving'
                  ? 'var(--pastel-sky)'
                  : 'var(--text)',
            }}
          >
            {isInc ? '+' : '-'}
            {it.amount.toFixed(2)}
            {cur}
          </strong>
          <button
            type="button"
            aria-label="Supprimer"
            onClick={() =>
              onUpdate((prev) => ({
                ...prev,
                budget: {
                  ...prev.budget,
                  [listKey]: prev.budget[listKey].filter((x) => x.id !== it.id),
                },
              }))
            }
            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-[var(--danger)] cursor-pointer"
            style={{ backgroundColor: 'color-mix(in srgb, var(--danger) 14%, transparent)' }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  const renderForecast = () => {
    const byCat: Record<string, number> = {
      Besoins: 0,
      Envies: 0,
      Épargne: 0,
      Prêt: 0,
      Abos: st.subsMonthly,
    };
    [...(state.budget.items || []), ...(state.budget.recurring || [])]
      .filter((i) => i.type !== 'income')
      .forEach((i) => {
        byCat[i.category] = (byCat[i.category] || 0) + i.amount;
      });

    return (
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-start">
        <div className="space-y-3 lg:col-span-5">
          <div
            className="life-card p-4"
            style={{
              background: 'linear-gradient(135deg, var(--surface), var(--surface-2))',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-[var(--muted)]">Compte Courant</div>
                <div className="mt-1 text-3xl font-extrabold tabular-nums">
                  {state.budget.currentBalance.toFixed(2)} {cur}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBalVal(String(state.budget.currentBalance));
                  setBalModal(true);
                }}
                className="min-h-[36px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-bold cursor-pointer"
              >
                Modifier
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-3">
              <div>
                <div className="text-xs text-[var(--muted)]">
                  Fin de cycle (le {state.budget.startDay || 1})
                </div>
                <div
                  className="mt-0.5 text-lg font-extrabold tabular-nums"
                  style={{ color: st.projectedEnd >= 0 ? 'var(--pastel-mint)' : 'var(--danger)' }}
                >
                  {st.projectedEnd.toFixed(2)} {cur}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--muted)]">Dispo / jour ({st.daysLeft}j)</div>
                <div
                  className="mt-0.5 text-lg font-extrabold tabular-nums"
                  style={{ color: 'var(--pastel-sky)' }}
                >
                  {st.perDay.toFixed(1)} {cur}/j
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="life-card p-3">
              <div className="text-[11px] font-bold text-[var(--muted)]">À recevoir</div>
              <div
                className="mt-0.5 text-base font-extrabold tabular-nums"
                style={{ color: 'var(--pastel-mint)' }}
              >
                +{st.pendingIncome.toFixed(0)}
                {cur}
              </div>
            </div>
            <div className="life-card p-3">
              <div className="text-[11px] font-bold text-[var(--muted)]">Prévus</div>
              <div
                className="mt-0.5 text-base font-extrabold tabular-nums"
                style={{ color: 'var(--pastel-rose)' }}
              >
                -{st.pendingOut.toFixed(0)}
                {cur}
              </div>
            </div>
            <div className="life-card p-3">
              <div className="text-[11px] font-bold text-[var(--muted)]">Abos/mois</div>
              <div
                className="mt-0.5 text-base font-extrabold tabular-nums"
                style={{ color: 'var(--pastel-lav)' }}
              >
                -{st.subsMonthly.toFixed(1)}
                {cur}
              </div>
            </div>
          </div>

          <div className="life-card p-4">
            <SvgDonut
              items={[
                {
                  label: 'Besoins',
                  value: byCat.Besoins || 0,
                  color: 'var(--pastel-sky)',
                  display: `${(byCat.Besoins || 0).toFixed(0)}${cur}`,
                },
                {
                  label: 'Prêt',
                  value: byCat['Prêt'] || 0,
                  color: 'var(--pastel-rose)',
                  display: `${(byCat['Prêt'] || 0).toFixed(0)}${cur}`,
                },
                {
                  label: 'Envies',
                  value: byCat.Envies || 0,
                  color: 'var(--pastel-peach)',
                  display: `${(byCat.Envies || 0).toFixed(0)}${cur}`,
                },
                {
                  label: 'Abos',
                  value: byCat.Abos || 0,
                  color: 'var(--pastel-lav)',
                  display: `${(byCat.Abos || 0).toFixed(1)}${cur}`,
                },
                {
                  label: 'Épargne',
                  value: byCat['Épargne'] || 0,
                  color: 'var(--pastel-mint)',
                  display: `${(byCat['Épargne'] || 0).toFixed(0)}${cur}`,
                },
              ]}
            />
          </div>
        </div>

        <div className="space-y-2.5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <strong className="text-sm font-extrabold">Opérations ponctuelles</strong>
            <button
              type="button"
              onClick={() => {
                setOpTitle('');
                setOpAmount('');
                setOpType('expense');
                setOpCat('Besoins');
                setOpDay('15');
                setOpModal({ open: true, isRec: false });
              }}
              className="min-h-[38px] rounded-xl px-3.5 text-xs font-extrabold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              + Opération
            </button>
          </div>
          {state.budget.items.length === 0 ? (
            <div className="life-card p-4 text-sm text-[var(--muted)]">
              Aucune opération ponctuelle pour ce cycle.
            </div>
          ) : (
            state.budget.items.map((it) => renderOpRow('items', it))
          )}
        </div>
      </div>
    );
  };

  const renderMonthly = () => {
    const act = state.budget.subs.filter((s) => s.active);
    const totY = act.reduce((s, x) => s + (x.cycle === 'yearly' ? x.price : x.price * 12), 0);

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setOpTitle('');
              setOpAmount('');
              setOpType('fixed');
              setOpCat('Besoins');
              setOpDay('5');
              setOpModal({ open: true, isRec: true });
            }}
            className="min-h-[42px] flex-1 rounded-xl px-4 text-xs font-extrabold whitespace-nowrap cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            + Prêt / Charge / Épargne
          </button>
          <button
            type="button"
            onClick={() =>
              onConfirm({
                title: 'Clôturer le mois',
                message:
                  'Archiver ce mois, remettre les mensuels en "Prévu" et nettoyer les dépenses passées ?',
                confirmLabel: 'Démarrer nouveau mois',
                onConfirm: () => {
                  const allOps = [
                    ...(state.budget.items || []),
                    ...(state.budget.recurring || []),
                  ];
                  const spent =
                    allOps
                      .filter((i) => i.type !== 'income' && i.type !== 'saving')
                      .reduce((s, i) => s + i.amount, 0) + st.subsMonthly;
                  const saved = allOps
                    .filter((i) => i.type === 'saving' && i.done)
                    .reduce((s, i) => s + i.amount, 0);
                  const inc = allOps
                    .filter((i) => i.type === 'income')
                    .reduce((s, i) => s + i.amount, 0);
                  const label = new Date().toLocaleDateString('fr-FR', {
                    month: 'long',
                    year: 'numeric',
                  });
                  onUpdate((prev) => ({
                    ...prev,
                    budget: {
                      ...prev.budget,
                      archives: [
                        {
                          id: `ar_${Date.now()}`,
                          label,
                          spent: Math.round(spent),
                          saved: Math.round(saved),
                          inc: Math.round(inc),
                          endBal: Math.round(prev.budget.currentBalance),
                        },
                        ...prev.budget.archives,
                      ],
                      recurring: prev.budget.recurring.map((r) => ({ ...r, done: false })),
                      items: prev.budget.items.filter((i) => !i.done),
                    },
                  }));
                  onToast('Mois archivé et nouveau cycle démarré !');
                },
              })
            }
            className="min-h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            {ico('🔄')}Nouveau mois
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
          <div className="space-y-2.5">
            <div className="text-xs font-extrabold text-[var(--muted)]">
              Débits & Virements mensuels fixes
            </div>
            {state.budget.recurring.map((it) => renderOpRow('recurring', it))}
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-xs font-extrabold tabular-nums">
                Abonnements ({st.subsMonthly.toFixed(2)}
                {cur}/mois · {totY.toFixed(0)}
                {cur}/an)
              </strong>
              <button
                type="button"
                onClick={() => {
                  setSubName('');
                  setSubPrice('');
                  setSubCycle('monthly');
                  setSubDay('1');
                  setSubModal(true);
                }}
                className="min-h-[34px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-bold cursor-pointer"
              >
                + Abo
              </button>
            </div>
            {state.budget.subs.map((s) => (
              <div
                key={s.id}
                className="life-card flex items-center justify-between gap-2 p-3"
                style={{ opacity: s.active ? 1 : 0.55 }}
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">{s.name}</div>
                  <div className="text-xs text-[var(--muted)] tabular-nums">
                    {s.cycle === 'yearly'
                      ? `${s.price.toFixed(2)}${cur}/an (${(s.price / 12).toFixed(2)}${cur}/m)`
                      : `${s.price.toFixed(2)}${cur}/m`}{' '}
                    · Le {s.day}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate((prev) => ({
                        ...prev,
                        budget: {
                          ...prev.budget,
                          subs: prev.budget.subs.map((a) =>
                            a.id === s.id ? { ...a, active: !a.active } : a
                          ),
                        },
                      }))
                    }
                    className="min-h-[34px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs font-bold cursor-pointer"
                  >
                    {s.active ? 'Actif' : 'Pause'}
                  </button>
                  <button
                    type="button"
                    aria-label="Supprimer"
                    onClick={() =>
                      onUpdate((prev) => ({
                        ...prev,
                        budget: {
                          ...prev.budget,
                          subs: prev.budget.subs.filter((a) => a.id !== s.id),
                        },
                      }))
                    }
                    className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-[var(--danger)] cursor-pointer"
                    style={{ backgroundColor: 'color-mix(in srgb, var(--danger) 14%, transparent)' }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderSavings = () => (
    <div className="space-y-3">
      <div
        className="life-card flex items-center justify-between gap-3 p-4"
        style={{
          background: 'linear-gradient(135deg, var(--surface), var(--surface-2))',
        }}
      >
        <div>
          <div className="text-xs font-extrabold text-[var(--muted)]">Compte Épargne (Total)</div>
          <div
            className="mt-1 text-3xl font-extrabold tabular-nums"
            style={{ color: 'var(--pastel-mint)' }}
          >
            {(state.budget.savingsBalance || 0).toFixed(2)} {cur}
          </div>
          <div className="mt-0.5 text-xs text-[var(--muted)]">
            S'incrémente quand tu valides une opération "Épargne"
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setSavVal(String(state.budget.savingsBalance || 0));
            setSavModal(true);
          }}
          className="min-h-[36px] shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-bold cursor-pointer"
        >
          Modifier
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <strong className="text-sm font-extrabold">Cagnottes & Projets</strong>
            <button
              type="button"
              onClick={() => {
                setGoalTitle('');
                setGoalCur('0');
                setGoalTarget('1000');
                setGoalModal(true);
              }}
              className="min-h-[36px] rounded-xl px-3 text-xs font-extrabold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              + Cagnotte
            </button>
          </div>
          {state.budget.goals.map((gl) => {
            const pct = Math.min(100, gl.target > 0 ? (gl.current / gl.target) * 100 : 0);
            return (
              <div key={gl.id} className="life-card p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <strong className="text-sm">{gl.title}</strong>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate((prev) => ({
                          ...prev,
                          budget: {
                            ...prev.budget,
                            goals: prev.budget.goals.map((x) =>
                              x.id === gl.id ? { ...x, current: x.current + 50 } : x
                            ),
                          },
                        }))
                      }
                      className="min-h-[34px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs font-bold tabular-nums cursor-pointer"
                    >
                      +50{cur}
                    </button>
                    <button
                      type="button"
                      aria-label="Supprimer"
                      onClick={() =>
                        onUpdate((prev) => ({
                          ...prev,
                          budget: {
                            ...prev.budget,
                            goals: prev.budget.goals.filter((x) => x.id !== gl.id),
                          },
                        }))
                      }
                      className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-[var(--danger)] cursor-pointer"
                      style={{
                        backgroundColor: 'color-mix(in srgb, var(--danger) 14%, transparent)',
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mb-1 flex justify-between text-xs tabular-nums">
                  <span className="text-[var(--muted)]">
                    {gl.current.toFixed(0)}
                    {cur} / {gl.target.toFixed(0)}
                    {cur}
                  </span>
                  <span style={{ color: 'var(--pastel-mint)' }}>{Math.round(pct)}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{ width: `${pct}%`, backgroundColor: 'var(--pastel-mint)' }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="life-card p-4">
          <div className="mb-2 text-xs font-extrabold text-[var(--muted)]">
            Historique des mois clôturés
          </div>
          {state.budget.archives.length === 0 ? (
            <div className="text-sm text-[var(--muted)]">
              Clique sur "Nouveau mois" dans Mensuels pour archiver le mois en cours.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {state.budget.archives.map((a) => (
                <div key={a.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <strong className="text-sm">{a.label}</strong>
                    <div className="text-[var(--muted)] tabular-nums">
                      Revenus : +{a.inc}
                      {cur} · Dépenses : -{a.spent}
                      {cur}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <strong style={{ color: 'var(--pastel-mint)' }}>
                      +{a.saved}
                      {cur} épargnés
                    </strong>
                    <div className="text-[var(--muted)]">
                      Solde : {a.endBal}
                      {cur}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const renderSettings = () => (
    <div className="life-card max-w-xl p-4">
      <div className="mb-3 text-xs font-extrabold text-[var(--muted)]">Paramètres Budget</div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
            Jour début de cycle (paie)
          </label>
          <input
            type="number"
            min="1"
            max="31"
            value={state.budget.startDay || 1}
            onChange={(ev) => {
              const v = Math.max(1, Math.min(31, Number(ev.target.value) || 1));
              onUpdate((prev) => ({
                ...prev,
                budget: { ...prev.budget, startDay: v },
              }));
              onToast('Cycle mis à jour !');
            }}
            className="life-input tabular-nums"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Devise</label>
          <select
            value={cur}
            onChange={(ev) =>
              onUpdate((prev) => ({
                ...prev,
                budget: { ...prev.budget, currency: ev.target.value as '€' | '$' | 'CHF' },
              }))
            }
            className="life-input"
          >
            <option value="€">€ (Euro)</option>
            <option value="$">$ (Dollar)</option>
            <option value="CHF">CHF</option>
          </select>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {(
          [
            ['forecast', `${ico('🏦')}Prévision`],
            ['monthly', `${ico('🔁')}Mensuels`],
            ['savings', `${ico('🐷')}Épargne`],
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

      {sub === 'forecast' && renderForecast()}
      {sub === 'monthly' && renderMonthly()}
      {sub === 'savings' && renderSavings()}
      {sub === 'settings' && renderSettings()}

      {/* Edit Balance Modal */}
      <Modal open={balModal} title="Compte Courant" onClose={() => setBalModal(false)}>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Solde actuel</label>
            <input
              type="number"
              step="0.01"
              value={balVal}
              onChange={(ev) => setBalVal(ev.target.value)}
              className="life-input tabular-nums"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              onUpdate((prev) => ({
                ...prev,
                budget: { ...prev.budget, currentBalance: parseFloat(balVal) || 0 },
              }));
              setBalModal(false);
            }}
            className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            OK
          </button>
        </div>
      </Modal>

      {/* Edit Savings Modal */}
      <Modal open={savModal} title="Compte Épargne" onClose={() => setSavModal(false)}>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
              Solde épargne total
            </label>
            <input
              type="number"
              step="0.01"
              value={savVal}
              onChange={(ev) => setSavVal(ev.target.value)}
              className="life-input tabular-nums"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              onUpdate((prev) => ({
                ...prev,
                budget: { ...prev.budget, savingsBalance: parseFloat(savVal) || 0 },
              }));
              setSavModal(false);
            }}
            className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            OK
          </button>
        </div>
      </Modal>

      {/* Add Goal Modal */}
      <Modal open={goalModal} title="Nouvelle cagnotte" onClose={() => setGoalModal(false)}>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Nom</label>
            <input
              value={goalTitle}
              onChange={(ev) => setGoalTitle(ev.target.value)}
              placeholder="Ex: Permis, Vacances"
              className="life-input"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Actuel</label>
              <input
                type="number"
                value={goalCur}
                onChange={(ev) => setGoalCur(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Cible</label>
              <input
                type="number"
                value={goalTarget}
                onChange={(ev) => setGoalTarget(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!goalTitle.trim()) return;
              onUpdate((prev) => ({
                ...prev,
                budget: {
                  ...prev.budget,
                  goals: [
                    ...prev.budget.goals,
                    {
                      id: `cg_${Date.now()}`,
                      title: goalTitle.trim(),
                      current: parseFloat(goalCur) || 0,
                      target: parseFloat(goalTarget) || 100,
                    },
                  ],
                },
              }));
              setGoalModal(false);
            }}
            className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            Ajouter
          </button>
        </div>
      </Modal>

      {/* Add Operation / Recurring Modal */}
      <Modal
        open={opModal.open}
        title={opModal.isRec ? 'Nouveau mensuel fixe' : 'Nouvelle opération'}
        onClose={() => setOpModal((prev) => ({ ...prev, open: false }))}
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Intitulé</label>
            <input
              value={opTitle}
              onChange={(ev) => setOpTitle(ev.target.value)}
              placeholder={opModal.isRec ? 'Ex: Prêt auto, Épargne Livret A' : 'Ex: Courses, Prime'}
              className="life-input"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Montant</label>
              <input
                type="number"
                step="0.01"
                value={opAmount}
                onChange={(ev) => setOpAmount(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Type</label>
              <select
                value={opType}
                onChange={(ev) => setOpType(ev.target.value as BudgetOpType)}
                className="life-input"
              >
                <option value="expense">Dépense</option>
                <option value="fixed">Prêt / Charge fixe</option>
                <option value="saving">Épargne (alimente Livret)</option>
                <option value="income">Revenu (+)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Catégorie</label>
              <select
                value={opCat}
                onChange={(ev) => setOpCat(ev.target.value)}
                className="life-input"
              >
                <option>Besoins</option>
                <option>Prêt</option>
                <option>Envies</option>
                <option>Épargne</option>
                <option>Revenu</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Jour du mois
              </label>
              <input
                type="number"
                value={opDay}
                onChange={(ev) => setOpDay(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const a = parseFloat(opAmount);
              if (!opTitle.trim() || isNaN(a)) return;
              const listKey = opModal.isRec ? 'recurring' : 'items';
              const newOp: BudgetOperation = {
                id: `b_${Date.now()}`,
                title: opTitle.trim(),
                amount: a,
                type: opType,
                category: opCat,
                day: parseInt(opDay, 10) || 1,
                done: false,
              };
              onUpdate((prev) => ({
                ...prev,
                budget: { ...prev.budget, [listKey]: [...prev.budget[listKey], newOp] },
              }));
              setOpModal((prev) => ({ ...prev, open: false }));
            }}
            className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            Ajouter
          </button>
        </div>
      </Modal>

      {/* Add Subscription Modal */}
      <Modal open={subModal} title="Nouvel abonnement" onClose={() => setSubModal(false)}>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Nom</label>
            <input
              value={subName}
              onChange={(ev) => setSubName(ev.target.value)}
              className="life-input"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Prix</label>
              <input
                type="number"
                step="0.01"
                value={subPrice}
                onChange={(ev) => setSubPrice(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Cycle</label>
              <select
                value={subCycle}
                onChange={(ev) => setSubCycle(ev.target.value as 'monthly' | 'yearly')}
                className="life-input"
              >
                <option value="monthly">Mensuel</option>
                <option value="yearly">Annuel</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Jour</label>
              <input
                type="number"
                value={subDay}
                onChange={(ev) => setSubDay(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const p = parseFloat(subPrice);
              if (!subName.trim() || isNaN(p)) return;
              onUpdate((prev) => ({
                ...prev,
                budget: {
                  ...prev.budget,
                  subs: [
                    ...prev.budget.subs,
                    {
                      id: `sub_${Date.now()}`,
                      name: subName.trim(),
                      price: p,
                      cycle: subCycle,
                      day: parseInt(subDay, 10) || 1,
                      active: true,
                    },
                  ],
                },
              }));
              setSubModal(false);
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
