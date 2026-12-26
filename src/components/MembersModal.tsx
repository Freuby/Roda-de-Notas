import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, Users, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Profile, UserRole } from '../types';
import { memberDisplayName, normalize } from '../lib/utils';

interface MembersModalProps {
  currentUserId: string;
  onClose: () => void;
}

type PermissionField = 'roda' | 'capocanto' | 'admin';

const PROFILE_COLUMNS = 'id, first_name, last_name, email, role, can_edit_roda, can_access_capocanto';

function asProfileRow(data: unknown): Profile | null {
  if (!data) return null;
  if (Array.isArray(data)) return (data[0] as Profile) || null;
  if (typeof data === 'object' && data !== null && 'id' in data) return data as Profile;
  return null;
}

function isPendingAccess(member: Profile): boolean {
  return !member.can_edit_roda && !member.can_access_capocanto && member.role !== 'admin';
}

function permissionErrorMessage(err: { message?: string; code?: string } | null): string {
  const msg = String(err?.message || '');
  if (/Cannot revoke your own admin role/i.test(msg)) {
    return "Tu ne peux pas retirer ton propre rôle d'admin.";
  }
  if (/Cannot revoke your own Roda/i.test(msg) || /Cannot revoke your own/i.test(msg)) {
    return 'Tu ne peux pas retirer ton propre accès.';
  }
  if (/admin role required/i.test(msg) || err?.code === '42501') {
    return 'Seuls les administrateurs peuvent modifier les permissions.';
  }
  if (/Profile not found/i.test(msg)) {
    return 'Ce compte est introuvable.';
  }
  return 'Impossible de modifier les permissions de ce membre. Réessaie.';
}

interface PermissionSwitchProps {
  label: string;
  checked: boolean;
  busy: boolean;
  disabled: boolean;
  title: string;
  ariaLabel: string;
  onToggle: () => void;
}

const PermissionSwitch: React.FC<PermissionSwitchProps> = ({
  label,
  checked,
  busy,
  disabled,
  title,
  ariaLabel,
  onToggle,
}) => (
  <div className="flex items-center justify-between gap-2 min-w-0 sm:flex-col sm:items-center sm:justify-start sm:gap-1">
    <span className="text-[10px] font-semibold text-muted uppercase tracking-wider whitespace-nowrap">
      {label}
    </span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      onClick={onToggle}
      className={`relative w-11 h-6 rounded-full flex-shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? 'bg-capoeiraGreen' : 'bg-border'
      }`}
    >
      {busy ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin text-white absolute inset-0 m-auto" />
      ) : (
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      )}
    </button>
  </div>
);

