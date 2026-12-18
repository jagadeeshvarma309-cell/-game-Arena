import { Game, Tournament, TournamentSectionKey, TournamentTabConfig } from './types';

export const APP_LOGO = '/assets/aistudio/download_b7b9b562.jpg';

export function isLegacyAutoGamerUsername(username?: string | null): boolean {
  if (!username) return true;
  const trimmed = username.trim();
  if (!trimmed) return true;
  return /^gamer_[a-z0-9]+$/i.test(trimmed) || trimmed.toLowerCase() === 'gamer';
}

export function normalizePlayerDisplayName(username?: string | null): string {
  return isLegacyAutoGamerUsername(username) ? 'Player' : username!.trim();
}

export interface GameMode {
  id: string;
  gameId?: string;
  title: string;
  subtitle: string;
  image: string;
  category: string;
  order?: number;
}

export const BR_MATCH_BANNER_IMAGE = '/assets/aistudio/6016f1b2-735a-4c6a-ac25-22bdbd230531_dc73e1cc.jpg';
export const SURVIVAL_MATCH_BANNER_IMAGE = '/assets/aistudio/54b609c9-692a-4605-b1d2-eaf77cf9952c_1691967f.jpg';
export const FREE_ENTRY_BANNER_IMAGE = '/assets/aistudio/0cebe8df-0f6f-4ba1-b2b5-2aa5ea54ccfa_c098f7ab.jpg';

const LEGACY_DEFAULT_BR_IMAGE_SNIPPET = 'photo-1542751371-adc38448a05e';
const LEGACY_DEFAULT_SURVIVAL_IMAGE_SNIPPET = 'photo-1538481199705';
const LEGACY_DEFAULT_FREE_IMAGE_SNIPPET = 'photo-1550745165';

export const CANONICAL_GAME_MODES: (GameMode & { gameId: string; order: number })[] = [
  {
    id: 'br_match',
    gameId: 'freefire',
    title: 'BR MATCH',
    subtitle: 'Entry ₹6 · 20 Players',
    category: 'Battle Royale',
    image: BR_MATCH_BANNER_IMAGE,
    order: 1
  },
  {
    id: 'survival_match',
    gameId: 'freefire',
    title: 'SURVIVAL MATCH',
    subtitle: 'Entry ₹12 · 20 Players',
    category: 'Survival Match',
    image: SURVIVAL_MATCH_BANNER_IMAGE,
    order: 2
  },
  {
    id: 'free_entry',
    gameId: 'freefire',
    title: 'FREE ENTRY',
    subtitle: 'Entry FREE · 20 Players',
    category: 'Free Entry',
    image: FREE_ENTRY_BANNER_IMAGE,
    order: 3
  }
];

export function normalizeToThreeCanonicalModes(
  fetchedModes: Partial<GameMode>[] = [],
  gameId = 'freefire'
) {
  return CANONICAL_GAME_MODES.map((canonical) => {
    const match = fetchedModes.find((m) => {
      const mId = (m.id || '').toLowerCase();
      const mTitle = (m.title || '').toUpperCase().trim();
      return (
        mId === canonical.id ||
        mId === `${gameId}_${canonical.id}` ||
        mTitle === canonical.title
      );
    });

    const matchImage = match?.image?.trim() || '';
    const isLegacyDefaultBRImage =
      canonical.id === 'br_match' && matchImage.includes(LEGACY_DEFAULT_BR_IMAGE_SNIPPET);
    const isLegacyDefaultSurvivalImage =
      canonical.id === 'survival_match' && matchImage.includes(LEGACY_DEFAULT_SURVIVAL_IMAGE_SNIPPET);
    const isLegacyDefaultFreeImage =
      canonical.id === 'free_entry' && matchImage.includes(LEGACY_DEFAULT_FREE_IMAGE_SNIPPET);

    return {
      ...canonical,
      gameId: match?.gameId || gameId,
      image:
        matchImage !== '' &&
        !isLegacyDefaultBRImage &&
        !isLegacyDefaultSurvivalImage &&
        !isLegacyDefaultFreeImage
          ? matchImage
          : canonical.image,
      subtitle: match?.subtitle && match.subtitle.trim() !== '' ? match.subtitle : canonical.subtitle
    };
  });
}

export const GAME_MODES_DATA: Record<string, GameMode[]> = {
  freefire: CANONICAL_GAME_MODES
};

export const GAMES: Game[] = [
  {
    id: 'freefire',
    title: 'Free Fire',
    image: 'https://i.ibb.co/v4v8Q5N/freefire.jpg',
    players: 850,
  }
];

export const ADMIN_EMAILS = [
  'jagadeeshvarma309@gmail.com',
  'mahendrathakur9009@gmail.com',
  'mahendrar9009@gmail.com',
  'qupagaming@gmail.com'
];

