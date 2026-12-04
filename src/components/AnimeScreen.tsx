import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { ANIME_STATUSES, TIER_META } from '../data/defaults';
import type { AnimeSeenItem, AnimeStatus, AnimeTier, LifeOSState } from '../types';
import { copyTextSafe } from '../utils/nutrition';
import { SvgBarChart } from './Charts';
import { Modal } from './Modal';

type AnimeSubTab = 'tiers' | 'history' | 'pending' | 'watchlist';

interface AnimeScreenProps {
  state: LifeOSState;
  onUpdate: (updater: (prev: LifeOSState) => LifeOSState) => void;
  onToast: (msg: string) => void;
}

const STATUS_STYLE: Record<AnimeStatus, { bg: string; color: string; border: string }> = {
  Terminé: { bg: 'rgba(226,232,240,0.12)', color: '#e2e8f0', border: 'transparent' },
  'Pas Fini': { bg: 'rgba(248,113,113,0.16)', color: '#f87171', border: 'rgba(248,113,113,0.3)' },
  Commencé: { bg: 'rgba(251,146,60,0.16)', color: '#fb923c', border: 'rgba(251,146,60,0.3)' },
  'Anime en Attente': {
    bg: 'rgba(45,212,191,0.16)',
    color: '#2dd4bf',
    border: 'rgba(45,212,191,0.3)',
  },
  'Film en Attente': {
    bg: 'rgba(96,165,250,0.16)',
    color: '#60a5fa',
    border: 'rgba(96,165,250,0.3)',
  },
  'Film et Anime en Attente': {
    bg: 'rgba(192,132,252,0.16)',
    color: '#c084fc',
    border: 'rgba(192,132,252,0.3)',
  },
};

