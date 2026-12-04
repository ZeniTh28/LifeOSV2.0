import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Home, Palette } from 'lucide-react';
import { AnimeScreen } from './components/AnimeScreen';
import { BudgetScreen } from './components/BudgetScreen';
import { ConfirmDialog, ConfirmState } from './components/ConfirmDialog';
import { LauncherScreen } from './components/LauncherScreen';
import { MealsScreen } from './components/MealsScreen';
import { MuscuScreen } from './components/MuscuScreen';
import { PlanningScreen } from './components/PlanningScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { WalletScreen } from './components/WalletScreen';
import { ALL_APPS } from './data/defaults';
import type { AppKey, LifeOSState, ScreenId } from './types';
import { loadState, saveState } from './utils/storage';

const SCREEN_TITLES: Record<ScreenId, { plain: string; emoji: string }> = {
  launcher: { plain: 'LifeOS', emoji: 'LifeOS' },
  meals: { plain: 'Repas & Macros', emoji: '🍽️ Repas & Macros' },
  budget: { plain: 'Budget & Épargne', emoji: '💳 Budget & Épargne' },
  muscu: { plain: 'Muscu & Corps', emoji: '🏋️ Muscu & Corps' },
  planning: { plain: 'Planning', emoji: '📅 Planning' },
  wallet: { plain: 'Portefeuille', emoji: '🪪 Portefeuille' },
  anime: { plain: 'Animés', emoji: '🎬 Animés' },
  settings: { plain: 'Apparence & Paramètres', emoji: '🎨 Apparence & Paramètres' },
};