export const ADMIN_UIDS = ['XoXyXcnrlzOaMIKKolXnU3mT9xn1'];

export function isAdminAccount(
  email?: string | null,
  uid?: string | null,
  isAdminFlag?: boolean
): boolean {
  if (isAdminFlag) return true;
  if (uid && ADMIN_UIDS.includes(uid)) return true;
  if (email && ADMIN_EMAILS.includes(email.toLowerCase())) return true;
  return false;
}

export function getTournamentSectionKey(m: Partial<Tournament>): TournamentSectionKey {
  const entryFee = Number(m.entryFee) || 0;
  const mModId = (m.modeId || '').toLowerCase();
  const mTit = (m.title || '').toLowerCase();
  const mSec = (m.section || '').toLowerCase();

  if (entryFee === 0 || mModId === 'free_entry' || mTit.includes('free') || mSec.includes('free')) {
    return 'free';
  }
  if (entryFee === 12 || mModId === 'survival_match' || mTit.includes('survival') || mSec.includes('survival')) {
    return 'survival';
  }
  return 'br';
}

export const DEFAULT_TOURNAMENT_TAB_CONFIG: TournamentTabConfig = {
  headerTitle: 'TOURNAMENTS',
  maintenanceMode: false,
  maintenanceMessage: 'Tournament tab is temporarily under maintenance. Check back shortly.',
  pauseAllJoining: false,
  announcementEnabled: false,
  announcementText: '',
  defaultStatusTab: 'upcoming',
  statusTabs: {
    ongoing: { visible: true, label: 'Ongoing' },
    upcoming: { visible: true, label: 'Upcoming' },
    completed: { visible: true, label: 'Resulted' }
  },
  showFilterBar: true,
  filterButtons: {
    all: { visible: true, label: 'ALL' },
    br: { visible: false, label: 'BR MATCH' },
    survival: { visible: false, label: 'SURVIVAL MATCH' },
    free: { visible: false, label: 'FREE ENTRY' }
  },
  sections: {
    br: {
      visible: true,
      joiningLocked: false,
      label: 'BR MATCH',
      notice: ''
    },
    survival: {
      visible: true,
      joiningLocked: false,
      label: 'SURVIVAL MATCH',
      notice: ''
    },
    free: {
      visible: true,
      joiningLocked: false,
      label: 'FREE ENTRY',
      notice: ''
    }
  },
  cardSections: {
    showImage: true,
    showSchedule: true,
    showTopMetrics: true,
    showBottomInfo: true,
    showSlotsBar: true
  }
};

export function mergeTournamentTabConfig(
  raw?: Partial<TournamentTabConfig> | null
): TournamentTabConfig {
  if (!raw) return DEFAULT_TOURNAMENT_TAB_CONFIG;
  return {
    ...DEFAULT_TOURNAMENT_TAB_CONFIG,
    ...raw,
    statusTabs: {
      ongoing: { ...DEFAULT_TOURNAMENT_TAB_CONFIG.statusTabs.ongoing, ...(raw.statusTabs?.ongoing || {}) },
      upcoming: { ...DEFAULT_TOURNAMENT_TAB_CONFIG.statusTabs.upcoming, ...(raw.statusTabs?.upcoming || {}) },
      completed: { ...DEFAULT_TOURNAMENT_TAB_CONFIG.statusTabs.completed, ...(raw.statusTabs?.completed || {}) }
    },
    filterButtons: {
      all: { ...DEFAULT_TOURNAMENT_TAB_CONFIG.filterButtons.all, ...(raw.filterButtons?.all || {}) },
      br: { ...DEFAULT_TOURNAMENT_TAB_CONFIG.filterButtons.br, ...(raw.filterButtons?.br || {}) },
      survival: { ...DEFAULT_TOURNAMENT_TAB_CONFIG.filterButtons.survival, ...(raw.filterButtons?.survival || {}) },
      free: { ...DEFAULT_TOURNAMENT_TAB_CONFIG.filterButtons.free, ...(raw.filterButtons?.free || {}) }
    },
    sections: {
      br: { ...DEFAULT_TOURNAMENT_TAB_CONFIG.sections.br, ...(raw.sections?.br || {}) },
      survival: { ...DEFAULT_TOURNAMENT_TAB_CONFIG.sections.survival, ...(raw.sections?.survival || {}) },
      free: { ...DEFAULT_TOURNAMENT_TAB_CONFIG.sections.free, ...(raw.sections?.free || {}) }
    },
    cardSections: {
      ...DEFAULT_TOURNAMENT_TAB_CONFIG.cardSections,
      ...(raw.cardSections || {})
    }
  };
}


