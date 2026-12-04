import React, { useState } from 'react';
import { Calendar, Trash2 } from 'lucide-react';
import { DAYS } from '../data/defaults';
import type { LifeOSState } from '../types';
import { Modal } from './Modal';

type PlanningSubTab = 'week' | 'settings';

interface PlanningScreenProps {
  state: LifeOSState;
  onUpdate: (updater: (prev: LifeOSState) => LifeOSState) => void;
}

function buildPlanGCalUrl(title: string, dayIdx: number, timeStr: string): string {
  const now = new Date();
  const curD = (now.getDay() + 6) % 7;
  const diff = (dayIdx - curD + 7) % 7;
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  const pad = (n: number) => String(n).padStart(2, '0');
  const [hh, mm] = (timeStr || '09:00').split(':');
  const d = `${target.getFullYear()}${pad(target.getMonth() + 1)}${pad(target.getDate())}`;
  const h1 = pad(Number(hh) || 9);
  const h2 = pad(((Number(hh) || 9) + 1) % 24);
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
    title
  )}&dates=${d}T${h1}${mm || '00'}00/${d}T${h2}${mm || '00'}00`;
}

function buildReminderGCalUrl(title: string, hour: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const now = new Date();
  const d = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
    title
  )}&dates=${d}T${pad(hour)}0000/${d}T${pad(hour)}1500&recur=RRULE:FREQ=DAILY`;
}