export default function App() {
  const [state, setState] = useState<LifeOSState>(() => loadState());
  const [screen, setScreen] = useState<ScreenId>('launcher');
  const [walletUnlocked, setWalletUnlocked] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [confirmCfg, setConfirmCfg] = useState<ConfirmState | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 2400);
  }, []);

  const updateState = useCallback((updater: (prev: LifeOSState) => LifeOSState) => {
    setState((prev) => {
      const next = updater(prev);
      saveState(next);
      return next;
    });
  }, []);

  const navigate = useCallback(
    (nextScreen: ScreenId) => {
      if (screen === 'wallet' && nextScreen !== 'wallet') {
        setWalletUnlocked(false);
      }
      setScreen(nextScreen);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    },
    [screen]
  );

  // Sync theme, CSS variables, font size, and card radius
  useEffect(() => {
    const body = document.body;
    body.classList.remove(
      'theme-slate',
      'theme-light',
      'theme-sakura',
      'theme-matcha',
      'theme-cyber',
      'theme-ocean'
    );
    const t = state.settings.theme;
    if (t && t !== 'amoled') {
      body.classList.add(`theme-${t}`);
    }
    const root = document.documentElement;
    root.classList.toggle('dark', t !== 'light');
    root.style.setProperty('--accent', state.settings.accent || '#a7f3d0');
    root.style.setProperty('--accent-text', t === 'light' ? '#ffffff' : '#041f1c');
    root.style.setProperty('--radius', `${state.settings.cardRadius ?? 16}px`);
    const sizes = { compact: '14px', normal: '16px', large: '17.5px' };
    root.style.fontSize = sizes[state.settings.textSize || 'normal'] || '16px';
  }, [
    state.settings.theme,
    state.settings.accent,
    state.settings.cardRadius,
    state.settings.textSize,
  ]);

  const noE = state.settings.noEmojis;
  const navTabs = state.settings.navTabs.slice(0, 4);
  const titleObj = SCREEN_TITLES[screen] || SCREEN_TITLES.launcher;
  const pageTitle = noE ? titleObj.plain : titleObj.emoji;

  return (
    <div className="min-h-screen pb-18 md:pb-8">
      {/* Top Bar: 3 clean zones */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/85 backdrop-blur-md">
        <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-4 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            {screen !== 'launcher' && (
              <button
                type="button"
                onClick={() => navigate('launcher')}
                className="flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs font-bold whitespace-nowrap shrink-0 md:hidden cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Accueil
              </button>
            )}
            <span className="truncate text-base font-extrabold tracking-tight whitespace-nowrap shrink-0">
              {pageTitle}
            </span>
          </div>

          <nav className="hidden items-center gap-5 text-xs font-bold text-[var(--muted)] md:flex">
            <button
              type="button"
              onClick={() => navigate('launcher')}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[var(--text)] cursor-pointer"
              style={{ color: screen === 'launcher' ? 'var(--accent)' : undefined }}
            >
              Accueil
            </button>
            {(Object.keys(ALL_APPS) as AppKey[]).slice(0, 4).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => navigate(k)}
                className="whitespace-nowrap shrink-0 transition-colors hover:text-[var(--text)] cursor-pointer"
                style={{ color: screen === k ? 'var(--accent)' : undefined }}
              >
                {ALL_APPS[k].lbl}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => navigate('settings')}
            title="Thèmes & Sauvegarde"
            className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {noE ? (
              'Options'
            ) : (
              <>
                <Palette className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Apparence</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Content + Desktop Sidebar */}
      <div className="mx-auto flex max-w-7xl gap-6 px-4 pt-4">
        <aside className="hidden w-56 shrink-0 lg:block">
          <div className="sticky top-16 space-y-1.5">
            <button
              type="button"
              onClick={() => navigate('launcher')}
              className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-bold transition-colors cursor-pointer"
              style={
                screen === 'launcher'
                  ? {
                      backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                      color: 'var(--accent)',
                    }
                  : { color: 'var(--muted)' }
              }
            >
              {!noE && <span>🏠</span>}
              <span>Accueil</span>
            </button>

            {(Object.keys(ALL_APPS) as AppKey[]).map((k) => {
              const a = ALL_APPS[k];
              const active = screen === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => navigate(k)}
                  className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-bold transition-colors cursor-pointer"
                  style={
                    active
                      ? {
                          backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                          color: 'var(--accent)',
                        }
                      : { color: 'var(--muted)' }
                  }
                >
                  {!noE && <span>{a.ico}</span>}
                  <span>{a.title}</span>
                </button>
              );
            })}

            <div className="my-2 border-t border-[var(--border)]" />

            <button
              type="button"
              onClick={() => navigate('settings')}
              className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-bold transition-colors cursor-pointer"
              style={
                screen === 'settings'
                  ? {
                      backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                      color: 'var(--accent)',
                    }
                  : { color: 'var(--muted)' }
              }
            >
              {!noE && <span>🎨</span>}
              <span>Apparence & Sauvegarde</span>
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          {screen === 'launcher' && (
            <LauncherScreen state={state} onUpdate={updateState} onNavigate={navigate} />
          )}
          {screen === 'meals' && (
            <MealsScreen
              state={state}
              onUpdate={updateState}
              onToast={showToast}
              onConfirm={setConfirmCfg}
            />
          )}
          {screen === 'budget' && (
            <BudgetScreen
              state={state}
              onUpdate={updateState}
              onToast={showToast}
              onConfirm={setConfirmCfg}
            />
          )}
          {screen === 'muscu' && (
            <MuscuScreen state={state} onUpdate={updateState} onToast={showToast} />
          )}
          {screen === 'planning' && <PlanningScreen state={state} onUpdate={updateState} />}
          {screen === 'wallet' && (
            <WalletScreen
              state={state}
              unlocked={walletUnlocked}
              onUnlockChange={setWalletUnlocked}
              onUpdate={updateState}
              onToast={showToast}
              onConfirm={setConfirmCfg}
            />
          )}
          {screen === 'anime' && (
            <AnimeScreen state={state} onUpdate={updateState} onToast={showToast} />
          )}
          {screen === 'settings' && (
            <SettingsScreen
              state={state}
              onUpdate={updateState}
              onToast={showToast}
              onConfirm={setConfirmCfg}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigation principale"
        className="fixed bottom-0 left-0 right-0 z-35 flex h-14 items-center justify-around border-t border-[var(--border)] bg-[var(--surface)]/95 px-1 backdrop-blur-md md:hidden"
      >
        <button
          type="button"
          onClick={() => navigate('launcher')}
          className="flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold cursor-pointer"
          style={
            screen === 'launcher'
              ? {
                  color: 'var(--accent)',
                  backgroundColor: 'color-mix(in srgb, var(--accent) 12%, transparent)',
                }
              : { color: 'var(--muted)' }
          }
        >
          {!noE && <Home className="h-4 w-4" />}
          <span>Accueil</span>
        </button>

        {navTabs.map((k) => {
          const a = ALL_APPS[k];
          if (!a) return null;
          const active = screen === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => navigate(k)}
              className="flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold cursor-pointer"
              style={
                active
                  ? {
                      color: 'var(--accent)',
                      backgroundColor: 'color-mix(in srgb, var(--accent) 12%, transparent)',
                    }
                  : { color: 'var(--muted)' }
              }
            >
              {!noE && <span className="text-base leading-none">{a.ico}</span>}
              <span className="truncate">{a.lbl}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast */}
      {toastMsg && (
        <div
          role="status"
          className="fixed left-1/2 top-14 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-xs font-extrabold shadow-xl"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
        >
          {toastMsg}
        </div>
      )}

      {/* Confirmation Modal */}
      <ConfirmDialog state={confirmCfg} onClose={() => setConfirmCfg(null)} />
    </div>
  );
}
