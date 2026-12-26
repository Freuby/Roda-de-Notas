import React from 'react';
import { Clock, LogOut, Moon, RefreshCw, Sun, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface PendingAccessScreenProps {
  checking: boolean;
  error: string | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onCheckAccess: () => void;
  onOpenMembers?: () => void;
}

export const PendingAccessScreen: React.FC<PendingAccessScreenProps> = ({
  checking,
  error,
  theme,
  onToggleTheme,
  onCheckAccess,
  onOpenMembers,
}) => {
  return (
    <div className="relative w-full min-h-screen flex items-center justify-center bg-bg text-ink p-4 transition-colors duration-300">
      <button
        onClick={onToggleTheme}
        className="absolute top-4 right-4 p-2 rounded-lg text-muted hover:text-ink hover:bg-surface border border-border transition-colors"
        title={theme === 'light' ? 'Passer en mode nuit' : 'Passer en mode jour'}
      >
        {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
      </button>

      <div className="bg-surface border border-border rounded-card p-8 w-full max-w-md shadow-xl text-center">
        <div className="w-12 h-12 rounded-full bg-capoeiraGold-soft text-capoeiraGold-dark flex items-center justify-center mx-auto mb-4">
          <Clock className="w-6 h-6" />
        </div>
        <img
          src="/icons/logo.svg"
          alt="Roda de Notas"
          className="w-8 h-8 rounded-full border border-border object-cover mx-auto mb-3"
        />
        <h1 className="text-2xl font-bold font-display text-ink mb-2">Accès en attente</h1>
        <p className="text-sm text-muted leading-relaxed mb-6">
          Ton compte est bien créé, mais ton accès à Roda de Notas n'est pas encore activé.
          Demande à un administrateur d'activer ton accès.
        </p>

        {error && (
          <div className="bg-terracotta-soft text-terracotta text-xs p-3 rounded-lg mb-4 text-left">
            {error}
          </div>
        )}

        <div className="space-y-2">
          <button
            type="button"
            onClick={onCheckAccess}
            disabled={checking}
            className="w-full bg-capoeiraBlue text-white py-2.5 rounded-lg text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Vérification…' : 'Vérifier mon accès'}</span>
          </button>
          {onOpenMembers && (
            <button
              type="button"
              onClick={onOpenMembers}
              className="w-full border border-border text-ink py-2.5 rounded-lg text-sm font-semibold hover:bg-bg transition-colors inline-flex items-center justify-center gap-2"
            >
              <Users className="w-4 h-4" />
              <span>Membres</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="w-full border border-border text-ink py-2.5 rounded-lg text-sm font-semibold hover:bg-bg transition-colors inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Se déconnecter</span>
          </button>
        </div>
      </div>
    </div>
  );
};
