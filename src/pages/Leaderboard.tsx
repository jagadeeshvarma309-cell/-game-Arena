import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { Crown, Trophy, Zap, Star, ChevronLeft, Shield, Flame, Gift, ArrowLeft } from 'lucide-react';
import { db } from '../lib/firebase';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { User, Tournament } from '../types';
import SafeImage from '../components/SafeImage';
import { APP_LOGO, normalizePlayerDisplayName } from '../constants';

export type LeaderboardTab = 'br' | 'survival' | 'free';

interface TabConfig {
  id: LeaderboardTab;
  title: string;
  shortLabel: string;
  tagline: string;
  entryFee: string;
  badge: string;
  accentColor: string;
  glowColor: string;
  borderColor: string;
  icon: typeof Flame;
}

const TABS: TabConfig[] = [
  {
    id: 'br',
    title: 'BR RANK',
    shortLabel: 'BR Rank',
    tagline: 'Battle Royale · ₹6 Entry · 20 Players',
    entryFee: '₹6',
    badge: 'BR CHAMPION',
    accentColor: 'from-amber-500 to-orange-600',
    glowColor: 'bg-amber-500/10',
    borderColor: 'border-amber-500/30',
    icon: Flame
  },
  {
    id: 'survival',
    title: 'SURVIVAL RANK',
    shortLabel: 'Survival Rank',
    tagline: 'Survival Mode · ₹12 Entry · 20 Players',
    entryFee: '₹12',
    badge: 'SURVIVAL KING',
    accentColor: 'from-emerald-500 to-teal-600',
    glowColor: 'bg-emerald-500/10',
    borderColor: 'border-emerald-500/30',
    icon: Shield
  },
  {
    id: 'free',
    title: 'FREE RANK',
    shortLabel: 'Free Rank',
    tagline: 'Free Entry Arena · ₹0 Entry · 20 Players',
    entryFee: 'FREE',
    badge: 'FREE HERO',
    accentColor: 'from-purple-500 to-indigo-600',
    glowColor: 'bg-purple-500/10',
    borderColor: 'border-purple-500/30',
    icon: Gift
  }
];

