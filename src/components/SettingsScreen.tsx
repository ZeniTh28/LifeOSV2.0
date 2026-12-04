import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Download, Upload } from 'lucide-react';
import { ALL_APPS, APP_KEY, DEFAULT_STATE, THEME_LIST } from '../data/defaults';
import type { AppKey, LifeOSState, TextSize } from '../types';
import { copyTextSafe } from '../utils/nutrition';
import { ensureDefaults } from '../utils/storage';
import { ConfirmState } from './ConfirmDialog';
import { Modal } from './Modal';

interface SettingsScreenProps {
  state: LifeOSState;
  onUpdate: (updater: (prev: LifeOSState) => LifeOSState) => void;
  onToast: (msg: string) => void;
  onConfirm: (cfg: ConfirmState) => void;
}

const ACCENT_PRESETS = [
  '#a7f3d0',
  '#fbcfe8',
  '#bef264',
  '#67e8f9',
  '#ddd6fe',
  '#fed7aa',
  '#fde68a',
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  state,
  onUpdate,
  onToast,
  onConfirm,
}) => {
  const [exportOpen, setExportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importStr, setImportStr] = useState('');

  const s = state.settings;
  const backupJson = exportOpen ? JSON.stringify(state) : '';

  const toggleNavTab = (k: AppKey) => {
    const exists = s.navTabs.includes(k);
    if (exists && s.navTabs.length <= 1) {
      onToast('Garde au moins 1 onglet !');
      return;
    }
    if (!exists && s.navTabs.length >= 4) {
      onToast('Max 4 onglets dans la barre du bas !');
      return;
    }
    onUpdate((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        navTabs: exists
          ? prev.settings.navTabs.filter((x) => x !== k)
          : [...prev.settings.navTabs, k],
      },
    }));
  };

  const moveNavTab = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= s.navTabs.length) return;
    onUpdate((prev) => {
      const next = [...prev.settings.navTabs];
      [next[idx], next[j]] = [next[j], next[idx]];
      return { ...prev, settings: { ...prev.settings, navTabs: next } };
    });
  };

  const moveHomeBlock = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= s.homeBlocks.length) return;
    onUpdate((prev) => {
      const next = [...prev.settings.homeBlocks];
      [next[idx], next[j]] = [next[j], next[idx]];
      return { ...prev, settings: { ...prev.settings, homeBlocks: next } };
    });
  };

  const handleRestore = (raw: string) => {
    try {
      const parsed = ensureDefaults(JSON.parse(raw.trim()));
      onUpdate(() => parsed);
      setImportOpen(false);
      setImportStr('');
      onToast('Sauvegarde restaurée !');
    } catch {
      onToast('Sauvegarde JSON invalide.');
    }
  };

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifeos-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('Fichier téléchargé !');
  };

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
      <div className="life-card space-y-4 p-4">
        <div>
          <div className="mb-2.5 text-xs font-extrabold text-[var(--muted)]">
            Onglets du bas (cocher + ordre)
          </div>
          <div className="mb-3 flex flex-wrap gap-2">
            {(Object.entries(ALL_APPS) as Array<[AppKey, (typeof ALL_APPS)[AppKey]]>).map(
              ([k, v]) => {
                const on = s.navTabs.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => toggleNavTab(k)}
                    className="min-h-[36px] rounded-xl border px-3 text-xs font-bold cursor-pointer"
                    style={
                      on
                        ? {
                            backgroundColor:
                              'color-mix(in srgb, var(--pastel-mint) 18%, transparent)',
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
                    {v.lbl}
                  </button>
                );
              }
            )}
          </div>

          <div className="divide-y divide-[var(--border)]">
            {s.navTabs.map((k, i) => (
              <div key={k} className="flex items-center justify-between py-2 text-xs">
                <span>
                  {i + 1}. <strong>{ALL_APPS[k]?.lbl || k}</strong>
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    aria-label="Monter"
                    onClick={() => moveNavTab(i, -1)}
                    className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Descendre"
                    onClick={() => moveNavTab(i, 1)}
                    className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-[var(--border)] pt-3">
          <div className="mb-2 text-xs font-extrabold text-[var(--muted)]">
            Personnaliser l'Accueil
          </div>
          <div className="divide-y divide-[var(--border)]">
            {s.homeBlocks.map((b, i) => (
              <div key={b.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                <span>{b.lbl}</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate((prev) => ({
                        ...prev,
                        settings: {
                          ...prev.settings,
                          homeBlocks: prev.settings.homeBlocks.map((blk, idx) =>
                            idx === i ? { ...blk, show: !blk.show } : blk
                          ),
                        },
                      }))
                    }
                    className="min-h-[32px] rounded-lg px-2.5 text-xs font-bold cursor-pointer"
                    style={
                      b.show
                        ? { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }
                        : {
                            backgroundColor: 'var(--surface-2)',
                            color: 'var(--text)',
                            border: '1px solid var(--border)',
                          }
                    }
                  >
                    {b.show ? 'Affiché' : 'Caché'}
                  </button>
                  <button
                    type="button"
                    aria-label="Monter"
                    onClick={() => moveHomeBlock(i, -1)}
                    className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Descendre"
                    onClick={() => moveHomeBlock(i, 1)}
                    className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-[var(--border)] pt-3">
            <div>
              <strong className="text-xs">Éviter doublons sur Accueil</strong>
              <div className="text-[11px] text-[var(--muted)]">
                Cache les applis déjà en bas
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdate((prev) => ({
                  ...prev,
                  settings: {
                    ...prev.settings,
                    hideNavCardsOnHome: !prev.settings.hideNavCardsOnHome,
                  },
                }))
              }
              className="min-h-[34px] rounded-lg px-3 text-xs font-bold cursor-pointer"
              style={
                s.hideNavCardsOnHome
                  ? { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }
                  : {
                      backgroundColor: 'var(--surface-2)',
                      color: 'var(--text)',
                      border: '1px solid var(--border)',
                    }
              }
            >
              {s.hideNavCardsOnHome ? 'Oui' : 'Non'}
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="life-card space-y-3 p-4">
          <div className="text-xs font-extrabold text-[var(--muted)]">Thème & Apparence</div>
          <div className="grid grid-cols-2 gap-2">
            {THEME_LIST.map((th) => (
              <button
                key={th.id}
                type="button"
                onClick={() =>
                  onUpdate((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, theme: th.id, accent: th.acc },
                  }))
                }
                className="min-h-[40px] rounded-xl px-3 text-xs font-bold cursor-pointer"
                style={
                  s.theme === th.id
                    ? { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }
                    : {
                        backgroundColor: 'var(--surface-2)',
                        color: 'var(--text)',
                        border: '1px solid var(--border)',
                      }
                }
              >
                {th.name}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {ACCENT_PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Couleur ${c}`}
                onClick={() =>
                  onUpdate((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, accent: c },
                  }))
                }
                className="h-8 w-8 rounded-lg cursor-pointer"
                style={{
                  backgroundColor: c,
                  border: s.accent === c ? '2px solid var(--text)' : '2px solid transparent',
                }}
              />
            ))}
            <input
              type="color"
              value={s.accent}
              onChange={(ev) =>
                onUpdate((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, accent: ev.target.value },
                }))
              }
              className="h-8 w-11 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--bg)] p-0.5"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Taille texte
              </label>
              <select
                value={s.textSize}
                onChange={(ev) =>
                  onUpdate((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, textSize: ev.target.value as TextSize },
                  }))
                }
                className="life-input"
              >
                <option value="compact">Compact</option>
                <option value="normal">Normal</option>
                <option value="large">Grand</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
                Arrondi cartes
              </label>
              <select
                value={s.cardRadius}
                onChange={(ev) =>
                  onUpdate((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, cardRadius: Number(ev.target.value) },
                  }))
                }
                className="life-input"
              >
                <option value={8}>Carré (8px)</option>
                <option value={16}>Doux (16px)</option>
                <option value={24}>Rond (24px)</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border)] pt-3">
            <strong className="text-xs">Afficher les emojis</strong>
            <button
              type="button"
              onClick={() =>
                onUpdate((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, noEmojis: !prev.settings.noEmojis },
                }))
              }
              className="min-h-[34px] rounded-lg px-3 text-xs font-bold cursor-pointer"
              style={
                !s.noEmojis
                  ? { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }
                  : {
                      backgroundColor: 'var(--surface-2)',
                      color: 'var(--text)',
                      border: '1px solid var(--border)',
                    }
              }
            >
              {!s.noEmojis ? 'Avec emojis' : 'Sans emojis'}
            </button>
          </div>
        </div>

        <div className="life-card space-y-2.5 p-4">
          <div className="text-sm font-extrabold">LifeOS — Sauvegarde locale</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              <Download className="h-3.5 w-3.5" />
              Sauvegarder
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Restaurer
            </button>
          </div>
          <button
            type="button"
            onClick={() =>
              onConfirm({
                title: "Réinitialiser l'application",
                message:
                  'Effacer toutes tes données locales (repas, budget, muscu, animés, planning) et revenir aux valeurs par défaut ?',
                confirmLabel: 'Tout réinitialiser',
                danger: true,
                onConfirm: () => {
                  localStorage.removeItem(APP_KEY);
                  onUpdate(() => JSON.parse(JSON.stringify(DEFAULT_STATE)));
                  onToast('Application réinitialisée.');
                },
              })
            }
            className="min-h-[42px] w-full rounded-xl text-xs font-bold text-[var(--danger)] cursor-pointer"
            style={{ backgroundColor: 'color-mix(in srgb, var(--danger) 15%, transparent)' }}
          >
            Réinitialiser l'appli
          </button>
        </div>
      </div>

      {/* Export Modal */}
      <Modal open={exportOpen} title="Sauvegarder LifeOS" onClose={() => setExportOpen(false)}>
        <div className="space-y-3">
          <p className="text-xs text-[var(--muted)]">
            Copie, partage ou télécharge ta sauvegarde JSON complète :
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                copyTextSafe(backupJson).then((ok) =>
                  onToast(ok ? 'Sauvegarde copiée !' : 'Sélectionne le texte manuellement')
                )
              }
              className="min-h-[40px] rounded-xl text-xs font-extrabold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              📋 Copier tout
            </button>
            <button
              type="button"
              onClick={downloadJson}
              className="min-h-[40px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
            >
              💾 Télécharger .json
            </button>
          </div>
          <textarea
            rows={5}
            readOnly
            value={backupJson}
            onFocus={(ev) => ev.target.select()}
            className="life-input font-mono-num text-xs"
          />
        </div>
      </Modal>

      {/* Import Modal */}
      <Modal
        open={importOpen}
        title="Restaurer une sauvegarde"
        onClose={() => setImportOpen(false)}
      >
        <div className="space-y-3">
          <label className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            Importer un fichier .json
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(ev) => {
                const file = ev.target.files?.[0];
                if (!file) return;
                const r = new FileReader();
                r.onload = (e) => handleRestore(String(e.target?.result || ''));
                r.readAsText(file);
              }}
            />
          </label>
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
              Ou colle ici le texte JSON de ta sauvegarde
            </label>
            <textarea
              rows={6}
              value={importStr}
              onChange={(ev) => setImportStr(ev.target.value)}
              placeholder='{"settings":...}'
              className="life-input font-mono-num text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => handleRestore(importStr)}
            className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            Restaurer mes données
          </button>
        </div>
      </Modal>
    </div>
  );
};
