import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  Loader2,
  Gamepad,
  X,
  Trophy,
  Star,
  Plus,
  Shield,
  ShieldAlert,
  PauseCircle,
  PlayCircle,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Pin,
  Edit3,
  Megaphone,
  Sliders
} from 'lucide-react';
import { Page, Tournament, TournamentSectionKey, TournamentTabConfig, User } from '../types';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import { collection, doc, onSnapshot, query, where, orderBy, setDoc, updateDoc } from 'firebase/firestore';
import RulesModal from '../components/RulesModal';
import SafeImage from '../components/SafeImage';
import {
  BR_MATCH_BANNER_IMAGE,
  SURVIVAL_MATCH_BANNER_IMAGE,
  FREE_ENTRY_BANNER_IMAGE,
  CANONICAL_GAME_MODES,
  normalizeToThreeCanonicalModes,
  DEFAULT_TOURNAMENT_TAB_CONFIG,
  mergeTournamentTabConfig,
  getTournamentSectionKey,
  isAdminAccount
} from '../constants';

interface TournamentListProps {
  user?: User | null;
  onPageChange: (page: Page, id?: string) => void;
  selectedGameId?: string | null;
  joinedMatchIds: string[];
}

// Reusable Golden Coin Component for ₹ Token / Coins
function GoldenCoinIcon({ size = 16 }: { size?: number }) {
  return (
    <div
      style={{ width: size, height: size }}
      className="rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-yellow-600 p-[1px] shadow-xs flex items-center justify-center shrink-0"
    >
      <div className="w-full h-full rounded-full bg-gradient-to-tr from-amber-600 to-yellow-400 flex items-center justify-center text-black font-black text-[9px] leading-none select-none">
        ₹
      </div>
    </div>
  );
}

// Format tournament date/time string to "Time : DD/MM/YYYY at hh:mm A"
function formatTournamentSchedule(timeStr?: string) {
  if (!timeStr) return 'Time : 21/08/2026 at 08:00 AM';
  try {
    const d = new Date(timeStr);
    if (isNaN(d.getTime())) {
      return `Time : ${timeStr}`;
    }
    const day = d.getDate().toString().padStart(2, '0');
    const month = (d.getMonth() + 1).toString().padStart(2, '0');
    const year = d.getFullYear();
    let hours = d.getHours();
    const minutes = d.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const strHours = hours.toString().padStart(2, '0');
    return `Time : ${day}/${month}/${year} at ${strHours}:${minutes} ${ampm}`;
  } catch {
    return `Time : ${timeStr}`;
  }
}

// Default Fallback Esports artwork based on Section/Mode
function getDefaultEsportsImage(section?: string, mode?: string) {
  const s = (section || '').toLowerCase();
  const m = (mode || '').toLowerCase();

  if (s.includes('survival') || m.includes('survival')) {
    return SURVIVAL_MATCH_BANNER_IMAGE;
  }
  if (s.includes('free') || m.includes('free')) {
    return FREE_ENTRY_BANNER_IMAGE;
  }
  return BR_MATCH_BANNER_IMAGE;
}