export default function Leaderboard() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<LeaderboardTab>('br');
  const [loading, setLoading] = useState(true);
  const [allUsers, setAllUsers] = useState<Record<string, User>>({});
  const [matchesMap, setMatchesMap] = useState<Record<string, Tournament>>({});
  const [winTransactions, setWinTransactions] = useState<any[]>([]);
  const [matchResultsList, setMatchResultsList] = useState<any[]>([]);

  // 1. Real-time listener for all users
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'users'), (snap) => {
      const usersMap = snap.docs.reduce((acc, d) => {
        acc[d.id] = { id: d.id, ...d.data() } as User;
        return acc;
      }, {} as Record<string, User>);
      setAllUsers(usersMap);
    }, (err) => {
      console.warn('Error loading users:', err);
    });
    return () => unsub();
  }, []);

  // 2. Real-time listener for matches to resolve match modes
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'matches'), (snap) => {
      const mMap: Record<string, Tournament> = {};
      snap.docs.forEach((d) => {
        mMap[d.id] = { id: d.id, ...d.data() } as Tournament;
      });
      setMatchesMap(mMap);
    }, (err) => {
      console.warn('Error loading matches:', err);
    });
    return () => unsub();
  }, []);

  // 3. Real-time listener for win transactions
  useEffect(() => {
    setLoading(true);
    const q = query(
      collection(db, 'transactions'),
      where('type', '==', 'win')
    );

    const unsub = onSnapshot(q, (snap) => {
      setWinTransactions(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    }, (error) => {
      console.error("Leaderboard trans error:", error);
      setLoading(false);
    });

    return () => unsub();
  }, []);

  // 4. Real-time listener for match results to track placements & mode wins
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'matchResults'), (snap) => {
      setMatchResultsList(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (err) => {
      console.warn('Error loading matchResults:', err);
    });
    return () => unsub();
  }, []);

  // Helper to determine mode category for a match or transaction
  const getMatchModeType = (item: any): LeaderboardTab => {
    if (item.matchMode === 'free' || item.isFreeEntry === true) return 'free';
    if (item.matchMode === 'survival') return 'survival';
    if (item.matchMode === 'br') return 'br';

    const match = item.matchId ? matchesMap[item.matchId] : null;
    if (match) {
      if (match.isFreeEntry || Number(match.entryFee) === 0 || match.modeId === 'free_entry') return 'free';
      if (match.prizeType === 'survival' || match.modeId === 'survival_match' || Number(match.entryFee) === 12) return 'survival';
      return 'br';
    }

    const title = (item.title || item.matchTitle || '').toUpperCase();
    if (title.includes('FREE')) return 'free';
    if (title.includes('SURVIVAL')) return 'survival';
    return 'br';
  };

  // Merge and calculate leaderboard for the active tab (BR Rank, Survival Rank, or Free Rank)
  const displayPlayers = useMemo(() => {
    const modeEarnings: Record<string, number> = {};
    const modeWins: Record<string, number> = {};

    // Aggregate transactions matching the active mode
    winTransactions.forEach((t) => {
      const mode = getMatchModeType(t);
      if (mode === activeTab && t.userId) {
        modeEarnings[t.userId] = (modeEarnings[t.userId] || 0) + (Number(t.amount) || 0);
      }
    });

    // Aggregate completed match results for this mode
    matchResultsList.forEach((mr) => {
      const mode = getMatchModeType(mr);
      if (mode === activeTab && Array.isArray(mr.results)) {
        mr.results.forEach((r: any) => {
          if (!r.userId) return;
          if (Number(r.winningAmount) > 0 && !modeEarnings[r.userId]) {
            modeEarnings[r.userId] = (modeEarnings[r.userId] || 0) + Number(r.winningAmount);
          }
          if (r.rankOrKills === 1 || r.positionRank === 1) {
            modeWins[r.userId] = (modeWins[r.userId] || 0) + 1;
          }
        });
      }
    });

    const activeUsersList: User[] = Object.values(allUsers);

    const lbData = activeUsersList.map((user: User) => {
      const earnings = modeEarnings[user.id] || 0;
      const wins = modeWins[user.id] || 0;
      const totalWinnings = user?.stats?.totalWinnings || 0;
      const totalWins = user?.stats?.totalWins || 0;

      return {
        id: user.id,
        username: user.ign || normalizePlayerDisplayName(user.username),
        ign: user.ign || normalizePlayerDisplayName(user.username),
        avatar: user.avatar || APP_LOGO,
        modeWinnings: earnings,
        modeWins: wins,
        totalWinnings,
        totalWins,
        hasActivity: earnings > 0 || wins > 0
      };
    });

    // Sort: Mode specific earnings first, then mode wins, then overall winnings
    return lbData
      .sort((a, b) => {
        if (b.modeWinnings !== a.modeWinnings) {
          return b.modeWinnings - a.modeWinnings;
        }
        if (b.modeWins !== a.modeWins) {
          return b.modeWins - a.modeWins;
        }
        return b.totalWinnings - a.totalWinnings;
      })
      .slice(0, 100);
  }, [allUsers, winTransactions, matchResultsList, matchesMap, activeTab]);

  const activeTabConfig = TABS.find(t => t.id === activeTab) || TABS[0];
  const TabIcon = activeTabConfig.icon;

  const topThree = displayPlayers.slice(0, 3);
  const remainingPlayers = displayPlayers.slice(3);
  const hasTopThree = topThree.length > 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#050505] text-white max-w-lg mx-auto overflow-hidden selection:bg-purple-500/30">
      {/* Background Decor */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className={`absolute top-[-10%] left-1/2 -translate-x-1/2 w-full h-[500px] ${activeTabConfig.glowColor} blur-[120px] rounded-full opacity-60 transition-colors duration-500`} />
        <div className="absolute top-[20%] left-[-20%] w-[300px] h-[300px] bg-blue-600/5 blur-[100px] rounded-full" />
        <div className="absolute bottom-[10%] right-[-20%] w-[300px] h-[300px] bg-purple-600/5 blur-[100px] rounded-full" />
      </div>

      {/* Header Container */}
      <header className="relative pt-6 pb-4 px-5 z-20 flex-none bg-[#050505]/85 backdrop-blur-md border-b border-white/5">
        {/* Navigation Bar */}
        <div className="flex items-center justify-between mb-4">
          <button
            onClick={() => navigate('/home')}
            className="w-10 h-10 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center justify-center text-neutral-400 hover:text-white active:scale-95 transition-all shadow-md"
            title="Back to Home"
          >
            <ChevronLeft size={20} />
          </button>

          <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/5 border border-white/10 rounded-full">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-pulse" />
            <span className="text-[9px] font-black uppercase tracking-[0.2em] text-neutral-300">Live Rankings</span>
          </div>

          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500/20 to-orange-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Trophy size={18} />
          </div>
        </div>

        {/* Title */}
        <div className="text-center mb-5">
          <h1 className="text-3xl sm:text-4xl font-black italic uppercase tracking-tighter leading-none mb-1.5">
            HALL OF <span className="bg-gradient-to-r from-amber-400 via-orange-400 to-purple-400 bg-clip-text text-transparent">CHAMPIONS</span>
          </h1>
          <p className="text-[10px] text-neutral-400 uppercase tracking-[0.25em] font-bold">
            Official Mode Leaderboards
          </p>
        </div>

        {/* Three Exclusive Rank Tabs: BR RANK | SURVIVAL RANK | FREE RANK */}
        <div className="grid grid-cols-3 gap-1.5 bg-neutral-900/90 backdrop-blur-xl p-1.5 rounded-2xl border border-white/10 shadow-2xl">
          {TABS.map((tab) => {
            const isCurrent = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`py-3 px-1 rounded-xl text-center relative transition-all duration-200 active:scale-95 ${
                  isCurrent ? 'text-white' : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <AnimatePresence>
                  {isCurrent && (
                    <motion.div
                      layoutId="active-rank-tab"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className={`absolute inset-0 bg-gradient-to-r ${tab.accentColor} rounded-xl shadow-lg`}
                    />
                  )}
                </AnimatePresence>
                <span className="relative z-10 flex flex-col items-center justify-center gap-0.5">
                  <div className="flex items-center gap-1 font-black text-[11px] sm:text-xs uppercase tracking-tight">
                    <Icon size={12} className={isCurrent ? 'text-white' : 'text-neutral-500'} />
                    <span>{tab.title}</span>
                  </div>
                  <span className={`text-[8px] font-bold tracking-tight uppercase ${isCurrent ? 'text-white/80' : 'text-neutral-500'}`}>
                    Entry {tab.entryFee}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Mode Tagline Banner */}
        <div className="mt-3 flex items-center justify-between px-3 py-2 bg-neutral-900/50 rounded-xl border border-white/5 text-[9px]">
          <div className="flex items-center gap-2">
            <TabIcon size={13} className="text-amber-400" />
            <span className="font-bold text-neutral-300">{activeTabConfig.tagline}</span>
          </div>
          <span className="font-black text-amber-400 uppercase tracking-widest">{activeTabConfig.badge}</span>
        </div>
      </header>

      {/* Main Content Area - Scrollable */}
      <main className="relative z-10 flex-1 overflow-y-auto px-5 pb-32 custom-scrollbar">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 space-y-6">
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
              className="w-16 h-16 p-1 bg-gradient-to-tr from-purple-500/20 to-transparent border border-purple-500/30 rounded-2xl"
            >
              <div className="w-full h-full rounded-xl overflow-hidden bg-black shadow-[0_0_20px_rgba(168,85,247,0.2)]">
                <img src={APP_LOGO} alt="Loading" className="w-full h-full scale-90" />
              </div>
            </motion.div>
            <p className="text-[10px] font-black uppercase tracking-[0.3em] text-neutral-500 animate-pulse">
              Syncing {activeTabConfig.title} Standings
            </p>
          </div>
        ) : !hasTopThree ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-20 h-20 mb-6 relative">
              <div className="absolute inset-0 bg-purple-500/10 blur-2xl rounded-full" />
              <img src={APP_LOGO} alt="No Data" className="w-full h-full opacity-20 filter grayscale" />
            </div>
            <h3 className="text-xl font-black italic uppercase tracking-tighter text-neutral-600 mb-2">
              No {activeTabConfig.title} Records Yet
            </h3>
            <p className="text-[10px] text-neutral-500 uppercase tracking-widest font-bold">
              Join a {activeTabConfig.title} room to claim the #1 spot
            </p>
          </div>
        ) : (
          <>
            {/* Podium Section (Top 3 Players) */}
            <div className="flex items-end justify-center gap-2 sm:gap-3 pt-10 mb-12 px-1">
              {/* RANK 2 - LEFT */}
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.15 }}
                className="flex-1 flex flex-col items-center"
              >
                <div className="relative mb-3 group">
                  <div className={`absolute -inset-1 ${topThree[1] ? 'bg-slate-400/20' : 'bg-neutral-800/10'} blur opacity-75 rounded-full`} />
                  <div className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-[1.6rem] bg-neutral-900 border-2 ${topThree[1] ? 'border-slate-400' : 'border-white/5'} p-1 shadow-2xl`}>
                    <div className="w-full h-full rounded-[1.3rem] overflow-hidden bg-black ring-1 ring-white/5">
                      <SafeImage src={topThree[1]?.avatar || APP_LOGO} className="w-full h-full" showLoader={false} />
                    </div>
                  </div>
                  <div className="absolute -bottom-2 -right-1 w-6 h-6 bg-slate-300 text-black rounded-lg flex items-center justify-center border-2 border-black text-[11px] font-black italic shadow-lg">
                    2
                  </div>
                </div>
                <div className="text-center w-full min-h-[44px]">
                  <h4 className="text-[11px] font-black uppercase tracking-tight text-slate-200 truncate px-1">
                    {topThree[1]?.username || '---'}
                  </h4>
                  {topThree[1] && (
                    <span className="text-[13px] font-black italic text-emerald-400 tracking-tight flex items-center justify-center gap-0.5 mt-0.5">
                      <Zap size={10} /> ₹{topThree[1].modeWinnings || topThree[1].totalWinnings || 0}
                    </span>
                  )}
                  <span className="text-[7.5px] font-bold text-neutral-500 uppercase tracking-widest block">
                    {activeTabConfig.shortLabel}
                  </span>
                </div>
              </motion.div>

              {/* RANK 1 - CENTER */}
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                className="w-28 sm:w-32 flex flex-col items-center -mt-8 relative z-20"
              >
                <div className="relative mb-4 group">
                  {topThree[0] && <div className="absolute -inset-4 bg-amber-500/25 blur-[30px] rounded-full animate-pulse" />}
                  
                  <motion.div
                    animate={{ y: [0, -6, 0] }}
                    transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
                    className="absolute -top-10 left-1/2 -translate-x-1/2 drop-shadow-[0_0_15px_rgba(251,191,36,0.8)] flex items-center justify-center"
                  >
                    <Crown size={38} className={`${topThree[0] ? 'text-amber-400' : 'text-neutral-800'} fill-current`} />
                  </motion.div>

                  <div className={`relative w-22 h-22 sm:w-26 sm:h-26 rounded-[2.2rem] bg-neutral-900 border-4 ${topThree[0] ? 'border-amber-400' : 'border-white/5'} p-1 shadow-[0_0_40px_rgba(251,191,36,0.2)] ring-4 ring-amber-400/20`}>
                    <div className="w-full h-full rounded-[1.8rem] overflow-hidden bg-black ring-1 ring-white/5">
                      <SafeImage src={topThree[0]?.avatar || APP_LOGO} className="w-full h-full" showLoader={false} />
                    </div>
                  </div>

                  <div className={`absolute -bottom-3 left-1/2 -translate-x-1/2 w-9 h-9 ${topThree[0] ? 'bg-amber-400' : 'bg-neutral-800'} text-black rounded-xl flex items-center justify-center border-3 border-black text-sm font-black shadow-2xl z-20`}>
                    <Trophy size={16} />
                  </div>
                </div>

                <div className="text-center w-full min-h-[50px]">
                  <h4 className={`text-[12px] font-black uppercase tracking-tight ${topThree[0] ? 'text-amber-400' : 'text-neutral-600'} truncate px-1`}>
                    {topThree[0]?.username || '---'}
                  </h4>
                  {topThree[0] && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-400/10 rounded-xl border border-amber-400/30 mt-1">
                      <span className="text-base font-black italic text-white tracking-tight">
                        ₹{topThree[0].modeWinnings || topThree[0].totalWinnings || 0}
                      </span>
                    </div>
                  )}
                  <span className="text-[8px] font-black text-amber-400 uppercase tracking-widest block mt-0.5">
                    #1 {activeTabConfig.badge}
                  </span>
                </div>
              </motion.div>

              {/* RANK 3 - RIGHT */}
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 }}
                className="flex-1 flex flex-col items-center"
              >
                <div className="relative mb-3 group">
                  <div className={`absolute -inset-1 ${topThree[2] ? 'bg-amber-700/20' : 'bg-neutral-800/10'} blur opacity-75 rounded-full`} />
                  <div className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-[1.6rem] bg-neutral-900 border-2 ${topThree[2] ? 'border-amber-700/60' : 'border-white/5'} p-1 shadow-2xl`}>
                    <div className="w-full h-full rounded-[1.3rem] overflow-hidden bg-black ring-1 ring-white/5">
                      <SafeImage src={topThree[2]?.avatar || APP_LOGO} className="w-full h-full" showLoader={false} />
                    </div>
                  </div>
                  <div className="absolute -bottom-2 -left-1 w-6 h-6 bg-amber-700 text-white rounded-lg flex items-center justify-center border-2 border-black text-[11px] font-black italic shadow-lg">
                    3
                  </div>
                </div>
                <div className="text-center w-full min-h-[44px]">
                  <h4 className="text-[11px] font-black uppercase tracking-tight text-neutral-300 truncate px-1">
                    {topThree[2]?.username || '---'}
                  </h4>
                  {topThree[2] && (
                    <span className="text-[13px] font-black italic text-emerald-400 tracking-tight flex items-center justify-center gap-0.5 mt-0.5">
                      <Zap size={10} /> ₹{topThree[2].modeWinnings || topThree[2].totalWinnings || 0}
                    </span>
                  )}
                  <span className="text-[7.5px] font-bold text-neutral-500 uppercase tracking-widest block">
                    {activeTabConfig.shortLabel}
                  </span>
                </div>
              </motion.div>
            </div>

            {/* Hall of Fame / Remaining Rank List */}
            <div className="space-y-2.5 mb-10">
              <div className="flex items-center justify-between px-3 mb-3">
                <span className="text-[10px] font-black uppercase tracking-widest text-neutral-400">
                  {activeTabConfig.title} Standings
                </span>
                <div className="h-px bg-neutral-800 flex-1 mx-3" />
                <span className="text-[9px] font-black uppercase tracking-widest text-amber-400">
                  Top 100
                </span>
              </div>

              {remainingPlayers.length > 0 ? (
                remainingPlayers.map((player, index) => {
                  const rankNumber = index + 4;
                  const winDisplay = player.modeWinnings || player.totalWinnings || 0;

                  return (
                    <motion.div
                      key={player.id}
                      initial={{ opacity: 0, y: 10 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: Math.min(index * 0.03, 0.4) }}
                      className="relative h-18 group"
                    >
                      <div className="absolute inset-0 bg-neutral-900/60 backdrop-blur-md rounded-2xl border border-white/5 group-hover:border-purple-500/30 transition-all duration-200" />
                      
                      <div className="relative h-full px-4 flex items-center justify-between z-10">
                        <div className="flex items-center gap-3">
                          {/* Rank Badge */}
                          <div className="w-8 flex items-center justify-center">
                            <span className="text-base font-black italic text-neutral-400 group-hover:text-amber-400 transition-colors">
                              #{rankNumber}
                            </span>
                          </div>

                          {/* Avatar */}
                          <div className="w-10 h-10 rounded-xl bg-neutral-800 border border-white/5 p-0.5 overflow-hidden">
                            <SafeImage src={player.avatar || APP_LOGO} className="w-full h-full rounded-lg" showLoader={false} />
                          </div>

                          {/* User Info */}
                          <div>
                            <h4 className="text-xs font-black uppercase tracking-tight text-white line-clamp-1">
                              {player.username}
                            </h4>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="text-[8px] font-bold text-neutral-500 uppercase tracking-widest">
                                {activeTabConfig.shortLabel} Competitor
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Winnings Badge */}
                        <div className="flex flex-col items-end">
                          <div className="px-3 py-1 bg-black/60 rounded-xl border border-white/5">
                            <span className="text-xs sm:text-sm font-black italic text-emerald-400 tracking-tight">
                              ₹{winDisplay}
                            </span>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })
              ) : (
                <div className="py-10 bg-neutral-900/30 rounded-2xl border border-dashed border-neutral-800 text-center">
                  <p className="text-[10px] font-black uppercase tracking-widest text-neutral-500">
                    Compete in {activeTabConfig.title} to join the Hall of Fame
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
