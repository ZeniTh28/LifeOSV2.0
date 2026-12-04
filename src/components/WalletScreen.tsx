import React, { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import type { LifeOSState, WalletDoc } from '../types';
import { walletDb } from '../utils/walletDb';
import { ConfirmState } from './ConfirmDialog';
import { Modal } from './Modal';

interface WalletScreenProps {
  state: LifeOSState;
  unlocked: boolean;
  onUnlockChange: (v: boolean) => void;
  onUpdate: (updater: (prev: LifeOSState) => LifeOSState) => void;
  onToast: (msg: string) => void;
  onConfirm: (cfg: ConfirmState) => void;
}

export const WalletScreen: React.FC<WalletScreenProps> = ({
  state,
  unlocked,
  onUnlockChange,
  onUpdate,
  onToast,
  onConfirm,
}) => {
  const [pinEntry, setPinEntry] = useState('');
  const [docs, setDocs] = useState<WalletDoc[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [cat, setCat] = useState('CNI');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [frontImg, setFrontImg] = useState<string | null>(null);
  const [backImg, setBackImg] = useState<string | null>(null);
  const [viewDoc, setViewDoc] = useState<WalletDoc | null>(null);

  const refreshDocs = async () => {
    const all = await walletDb.all();
    setDocs(all);
  };

  useEffect(() => {
    if (unlocked) {
      refreshDocs().catch(() => {});
    }
  }, [unlocked]);

  const tapPin = (k: string) => {
    let next = pinEntry;
    if (k === 'C') next = '';
    else if (k === '⌫') next = next.slice(0, -1);
    else if (next.length < 4) next += k;

    if (next.length === 4) {
      if (!state.settings.walletPin) {
        onUpdate((prev) => ({
          ...prev,
          settings: { ...prev.settings, walletPin: next },
        }));
        onUnlockChange(true);
        setPinEntry('');
        onToast('Code PIN enregistré !');
      } else if (next === state.settings.walletPin) {
        onUnlockChange(true);
        setPinEntry('');
      } else {
        setPinEntry('');
        onToast('Code PIN incorrect');
      }
      return;
    }
    setPinEntry(next);
  };

  const compressWalletImg = (file: File | undefined, slot: 'front' | 'back') => {
    if (!file) return;
    const r = new FileReader();
    r.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const max = 1100;
        const ratio = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = img.width * ratio;
        cv.height = img.height * ratio;
        cv.getContext('2d')?.drawImage(img, 0, 0, cv.width, cv.height);
        const dataUrl = cv.toDataURL('image/jpeg', 0.8);
        if (slot === 'front') setFrontImg(dataUrl);
        else setBackImg(dataUrl);
      };
      img.src = String(ev.target?.result || '');
    };
    r.readAsDataURL(file);
  };

  if (!unlocked) {
    const isSetup = !state.settings.walletPin;
    return (
      <div className="life-card mx-auto max-w-sm px-4 py-7 text-center">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--surface-2)]">
          <Lock className="h-5 w-5" style={{ color: 'var(--accent)' }} />
        </div>
        <div className="text-lg font-extrabold">
          {isSetup ? 'Créer ton Code PIN (4 chiffres)' : 'Portefeuille verrouillé'}
        </div>
        <div className="mt-1 text-xs text-[var(--muted)]">
          {isSetup
            ? 'Protège tes papiers (CNI, Permis, Carte Grise...)'
            : 'Entre ton code à 4 chiffres'}
        </div>
        <div className="my-5 flex justify-center gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-3.5 w-3.5 rounded-full border-2"
              style={{
                borderColor: 'var(--accent)',
                backgroundColor: pinEntry.length > i ? 'var(--accent)' : 'transparent',
              }}
            />
          ))}
        </div>
        <div className="mx-auto grid max-w-[240px] grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => tapPin(k)}
              className="min-h-[52px] rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] text-lg font-extrabold tabular-nums transition-transform active:scale-95 cursor-pointer"
            >
              {k}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setCat('CNI');
            setTitle('');
            setNote('');
            setFrontImg(null);
            setBackImg(null);
            setAddOpen(true);
          }}
          className="min-h-[42px] flex-1 rounded-xl px-4 text-xs font-extrabold whitespace-nowrap cursor-pointer"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
        >
          + Ajouter un papier
        </button>
        <button
          type="button"
          onClick={() => {
            onUpdate((prev) => ({
              ...prev,
              settings: { ...prev.settings, walletPin: '' },
            }));
            onUnlockChange(false);
            setPinEntry('');
          }}
          className="min-h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3.5 text-xs font-bold cursor-pointer"
        >
          Changer PIN
        </button>
        <button
          type="button"
          onClick={() => {
            onUnlockChange(false);
            setPinEntry('');
          }}
          className="min-h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3.5 text-xs font-bold cursor-pointer"
        >
          Verrouiller
        </button>
      </div>

      {docs.length === 0 ? (
        <div className="life-card p-4 text-sm text-[var(--muted)]">
          Aucun document enregistré. Tes photos restent 100% locales sur ton appareil.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {docs.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setViewDoc(d)}
              className="life-card flex items-center justify-between gap-3 p-4 text-left transition-colors hover:border-[var(--accent)] cursor-pointer"
            >
              <div className="min-w-0">
                <strong className="block truncate text-sm font-extrabold">
                  {d.cat} — {d.title}
                </strong>
                <div className="text-xs text-[var(--muted)]">
                  {d.note || 'Appuyer pour afficher'}
                </div>
              </div>
              <span className="shrink-0 text-xs font-bold text-[var(--muted)]">
                {d.front && d.back ? 'Recto+Verso' : '1 face'}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Add Document Modal */}
      <Modal open={addOpen} title="Ajouter un papier" onClose={() => setAddOpen(false)}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Type</label>
              <select
                value={cat}
                onChange={(ev) => setCat(ev.target.value)}
                className="life-input"
              >
                <option>CNI</option>
                <option>Permis</option>
                <option>Carte Grise</option>
                <option>Carte Vitale</option>
                <option>Assurance / Mutuelle</option>
                <option>Passeport</option>
                <option>Autre</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Nom</label>
              <input
                value={title}
                onChange={(ev) => setTitle(ev.target.value)}
                placeholder="Ex: Ma CNI"
                className="life-input"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
              Note / N° / Expiration (optionnel)
            </label>
            <input
              value={note}
              onChange={(ev) => setNote(ev.target.value)}
              placeholder="Ex: Valable jusqu'en 2031"
              className="life-input"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">Recto</label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex min-h-[40px] items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer">
                Caméra
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(ev) => compressWalletImg(ev.target.files?.[0], 'front')}
                />
              </label>
              <label className="flex min-h-[40px] items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer">
                Galerie
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(ev) => compressWalletImg(ev.target.files?.[0], 'front')}
                />
              </label>
            </div>
            {frontImg && (
              <img
                src={frontImg}
                alt="Recto"
                className="mt-2 max-h-36 w-full rounded-lg object-contain"
              />
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[var(--muted)]">
              Verso (optionnel)
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex min-h-[40px] items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer">
                Caméra
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(ev) => compressWalletImg(ev.target.files?.[0], 'back')}
                />
              </label>
              <label className="flex min-h-[40px] items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-bold cursor-pointer">
                Galerie
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(ev) => compressWalletImg(ev.target.files?.[0], 'back')}
                />
              </label>
            </div>
            {backImg && (
              <img
                src={backImg}
                alt="Verso"
                className="mt-2 max-h-36 w-full rounded-lg object-contain"
              />
            )}
          </div>

          <button
            type="button"
            onClick={async () => {
              if (!frontImg && !backImg) {
                onToast('Ajoute au moins une photo.');
                return;
              }
              await walletDb.put({
                id: `doc_${Date.now()}`,
                cat,
                title: title.trim() || cat,
                note: note.trim(),
                front: frontImg,
                back: backImg,
              });
              await refreshDocs();
              setAddOpen(false);
              onToast('Document enregistré en sécurité !');
            }}
            className="min-h-[44px] w-full rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            Enregistrer dans le coffre
          </button>
        </div>
      </Modal>

      {/* View Document Modal */}
      <Modal
        open={Boolean(viewDoc)}
        title={viewDoc ? `${viewDoc.cat} — ${viewDoc.title}` : ''}
        onClose={() => setViewDoc(null)}
      >
        {viewDoc && (
          <div className="space-y-3">
            {viewDoc.note && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                {viewDoc.note}
              </div>
            )}
            {viewDoc.front && (
              <div>
                <div className="mb-1 text-xs text-[var(--muted)]">Recto</div>
                <img src={viewDoc.front} alt="Recto" className="w-full rounded-xl" />
              </div>
            )}
            {viewDoc.back && (
              <div>
                <div className="mb-1 text-xs text-[var(--muted)]">Verso</div>
                <img src={viewDoc.back} alt="Verso" className="w-full rounded-xl" />
              </div>
            )}
            <button
              type="button"
              onClick={() =>
                onConfirm({
                  title: 'Supprimer ce papier',
                  message: `Supprimer définitivement "${viewDoc.title}" du coffre local ?`,
                  confirmLabel: 'Supprimer',
                  danger: true,
                  onConfirm: () => {
                    walletDb.del(viewDoc.id).then(() => {
                      setViewDoc(null);
                      refreshDocs();
                    });
                  },
                })
              }
              className="min-h-[44px] w-full rounded-xl text-sm font-bold text-[var(--danger)] cursor-pointer"
              style={{ backgroundColor: 'color-mix(in srgb, var(--danger) 15%, transparent)' }}
            >
              Supprimer
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
};