export default function Tournaments({ user, onPageChange, joinedMatchIds }: TournamentListProps) {
  const { gameId } = useParams();
  const [searchParams] = useSearchParams();
  const selectedGameId = gameId;
  const selectedModeId = searchParams.get('mode');
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [, setGameModes] = useState<{ id: string; title: string; category?: string; subtitle?: string; gameId?: string }[]>(CANONICAL_GAME_MODES);
  const [loading, setLoading] = useState(true);
  const [selectedPrizeMatch, setSelectedPrizeMatch] = useState<Tournament | null>(null);
  const [selectedResultsMatch, setSelectedResultsMatch] = useState<Tournament | null>(null);
  const [selectedRulesMatch, setSelectedRulesMatch] = useState<Tournament | null>(null);
  const [matchResults, setMatchResults] = useState<any>(null);
  const [loadingResults, setLoadingResults] = useState(false);

  const [tabConfig, setTabConfig] = useState<TournamentTabConfig>(DEFAULT_TOURNAMENT_TAB_CONFIG);
  const [showHiddenForAdmin, setShowHiddenForAdmin] = useState(true);
  const [takeoverBusyId, setTakeoverBusyId] = useState<string | null>(null);

  const isAdminUser = isAdminAccount(
    user?.email || auth.currentUser?.email,
    user?.id || auth.currentUser?.uid,
    user?.isAdmin
  );

  // Tabs: Ongoing, Upcoming, Resulted
  const statusParam = searchParams.get('status') as 'upcoming' | 'ongoing' | 'completed' | null;
  const [activeTab, setActiveTab] = useState<'upcoming' | 'ongoing' | 'completed'>(
    statusParam || DEFAULT_TOURNAMENT_TAB_CONFIG.defaultStatusTab
  );
  const [showIdPass, setShowIdPass] = useState<{ isOpen: boolean; roomId?: string; roomPass?: string }>({ isOpen: false });

  useEffect(() => {
    if (statusParam && (statusParam === 'upcoming' || statusParam === 'ongoing' || statusParam === 'completed')) {
      setActiveTab(statusParam);
    }
  }, [statusParam]);

  // Listen to real-time Tournament Tab Admin configuration
  useEffect(() => {
    const configRef = doc(db, 'appSettings', 'tournament_tab_config');
    const unsubscribe = onSnapshot(
      configRef,
      (snap) => {
        const merged = mergeTournamentTabConfig(snap.exists() ? (snap.data() as Partial<TournamentTabConfig>) : null);
        setTabConfig(merged);

        setActiveTab((prev) => {
          if (statusParam && merged.statusTabs[statusParam]?.visible) {
            return statusParam;
          }
          if (merged.statusTabs[prev]?.visible) {
            return prev;
          }
          if (merged.statusTabs[merged.defaultStatusTab]?.visible) {
            return merged.defaultStatusTab;
          }
          const firstVisible = (['ongoing', 'upcoming', 'completed'] as const).find(
            (k) => merged.statusTabs[k]?.visible
          );
          return firstVisible || 'upcoming';
        });
      },
      (err) => {
        console.warn('Tournament tab config listener fallback:', err);
      }
    );
    return () => unsubscribe();
  }, [statusParam]);

  const handleCopy = (text: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
  };

  // Match Categories: 'all' | 'br' (₹6) | 'survival' (₹12) | 'free' (₹0)
  const [categoryTab, setCategoryTab] = useState<'all' | 'br' | 'survival' | 'free'>(() => {
    if (selectedModeId) {
      const s = selectedModeId.toLowerCase();
      if (s.includes('free')) return 'free';
      if (s.includes('survival')) return 'survival';
      if (s.includes('br')) return 'br';
    }
    return 'all';
  });

  useEffect(() => {
    if (selectedModeId) {
      const s = selectedModeId.toLowerCase();
      if (s.includes('free')) setCategoryTab('free');
      else if (s.includes('survival')) setCategoryTab('survival');
      else if (s.includes('br')) setCategoryTab('br');
    }
  }, [selectedModeId]);

  // Direct Admin Takeover Actions
  const handleTogglePauseAllJoining = async () => {
    if (!isAdminUser) return;
    setTakeoverBusyId('global_pause');
    try {
      await setDoc(
        doc(db, 'appSettings', 'tournament_tab_config'),
        { ...tabConfig, pauseAllJoining: !tabConfig.pauseAllJoining, updatedAt: new Date().toISOString() },
        { merge: true }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'appSettings/tournament_tab_config');
    } finally {
      setTakeoverBusyId(null);
    }
  };

  const handleToggleSectionLock = async (secKey: TournamentSectionKey) => {
    if (!isAdminUser) return;
    setTakeoverBusyId(`sec_lock_${secKey}`);
    try {
      await setDoc(
        doc(db, 'appSettings', 'tournament_tab_config'),
        {
          ...tabConfig,
          sections: {
            ...tabConfig.sections,
            [secKey]: {
              ...tabConfig.sections[secKey],
              joiningLocked: !tabConfig.sections[secKey].joiningLocked
            }
          },
          updatedAt: new Date().toISOString()
        },
        { merge: true }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'appSettings/tournament_tab_config');
    } finally {
      setTakeoverBusyId(null);
    }
  };

  const handleQuickMatchUpdate = async (matchId: string, patch: Record<string, any>) => {
    if (!isAdminUser) return;
    setTakeoverBusyId(matchId);
    try {
      await updateDoc(doc(db, 'matches', matchId), patch);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `matches/${matchId}`);
    } finally {
      setTakeoverBusyId(null);
    }
  };

  // Derive consistent page title
  const getPageTitle = () => tabConfig.headerTitle?.trim() || 'TOURNAMENTS';

  const filteredMatches = tournaments
    .filter((m) => {
      const status = m.status || 'upcoming';
      // Handle legacy 'active' status
      if (status === 'active' && activeTab === 'upcoming') {
        // allow
      } else if (status !== activeTab) {
        return false;
      }

      // Exclude any legacy non-BR modes (Clash Squad, Lone Wolf)
      const mSec = (m.section || '').toLowerCase();
      const mMod = (m.mode || '').toLowerCase();
      const mTit = (m.title || '').toLowerCase();
      const mModId = (m.modeId || '').toLowerCase();

      if (
        mSec.includes('clash') || mSec.includes('cs') ||
        mMod.includes('cs') || mModId.includes('cs') ||
        mSec.includes('lone') || mMod.includes('lone') || mModId.includes('lone') ||
        mSec.includes('2v2') || mMod.includes('2v2') || mTit.includes('2v2') ||
        mMod.includes('duo') || mSec.includes('duo')
      ) {
        return false;
      }

      const secKey = getTournamentSectionKey(m);
      const secVisible = tabConfig.sections[secKey]?.visible !== false;

      // Enforce per-section visibility & per-match hidden flag
      if (!secVisible && !(isAdminUser && showHiddenForAdmin)) {
        return false;
      }
      if (m.isHidden && !(isAdminUser && showHiddenForAdmin)) {
        return false;
      }

      // Filter by categoryTab
      const entryFee = Number(m.entryFee) || 0;
      const isFree = entryFee === 0 || mModId === 'free_entry' || mTit.includes('free') || mSec.includes('free');
      const isBR = entryFee === 6 || mModId === 'br_match' || mTit.includes('br') || mSec.includes('battle royale');
      const isSurvival = entryFee === 12 || mModId === 'survival_match' || mTit.includes('survival') || mSec.includes('survival');

      if (categoryTab === 'free') {
        return isFree;
      }
      if (categoryTab === 'br') {
        return isBR && !isFree;
      }
      if (categoryTab === 'survival') {
        return isSurvival && !isFree;
      }

      // If 'all', accept if it fits any of the 3 canonical categories or matches standard criteria
      return isFree || isBR || isSurvival || entryFee === 6 || entryFee === 12 || entryFee === 0;
    })
    .sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));

  useEffect(() => {
    if (selectedResultsMatch) {
      setLoadingResults(true);
      const fetchResults = async () => {
        try {
          const { getDocs, query, collection, where } = await import('firebase/firestore');
          const resSnap = await getDocs(query(collection(db, 'matchResults'), where('matchId', '==', selectedResultsMatch.id)));
          if (!resSnap.empty) {
            setMatchResults(resSnap.docs[0].data());
          } else {
            alert('Results not found for this match.');
            setSelectedResultsMatch(null);
          }
        } catch (error) {
          console.error("Error fetching results:", error);
        } finally {
          setLoadingResults(false);
        }
      };
      fetchResults();
    } else {
      setMatchResults(null);
    }
  }, [selectedResultsMatch]);

  // Listen to gameModes collection for dynamic mode titles and icons
  useEffect(() => {
    const qModes = query(collection(db, 'gameModes'), orderBy('order', 'asc'));
    const unsubModes = onSnapshot(
      qModes,
      (snapshot) => {
        const modesData = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data()
        })) as { id: string; title: string; category?: string; subtitle?: string; gameId?: string }[];
        setGameModes(normalizeToThreeCanonicalModes(modesData, selectedGameId || 'freefire'));
      },
      (error) => {
        console.warn('Error fetching game modes for Tournaments page:', error);
        setGameModes(CANONICAL_GAME_MODES);
      }
    );

    return () => unsubModes();
  }, [selectedGameId]);

  useEffect(() => {
    const q = selectedGameId
      ? query(collection(db, 'matches'), where('gameId', '==', selectedGameId), orderBy('createdAt', 'desc'))
      : query(collection(db, 'matches'), orderBy('createdAt', 'desc'));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(docSnap => ({
        id: docSnap.id,
        ...docSnap.data()
      })) as Tournament[];
      setTournaments(data);
      setLoading(false);
    }, (error) => {
      if (error.message.includes('index')) {
        onSnapshot(collection(db, 'matches'), (snap) => {
          setTournaments(snap.docs.map(d => ({ id: d.id, ...d.data() }) as Tournament));
          setLoading(false);
        }, (err) => handleFirestoreError(err, OperationType.LIST, 'matches'));
      } else {
        handleFirestoreError(error, OperationType.LIST, 'matches');
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [selectedGameId]);

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center pt-24 bg-[#081226]">
        <Loader2 size={32} className="text-cyan-400 animate-spin mb-4" />
        <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400">Loading contests...</p>
      </div>
    );
  }

  const visibleStatusTabs = (['ongoing', 'upcoming', 'completed'] as const).filter(
    (k) => tabConfig.statusTabs[k]?.visible !== false
  );

  const visibleFilterKeys = (['all', 'br', 'survival', 'free'] as const).filter(
    (k) => tabConfig.filterButtons[k]?.visible
  );

  const activeSectionConfig = categoryTab !== 'all' ? tabConfig.sections[categoryTab] : null;

  return (
    <div className="min-h-screen bg-[#070e20] text-white pb-24 max-w-lg mx-auto select-none">
      {/* 1. Page Header */}
      <header className="sticky top-0 z-40 bg-[#0a1835] border-b border-[#142850] shadow-md">
        <div className="flex items-center justify-between px-4 py-3.5">
          <button
            onClick={() => onPageChange(Page.HOME)}
            className="p-1 -ml-1 text-white hover:text-cyan-400 active:scale-95 transition-transform"
            aria-label="Back to home"
          >
            <ChevronLeft size={26} className="stroke-[2.5]" />
          </button>

          <h1 className={`text-base sm:text-lg font-black uppercase tracking-tight text-white text-center flex-1 ${isAdminUser ? '' : 'pr-6'}`}>
            {getPageTitle()}
          </h1>

          {isAdminUser && (
            <button
              onClick={() => onPageChange(Page.ADMIN, 'tournament_tab')}
              className="p-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/25 active:scale-95 transition-all"
              title="Open Tournament Tab Admin Control"
            >
              <Sliders size={16} />
            </button>
          )}
        </div>

        {/* 2. Dynamic Status Tabs: Ongoing | Upcoming | Resulted */}
        {visibleStatusTabs.length > 0 && (!tabConfig.maintenanceMode || isAdminUser) && (
          <div className="flex items-center justify-between border-t border-[#122347] bg-[#0a1835] px-2">
            {visibleStatusTabs.map((statusKey) => (
              <button
                key={statusKey}
                onClick={() => setActiveTab(statusKey)}
                className={`flex-1 py-3 text-center text-xs sm:text-[13px] font-bold tracking-wide transition-all relative ${
                  activeTab === statusKey
                    ? 'text-white'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <span>{tabConfig.statusTabs[statusKey].label}</span>
                {activeTab === statusKey && (
                  <motion.div
                    layoutId="tournamentActiveTabUnderline"
                    className="absolute bottom-0 inset-x-4 h-[2.5px] bg-white rounded-t-full shadow-sm"
                  />
                )}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Admin Takeover Bar */}
      {isAdminUser && (
        <div className="px-4 pt-3">
          <div className="p-3 bg-gradient-to-r from-[#13254a] to-[#0d1c3a] border border-amber-500/35 rounded-2xl shadow-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield size={14} className="text-amber-400 shrink-0" />
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                  Admin Takeover Mode
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowHiddenForAdmin((v) => !v)}
                  className={`px-2 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider border flex items-center gap-1 transition-all ${
                    showHiddenForAdmin
                      ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                      : 'bg-white/5 border-white/10 text-neutral-400'
                  }`}
                >
                  {showHiddenForAdmin ? <Eye size={11} /> : <EyeOff size={11} />}
                  <span>{showHiddenForAdmin ? 'Hidden On' : 'User View'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => onPageChange(Page.ADMIN, 'tournament_tab')}
                className="px-2.5 py-1.5 bg-amber-500 text-black rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm"
              >
                <Sliders size={11} />
                <span>Total Control</span>
              </button>
              <button
                onClick={() => onPageChange(Page.ADMIN_CREATE_MATCH)}
                className="px-2.5 py-1.5 bg-[#45c4a0] text-black rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm"
              >
                <Plus size={11} />
                <span>New Match</span>
              </button>
              <button
                onClick={handleTogglePauseAllJoining}
                disabled={takeoverBusyId === 'global_pause'}
                className={`px-2.5 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center gap-1 border transition-all ${
                  tabConfig.pauseAllJoining
                    ? 'bg-red-500/20 border-red-500/50 text-red-300'
                    : 'bg-[#09152b] border-white/10 text-neutral-200 hover:border-amber-400/40'
                }`}
              >
                {tabConfig.pauseAllJoining ? <PlayCircle size={11} /> : <PauseCircle size={11} />}
                <span>{tabConfig.pauseAllJoining ? 'Resume Join' : 'Pause All'}</span>
              </button>
              {categoryTab !== 'all' && activeSectionConfig && (
                <button
                  onClick={() => handleToggleSectionLock(categoryTab)}
                  disabled={takeoverBusyId === `sec_lock_${categoryTab}`}
                  className={`px-2.5 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center gap-1 border transition-all ${
                    activeSectionConfig.joiningLocked
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                      : 'bg-[#09152b] border-white/10 text-neutral-200'
                  }`}
                >
                  {activeSectionConfig.joiningLocked ? <Unlock size={11} /> : <Lock size={11} />}
                  <span>
                    {activeSectionConfig.joiningLocked
                      ? `Unlock ${activeSectionConfig.label}`
                      : `Lock ${activeSectionConfig.label}`}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Top Announcement Banner */}
      {tabConfig.announcementEnabled && tabConfig.announcementText.trim() !== '' && (!tabConfig.maintenanceMode || isAdminUser) && (
        <div className="px-4 pt-3">
          <div className="px-3.5 py-2.5 bg-gradient-to-r from-cyan-500/15 via-blue-500/15 to-amber-500/15 border border-cyan-400/35 rounded-2xl flex items-center gap-2.5">
            <Megaphone size={15} className="text-cyan-300 shrink-0" />
            <p className="text-[11px] font-bold text-cyan-100 leading-snug">
              {tabConfig.announcementText}
            </p>
          </div>
        </div>
      )}

      {/* Maintenance Mode Gate */}
      {tabConfig.maintenanceMode && !isAdminUser ? (
        <div className="px-4 py-12">
          <div className="p-8 bg-[#09152b] border border-red-500/30 rounded-3xl text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400">
              <ShieldAlert size={28} />
            </div>
            <div>
              <h2 className="text-base font-black uppercase tracking-tight text-white">
                Tournaments Under Maintenance
              </h2>
              <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed">
                {tabConfig.maintenanceMessage || DEFAULT_TOURNAMENT_TAB_CONFIG.maintenanceMessage}
              </p>
            </div>
            <button
              onClick={() => onPageChange(Page.HOME)}
              className="px-6 py-2.5 bg-[#45c4a0] hover:bg-[#3db392] text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-emerald-500/20"
            >
              Back to Home
            </button>
          </div>
        </div>
      ) : (
        <>
          {tabConfig.maintenanceMode && isAdminUser && (
            <div className="px-4 pt-3">
              <div className="px-3.5 py-2 bg-red-500/20 border border-red-500/40 rounded-xl flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-red-300">
                  Maintenance Mode Active (Admin Preview)
                </span>
                <button
                  onClick={() => onPageChange(Page.ADMIN, 'tournament_tab')}
                  className="text-[9px] font-black uppercase text-white underline"
                >
                  Disable
                </button>
              </div>
            </div>
          )}

          {tabConfig.pauseAllJoining && (
            <div className="px-4 pt-3">
              <div className="px-3.5 py-2 bg-amber-500/15 border border-amber-500/35 rounded-xl flex items-center gap-2">
                <PauseCircle size={14} className="text-amber-400 shrink-0" />
                <span className="text-[10px] font-bold text-amber-200">
                  Match joining is temporarily paused by Admin.
                </span>
              </div>
            </div>
          )}

          {/* 2.5 Category Filter Control */}
          {tabConfig.showFilterBar && visibleFilterKeys.length > 0 && (
            <div className="px-4 pt-3.5 pb-1 bg-[#070e20]">
              <div className="flex items-center gap-1 p-1 bg-[#0a1835] border border-[#142850] rounded-2xl select-none">
                {visibleFilterKeys.map((key) => (
                  <button
                    key={key}
                    onClick={() => setCategoryTab(key)}
                    className={`${visibleFilterKeys.length === 1 ? 'w-full' : 'flex-1'} py-2 px-2 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap transition-all ${
                      categoryTab === key
                        ? 'bg-[#1e3461] text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tabConfig.filterButtons[key].label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Optional Section Notice Banner */}
          {activeSectionConfig && activeSectionConfig.notice?.trim() !== '' && (
            <div className="px-4 pt-3">
              <div className="px-3.5 py-2 bg-[#0b1b3a] border border-cyan-500/30 rounded-xl text-[11px] font-bold text-cyan-200">
                {activeSectionConfig.notice}
              </div>
            </div>
          )}

          {/* 3. Tournament Cards Container */}
          <div className="px-4 py-4 sm:px-5 sm:py-5 space-y-5">
            {activeSectionConfig && !activeSectionConfig.visible && !isAdminUser ? (
              <div className="py-20 flex flex-col items-center justify-center bg-[#09152b] rounded-3xl border border-dashed border-[#1a315e] px-6 text-center">
                <EyeOff size={34} className="text-[#203c74] mb-3" />
                <p className="text-xs font-black uppercase tracking-widest text-neutral-400">
                  {activeSectionConfig.label} section is currently hidden
                </p>
                <p className="text-[10px] text-neutral-500 mt-1 font-medium">
                  Check other modes or come back shortly!
                </p>
              </div>
            ) : filteredMatches.length === 0 ? (
              <div className="py-20 flex flex-col items-center justify-center bg-[#09152b] rounded-3xl border border-dashed border-[#1a315e] px-6 text-center">
                <Gamepad size={36} className="text-[#203c74] mb-3" />
                <p className="text-xs font-black uppercase tracking-widest text-neutral-400">
                  No {activeTab === 'completed' ? 'resulted' : activeTab} tournaments found
                </p>
                <p className="text-[10px] text-neutral-500 mt-1 font-medium">
                  Check back soon for new battleground contests!
                </p>
              </div>
            ) : (
              filteredMatches.map((t, idx) => {
                const isJoined = joinedMatchIds.includes(t.id);
                const isOngoing = t.status === 'ongoing';
                const isCompleted = t.status === 'completed';
                const secKey = getTournamentSectionKey(t);
                const isSectionHidden = tabConfig.sections[secKey]?.visible === false;
                const isJoinLocked =
                  tabConfig.pauseAllJoining ||
                  Boolean(tabConfig.sections[secKey]?.joiningLocked) ||
                  Boolean(t.joiningLocked);

                // Calculate Prize Pool Number
                const getCalculatedPrizePool = () => {
                  if (t.prizePool && Number(t.prizePool) > 0) return Number(t.prizePool);
                  if (t.prizeDistribution && Object.keys(t.prizeDistribution).length > 0) {
                    const total = (Object.values(t.prizeDistribution) as any[]).reduce((sum: number, val: any) => sum + (Number(val) || 0), 0);
                    if (total > 0) return total;
                  }
                  if (t.prize) {
                    const parsed = parseInt(String(t.prize).replace(/[^0-9]/g, ''));
                    if (!isNaN(parsed) && parsed > 0) return parsed;
                  }
                  return 300;
                };

                const prizePoolNum = getCalculatedPrizePool();

                // Calculate Winning System
                const getWinningSystemInfo = () => {
                  if (t.prizeType === 'survival') {
                    return { label: 'PER KILL', value: 0 };
                  }
                  if (t.prizeType === 'perKill') {
                    return { label: 'PER KILL', value: Number(t.perKillAmount) || 0 };
                  }
                  if (t.perKillAmount && Number(t.perKillAmount) > 0) {
                    return { label: 'PER KILL', value: Number(t.perKillAmount) };
                  }
                  return { label: 'PER KILL', value: 0 };
                };

                const winningInfo = getWinningSystemInfo();

                // Slots & Progress calculations (Standard 20 Slots)
                const totalSlots = t.totalSlots || t.maxPlayers || 20;
                const playersCount = t.playersCount || (t.players ? t.players.length : 0);
                const spotsLeft = Math.max(0, totalSlots - playersCount);
                const progressPercentage = Math.min(100, Math.max(0, (playersCount / totalSlots) * 100));

                // Dynamic title with displayId
                const displayTitle = () => {
                  const title = t.title || 'BR MATCH';
                  const idTag = t.displayId ? `${t.displayId}` : (t as any).matchNumber ? `#${(t as any).matchNumber}` : '';
                  if (idTag && !title.includes(idTag)) {
                    return `${title} ${idTag}`;
                  }
                  return title;
                };

                // Map and section names
                const mapName = (t.map || 'BERMUDA').toUpperCase();
                const typeName = (t.section || 'BATTLE ROYALE').toUpperCase();
                const entryFeeValue = t.entryFee !== undefined && t.entryFee !== null ? Number(t.entryFee) : 0;
                const entryPerPlayer = entryFeeValue;

                // Tournament banner image
                const cardImage = t.image || getDefaultEsportsImage(t.section, t.mode);

                return (
                  <motion.div
                    key={t.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.04 }}
                    onClick={() => onPageChange(Page.MATCH_DETAILS, t.id)}
                    className={`w-full rounded-2xl overflow-hidden shadow-2xl bg-white flex flex-col border cursor-pointer transition-all duration-200 ${
                      t.isPinned
                        ? 'border-amber-400 ring-2 ring-amber-400/30'
                        : 'border-neutral-200 hover:border-blue-400/50 hover:shadow-blue-500/10'
                    } ${(t.isHidden || isSectionHidden) ? 'opacity-80' : ''}`}
                  >
                    {/* A) IMAGE SECTION */}
                    {tabConfig.cardSections.showImage && (
                      <div className="relative w-full aspect-[16/7.5] sm:aspect-[16/7] bg-[#070e20] overflow-hidden cursor-pointer">
                        <SafeImage
                          src={cardImage}
                          alt={t.title || 'Tournament'}
                          className="w-full h-full object-cover"
                          imgClassName="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
                        />

                        {t.isPinned && (
                          <div className="absolute top-2.5 left-2.5 z-10 bg-amber-500 text-black text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider shadow-md flex items-center gap-1">
                            <Pin size={10} />
                            <span>Pinned</span>
                          </div>
                        )}

                        {isJoined && (
                          <div className="absolute top-2.5 right-2.5 z-10 bg-emerald-600/90 backdrop-blur-xs text-white text-[9px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider shadow-md">
                            Joined
                          </div>
                        )}
                      </div>
                    )}

                    {/* B) DETAILS SECTION */}
                    <div className="p-4 sm:p-5 bg-white text-neutral-900 flex flex-col justify-between">
                      {/* Admin/Status Tags when present */}
                      {(t.isHidden || isSectionHidden || isJoinLocked || (!tabConfig.cardSections.showImage && (t.isPinned || isJoined))) && (
                        <div className="flex flex-wrap items-center gap-1.5 mb-2">
                          {t.isPinned && !tabConfig.cardSections.showImage && (
                            <span className="bg-amber-100 text-amber-800 text-[9px] font-black px-2 py-0.5 rounded-full uppercase">
                              Pinned
                            </span>
                          )}
                          {isJoined && !tabConfig.cardSections.showImage && (
                            <span className="bg-emerald-100 text-emerald-700 text-[9px] font-black px-2 py-0.5 rounded-full uppercase">
                              Joined
                            </span>
                          )}
                          {(t.isHidden || isSectionHidden) && (
                            <span className="bg-neutral-900 text-neutral-200 text-[9px] font-black px-2 py-0.5 rounded-full uppercase">
                              {t.isHidden ? 'Hidden Match' : 'Hidden Section'}
                            </span>
                          )}
                          {isJoinLocked && !isCompleted && !isOngoing && (
                            <span className="bg-red-100 text-red-700 text-[9px] font-black px-2 py-0.5 rounded-full uppercase">
                              Joining Locked
                            </span>
                          )}
                        </div>
                      )}

                      {/* Tournament Title */}
                      <h3 className="text-[14px] sm:text-base font-extrabold uppercase tracking-tight text-neutral-900 leading-snug cursor-pointer hover:text-blue-600 transition-colors">
                        {displayTitle()}
                      </h3>

                      {/* Time Row */}
                      {tabConfig.cardSections.showSchedule && (
                        <p className="text-[11.5px] sm:text-xs font-semibold text-neutral-600 mt-1 mb-3.5">
                          {formatTournamentSchedule(t.time)}
                        </p>
                      )}

                      {/* 3-Column Top Information Row: PRIZE POOL | PER KILL | ENTRY FEE */}
                      {tabConfig.cardSections.showTopMetrics && (
                        <div className="grid grid-cols-3 gap-2 py-2.5 border-t border-neutral-100">
                          <div
                            className="flex flex-col items-center justify-center text-center cursor-pointer group/prize py-0.5 px-1 rounded-lg hover:bg-neutral-50 transition-colors"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPrizeMatch(t);
                            }}
                          >
                            <div className="flex items-center gap-1">
                              <span className="text-[9.5px] sm:text-[10.5px] font-bold text-neutral-500 uppercase tracking-wide group-hover/prize:text-blue-600 transition-colors">
                                PRIZE POOL
                              </span>
                              <Trophy size={10} className="text-amber-500" />
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <GoldenCoinIcon size={17} />
                              <span className="text-sm sm:text-base font-black text-neutral-900 leading-none">
                                {prizePoolNum}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-col items-center justify-center text-center">
                            <span className="text-[9.5px] sm:text-[10.5px] font-bold text-neutral-500 uppercase tracking-wide">
                              {winningInfo.label}
                            </span>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <GoldenCoinIcon size={17} />
                              <span className="text-sm sm:text-base font-black text-neutral-900 leading-none">
                                {winningInfo.value}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-col items-center justify-center text-center">
                            <span className="text-[9.5px] sm:text-[10.5px] font-bold text-neutral-500 uppercase tracking-wide">
                              ENTRY FEE
                            </span>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <GoldenCoinIcon size={17} />
                              <span className="text-sm sm:text-base font-black text-neutral-900 leading-none">
                                {entryFeeValue === 0 ? 'FREE' : entryFeeValue}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* 3-Column Bottom Information Row: TYPE | ENTRY PER PLAYER | MAP */}
                      {tabConfig.cardSections.showBottomInfo && (
                        <div className="grid grid-cols-3 gap-2 py-2.5 border-t border-neutral-100">
                          <div className="flex flex-col items-center justify-center text-center">
                            <span className="text-[9.5px] sm:text-[10.5px] font-bold text-neutral-500 uppercase tracking-wide">
                              TYPE
                            </span>
                            <span className="text-[11px] sm:text-xs font-black uppercase text-neutral-900 mt-0.5 leading-tight">
                              {typeName}
                            </span>
                          </div>

                          <div className="flex flex-col items-center justify-center text-center">
                            <span className="text-[9.5px] sm:text-[10.5px] font-bold text-neutral-500 uppercase tracking-wide">
                              ENTRY PER PLAYER
                            </span>
                            <span className="text-[11px] sm:text-xs font-black uppercase text-neutral-900 mt-0.5 leading-tight">
                              {entryPerPlayer === 0 ? 'FREE' : entryPerPlayer}
                            </span>
                          </div>

                          <div className="flex flex-col items-center justify-center text-center">
                            <span className="text-[9.5px] sm:text-[10.5px] font-bold text-neutral-500 uppercase tracking-wide">
                              MAP
                            </span>
                            <span className="text-[11px] sm:text-xs font-black uppercase text-neutral-900 mt-0.5 leading-tight">
                              {mapName}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Bottom Section: Progress Bar, Spots Count, and Join Button */}
                      <div className="mt-3.5 pt-3 border-t border-neutral-100 flex items-center justify-between gap-3 sm:gap-4">
                        {tabConfig.cardSections.showSlotsBar ? (
                          <div
                            className="flex-1 cursor-pointer"
                            onClick={() => onPageChange(Page.MATCH_DETAILS, t.id)}
                          >
                            <div className="w-full h-1.5 bg-neutral-200 rounded-full overflow-hidden mb-1">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${progressPercentage}%` }}
                                className="h-full bg-amber-400 rounded-full"
                              />
                            </div>

                            <div className="flex items-center justify-between">
                              <span className="text-[10.5px] sm:text-[11.5px] font-bold text-amber-500 leading-none">
                                {spotsLeft === 0
                                  ? 'Match Full'
                                  : spotsLeft === 1
                                  ? 'Only 1 Spot Left'
                                  : `Only ${spotsLeft} Spot Left`}
                              </span>
                              <span className="text-[10.5px] sm:text-[11.5px] font-bold text-amber-500 leading-none">
                                {playersCount}/{totalSlots}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="flex-1" />
                        )}

                        <button
                          disabled={!isCompleted && !isOngoing && !isJoined && isJoinLocked}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isCompleted) {
                              if (isJoined) {
                                setSelectedResultsMatch(t);
                                return;
                              }
                            } else if (isOngoing) {
                              if (isJoined) {
                                setShowIdPass({ isOpen: true, roomId: t.roomId, roomPass: t.roomPassword });
                                return;
                              }
                            } else if (!isJoined && isJoinLocked) {
                              return;
                            }
                            onPageChange(Page.MATCH_DETAILS, t.id);
                          }}
                          className={`px-6 sm:px-7 py-2 rounded-xl text-xs sm:text-sm font-bold tracking-wide shadow-md transition-all shrink-0 active:scale-95 ${
                            isCompleted
                              ? isJoined
                                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                : 'bg-neutral-300 text-neutral-600 cursor-default'
                              : isOngoing
                              ? isJoined
                                ? 'bg-amber-500 hover:bg-amber-600 text-white animate-pulse'
                                : 'bg-neutral-300 text-neutral-600 cursor-not-allowed'
                              : isJoined
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : isJoinLocked
                              ? 'bg-neutral-300 text-neutral-600 cursor-not-allowed'
                              : 'bg-[#4285f4] hover:bg-[#3367d6] text-white'
                          }`}
                        >
                          {isCompleted
                            ? isJoined
                              ? 'Results'
                              : 'Finished'
                            : isOngoing
                            ? isJoined
                              ? 'ID Pass'
                              : 'Live'
                            : isJoined
                            ? 'Joined'
                            : isJoinLocked
                            ? 'Locked'
                            : 'Join'}
                        </button>
                      </div>

                      {/* Admin Card Takeover Strip */}
                      {isAdminUser && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-3 pt-2.5 border-t border-dashed border-neutral-200 flex flex-wrap items-center justify-between gap-1.5"
                        >
                          <div className="flex items-center gap-1">
                            {(['upcoming', 'ongoing', 'completed'] as const).map((st) => (
                              <button
                                key={st}
                                disabled={takeoverBusyId === t.id}
                                onClick={() => handleQuickMatchUpdate(t.id, { status: st })}
                                className={`px-2 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all ${
                                  t.status === st
                                    ? 'bg-[#0a1835] text-white'
                                    : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                                }`}
                              >
                                {st === 'completed' ? 'Done' : st === 'ongoing' ? 'Live' : 'Up'}
                              </button>
                            ))}
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              disabled={takeoverBusyId === t.id}
                              onClick={() => handleQuickMatchUpdate(t.id, { isPinned: !t.isPinned })}
                              title={t.isPinned ? 'Unpin' : 'Pin to top'}
                              className={`p-1.5 rounded-lg border text-[9px] font-black ${
                                t.isPinned
                                  ? 'bg-amber-100 border-amber-400 text-amber-800'
                                  : 'bg-neutral-100 border-neutral-200 text-neutral-600'
                              }`}
                            >
                              <Pin size={11} />
                            </button>
                            <button
                              disabled={takeoverBusyId === t.id}
                              onClick={() => handleQuickMatchUpdate(t.id, { isHidden: !t.isHidden })}
                              title={t.isHidden ? 'Unhide match' : 'Hide match'}
                              className={`p-1.5 rounded-lg border text-[9px] font-black ${
                                t.isHidden
                                  ? 'bg-red-100 border-red-400 text-red-700'
                                  : 'bg-neutral-100 border-neutral-200 text-neutral-600'
                              }`}
                            >
                              {t.isHidden ? <EyeOff size={11} /> : <Eye size={11} />}
                            </button>
                            <button
                              disabled={takeoverBusyId === t.id}
                              onClick={() => handleQuickMatchUpdate(t.id, { joiningLocked: !t.joiningLocked })}
                              title={t.joiningLocked ? 'Unlock joining' : 'Lock joining'}
                              className={`p-1.5 rounded-lg border text-[9px] font-black ${
                                t.joiningLocked
                                  ? 'bg-amber-100 border-amber-400 text-amber-800'
                                  : 'bg-neutral-100 border-neutral-200 text-neutral-600'
                              }`}
                            >
                              {t.joiningLocked ? <Lock size={11} /> : <Unlock size={11} />}
                            </button>
                            <button
                              onClick={() => onPageChange(Page.ADMIN_EDIT_MATCH, t.id)}
                              title="Edit Match"
                              className="p-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100"
                            >
                              <Edit3 size={11} />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Prize Pool Breakdown Modal */}
      <AnimatePresence>
        {selectedPrizeMatch && (() => {
          const isSurvival = selectedPrizeMatch.prizeType === 'survival';
          const distribution = isSurvival
            ? selectedPrizeMatch.prizeDistribution || {}
            : selectedPrizeMatch.positionPrizeDistribution || {};
          
          const validEntries = Object.entries(distribution)
            .sort(([a], [b]) => Number(a) - Number(b))
            .filter(([_, amount]) => (Number(amount) || 0) > 0);

          const calculatedTotal = validEntries.length > 0
            ? validEntries.reduce((sum, [_, amt]) => sum + (Number(amt) || 0), 0)
            : (selectedPrizeMatch.prizePool || 0);

          const displayTotalPool = calculatedTotal > 0 ? calculatedTotal : (selectedPrizeMatch.prizePool || 0);
          const winnersCount = validEntries.length > 0 
            ? validEntries.length 
            : (selectedPrizeMatch.winnersCount || (isSurvival ? 1 : 0));

          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-black/85 backdrop-blur-xs"
              onClick={() => setSelectedPrizeMatch(null)}
            >
              <motion.div
                initial={{ scale: 0.9, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.9, y: 20 }}
                className="w-full max-w-sm bg-[#09152b] border border-[#1b3464] rounded-3xl p-5 shadow-2xl relative overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="absolute top-4 right-4">
                  <button
                    onClick={() => setSelectedPrizeMatch(null)}
                    className="p-1.5 bg-[#122347] text-neutral-400 rounded-xl hover:text-white transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="flex items-center gap-3.5 mb-4">
                  <div className="w-11 h-11 rounded-2xl bg-amber-500/15 flex items-center justify-center text-amber-400 border border-amber-500/30 shrink-0 shadow-inner">
                    <Trophy size={22} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-tight text-white">Prize Breakdown</h3>
                    <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider truncate max-w-[200px]">
                      {selectedPrizeMatch.title}
                    </p>
                  </div>
                </div>

                {/* Summary Banner */}
                <div className="bg-[#0e2042] border border-[#1e3c75] rounded-2xl p-3.5 mb-4 grid grid-cols-2 gap-2 text-center">
                  <div className="border-r border-[#1e3c75] pr-2">
                    <span className="text-[9.5px] font-bold uppercase tracking-wider text-neutral-400 block">
                      Total Prize Pool
                    </span>
                    <div className="flex items-center justify-center gap-1 mt-0.5">
                      <GoldenCoinIcon size={16} />
                      <span className="text-base font-black text-amber-400">
                        {displayTotalPool}
                      </span>
                    </div>
                  </div>
                  <div className="pl-2 flex flex-col justify-center">
                    <span className="text-[9.5px] font-bold uppercase tracking-wider text-neutral-400 block">
                      {isSurvival ? 'Per Kill Reward' : 'Per Kill'}
                    </span>
                    <span className="text-base font-black text-emerald-400 mt-0.5">
                      {isSurvival ? '₹0' : `₹${selectedPrizeMatch.perKillAmount || 0}`}
                    </span>
                  </div>
                </div>

                {/* Top Winners Tag */}
                <div className="flex items-center justify-between mb-2 px-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-purple-300">
                    {winnersCount > 1 ? `Top ${winnersCount} Players Rewarded` : `Top 1 Winner`}
                  </span>
                  <span className="text-[9px] font-bold text-neutral-400 uppercase">
                    Rank System
                  </span>
                </div>

                {/* Distribution List */}
                <div className="max-h-[42vh] overflow-y-auto no-scrollbar space-y-2 pr-0.5">
                  {validEntries.length > 0 ? (
                    validEntries.map(([pos, amount]) => {
                      const posNum = Number(pos);
                      const isFirst = posNum === 1;
                      const isSecond = posNum === 2;
                      const isThird = posNum === 3;
                      
                      const rankTitle = isFirst 
                        ? '1st Place (Winner)' 
                        : isSecond 
                        ? '2nd Place' 
                        : isThird 
                        ? '3rd Place' 
                        : `Rank #${posNum}`;

                      return (
                        <div
                          key={pos}
                          className={`flex items-center justify-between p-3 rounded-xl border transition-all ${
                            isFirst
                              ? 'bg-amber-500/10 border-amber-500/30'
                              : 'bg-[#0d1e3d] border-[#1b3464]'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className={`text-[11px] font-black w-7 ${isFirst ? 'text-amber-400' : 'text-neutral-400'}`}>
                              #{pos}
                            </span>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-200">
                              {rankTitle}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 font-black text-sm text-emerald-400">
                            <GoldenCoinIcon size={14} />
                            <span>{amount}</span>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className="text-[11px] font-black text-amber-400 w-7">#1</span>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-200">
                          1st Place (Winner)
                        </span>
                      </div>
                      <div className="flex items-center gap-1 font-black text-sm text-emerald-400">
                        <GoldenCoinIcon size={14} />
                        <span>{displayTotalPool}</span>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  onClick={() => setSelectedPrizeMatch(null)}
                  className="w-full h-10 bg-[#122347] hover:bg-[#1a315e] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all mt-4"
                >
                  Close
                </button>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* Match Results Modal */}
      <AnimatePresence>
        {selectedResultsMatch && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/85 backdrop-blur-xs"
            onClick={() => setSelectedResultsMatch(null)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="w-full max-w-sm bg-[#09152b] border border-[#1b3464] rounded-3xl p-6 shadow-2xl relative overflow-hidden flex flex-col max-h-[85vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6 relative">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-amber-500/10 flex items-center justify-center text-amber-400 border border-amber-500/20">
                    <Trophy size={22} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-tight text-white line-clamp-1">{selectedResultsMatch.title}</h3>
                    <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Match Results View</p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedResultsMatch(null)}
                  className="p-1.5 bg-[#122347] text-neutral-400 rounded-xl hover:text-white transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {loadingResults ? (
                <div className="flex-1 flex flex-col items-center justify-center py-16">
                  <Loader2 size={28} className="text-cyan-400 animate-spin mb-3" />
                  <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400">Fetching standings...</p>
                </div>
              ) : matchResults ? (
                <div className="flex-1 overflow-hidden flex flex-col">
                  {/* Summary Stats */}
                  <div className="grid grid-cols-2 gap-2.5 mb-4">
                    <div className="p-3 bg-[#0d1e3d] rounded-xl border border-[#1b3464]">
                      <p className="text-[8px] font-bold uppercase text-neutral-400 tracking-wider mb-0.5">Participants</p>
                      <p className="text-sm font-black text-white">{matchResults.results?.length || 0}</p>
                    </div>
                    <div className="p-3 bg-[#0d1e3d] rounded-xl border border-[#1b3464]">
                      <p className="text-[8px] font-bold uppercase text-neutral-400 tracking-wider mb-0.5">Total Distributed</p>
                      <p className="text-sm font-black text-emerald-400">
                        ₹{((matchResults.results || []).reduce((sum: number, r: any) => sum + (r.winningAmount || 0), 0) || 0).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto no-scrollbar space-y-2.5 pr-1">
                    {matchResults.results
                      ?.sort((a: any, b: any) => {
                        const isSurvival = matchResults.prizeType === 'survival' || matchResults.section !== 'Battle Royale';
                        if (isSurvival) return a.rankOrKills - b.rankOrKills;
                        return b.rankOrKills - a.rankOrKills;
                      })
                      .map((res: any, idx: number) => {
                        const isWinner = res.rankOrKills === 1 && (matchResults.prizeType === 'survival' || matchResults.section !== 'Battle Royale');

                        return (
                          <div
                            key={`${res.userId}_${res.slot || idx}`}
                            className={`flex items-center justify-between p-3.5 rounded-xl border transition-all ${
                              isWinner
                                ? 'bg-amber-500/10 border-amber-500/30'
                                : 'bg-[#0d1e3d] border-[#1b3464]'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-black border ${
                                isWinner
                                  ? 'bg-amber-400 text-black border-amber-300'
                                  : 'bg-[#142850] text-neutral-300 border-white/10'
                              }`}>
                                {matchResults.prizeType === 'perKill' ? 'K' : `#${res.rankOrKills}`}
                              </div>
                              <div>
                                <h4 className={`text-xs font-bold ${isWinner ? 'text-amber-300' : 'text-white'}`}>
                                  {res.ign || res.username}
                                </h4>
                                {matchResults.prizeType === 'perKill' && (
                                  <p className="text-[8px] font-bold uppercase text-neutral-400 tracking-wider">
                                    {res.rankOrKills} Kills
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="text-right">
                              <p className={`text-xs sm:text-sm font-black ${res.winningAmount > 0 ? 'text-emerald-400' : 'text-neutral-500'}`}>
                                {res.winningAmount > 0 ? `+₹${res.winningAmount}` : '₹0'}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center py-16">
                  <p className="text-xs text-neutral-400 font-medium">Results pending declaration</p>
                </div>
              )}

              <button
                onClick={() => setSelectedResultsMatch(null)}
                className="mt-5 w-full py-3 bg-[#122347] hover:bg-[#1a315e] text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-colors"
              >
                Close Results
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ID Pass Modal */}
      <AnimatePresence>
        {showIdPass.isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/85 backdrop-blur-xs"
            onClick={() => setShowIdPass({ isOpen: false })}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="w-full max-w-sm bg-[#09152b] border border-[#1b3464] rounded-3xl p-6 shadow-2xl relative overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6 relative">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-amber-500/10 flex items-center justify-center text-amber-400 border border-amber-500/20">
                    <Star size={22} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-tight text-white line-clamp-1">Room Credentials</h3>
                    <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Authorized Battleground Access</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowIdPass({ isOpen: false })}
                  className="p-1.5 bg-[#122347] text-neutral-400 rounded-xl hover:text-white transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-3 mb-6 relative z-10">
                <div className="p-3.5 bg-[#0d1e3d] rounded-xl border border-[#1b3464]">
                  <p className="text-[8px] font-bold uppercase text-neutral-400 tracking-wider mb-1">Room ID</p>
                  <div className="flex items-center justify-between">
                    <p className="text-base font-black text-white tracking-widest">{showIdPass.roomId || 'PENDING'}</p>
                    <button
                      onClick={() => handleCopy(showIdPass.roomId || '')}
                      className="p-1.5 bg-[#142850] text-neutral-300 rounded-lg hover:text-white transition-colors"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
                <div className="p-3.5 bg-[#0d1e3d] rounded-xl border border-[#1b3464]">
                  <p className="text-[8px] font-bold uppercase text-neutral-400 tracking-wider mb-1">Password</p>
                  <div className="flex items-center justify-between">
                    <p className="text-base font-black text-white tracking-widest">{showIdPass.roomPass || 'PENDING'}</p>
                    <button
                      onClick={() => handleCopy(showIdPass.roomPass || '')}
                      className="p-1.5 bg-[#142850] text-neutral-300 rounded-lg hover:text-white transition-colors"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
              </div>

              <p className="text-[9px] text-amber-400/80 font-medium bg-amber-500/10 p-3 rounded-xl border border-amber-500/20 mb-6 leading-relaxed">
                Authorized access. Do not share room credentials. Multiple logins on the same credentials will trigger an anti-cheat flag.
              </p>

              <button
                onClick={() => setShowIdPass({ isOpen: false })}
                className="w-full py-3 bg-[#4285f4] hover:bg-[#3367d6] text-white text-xs font-bold uppercase tracking-wider rounded-xl active:scale-95 transition-transform shadow-md"
              >
                Enter Battle
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Rules Modal */}
      <RulesModal
        isOpen={!!selectedRulesMatch}
        onClose={() => setSelectedRulesMatch(null)}
        section={selectedRulesMatch?.section || 'Battle Royale'}
        isJoined={joinedMatchIds.includes(selectedRulesMatch?.id || '')}
        onJoin={() => onPageChange(Page.JOIN_MATCH, selectedRulesMatch?.id || '')}
      />
    </div>
  );
}
