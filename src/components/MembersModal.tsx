import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, Users, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Profile } from '../types';
import { memberDisplayName, normalize } from '../lib/utils';

interface MembersModalProps {
  currentUserId: string;
  onClose: () => void;
}

const PROFILE_COLUMNS = 'id, first_name, last_name, email, role, can_edit_roda';

function asProfileRow(data: unknown): Profile | null {
  if (!data) return null;
  if (Array.isArray(data)) return (data[0] as Profile) || null;
  if (typeof data === 'object' && data !== null && 'id' in data) return data as Profile;
  return null;
}

function accessErrorMessage(err: { message?: string; code?: string } | null): string {
  const msg = String(err?.message || '');
  if (/Cannot revoke your own/i.test(msg)) {
    return 'Tu ne peux pas retirer ton propre accès.';
  }
  if (/admin role required/i.test(msg) || err?.code === '42501') {
    return "Seuls les administrateurs peuvent modifier l'accès.";
  }
  if (/Profile not found/i.test(msg)) {
    return 'Ce compte est introuvable.';
  }
  return "Impossible de modifier l'accès de ce membre. Réessaie.";
}

export const MembersModal: React.FC<MembersModalProps> = ({ currentUserId, onClose }) => {
  const [members, setMembers] = useState<Profile[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadMembers = async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS);
    if (error) {
      console.error(error);
      setLoadError('Impossible de charger la liste des membres.');
      setMembers([]);
    } else {
      setMembers((data as Profile[]) || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadMembers();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activeCount = members.filter((m) => m.can_edit_roda).length;
  const pendingCount = members.filter((m) => !m.can_edit_roda).length;

  const filtered = useMemo(() => {
    const q = normalize(query);
    const list = !q
      ? members
      : members.filter((m) => {
          const name = memberDisplayName(m);
          return normalize(name).includes(q) || normalize(m.email || '').includes(q);
        });
    return [...list].sort((a, b) => {
      const pendingDelta = Number(Boolean(a.can_edit_roda)) - Number(Boolean(b.can_edit_roda));
      if (pendingDelta !== 0) return pendingDelta;
      return memberDisplayName(a).localeCompare(memberDisplayName(b), 'fr');
    });
  }, [members, query]);

  const pendingMembers = filtered.filter((m) => !m.can_edit_roda);
  const activeMembers = filtered.filter((m) => m.can_edit_roda);

  const handleToggle = async (member: Profile) => {
    if (member.id === currentUserId || busyId) return;
    setBusyId(member.id);
    setActionError(null);
    const { data, error } = await supabase.rpc('set_roda_member_access', {
      target_user_id: member.id,
      allow_access: !member.can_edit_roda,
    });
    if (error) {
      console.error(error);
      setActionError(accessErrorMessage(error));
      setBusyId(null);
      return;
    }
    const updated = asProfileRow(data);
    if (updated) {
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)));
    } else {
      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, can_edit_roda: !member.can_edit_roda } : m))
      );
    }
    setBusyId(null);
  };

  const renderMember = (member: Profile) => {
    const displayName = memberDisplayName(member);
    const showEmail = Boolean(member.email && member.email !== displayName);
    const isSelf = member.id === currentUserId;
    const isBusy = busyId === member.id;
    const isActive = Boolean(member.can_edit_roda);

    return (
      <div
        key={member.id}
        className="flex items-center gap-3 p-3 rounded-xl border border-border bg-bg/40"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-semibold text-ink truncate">{displayName}</span>
            {member.role === 'admin' && (
              <span className="text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded bg-violet-soft text-violet flex-shrink-0">
                Admin
              </span>
            )}
          </div>
          {showEmail && <div className="text-[11px] text-muted truncate mt-0.5">{member.email}</div>}
          {isSelf && (
            <div className="text-[10px] text-muted mt-1">Tu ne peux pas retirer ton propre accès</div>
          )}
        </div>

        <span
          className={`text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded flex-shrink-0 ${
            isActive ? 'bg-green-soft text-green' : 'bg-capoeiraGold-soft text-capoeiraGold-dark'
          }`}
        >
          {isActive ? 'Actif' : 'En attente'}
        </span>

        <button
          type="button"
          role="switch"
          aria-checked={isActive}
          aria-label={
            isSelf
              ? 'Tu ne peux pas retirer ton propre accès'
              : isActive
                ? `Retirer l'accès de ${displayName}`
                : `Activer l'accès de ${displayName}`
          }
          title={isSelf ? 'Tu ne peux pas retirer ton propre accès' : isActive ? "Retirer l'accès" : "Activer l'accès"}
          disabled={isSelf || Boolean(busyId)}
          onClick={() => handleToggle(member)}
          className={`relative w-11 h-6 rounded-full flex-shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
            isActive ? 'bg-capoeiraGreen' : 'bg-border'
          }`}
        >
          {isBusy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-white absolute inset-0 m-auto" />
          ) : (
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                isActive ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          )}
        </button>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-surface border border-border rounded-card w-full max-w-lg shadow-2xl flex flex-col max-h-[85vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="members-modal-title"
      >
        <div className="p-4 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-capoeiraBlue" />
            <h3 id="members-modal-title" className="font-display font-bold text-sm text-ink">
              Membres
            </h3>
          </div>
          <button onClick={onClose} className="p-1 text-muted hover:text-ink rounded-lg" aria-label="Fermer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 border-b border-border">
          <p className="text-xs text-muted leading-relaxed">
            Pour ajouter un collaborateur, demande-lui de créer un compte sur l'application, puis active
            son accès ci-dessous.
          </p>

          <div className="flex items-center gap-2 px-3 py-2 bg-bg border border-border rounded-xl">
            <Search className="w-3.5 h-3.5 text-muted flex-shrink-0" />
            <input
              type="text"
              autoFocus
              placeholder="Rechercher par nom ou e-mail…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="flex-1 bg-transparent border-none outline-none text-sm text-ink placeholder-muted"
            />
          </div>

          <div className="text-[11px] text-muted font-medium">
            {activeCount} actif{activeCount !== 1 ? 's' : ''} / {pendingCount} en attente
          </div>

          {(loadError || actionError) && (
            <div className="bg-terracotta-soft text-terracotta text-xs p-3 rounded-lg" role="alert">
              {actionError || loadError}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {loading && (
            <div className="flex items-center justify-center gap-2 text-xs text-muted py-10">
              <Loader2 className="w-4 h-4 animate-spin" />
              Chargement des membres…
            </div>
          )}

          {!loading && !loadError && filtered.length === 0 && (
            <p className="text-center text-xs text-muted py-8 italic">
              {query.trim()
                ? 'Aucun membre ne correspond à cette recherche.'
                : 'Aucun compte pour le moment.'}
            </p>
          )}

          {!loading && pendingMembers.length > 0 && (
            <div className="space-y-2">
              <div className="px-1 text-[10px] uppercase tracking-wider text-muted font-bold">
                En attente
              </div>
              {pendingMembers.map(renderMember)}
            </div>
          )}

          {!loading && activeMembers.length > 0 && (
            <div className="space-y-2">
              <div className="px-1 text-[10px] uppercase tracking-wider text-muted font-bold">
                Actifs
              </div>
              {activeMembers.map(renderMember)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
