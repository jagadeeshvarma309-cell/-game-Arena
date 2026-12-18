import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Page, Tournament } from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { Gamepad2, Sparkles, Loader2 } from 'lucide-react';
import SafeImage from './SafeImage';
import {
  BR_MATCH_BANNER_IMAGE,
  SURVIVAL_MATCH_BANNER_IMAGE,
  FREE_ENTRY_BANNER_IMAGE,
  CANONICAL_GAME_MODES,
  normalizeToThreeCanonicalModes
} from '../constants';

export interface GameMode {
  id: string;
  gameId: string;
  title: string;
  subtitle: string;
  image: string;
  category: string;
  order: number;
}

interface EsportsGamesGridProps {
  matches: Tournament[];
  onPageChange: (page: Page, param?: string) => void;
}

export default function EsportsGamesGrid({ matches, onPageChange }: EsportsGamesGridProps) {
  const [modes, setModes] = useState<GameMode[]>(CANONICAL_GAME_MODES);
  const [loading, setLoading] = useState(false);

  // Strictly lock display to the 3 canonical modes (BR MATCH, SURVIVAL MATCH, FREE ENTRY)
  useEffect(() => {
    const q = query(collection(db, 'gameModes'), orderBy('order', 'asc'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const fetchedModes = snapshot.docs.map((docSnap) => ({ ...docSnap.data() } as GameMode));
        setModes(normalizeToThreeCanonicalModes(fetchedModes));
        setLoading(false);
      },
      (error) => {
        console.warn('Error listening to game modes on Home:', error);
        setModes(CANONICAL_GAME_MODES);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  return (
    <section className="px-4 sm:px-5 mt-5 mb-6">
      {/* Dynamic 3-Column Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="aspect-[1/1.2] rounded-xl sm:rounded-2xl bg-[#091326] border border-[#1b2f56]/40 animate-pulse flex items-center justify-center"
            >
              <Loader2 size={16} className="animate-spin text-blue-500/40" />
            </div>
          ))}
        </div>
      ) : modes.length === 0 ? (
        <div className="text-center py-10 bg-[#091326] border border-dashed border-[#1b2f56] rounded-2xl p-5">
          <Gamepad2 size={32} className="mx-auto mb-2 text-slate-600" />
          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">No Game Modes Added Yet</p>
          <p className="text-[9px] text-slate-500 mt-1 mb-3">Modes added in Admin Panel will appear here</p>
          <button
            onClick={() => onPageChange(Page.TOURNAMENTS, 'freefire')}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600/20 border border-blue-500/30 text-blue-400 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-600 hover:text-white transition-all"
          >
            <Sparkles size={12} /> Explore Tournaments
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {modes.map((mode, idx) => {
            const activeMatchesCount = matches.filter(
              (m) =>
                m.status === 'upcoming' &&
                (m.modeId === mode.id ||
                  m.mode?.toLowerCase() === mode.title.toLowerCase() ||
                  m.section?.toLowerCase() === (mode.category || mode.subtitle || '').toLowerCase())
            ).length;

            const isPhotoBannerCard =
              mode.id === 'br_match' || mode.id === 'survival_match' || mode.id === 'free_entry';
            const fallbackImage =
              mode.id === 'survival_match'
                ? SURVIVAL_MATCH_BANNER_IMAGE
                : mode.id === 'free_entry'
                ? FREE_ENTRY_BANNER_IMAGE
                : BR_MATCH_BANNER_IMAGE;

            return isPhotoBannerCard ? (
              <motion.div
                key={mode.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04, duration: 0.25 }}
                whileHover={{ scale: 1.02, transition: { duration: 0.15 } }}
                whileTap={{ scale: 0.97 }}
                onClick={() =>
                  onPageChange(Page.TOURNAMENTS, `${mode.gameId || 'freefire'}?mode=${mode.id}`)
                }
                className="group relative w-full aspect-[1600/975] rounded-xl sm:rounded-2xl overflow-hidden bg-[#091326] shadow-xl cursor-pointer select-none"
              >
                <SafeImage
                  src={mode.image || fallbackImage}
                  alt={mode.title}
                  className="w-full h-full"
                  imgClassName="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />

                {activeMatchesCount > 0 && (
                  <div className="absolute top-2 left-2 z-20 px-1.5 py-0.5 bg-emerald-500/95 backdrop-blur-sm rounded-md text-[8px] font-black uppercase text-white shadow-md">
                    {activeMatchesCount} Live
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div
                key={mode.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04, duration: 0.25 }}
                whileHover={{ scale: 1.02, transition: { duration: 0.15 } }}
                whileTap={{ scale: 0.97 }}
                onClick={() =>
                  onPageChange(Page.TOURNAMENTS, `${mode.gameId || 'freefire'}?mode=${mode.id}`)
                }
                className="group relative w-full aspect-[1600/975] rounded-xl sm:rounded-2xl overflow-hidden border border-[#1b2f56] bg-[#091326] shadow-lg flex flex-col justify-end cursor-pointer select-none"
              >
                <div className="absolute inset-0 w-full h-full overflow-hidden">
                  <SafeImage
                    src={mode.image || BR_MATCH_BANNER_IMAGE}
                    alt={mode.title}
                    className="w-full h-full"
                    imgClassName="group-hover:scale-110 transition-transform duration-500 object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#060e1e] via-[#060e1e]/40 to-transparent" />
                </div>

                {activeMatchesCount > 0 && (
                  <div className="absolute top-2 left-2 z-20 px-1.5 py-0.5 bg-emerald-500/90 backdrop-blur-sm rounded-md text-[8px] font-black uppercase text-white shadow-sm">
                    {activeMatchesCount} Live
                  </div>
                )}

                <div className="relative z-10 mt-auto w-full bg-[#121c33] border-t border-[#1e2f52] py-1.5 sm:py-2 px-2 text-center shrink-0">
                  <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-white truncate block">
                    {mode.title}
                  </span>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </section>
  );
}