export const AnimeScreen: React.FC<AnimeScreenProps> = ({ state, onUpdate, onToast }) => {
  const [sub, setSub] = useState<AnimeSubTab>('tiers');
  const [search, setSearch] = useState('');

  const [editItem, setEditItem] = useState<AnimeSeenItem | null>(null);
  const [eaScore, setEaScore] = useState('');
  const [eaTier, setEaTier] = useState<AnimeTier>('S');
  const [eaStatus, setEaStatus] = useState<AnimeStatus>('Terminé');
  const [eaEp, setEaEp] = useState('0');
  const [eaEpTotal, setEaEpTotal] = useState('');

  const [addModal, setAddModal] = useState<{ open: boolean; watchId?: string }>({ open: false });
  const [aaName, setAaName] = useState('');
  const [aaScore, setAaScore] = useState('85');
  const [aaTier, setAaTier] = useState<AnimeTier>('S');
  const [aaDate, setAaDate] = useState('');
  const [aaStatus, setAaStatus] = useState<AnimeStatus>('Terminé');

  const [watchOpen, setWatchOpen] = useState(false);
  const [awName, setAwName] = useState('');
  const [awPlatform, setAwPlatform] = useState('Crunchyroll');

  const noE = state.settings.noEmojis;
  const ico = (em: string) => (noE ? '' : `${em} `);

  const seen = state.anime.seen;
  const q = search.toLowerCase();
  const avg = seen.length
    ? (seen.reduce((s, a) => s + (Number(a.score) || 0), 0) / seen.length).toFixed(1)
    : '—';

  const openEdit = (a: AnimeSeenItem) => {
    setEditItem(a);
    setEaScore(a.score !== null ? String(a.score) : '');
    setEaTier(a.tier);
    setEaStatus(a.status);
    setEaEp(String(a.ep || 0));
    setEaEpTotal(a.epTotal ? String(a.epTotal) : '');
  };

  const openAdd = (prefill = '', watchId?: string) => {
    const now = new Date();
    const defD = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(
      now.getFullYear()
    ).slice(-2)}`;
    setAaName(prefill);
    setAaScore('85');
    setAaTier('S');
    setAaDate(defD);
    setAaStatus('Terminé');
    setAddModal({ open: true, watchId });
  };

  const incEp = (id: string) => {
    let msg = '';
    onUpdate((prev) => ({
      ...prev,
      anime: {
        ...prev.anime,
        seen: prev.anime.seen.map((a) => {
          if (a.id !== id) return a;
          const nextEp = (a.ep || 0) + 1;
          msg = `${a.name} : Ép. ${nextEp}${a.epTotal ? `/${a.epTotal}` : ''}`;
          return { ...a, ep: nextEp };
        }),
      },
    }));
    if (msg) onToast(msg);
  };

  const renderStatus = (st: AnimeStatus) => {
    const s = STATUS_STYLE[st] || STATUS_STYLE['Terminé'];
    return (
      <span
        className="inline-block rounded-md border px-2 py-0.5 text-[11px] font-bold"
        style={{ backgroundColor: s.bg, color: s.color, borderColor: s.border }}
      >
        {st}
      </span>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {(
          [
            ['tiers', `${ico('🏆')}Tiers`],
            ['history', `${ico('📅')}Ordre`],
            ['pending', `${ico('⏳')}Attentes`],
            ['watchlist', `${ico('🍿')}À voir`],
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

      <div className="grid grid-cols-3 gap-2">
        <div className="life-card p-3">
          <div className="text-[11px] font-bold text-[var(--muted)]">Vus</div>
          <div className="mt-0.5 text-xl font-extrabold tabular-nums">{seen.length}</div>
        </div>
        <div className="life-card p-3">
          <div className="text-[11px] font-bold text-[var(--muted)]">Moyenne</div>
          <div
            className="mt-0.5 text-xl font-extrabold tabular-nums"
            style={{ color: 'var(--pastel-mint)' }}
          >
            {avg}
            <span className="text-xs font-bold">/100</span>
          </div>
        </div>
        <div className="life-card p-3">
          <div className="text-[11px] font-bold text-[var(--muted)]">À voir</div>
          <div
            className="mt-0.5 text-xl font-extrabold tabular-nums"
            style={{ color: 'var(--pastel-lav)' }}
          >
            {state.anime.watchlist.length}
          </div>
        </div>
      </div>

      <div className="flex gap-2">
        <input
          value={search}
          onChange={(ev) => setSearch(ev.target.value)}
          placeholder="Chercher un animé..."
          className="life-input"
        />
        <button
          type="button"
          onClick={() => openAdd()}
          className="min-h-[42px] shrink-0 rounded-xl px-4 text-xs font-extrabold whitespace-nowrap cursor-pointer"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
        >
          + Animé
        </button>
      </div>

      {sub === 'tiers' && (
        <div className="space-y-3">
          <div className="life-card p-4">
            <SvgBarChart
              labels={TIER_META.map((t) => t.key)}
              val1={TIER_META.map((t) => seen.filter((a) => a.tier === t.key).length)}
              col1={(i) => TIER_META[i].color}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {TIER_META.map((t) => {
              const l = seen
                .filter((a) => a.tier === t.key && a.name.toLowerCase().includes(q))
                .sort((a, b) => (b.score || 0) - (a.score || 0));
              return (
                <div key={t.key} className="life-card p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <strong className="text-sm font-extrabold" style={{ color: t.color }}>
                      {t.label}
                    </strong>
                    <span className="text-xs font-bold text-[var(--muted)] tabular-nums">
                      {l.length}
                    </span>
                  </div>
                  {l.length === 0 ? (
                    <div className="text-xs text-[var(--muted)]">Aucun</div>
                  ) : (
                    <div className="divide-y divide-[var(--border)]">
                      {l.map((a) => (
                        <div
                          key={a.id}
                          className="flex items-center justify-between gap-2 py-2.5 text-sm"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-bold">{a.name}</div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="text-[var(--muted)] tabular-nums">
                                {a.date || '—'}
                              </span>
                              {renderStatus(a.status)}
                              {a.status !== 'Terminé' && (
                                <span className="text-[var(--muted)] tabular-nums">
                                  Ép.{a.ep || 0}
                                  {a.epTotal ? `/${a.epTotal}` : ''}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {a.status !== 'Terminé' && (
                              <button
                                type="button"
                                onClick={() => incEp(a.id)}
                                className="min-h-[32px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 text-xs font-bold cursor-pointer"
                              >
                                +1
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(a)}
                              className="min-h-[32px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs font-bold tabular-nums cursor-pointer"
                            >
                              <strong>{a.score ?? '—'}</strong>/100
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
        </div>
      )}

      {sub === 'history' && (
        <div className="space-y-3">
          <div className="life-card divide-y divide-[var(--border)] p-4">
            {seen
              .filter((a) => a.name.toLowerCase().includes(q))
              .map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-bold tabular-nums">
                      {a.order}. {a.name}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-[var(--muted)] tabular-nums">
                        {a.date || '—'} · {a.tier}
                      </span>
                      {renderStatus(a.status)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEdit(a)}
                    className="min-h-[34px] shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs font-bold tabular-nums cursor-pointer"
                  >
                    {a.score ?? '—'}/100
                  </button>
                </div>
              ))}
          </div>
          <button
            type="button"
            onClick={() => {
              const lines = ['=== ANIMÉS ==='];
              TIER_META.forEach((t) => {
                const l = seen.filter((a) => a.tier === t.key);
                if (!l.length) return;
                lines.push(`\n${t.label}`);
                l.forEach((a) =>
                  lines.push(`- ${a.name} (${a.score ?? '—'}/100 | ${a.status})`)
                );
              });
              copyTextSafe(lines.join('\n')).then((ok) =>
                onToast(ok ? 'Liste copiée !' : 'Copie impossible')
              );
            }}
            className="min-h-[42px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
          >
            {ico('📋')}Copier ma liste
          </button>
        </div>
      )}

      {sub === 'pending' && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
          <div className="space-y-2.5">
            <div className="text-xs font-extrabold text-[var(--muted)]">
              Suites annoncées ({state.anime.toFinish.length})
            </div>
            {state.anime.toFinish.map((tf) => (
              <div key={tf.id} className="life-card flex items-center justify-between gap-2 p-3.5">
                <div>
                  <strong className="text-sm">{tf.name}</strong>
                  <div className="text-xs text-[var(--muted)]">
                    {tf.platforms.join(', ')} {tf.eta ? `· ${tf.eta}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdate((prev) => ({
                      ...prev,
                      anime: {
                        ...prev.anime,
                        toFinish: prev.anime.toFinish.filter((x) => x.id !== tf.id),
                      },
                    }))
                  }
                  className="min-h-[34px] shrink-0 rounded-lg px-3 text-xs font-extrabold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
                >
                  ✓ Fini
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-2.5">
            {(() => {
              const pend = seen.filter(
                (a) => a.status !== 'Terminé' && a.name.toLowerCase().includes(q)
              );
              return (
                <>
                  <div className="text-xs font-extrabold text-[var(--muted)]">
                    En cours / En attente ({pend.length})
                  </div>
                  {pend.map((a) => (
                    <div
                      key={a.id}
                      className="life-card flex items-center justify-between gap-2 p-3.5"
                    >
                      <div className="min-w-0">
                        <strong className="block truncate text-sm">{a.name}</strong>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                          {renderStatus(a.status)}
                          <span className="text-[var(--muted)] tabular-nums">
                            Ép. {a.ep || 0}
                            {a.epTotal ? `/${a.epTotal}` : ''}
                          </span>
                          <span className="text-[var(--muted)] tabular-nums">
                            {a.score ?? '—'}/100
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        <button
                          type="button"
                          onClick={() => incEp(a.id)}
                          className="min-h-[34px] rounded-lg px-2.5 text-xs font-extrabold cursor-pointer"
                          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
                        >
                          +1 ép
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(a)}
                          className="min-h-[34px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs font-bold cursor-pointer"
                        >
                          Éditer
                        </button>
                      </div>
                    </div>
                  ))}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {sub === 'watchlist' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setAwName('');
                setAwPlatform('Crunchyroll');
                setWatchOpen(true);
              }}
              className="min-h-[38px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3.5 text-xs font-bold cursor-pointer"
            >
              + À regarder
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {state.anime.watchlist
              .filter((w) => w.name.toLowerCase().includes(q))
              .map((w) => (
                <div key={w.id} className="life-card flex items-center justify-between gap-2 p-3.5">
                  <div>
                    <strong className="text-sm">{w.name}</strong>
                    <div className="text-xs text-[var(--muted)]">{w.platforms.join(', ')}</div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => openAdd(w.name, w.id)}
                      className="min-h-[34px] rounded-lg px-3 text-xs font-extrabold cursor-pointer"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
                    >
                      ✓ Vu
                    </button>
                    <button
                      type="button"
                      aria-label="Supprimer"
                      onClick={() =>
                        onUpdate((prev) => ({
                          ...prev,
                          anime: {
                            ...prev.anime,
                            watchlist: prev.anime.watchlist.filter((x) => x.id !== w.id),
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
              ))}
          </div>
        </div>
      )}

      {/* Edit Anime Modal */}
      <Modal
        open={Boolean(editItem)}
        title={editItem ? `Modifier ${editItem.name}` : ''}
        onClose={() => setEditItem(null)}
      >
        {editItem && (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Note /100 (indépendante)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={eaScore}
                onChange={(ev) => setEaScore(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Tier</label>
                <select
                  value={eaTier}
                  onChange={(ev) => setEaTier(ev.target.value as AnimeTier)}
                  className="life-input"
                >
                  {TIER_META.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.key}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Statut</label>
                <select
                  value={eaStatus}
                  onChange={(ev) => setEaStatus(ev.target.value as AnimeStatus)}
                  className="life-input"
                >
                  {ANIME_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                  Épisode actuel
                </label>
                <input
                  type="number"
                  min="0"
                  value={eaEp}
                  onChange={(ev) => setEaEp(ev.target.value)}
                  className="life-input tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                  Total épisodes
                </label>
                <input
                  type="number"
                  min="0"
                  value={eaEpTotal}
                  onChange={(ev) => setEaEpTotal(ev.target.value)}
                  placeholder="Ex: 24"
                  className="life-input tabular-nums"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdate((prev) => ({
                    ...prev,
                    anime: {
                      ...prev.anime,
                      seen: prev.anime.seen.filter((x) => x.id !== editItem.id),
                    },
                  }));
                  setEditItem(null);
                }}
                className="min-h-[42px] rounded-xl text-xs font-bold text-[var(--danger)] cursor-pointer"
                style={{ backgroundColor: 'color-mix(in srgb, var(--danger) 15%, transparent)' }}
              >
                Supprimer
              </button>
              <button
                type="button"
                onClick={() => {
                  const v = parseInt(eaScore, 10);
                  onUpdate((prev) => ({
                    ...prev,
                    anime: {
                      ...prev.anime,
                      seen: prev.anime.seen.map((x) =>
                        x.id === editItem.id
                          ? {
                              ...x,
                              score: isNaN(v) ? null : Math.max(0, Math.min(100, v)),
                              tier: eaTier,
                              status: eaStatus,
                              ep: parseInt(eaEp, 10) || 0,
                              epTotal: parseInt(eaEpTotal, 10) || null,
                            }
                          : x
                      ),
                    },
                  }));
                  setEditItem(null);
                }}
                className="min-h-[42px] rounded-xl text-xs font-extrabold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                OK
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Anime Modal */}
      <Modal
        open={addModal.open}
        title="Ajouter un animé vu"
        onClose={() => setAddModal({ open: false })}
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Nom</label>
            <input
              value={aaName}
              onChange={(ev) => setAaName(ev.target.value)}
              className="life-input"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Note /100
              </label>
              <input
                type="number"
                value={aaScore}
                onChange={(ev) => setAaScore(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Tier</label>
              <select
                value={aaTier}
                onChange={(ev) => setAaTier(ev.target.value as AnimeTier)}
                className="life-input"
              >
                {TIER_META.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.key}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Date</label>
              <input
                value={aaDate}
                onChange={(ev) => setAaDate(ev.target.value)}
                className="life-input tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Statut</label>
              <select
                value={aaStatus}
                onChange={(ev) => setAaStatus(ev.target.value as AnimeStatus)}
                className="life-input"
              >
                {ANIME_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!aaName.trim()) return;
              onUpdate((prev) => {
                const maxOrder = prev.anime.seen.reduce((a, b) => Math.max(a, b.order || 0), 0);
                return {
                  ...prev,
                  anime: {
                    ...prev.anime,
                    seen: [
                      ...prev.anime.seen,
                      {
                        id: `s_${Date.now()}`,
                        order: maxOrder + 1,
                        name: aaName.trim(),
                        score: parseInt(aaScore, 10) || 0,
                        tier: aaTier,
                        date: aaDate.trim(),
                        status: aaStatus,
                        ep: 0,
                      },
                    ],
                    watchlist: addModal.watchId
                      ? prev.anime.watchlist.filter((w) => w.id !== addModal.watchId)
                      : prev.anime.watchlist,
                  },
                };
              });
              setAddModal({ open: false });
            }}
            className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            Ajouter
          </button>
        </div>
      </Modal>

      {/* Add Watchlist Modal */}
      <Modal open={watchOpen} title="À regarder" onClose={() => setWatchOpen(false)}>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Nom</label>
            <input
              value={awName}
              onChange={(ev) => setAwName(ev.target.value)}
              className="life-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
              Plateforme
            </label>
            <input
              value={awPlatform}
              onChange={(ev) => setAwPlatform(ev.target.value)}
              className="life-input"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!awName.trim()) return;
              onUpdate((prev) => ({
                ...prev,
                anime: {
                  ...prev.anime,
                  watchlist: [
                    ...prev.anime.watchlist,
                    {
                      id: `w_${Date.now()}`,
                      name: awName.trim(),
                      platforms: [awPlatform.trim() || 'Streaming'],
                    },
                  ],
                },
              }));
              setWatchOpen(false);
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
