import React from 'react';
import { Modal } from './Modal';

export interface ConfirmState {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
}

interface ConfirmDialogProps {
  state: ConfirmState | null;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ state, onClose }) => {
  if (!state) return null;
  return (
    <Modal open={Boolean(state)} title={state.title} onClose={onClose}>
      <p className="mb-4 text-sm text-[var(--muted)]">{state.message}</p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-sm font-bold text-[var(--text)] cursor-pointer"
        >
          Annuler
        </button>
        <button
          type="button"
          onClick={() => {
            state.onConfirm();
            onClose();
          }}
          className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-bold cursor-pointer"
          style={
            state.danger
              ? {
                  backgroundColor: 'color-mix(in srgb, var(--danger) 18%, transparent)',
                  color: 'var(--danger)',
                  border: '1px solid color-mix(in srgb, var(--danger) 40%, transparent)',
                }
              : {
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-text)',
                }
          }
        >
          {state.confirmLabel || 'Confirmer'}
        </button>
      </div>
    </Modal>
  );
};