export const MembersModal: React.FC<MembersModalProps> = ({ currentUserId, onClose }) => {
  const [members, setMembers] = useState<Profile[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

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

  const rodaCount = members.filter((m) => m.can_edit_roda).length;
  const capoCount = members.filter((m) => m.can_access_capocanto || m.role === 'admin').length;
  const adminCount = members.filter((m) => m.role === 'admin').length;
  const pendingCount = members.filter(isPendingAccess).length;

  const filtered = useMemo(() => {
    const q = normalize(query);
    const list = !q
      ? members
      : members.filter((m) => {
          const name = memberDisplayName(m);
          return normalize(name).includes(q) || normalize(m.email || '').includes(q);
        });
    return [...list].sort((a, b) => {
      const pendingDelta = Number(!isPendingAccess(a)) - Number(!isPendingAccess(b));
      if (pendingDelta !== 0) return pendingDelta;
      return memberDisplayName(a).localeCompare(memberDisplayName(b), 'fr');
    });
  }, [members, query]);

  const pendingMembers = filtered.filter(isPendingAccess);
  const activeMembers = filtered.filter((m) => !isPendingAccess(m));

  const handlePermissionChange = async (member: Profile, field: PermissionField) => {
    if (busyKey) return;
    const isSelf = member.id === currentUserId;
    if (isSelf && field === 'roda') return;
    if (isSelf && field === 'admin') return;

    const key = `${member.id}:${field}`;
    setBusyKey(key);
    setActionError(null);

    const payload: {
      target_user_id: string;
      allow_roda?: boolean;
      allow_capocanto?: boolean;
      new_role?: UserRole;
    } = { target_user_id: member.id };

    if (field === 'roda') payload.allow_roda = !member.can_edit_roda;
    if (field === 'capocanto') payload.allow_capocanto = !member.can_access_capocanto;
    if (field === 'admin') payload.new_role = member.role === 'admin' ? 'user' : 'admin';

    const { data, error } = await supabase.rpc('update_member_permissions', payload);
    if (error) {
      console.error(error);
      setActionError(permissionErrorMessage(error));
      setBusyKey(null);
      return;
    }

    const updated = asProfileRow(data);
    if (updated) {
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)));
    } else {
      setMembers((prev) =>
        prev.map((m) => {
          if (m.id !== member.id) return m;
          if (field === 'roda') return { ...m, can_edit_roda: !member.can_edit_roda };
          if (field === 'capocanto') return { ...m, can_access_capocanto: !member.can_access_capocanto };
          return { ...m, role: member.role === 'admin' ? 'user' : 'admin' };
        })
      );
    }
    setBusyKey(null);
  };

  const renderMember = (member: Profile) => {
    const displayName = memberDisplayName(member);
    const showEmail = Boolean(member.email && member.email !== displayName);
    const isSelf = member.id === currentUserId;
    const isAdmin = member.role === 'admin';
    const pending = isPendingAccess(member);
    const capoChecked = Boolean(member.can_access_capocanto);
    const anyBusy = Boolean(busyKey);

    return (
      <div
        key={member.id}
        className="p-3 rounded-xl border border-border bg-bg/40 space-y-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-semibold text-ink truncate">{displayName}</span>
              {isAdmin && (
                <span className="text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded bg-violet-soft text-violet flex-shrink-0">
                  Admin
                </span>
              )}
            </div>
            {showEmail && <div className="text-[11px] text-muted truncate mt-0.5">{member.email}</div>}
            {isSelf && (
              <div className="text-[10px] text-muted mt-1">
                Tu ne peux pas retirer ton propre accès ni ton rôle d'admin
              </div>
            )}
          </div>
          <span
            className={`text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded flex-shrink-0 ${
              pending ? 'bg-capoeiraGold-soft text-capoeiraGold-dark' : 'bg-green-soft text-green'
            }`}
          >
            {pending ? 'En attente' : 'Actif'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 pt-1 border-t border-border">
          <PermissionSwitch
            label="Roda de Notas"
            checked={Boolean(member.can_edit_roda)}
            busy={busyKey === `${member.id}:roda`}
            disabled={isSelf || anyBusy}
            title={
              isSelf
                ? 'Tu ne peux pas retirer ton propre accès'
                : member.can_edit_roda
                  ? "Retirer l'accès Roda de Notas"
                  : "Activer l'accès Roda de Notas"
            }
            ariaLabel={
              isSelf
                ? 'Tu ne peux pas retirer ton propre accès'
                : member.can_edit_roda
                  ? `Retirer l'accès Roda de Notas de ${displayName}`
                  : `Activer l'accès Roda de Notas de ${displayName}`
            }
            onToggle={() => handlePermissionChange(member, 'roda')}
          />
          <PermissionSwitch
            label="CapoCanto"
            checked={capoChecked}
            busy={busyKey === `${member.id}:capocanto`}
            disabled={anyBusy}
            title={
              isAdmin
                ? 'Les administrateurs ont accès à CapoCanto'
                : member.can_access_capocanto
                  ? "Retirer l'accès CapoCanto"
                  : "Activer l'accès CapoCanto"
            }
            ariaLabel={
              member.can_access_capocanto
                ? `Retirer l'accès CapoCanto de ${displayName}`
                : `Activer l'accès CapoCanto de ${displayName}`
            }
            onToggle={() => handlePermissionChange(member, 'capocanto')}
          />
          <PermissionSwitch
            label="Admin"
            checked={isAdmin}
            busy={busyKey === `${member.id}:admin`}
            disabled={isSelf || anyBusy}
            title={
              isSelf
                ? "Tu ne peux pas retirer ton propre rôle d'admin"
                : isAdmin
                  ? "Retirer le rôle d'admin"
                  : "Nommer administrateur"
            }
            ariaLabel={
              isSelf
                ? "Tu ne peux pas retirer ton propre rôle d'admin"
                : isAdmin
                  ? `Retirer le rôle d'admin de ${displayName}`
                  : `Nommer ${displayName} administrateur`
            }
            onToggle={() => handlePermissionChange(member, 'admin')}
          />
        </div>
        {isAdmin && (
          <p className="text-[10px] text-muted">
            Les administrateurs ont accès à CapoCanto.
          </p>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-surface border border-border rounded-card w-full max-w-2xl shadow-2xl flex flex-col max-h-[85vh] overflow-hidden"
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
          <p className="text-xs text-muted leading-relaxed">
            Le rôle <span className="font-semibold text-ink">Admin</span> permet de gérer les membres et
            de modifier les chants CapoCanto.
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
            {rodaCount} Roda · {capoCount} CapoCanto · {adminCount} admin{adminCount !== 1 ? 's' : ''}
            {pendingCount > 0 ? ` · ${pendingCount} en attente` : ''}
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
