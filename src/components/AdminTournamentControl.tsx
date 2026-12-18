import React, { useState, useEffect } from 'react';
import {
  Shield,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Pin,
  PinOff,
  Sliders,
  Megaphone,
  AlertTriangle,
  ExternalLink,
  Plus,
  Edit2,
  Trash2,
  Key,
  Trophy,
  Save,
  RotateCcw,
  Loader2,
  Play,
  CheckCircle2,
  Layers
} from 'lucide-react';
import {
  Page,
  Tournament,
  TournamentSectionKey,
  TournamentTabConfig
} from '../types';
import {
  DEFAULT_TOURNAMENT_TAB_CONFIG,
  getTournamentSectionKey
} from '../constants';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { doc, updateDoc, writeBatch, serverTimestamp } from 'firebase/firestore';

interface AdminTournamentControlProps {
  config: TournamentTabConfig;
  matches: Tournament[];
  onSaveConfig: (nextConfig: TournamentTabConfig, silent?: boolean) => Promise<void>;
  onPageChange: (page: Page, id?: string) => void;
  onEditMatch: (m: Tournament) => void;
  onDeclareRoom: (m: Tournament) => void;
  onDeclareResult: (m: Tournament) => void;
  onDeleteMatch: (matchId: string) => void;
}

const SECTION_META: {
  key: TournamentSectionKey;
  title: string;
  feeTag: string;
  accent: string;
}[] = [
  { key: 'br', title: 'BR MATCH', feeTag: '₹6 · 20P', accent: 'text-amber-400 border-amber-500/30 bg-amber-500/10' },
  { key: 'survival', title: 'SURVIVAL MATCH', feeTag: '₹12 · 20P', accent: 'text-purple-400 border-purple-500/30 bg-purple-500/10' },
  { key: 'free', title: 'FREE ENTRY', feeTag: '₹0 · 20P', accent: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10' }
];

export default function AdminTournamentControl({
  config,
  matches,
  onSaveConfig,
  onPageChange,
  onEditMatch,
  onDeclareRoom,
  onDeclareResult,
  onDeleteMatch
}: AdminTournamentControlProps) {
  const [draft, setDraft] = useState<TournamentTabConfig>(config);
  const [savingConfig, setSavingConfig] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [activeSectionFilter, setActiveSectionFilter] = useState<'all' | TournamentSectionKey>('all');
  const [savedToast, setSavedToast] = useState<string | null>(null);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const showNotice = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 2500);
  };

  const commitConfig = async (next: TournamentTabConfig, toastMsg = 'Tournament tab controls updated') => {
    setDraft(next);
    setSavingConfig(true);
    try {
      await onSaveConfig(next, true);
      showNotice(toastMsg);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetDefaults = async () => {
    if (!confirm('Reset all Tournament Tab controls to defaults?')) return;
    await commitConfig(DEFAULT_TOURNAMENT_TAB_CONFIG, 'Reset to default controls');
  };

  const handleBulkSectionAction = async (
    sectionKey: TournamentSectionKey,
    action: 'go_live' | 'lock_join' | 'unlock_join' | 'hide' | 'show'
  ) => {
    const targets = matches.filter((m) => getTournamentSectionKey(m) === sectionKey);
    if (targets.length === 0) {
      showNotice('No matches found in this section');
      return;
    }

    setBusyAction(`${sectionKey}_${action}`);
    try {
      const batch = writeBatch(db);
      let updatedCount = 0;

      targets.forEach((m) => {
        const ref = doc(db, 'matches', m.id);
        if (action === 'go_live' && (m.status === 'upcoming' || m.status === 'active')) {
          batch.update(ref, { status: 'ongoing', updatedAt: serverTimestamp() });
          updatedCount++;
        } else if (action === 'lock_join' && m.status !== 'completed') {
          batch.update(ref, { joiningLocked: true, updatedAt: serverTimestamp() });
          updatedCount++;
        } else if (action === 'unlock_join' && m.status !== 'completed') {
          batch.update(ref, { joiningLocked: false, updatedAt: serverTimestamp() });
          updatedCount++;
        } else if (action === 'hide') {
          batch.update(ref, { isHidden: true, updatedAt: serverTimestamp() });
          updatedCount++;
        } else if (action === 'show') {
          batch.update(ref, { isHidden: false, updatedAt: serverTimestamp() });
          updatedCount++;
        }
      });

      if (updatedCount === 0) {
        showNotice('No eligible matches to update');
        return;
      }

      await batch.commit();
      showNotice(`Updated ${updatedCount} match(es) in ${sectionKey.toUpperCase()}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'matches');
    } finally {
      setBusyAction(null);
    }
  };

  const handleQuickMatchUpdate = async (
    matchId: string,
    updates: Partial<Tournament>,
    label: string
  ) => {
    setBusyAction(matchId);
    try {
      await updateDoc(doc(db, 'matches', matchId), {
        ...updates,
        updatedAt: serverTimestamp()
      });
      showNotice(label);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `matches/${matchId}`);
    } finally {
      setBusyAction(null);
    }
  };

  const filteredMatches = matches
    .filter((m) => {
      if (activeSectionFilter === 'all') return true;
      return getTournamentSectionKey(m) === activeSectionFilter;
    })
    .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)));

  return (
    <div className="space-y-6">
      {/* Live Feedback Toast */}
      {savedToast && (
        <div className="sticky top-3 z-30 bg-emerald-600 text-white px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 shadow-xl">
          <CheckCircle2 size={14} />
          <span>{savedToast}</span>
        </div>
      )}

      {/* Top Takeover Banner */}
      <div className="p-5 bg-gradient-to-br from-purple-900/40 via-neutral-900 to-blue-950/40 border border-purple-500/30 rounded-3xl space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Shield size={16} className="text-purple-400" />
              <h3 className="text-sm font-black italic uppercase tracking-tight text-white">
                Tournament Tab Total Control
              </h3>
            </div>
            <p className="text-[9px] font-bold uppercase tracking-widest text-neutral-400 mt-1">
              Manage all sections, tabs, visibility & live match takeover
            </p>
          </div>
          <button
            onClick={() => onPageChange(Page.TOURNAMENTS, 'freefire')}
            className="px-3 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 shrink-0 active:scale-95 transition-all"
          >
            <ExternalLink size={12} />
            <span>Takeover View</span>
          </button>
        </div>

        {/* Master Emergency Switches */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() =>
              commitConfig(
                { ...draft, maintenanceMode: !draft.maintenanceMode },
                !draft.maintenanceMode ? 'Maintenance Mode ON' : 'Maintenance Mode OFF'
              )
            }
            className={`p-3.5 rounded-2xl border text-left transition-all ${
              draft.maintenanceMode
                ? 'bg-red-500/20 border-red-500 text-red-200'
                : 'bg-black/40 border-neutral-800 text-neutral-300 hover:border-neutral-700'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <AlertTriangle size={15} className={draft.maintenanceMode ? 'text-red-400' : 'text-neutral-500'} />
              <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-full ${
                draft.maintenanceMode ? 'bg-red-500 text-white' : 'bg-neutral-800 text-neutral-400'
              }`}>
                {draft.maintenanceMode ? 'ON' : 'OFF'}
              </span>
            </div>
            <p className="text-[10px] font-black uppercase tracking-wider">Maintenance Mode</p>
            <p className="text-[8px] text-neutral-400 mt-0.5">Lock entire Tournament tab</p>
          </button>

          <button
            type="button"
            onClick={() =>
              commitConfig(
                { ...draft, pauseAllJoining: !draft.pauseAllJoining },
                !draft.pauseAllJoining ? 'All Joining Paused' : 'Joining Resumed'
              )
            }
            className={`p-3.5 rounded-2xl border text-left transition-all ${
              draft.pauseAllJoining
                ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                : 'bg-black/40 border-neutral-800 text-neutral-300 hover:border-neutral-700'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              {draft.pauseAllJoining ? (
                <Lock size={15} className="text-amber-400" />
              ) : (
                <Unlock size={15} className="text-emerald-400" />
              )}
              <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-full ${
                draft.pauseAllJoining ? 'bg-amber-500 text-black' : 'bg-emerald-500/20 text-emerald-400'
              }`}>
                {draft.pauseAllJoining ? 'PAUSED' : 'OPEN'}
              </span>
            </div>
            <p className="text-[10px] font-black uppercase tracking-wider">Global Joining</p>
            <p className="text-[8px] text-neutral-400 mt-0.5">Freeze all match entries</p>
          </button>
        </div>
      </div>

      {/* Header & Notice Banner Settings */}
      <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-3xl space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-black uppercase tracking-widest text-white flex items-center gap-2">
            <Megaphone size={14} className="text-cyan-400" />
            Header & Notice Control
          </h4>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="text-[9px] font-black uppercase text-neutral-500 hover:text-white flex items-center gap-1"
          >
            <RotateCcw size={11} />
            Reset
          </button>
        </div>

        <div>
          <label className="text-[9px] font-black uppercase tracking-widest text-neutral-400 mb-1.5 block">
            Tournament Tab Header Title
          </label>
          <input
            type="text"
            value={draft.headerTitle}
            onChange={(e) => setDraft({ ...draft, headerTitle: e.target.value })}
            placeholder="TOURNAMENTS"
            className="w-full bg-black border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white outline-none focus:border-purple-500"
          />
        </div>

        {draft.maintenanceMode && (
          <div>
            <label className="text-[9px] font-black uppercase tracking-widest text-red-400 mb-1.5 block">
              Maintenance Message
            </label>
            <input
              type="text"
              value={draft.maintenanceMessage}
              onChange={(e) => setDraft({ ...draft, maintenanceMessage: e.target.value })}
              className="w-full bg-black border border-red-500/40 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white outline-none focus:border-red-500"
            />
          </div>
        )}

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-black uppercase tracking-widest text-neutral-400">
              Top Announcement Banner
            </span>
            <button
              type="button"
              onClick={() => setDraft({ ...draft, announcementEnabled: !draft.announcementEnabled })}
              className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase ${
                draft.announcementEnabled
                  ? 'bg-cyan-600 text-white'
                  : 'bg-neutral-800 text-neutral-400'
              }`}
            >
              {draft.announcementEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>
          {draft.announcementEnabled && (
            <input
              type="text"
              value={draft.announcementText}
              onChange={(e) => setDraft({ ...draft, announcementText: e.target.value })}
              placeholder="e.g. Room ID drops 10 mins before match start!"
              className="w-full bg-black border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white outline-none focus:border-cyan-500"
            />
          )}
        </div>
      </div>

      {/* Status Tabs Section Control (Ongoing / Upcoming / Resulted) */}
      <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-3xl space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-black uppercase tracking-widest text-white flex items-center gap-2">
            <Sliders size={14} className="text-purple-400" />
            Status Tabs Control
          </h4>
          <span className="text-[8px] font-black uppercase text-neutral-500">Default Tab</span>
        </div>

        <div className="space-y-2.5">
          {(['ongoing', 'upcoming', 'completed'] as const).map((tabKey) => {
            const tabCfg = draft.statusTabs[tabKey];
            const isDefault = draft.defaultStatusTab === tabKey;
            return (
              <div
                key={tabKey}
                className="p-3 bg-black/50 border border-neutral-800 rounded-2xl flex items-center gap-2.5"
              >
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      statusTabs: {
                        ...draft.statusTabs,
                        [tabKey]: { ...tabCfg, visible: !tabCfg.visible }
                      }
                    })
                  }
                  className={`p-2 rounded-xl border transition-all ${
                    tabCfg.visible
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                      : 'bg-neutral-800 border-neutral-700 text-neutral-500'
                  }`}
                  title={tabCfg.visible ? 'Tab Visible' : 'Tab Hidden'}
                >
                  {tabCfg.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>

                <input
                  type="text"
                  value={tabCfg.label}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      statusTabs: {
                        ...draft.statusTabs,
                        [tabKey]: { ...tabCfg, label: e.target.value }
                      }
                    })
                  }
                  className="flex-1 bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-purple-500"
                />

                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, defaultStatusTab: tabKey })}
                  className={`px-2.5 py-2 rounded-xl text-[8px] font-black uppercase tracking-wider border transition-all ${
                    isDefault
                      ? 'bg-purple-600 border-purple-500 text-white'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-500 hover:text-white'
                  }`}
                >
                  {isDefault ? 'Default' : 'Set Default'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Category Filter Bar & All Sections Takeover */}
      <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-3xl space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-black uppercase tracking-widest text-white flex items-center gap-2">
            <Layers size={14} className="text-amber-400" />
            All Sections Admin Control
          </h4>
          <button
            type="button"
            onClick={() => setDraft({ ...draft, showFilterBar: !draft.showFilterBar })}
            className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase ${
              draft.showFilterBar
                ? 'bg-purple-600 text-white'
                : 'bg-neutral-800 text-neutral-400'
            }`}
          >
            Filter Bar: {draft.showFilterBar ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Filter Bar Buttons Visibility */}
        {draft.showFilterBar && (
          <div className="grid grid-cols-2 gap-2 p-3 bg-black/50 border border-neutral-800 rounded-2xl">
            {(['all', 'br', 'survival', 'free'] as const).map((fKey) => {
              const btnCfg = draft.filterButtons[fKey];
              return (
                <div key={fKey} className="flex items-center gap-1.5 bg-neutral-900 border border-neutral-800 rounded-xl p-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        filterButtons: {
                          ...draft.filterButtons,
                          [fKey]: { ...btnCfg, visible: !btnCfg.visible }
                        }
                      })
                    }
                    className={`p-1.5 rounded-lg ${
                      btnCfg.visible ? 'bg-emerald-500/20 text-emerald-400' : 'bg-neutral-800 text-neutral-500'
                    }`}
                  >
                    {btnCfg.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                  </button>
                  <input
                    type="text"
                    value={btnCfg.label}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        filterButtons: {
                          ...draft.filterButtons,
                          [fKey]: { ...btnCfg, label: e.target.value }
                        }
                      })
                    }
                    className="w-full bg-transparent text-[10px] font-black uppercase text-white outline-none px-1"
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Per-Section Master Cards (BR MATCH, SURVIVAL MATCH, FREE ENTRY) */}
        <div className="space-y-3">
          {SECTION_META.map((sec) => {
            const secCfg = draft.sections[sec.key];
            const secMatches = matches.filter((m) => getTournamentSectionKey(m) === sec.key);
            const upcomingCount = secMatches.filter((m) => (m.status || 'upcoming') === 'upcoming').length;
            const liveCount = secMatches.filter((m) => m.status === 'ongoing').length;

            return (
              <div
                key={sec.key}
                className="p-4 bg-black/60 border border-neutral-800 rounded-2xl space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-md border text-[9px] font-black uppercase ${sec.accent}`}>
                        {sec.title}
                      </span>
                      <span className="text-[9px] font-bold text-neutral-500">{sec.feeTag}</span>
                    </div>
                    <p className="text-[9px] text-neutral-400 font-bold mt-1">
                      {secMatches.length} Total · {upcomingCount} Upcoming · {liveCount} Live
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        commitConfig(
                          {
                            ...draft,
                            sections: {
                              ...draft.sections,
                              [sec.key]: { ...secCfg, visible: !secCfg.visible }
                            }
                          },
                          `${sec.title} ${!secCfg.visible ? 'Shown' : 'Hidden'}`
                        )
                      }
                      className={`px-2.5 py-1.5 rounded-xl text-[9px] font-black uppercase flex items-center gap-1 border ${
                        secCfg.visible
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                          : 'bg-red-500/15 border-red-500/30 text-red-400'
                      }`}
                    >
                      {secCfg.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                      <span>{secCfg.visible ? 'Visible' : 'Hidden'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        commitConfig(
                          {
                            ...draft,
                            sections: {
                              ...draft.sections,
                              [sec.key]: { ...secCfg, joiningLocked: !secCfg.joiningLocked }
                            }
                          },
                          `${sec.title} Joining ${!secCfg.joiningLocked ? 'Locked' : 'Unlocked'}`
                        )
                      }
                      className={`px-2.5 py-1.5 rounded-xl text-[9px] font-black uppercase flex items-center gap-1 border ${
                        secCfg.joiningLocked
                          ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                          : 'bg-neutral-800 border-neutral-700 text-neutral-300'
                      }`}
                    >
                      {secCfg.joiningLocked ? <Lock size={11} /> : <Unlock size={11} />}
                      <span>{secCfg.joiningLocked ? 'Locked' : 'Open'}</span>
                    </button>
                  </div>
                </div>

                {/* Section Notice Input */}
                <input
                  type="text"
                  value={secCfg.notice || ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      sections: {
                        ...draft.sections,
                        [sec.key]: { ...secCfg, notice: e.target.value }
                      }
                    })
                  }
                  placeholder={`Optional notice banner for ${sec.title}...`}
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-[10px] font-bold text-white outline-none focus:border-purple-500 placeholder:text-neutral-600"
                />

                {/* 1-Tap Bulk Takeover Actions for This Section */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleBulkSectionAction(sec.key, 'go_live')}
                    className="px-2.5 py-1.5 bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/30 text-amber-300 rounded-lg text-[8px] font-black uppercase flex items-center gap-1"
                  >
                    <Play size={10} />
                    <span>All Upcoming → Live</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleBulkSectionAction(sec.key, 'lock_join')}
                    className="px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg text-[8px] font-black uppercase"
                  >
                    Lock All Join
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleBulkSectionAction(sec.key, 'unlock_join')}
                    className="px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg text-[8px] font-black uppercase"
                  >
                    Unlock All Join
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleBulkSectionAction(sec.key, 'hide')}
                    className="px-2.5 py-1.5 bg-red-500/15 hover:bg-red-500/25 text-red-400 rounded-lg text-[8px] font-black uppercase"
                  >
                    Hide All
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleBulkSectionAction(sec.key, 'show')}
                    className="px-2.5 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 rounded-lg text-[8px] font-black uppercase"
                  >
                    Show All
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Card Display Sub-Sections Control */}
      <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-3xl space-y-3">
        <h4 className="text-xs font-black uppercase tracking-widest text-white">
          Match Card Sections Visibility
        </h4>
        <div className="grid grid-cols-2 gap-2">
          {[
            { key: 'showImage', label: 'Banner Image' },
            { key: 'showSchedule', label: 'Date & Time' },
            { key: 'showTopMetrics', label: 'Prize / Kill / Entry' },
            { key: 'showBottomInfo', label: 'Type / Player / Map' },
            { key: 'showSlotsBar', label: 'Slots Progress Bar' }
          ].map((item) => {
            const k = item.key as keyof TournamentTabConfig['cardSections'];
            const enabled = draft.cardSections[k];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    cardSections: {
                      ...draft.cardSections,
                      [k]: !enabled
                    }
                  })
                }
                className={`p-3 rounded-xl border text-left flex items-center justify-between text-[10px] font-black uppercase ${
                  enabled
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-black/40 border-neutral-800 text-neutral-500'
                }`}
              >
                <span>{item.label}</span>
                {enabled ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={savingConfig}
          onClick={() => commitConfig(draft, 'All Tournament Tab settings saved!')}
          className="w-full mt-2 py-3.5 bg-purple-600 hover:bg-purple-500 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2 shadow-lg shadow-purple-600/20 active:scale-[0.98] transition-all disabled:opacity-50"
        >
          {savingConfig ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          <span>Save All Section & Tab Settings</span>
        </button>
      </div>

      {/* Live Match Takeover Console */}
      <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-3xl space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-black uppercase tracking-widest text-white">
            Live Match Takeover ({filteredMatches.length})
          </h4>
          <button
            type="button"
            onClick={() => onPageChange(Page.ADMIN_CREATE_MATCH)}
            className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-[9px] font-black uppercase flex items-center gap-1"
          >
            <Plus size={12} />
            New Match
          </button>
        </div>

        {/* Section Filter */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'all', label: 'All Sections' },
            { id: 'br', label: 'BR Match' },
            { id: 'survival', label: 'Survival' },
            { id: 'free', label: 'Free Entry' }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setActiveSectionFilter(f.id as any)}
              className={`px-3 py-1.5 rounded-xl text-[9px] font-black uppercase whitespace-nowrap border ${
                activeSectionFilter === f.id
                  ? 'bg-purple-600 border-purple-500 text-white'
                  : 'bg-black border-neutral-800 text-neutral-400'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {filteredMatches.length === 0 ? (
            <p className="text-center py-8 text-[10px] font-bold uppercase text-neutral-500">
              No matches in this section
            </p>
          ) : (
            filteredMatches.map((m) => {
              const secKey = getTournamentSectionKey(m);
              const isBusy = busyAction === m.id;
              return (
                <div
                  key={m.id}
                  className={`p-3.5 rounded-2xl border space-y-2.5 ${
                    m.isHidden
                      ? 'bg-black/30 border-red-500/20 opacity-75'
                      : m.isPinned
                      ? 'bg-amber-950/20 border-amber-500/40'
                      : 'bg-black/50 border-neutral-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[9px] font-black text-purple-400">
                          {m.displayId || '#000'}
                        </span>
                        <span className="text-[8px] font-black uppercase text-neutral-400 bg-neutral-800 px-1.5 py-0.5 rounded">
                          {secKey.toUpperCase()} · ₹{m.entryFee || 0}
                        </span>
                        {m.isPinned && (
                          <span className="text-[8px] font-black uppercase text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded">
                            Pinned
                          </span>
                        )}
                        {m.isHidden && (
                          <span className="text-[8px] font-black uppercase text-red-400 bg-red-500/10 px-1.5 py-0.5 rounded">
                            Hidden
                          </span>
                        )}
                        {m.joiningLocked && (
                          <span className="text-[8px] font-black uppercase text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded">
                            Join Locked
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-black text-white truncate mt-1">{m.title}</p>
                      <p className="text-[9px] font-bold text-neutral-500">
                        {m.playersCount || 0}/{m.totalSlots || m.maxPlayers || 20} Slots · Status: {(m.status || 'upcoming').toUpperCase()}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleQuickMatchUpdate(m.id, { isPinned: !m.isPinned }, m.isPinned ? 'Unpinned' : 'Pinned to top')}
                        className={`p-1.5 rounded-lg border ${
                          m.isPinned
                            ? 'bg-amber-500/20 border-amber-500/40 text-amber-400'
                            : 'bg-neutral-900 border-neutral-800 text-neutral-400'
                        }`}
                        title="Pin to top"
                      >
                        {m.isPinned ? <PinOff size={12} /> : <Pin size={12} />}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleQuickMatchUpdate(m.id, { isHidden: !m.isHidden }, m.isHidden ? 'Match visible' : 'Match hidden')}
                        className={`p-1.5 rounded-lg border ${
                          m.isHidden
                            ? 'bg-red-500/20 border-red-500/40 text-red-400'
                            : 'bg-neutral-900 border-neutral-800 text-neutral-400'
                        }`}
                        title={m.isHidden ? 'Show match' : 'Hide match'}
                      >
                        {m.isHidden ? <EyeOff size={12} /> : <Eye size={12} />}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleQuickMatchUpdate(m.id, { joiningLocked: !m.joiningLocked }, m.joiningLocked ? 'Joining unlocked' : 'Joining locked')}
                        className={`p-1.5 rounded-lg border ${
                          m.joiningLocked
                            ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                            : 'bg-neutral-900 border-neutral-800 text-neutral-400'
                        }`}
                        title={m.joiningLocked ? 'Unlock joining' : 'Lock joining'}
                      >
                        {m.joiningLocked ? <Lock size={12} /> : <Unlock size={12} />}
                      </button>
                    </div>
                  </div>

                  {/* Quick Status Switch + Actions */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5">
                    <div className="flex items-center gap-1">
                      {(['upcoming', 'ongoing', 'completed'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleQuickMatchUpdate(m.id, { status: st }, `Status → ${st.toUpperCase()}`)}
                          className={`px-2 py-1 rounded-lg text-[8px] font-black uppercase ${
                            (m.status || 'upcoming') === st
                              ? st === 'ongoing'
                                ? 'bg-amber-500 text-black'
                                : st === 'completed'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-blue-600 text-white'
                              : 'bg-neutral-900 text-neutral-500 hover:text-white'
                          }`}
                        >
                          {st === 'ongoing' ? 'Live' : st === 'completed' ? 'Done' : 'Upcoming'}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onDeclareRoom(m)}
                        className="p-1.5 bg-purple-500/15 text-purple-400 rounded-lg hover:bg-purple-600 hover:text-white"
                        title="Room ID & Pass"
                      >
                        <Key size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeclareResult(m)}
                        className="p-1.5 bg-emerald-500/15 text-emerald-400 rounded-lg hover:bg-emerald-600 hover:text-white"
                        title="Declare Result"
                      >
                        <Trophy size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditMatch(m)}
                        className="p-1.5 bg-blue-500/15 text-blue-400 rounded-lg hover:bg-blue-600 hover:text-white"
                        title="Edit Match"
                      >
                        <Edit2 size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMatch(m.id)}
                        className="p-1.5 bg-red-500/15 text-red-400 rounded-lg hover:bg-red-600 hover:text-white"
                        title="Delete Match"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