export const PlanningScreen: React.FC<PlanningScreenProps> = ({ state, onUpdate }) => {
  const [sub, setSub] = useState<PlanningSubTab>('week');
  const [planModalDay, setPlanModalDay] = useState<number | null>(null);
  const [plTime, setPlTime] = useState('18:00');
  const [plTitle, setPlTitle] = useState('');
  const [plCat, setPlCat] = useState('Boulot');

  const [remModalOpen, setRemModalOpen] = useState(false);
  const [rmText, setRmText] = useState('');
  const [rmStart, setRmStart] = useState('17');
  const [rmEnd, setRmEnd] = useState('21');

  const noE = state.settings.noEmojis;
  const ico = (em: string) => (noE ? '' : `${em} `);
  const todayIdx = (new Date().getDay() + 6) % 7;
  const vm = state.planning.viewMode || 'list';

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {(
          [
            ['week', `${ico('📅')}Semaine`],
            ['settings', `${ico('⚙️')}Rappels`],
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

      {sub === 'week' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setPlTime('18:00');
                setPlTitle('');
                setPlCat('Boulot');
                setPlanModalDay(todayIdx);
              }}
              className="min-h-[40px] flex-1 rounded-xl px-4 text-xs font-extrabold whitespace-nowrap cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              + Créneau
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdate((prev) => ({
                  ...prev,
                  planning: { ...prev.planning, viewMode: 'list' },
                }))
              }
              className="min-h-[40px] rounded-xl px-3.5 text-xs font-bold whitespace-nowrap cursor-pointer"
              style={
                vm === 'list'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }
                  : {
                      backgroundColor: 'var(--surface-2)',
                      color: 'var(--text)',
                      border: '1px solid var(--border)',
                    }
              }
            >
              Liste
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdate((prev) => ({
                  ...prev,
                  planning: { ...prev.planning, viewMode: 'grid' },
                }))
              }
              className="min-h-[40px] rounded-xl px-3.5 text-xs font-bold whitespace-nowrap cursor-pointer"
              style={
                vm === 'grid'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }
                  : {
                      backgroundColor: 'var(--surface-2)',
                      color: 'var(--text)',
                      border: '1px solid var(--border)',
                    }
              }
            >
              Emploi du temps
            </button>
          </div>

          {vm === 'list' ? (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {DAYS.map((dName, i) => {
                const isToday = i === todayIdx;
                const items = state.planning.items
                  .filter((p) => p.day === i)
                  .sort((a, b) => (a.time || '').localeCompare(b.time || ''));
                return (
                  <div
                    key={dName}
                    className="life-card p-3.5"
                    style={{ borderColor: isToday ? 'var(--accent)' : 'var(--border)' }}
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <strong className="text-sm font-extrabold">
                        {dName}
                        {isToday && (
                          <span
                            className="ml-2 text-xs font-bold"
                            style={{ color: 'var(--accent)' }}
                          >
                            · Aujourd'hui
                          </span>
                        )}
                      </strong>
                      <button
                        type="button"
                        onClick={() => {
                          setPlTime('18:00');
                          setPlTitle('');
                          setPlCat('Boulot');
                          setPlanModalDay(i);
                        }}
                        className="min-h-[32px] min-w-[32px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                    {items.length === 0 ? (
                      <div className="text-xs text-[var(--muted)]">Libre</div>
                    ) : (
                      <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                        {items.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 py-2 text-xs"
                          >
                            <span className="min-w-0 truncate">
                              <strong className="tabular-nums">{p.time || ''}</strong> {p.title}{' '}
                              <span className="text-[var(--muted)]">· {p.cat}</span>
                            </span>
                            <div className="flex shrink-0 gap-1">
                              <a
                                href={buildPlanGCalUrl(p.title, i, p.time || '09:00')}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 text-[11px] font-bold text-[var(--text)] no-underline"
                              >
                                <Calendar className="h-3 w-3" />
                                Agenda
                              </a>
                              <button
                                type="button"
                                aria-label="Supprimer"
                                onClick={() =>
                                  onUpdate((prev) => ({
                                    ...prev,
                                    planning: {
                                      ...prev.planning,
                                      items: prev.planning.items.filter((x) => x.id !== p.id),
                                    },
                                  }))
                                }
                                className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-[var(--danger)] cursor-pointer"
                                style={{
                                  backgroundColor:
                                    'color-mix(in srgb, var(--danger) 14%, transparent)',
                                }}
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div>
              <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                <div
                  className="grid min-w-[660px] text-xs"
                  style={{ gridTemplateColumns: '44px repeat(7, minmax(88px, 1fr))' }}
                >
                  <div className="sticky top-0 border-b border-[var(--border)] bg-[var(--surface-2)] p-2 text-center font-extrabold">
                    H
                  </div>
                  {DAYS.map((d, i) => (
                    <div
                      key={d}
                      className="sticky top-0 border-b border-[var(--border)] bg-[var(--surface-2)] p-2 text-center font-extrabold"
                      style={{ color: i === todayIdx ? 'var(--accent)' : undefined }}
                    >
                      {d}
                    </div>
                  ))}
                  {Array.from({ length: 16 }, (_, k) => k + 7).map((hr) => (
                    <React.Fragment key={hr}>
                      <div className="border-b border-r border-[var(--border)] p-1.5 text-right font-bold text-[var(--muted)] tabular-nums">
                        {String(hr).padStart(2, '0')}h
                      </div>
                      {DAYS.map((_, di) => {
                        const evs = state.planning.items.filter(
                          (p) =>
                            p.day === di && parseInt((p.time || '09').split(':')[0], 10) === hr
                        );
                        return (
                          <div
                            key={`${hr}-${di}`}
                            className="min-h-[38px] border-b border-r border-[var(--border)] p-1"
                          >
                            {evs.map((ev) => (
                              <a
                                key={ev.id}
                                href={buildPlanGCalUrl(ev.title, di, ev.time || '09:00')}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mb-1 block rounded-md border px-1.5 py-1 text-[11px] font-bold text-[var(--text)] no-underline"
                                style={{
                                  backgroundColor:
                                    'color-mix(in srgb, var(--accent) 18%, var(--surface-2))',
                                  borderColor: 'color-mix(in srgb, var(--accent) 45%, var(--border))',
                                }}
                              >
                                {ev.time} {ev.title}
                              </a>
                            ))}
                          </div>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </div>
              <div className="mt-2 text-xs text-[var(--muted)]">
                Appuie sur un bloc pour l'envoyer dans Google Agenda.
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => {
              setRmText('');
              setRmStart('17');
              setRmEnd('21');
              setRemModalOpen(true);
            }}
            className="min-h-[42px] w-full rounded-xl text-xs font-extrabold cursor-pointer sm:w-auto sm:px-6"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            + Nouveau rappel Accueil
          </button>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {state.planning.reminders.map((r) => (
              <div key={r.id} className="life-card flex items-center justify-between gap-2 p-3.5">
                <div>
                  <strong className="text-sm">{r.text}</strong>
                  <div className="text-xs text-[var(--muted)] tabular-nums">
                    Affiché sur l'Accueil de {r.startH}h à {r.endH}h
                  </div>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <a
                    href={buildReminderGCalUrl(r.text, r.startH)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs font-bold text-[var(--text)] no-underline"
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    Agenda
                  </a>
                  <button
                    type="button"
                    aria-label="Supprimer"
                    onClick={() =>
                      onUpdate((prev) => ({
                        ...prev,
                        planning: {
                          ...prev.planning,
                          reminders: prev.planning.reminders.filter((x) => x.id !== r.id),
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
      )}

      {/* Add Plan Modal */}
      <Modal
        open={planModalDay !== null}
        title="Ajouter au planning"
        onClose={() => setPlanModalDay(null)}
      >
        {planModalDay !== null && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Jour</label>
                <select
                  value={planModalDay}
                  onChange={(ev) => setPlanModalDay(Number(ev.target.value))}
                  className="life-input"
                >
                  {DAYS.map((n, i) => (
                    <option key={n} value={i}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Heure</label>
                <input
                  type="time"
                  value={plTime}
                  onChange={(ev) => setPlTime(ev.target.value)}
                  className="life-input"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Titre</label>
              <input
                value={plTitle}
                onChange={(ev) => setPlTitle(ev.target.value)}
                placeholder="Ex: Boulot, Séance PEC, RDV"
                className="life-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Catégorie</label>
              <select
                value={plCat}
                onChange={(ev) => setPlCat(ev.target.value)}
                className="life-input"
              >
                <option>Boulot</option>
                <option>Sport</option>
                <option>Perso</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!plTitle.trim()) return;
                onUpdate((prev) => ({
                  ...prev,
                  planning: {
                    ...prev.planning,
                    items: [
                      ...prev.planning.items,
                      {
                        id: `pl_${Date.now()}`,
                        day: planModalDay,
                        time: plTime,
                        title: plTitle.trim(),
                        cat: plCat,
                      },
                    ],
                  },
                }));
                setPlanModalDay(null);
              }}
              className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              Ajouter
            </button>
          </div>
        )}
      </Modal>

      {/* Add Reminder Modal */}
      <Modal
        open={remModalOpen}
        title="Nouveau rappel"
        onClose={() => setRemModalOpen(false)}
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
              Texte du rappel
            </label>
            <input
              value={rmText}
              onChange={(ev) => setRmText(ev.target.value)}
              placeholder="Ex: Pense à ton shaker"
              className="life-input"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Heure début (0-23)
              </label>
              <input
                type="number"
                min="0"
                max="23"
                value={rmStart}
                onChange={(ev) => setRmStart(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Heure fin (0-23)
              </label>
              <input
                type="number"
                min="0"
                max="23"
                value={rmEnd}
                onChange={(ev) => setRmEnd(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!rmText.trim()) return;
              onUpdate((prev) => ({
                ...prev,
                planning: {
                  ...prev.planning,
                  reminders: [
                    ...prev.planning.reminders,
                    {
                      id: `rm_${Date.now()}`,
                      text: rmText.trim(),
                      startH: Number(rmStart) || 0,
                      endH: Number(rmEnd) || 23,
                      days: [0, 1, 2, 3, 4, 5, 6],
                    },
                  ],
                },
              }));
              setRemModalOpen(false);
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
