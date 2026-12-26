import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, Users, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Profile, UserRole } from '../types';
import { memberDisplayName, normalize } from '../lib/utils';

interface MembersModalProps {
  currentUserId: string;
  canManageRoda: boolean;
  canManageCapocanto: boolean;
  onClose: () => void;
}

type PermissionField = 'roda' | 'rodaAdmin' | 'capocanto' | 'capoAdmin';

const PROFILE_COLUMNS =
  'id, first_name, last_name, email, role, can_edit_roda, is_roda_admin, can_access_capocanto';

function asProfileRow(data: unknown): Profile | null {
  if (!data) return null;
  if (Array.isArray(data)) return (data[0] as Profile) || null;
  if (typeof data === 'object' && data !== null && 'id' in data) return data as Profile;
  return null;
}

function hasRodaAccess(member: Profile): boolean {
  return Boolean(member.can_edit_roda || member.is_roda_admin);
}

function hasCapocantoAccess(member: Profile): boolean {
  return Boolean(member.can_access_capocanto || member.role === 'admin');
}

function isPendingAccess(member: Profile): boolean {
  return !hasRodaAccess(member) && !hasCapocantoAccess(member);
}

function permissionErrorMessage(err: { message?: string; code?: string } | null): string {
  const msg = String(err?.message || '');
  if (/Cannot revoke your own CapoCanto admin/i.test(msg)) {
    return "Tu ne peux pas retirer ton propre rôle d'admin CapoCanto.";
  }
  if (/Cannot revoke your own Roda de Notas admin/i.test(msg)) {
    return 'Tu ne peux pas retirer ton propre rôle Admin Roda.';
  }
  if (/Cannot revoke your own Roda/i.test(msg)) {
    return 'Tu ne peux pas retirer ton propre accès Roda.';
  }
  if (/Roda de Notas admin required/i.test(msg)) {
    return 'Seuls les admins Roda peuvent modifier les accès Roda de Notas.';
  }
  if (/CapoCanto admin required/i.test(msg)) {
    return 'Seuls les admins CapoCanto peuvent modifier les accès CapoCanto.';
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
  <div className="flex items-center justify-between gap-2 min-w-0">
    <span className="text-[11px] font-semibold text-ink">{label}</span>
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

export const MembersModal: React.FC<MembersModalProps> = ({
  currentUserId,
  canManageRoda,
  canManageCapocanto,
  onClose,
}) => {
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

  const rodaCount = members.filter(hasRodaAccess).length;
  const capoCount = members.filter(hasCapocantoAccess).length;
  const rodaAdminCount = members.filter((m) => m.is_roda_admin).length;
  const capoAdminCount = members.filter((m) => m.role === 'admin').length;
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
    const isRodaField = field === 'roda' || field === 'rodaAdmin';
    if (isRodaField && !canManageRoda) return;
    if (!isRodaField && !canManageCapocanto) return;
    if (isSelf && (field === 'roda' || field === 'rodaAdmin' || field === 'capoAdmin')) return;

    const key = `${member.id}:${field}`;
    setBusyKey(key);
    setActionError(null);

    const payload: {
      target_user_id: string;
      allow_roda?: boolean;
      allow_roda_admin?: boolean;
      allow_capocanto?: boolean;
      new_role?: UserRole;
    } = { target_user_id: member.id };

    if (field === 'roda') payload.allow_roda = !member.can_edit_roda;
    if (field === 'rodaAdmin') payload.allow_roda_admin = !member.is_roda_admin;
    if (field === 'capocanto') payload.allow_capocanto = !member.can_access_capocanto;
    if (field === 'capoAdmin') payload.new_role = member.role === 'admin' ? 'user' : 'admin';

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
          if (field === 'rodaAdmin') return { ...m, is_roda_admin: !member.is_roda_admin };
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
    const pending = isPendingAccess(member);
    const anyBusy = Boolean(busyKey);
    const rodaDisabled = !canManageRoda || isSelf || anyBusy;
    const capoAccessDisabled = !canManageCapocanto || anyBusy;
    const capoAdminDisabled = !canManageCapocanto || isSelf || anyBusy;

    return (
      <div key={member.id} className="p-3 rounded-xl border border-border bg-bg/40 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span className="text-sm font-semibold text-ink truncate">{displayName}</span>
              {member.is_roda_admin && (
                <span className="text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded bg-capoeiraBlue-soft text-capoeiraBlue flex-shrink-0">
                  Admin Roda
                </span>
              )}
              {member.role === 'admin' && (
                <span className="text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded bg-violet-soft text-violet flex-shrink-0">
                  Admin CapoCanto
                </span>
              )}
            </div>
            {showEmail && <div className="text-[11px] text-muted truncate mt-0.5">{member.email}</div>}
          </div>
          <span
            className={`text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded flex-shrink-0 ${
              pending ? 'bg-capoeiraGold-soft text-capoeiraGold-dark' : 'bg-green-soft text-green'
            }`}
          >
            {pending ? 'En attente' : 'Actif'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-border">
          <div className="rounded-lg border border-border bg-surface p-2.5 space-y-2">
            <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Roda de Notas</div>
            <PermissionSwitch
              label="Accès"
              checked={Boolean(member.can_edit_roda)}
              busy={busyKey === `${member.id}:roda`}
              disabled={rodaDisabled}
              title={
                isSelf
                  ? 'Tu ne peux pas retirer ton propre accès/rôle Roda'
                  : !canManageRoda
                    ? 'Réservé aux admins Roda'
                    : member.can_edit_roda
                      ? "Retirer l'accès Roda de Notas"
                      : "Activer l'accès Roda de Notas"
              }
              ariaLabel={
                isSelf
                  ? 'Tu ne peux pas retirer ton propre accès/rôle Roda'
                  : member.can_edit_roda
                    ? `Retirer l'accès Roda de Notas de ${displayName}`
                    : `Activer l'accès Roda de Notas de ${displayName}`
              }
              onToggle={() => handlePermissionChange(member, 'roda')}
            />
            <PermissionSwitch
              label="Admin"
              checked={Boolean(member.is_roda_admin)}
              busy={busyKey === `${member.id}:rodaAdmin`}
              disabled={rodaDisabled}
              title={
                isSelf
                  ? 'Tu ne peux pas retirer ton propre accès/rôle Roda'
                  : !canManageRoda
                    ? 'Réservé aux admins Roda'
                    : member.is_roda_admin
                      ? 'Retirer le rôle Admin Roda'
                      : 'Nommer Admin Roda'
              }
              ariaLabel={
                isSelf
                  ? 'Tu ne peux pas retirer ton propre accès/rôle Roda'
                  : member.is_roda_admin
                    ? `Retirer le rôle Admin Roda de ${displayName}`
                    : `Nommer ${displayName} Admin Roda`
              }
              onToggle={() => handlePermissionChange(member, 'rodaAdmin')}
            />
          </div>

          <div className="rounded-lg border border-border bg-surface p-2.5 space-y-2">
            <div className="text-[10px] uppercase tracking-wider text-muted font-bold">CapoCanto</div>
            <PermissionSwitch
              label="Accès"
              checked={Boolean(member.can_access_capocanto)}
              busy={busyKey === `${member.id}:capocanto`}
              disabled={capoAccessDisabled}
              title={
                !canManageCapocanto
                  ? 'Réservé aux admins CapoCanto'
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
              checked={member.role === 'admin'}
              busy={busyKey === `${member.id}:capoAdmin`}
              disabled={capoAdminDisabled}
              title={
                isSelf
                  ? "Tu ne peux pas retirer ton propre rôle d'admin CapoCanto"
                  : !canManageCapocanto
                    ? 'Réservé aux admins CapoCanto'
                    : member.role === 'admin'
                      ? "Retirer le rôle d'admin CapoCanto"
                      : 'Nommer admin CapoCanto'
              }
              ariaLabel={
                isSelf
                  ? "Tu ne peux pas retirer ton propre rôle d'admin CapoCanto"
                  : member.role === 'admin'
                    ? `Retirer le rôle d'admin CapoCanto de ${displayName}`
                    : `Nommer ${displayName} admin CapoCanto`
              }
              onToggle={() => handlePermissionChange(member, 'capoAdmin')}
            />
          </div>
        </div>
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
            Admin Roda gère les accès Roda de Notas ; Admin CapoCanto modifie les chants et gère les accès
            CapoCanto.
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
            {rodaCount} Roda · {capoCount} CapoCanto · {rodaAdminCount} admin{rodaAdminCount !== 1 ? 's' : ''} Roda ·{' '}
            {capoAdminCount} admin{capoAdminCount !== 1 ? 's' : ''} CapoCanto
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
