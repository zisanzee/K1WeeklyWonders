// registry.js
// THE single source of truth for every game.
//
// ---------------------------------------------------------------------------
// ADDING A GAME — the whole process
// ---------------------------------------------------------------------------
//   1. Create src/games/<slug>/  (a GamePage.jsx for a Phaser game, or a single
//      Game.jsx for a React game).
//   2. Add ONE entry to GAME_REGISTRY below.
//   3. Done. The route (main.jsx), the catalogue card + unlock list
//      (GAME_CATALOG in gameAccess.js), and the homepage prefetch (BetaHome)
//      all derive from this list. There is nothing else to wire up.
//
// An admin then has to add the game to a class from the panel's Catalogue for
// a class to see it — that is deliberate (a class only sees games it added).
//
// ---------------------------------------------------------------------------
// FIELDS
// ---------------------------------------------------------------------------
//   key          Stable identity. Drives unlocks, GameAccess rows, stats and
//                progressKey. NEVER change or reuse one — it is the game's
//                primary key across the whole system.
//   slug         The folder under src/games/. For humans only.
//   route        The public URL. OPAQUE 5-digit codes on purpose, so a path
//                never reveals the game number. Must be unique; never reuse a
//                retired one.
//   term         Academic term id (see GAME_TERMS in gameAccess.js).
//   progressKey  Key used by the stats/progress tables ('game1'…'game10',
//                'bonusGame1'). Must match what the game passes to
//                logPlaySession({ game }).
//   isBonus      Optional. Marks a bonus game (affects catalogue grouping).
//   preview      Optional. `true` = UNPUBLISHED. The game is pulled out of its
//                term folder in the admin Catalogue and shown in a separate
//                "Preview" group instead, where it can be launched to try it but
//                CANNOT be added to a class. Publishing it = deleting this line
//                (or setting it false); it then drops into its `term` folder and
//                becomes addable. Like `term`, this is frontend-only — no server
//                change and no DB write, so an unpublished game never leaves a
//                trace on any class.
//   meta         Everything the card renders: emoji, label, title, subtitle,
//                description, hue, tint, gradient, ring.
//   load         `() => import(...)` returning a module whose DEFAULT export is
//                the page component. Both a React game (Game.jsx) and a Phaser
//                game (GamePage.jsx) satisfy that, so this is the only line
//                that differs between the two kinds.
//
// Keep this module DEPENDENCY-FREE except for the lazy import thunks: it is
// imported by the eager entry graph (main.jsx), so a heavy import here would
// land in the first-paint bundle.
// ---------------------------------------------------------------------------

export const GAME_REGISTRY = [
  {
    // `key`, `slug`, `route` and `progressKey` are IDENTITY and never change.
    // The game was rebuilt on Phaser (GamePage.jsx) but kept the same identity,
    // so saved play sessions and existing unlock rows still resolve.
    key: '1',
    slug: 'count-and-win',
    route: '/47182',
    term: 3,
    progressKey: 'game1',
    meta: {
      emoji: '🧶',
      label: 'Count & Win!',
      title: 'Count & Win!',
      subtitle: 'Numeral & Number Word\n(Counting)',
      description: 'Practise reading numerals and number words by counting friendly objects one by one.',
      hue: '#38BDF8',
      tint: '#EFF9FF',
      gradient: 'linear-gradient(135deg, #8FECCB 0%, #36D4B3 55%, #18B79D 100%)',
      ring: 'ring-[#D7FFF3]',
    },
    load: () => import('@/games/count-and-win/GamePage'),
  },
  {
    // `key`, `slug`, `route` and `progressKey` are IDENTITY and never change.
    // The game was rebuilt on Phaser (GamePage.jsx) but kept the same identity,
    // so saved play sessions and existing unlock rows still resolve.
    key: '2',
    slug: 'comparing-quantities',
    route: '/90365',
    term: 3,
    progressKey: 'game2',
    meta: {
      emoji: '🧸',
      label: 'Comparing Quantities',
      title: 'Comparing Quantities',
      subtitle: 'Comparing 2 Sets\n(More, Fewer, Same)',
      description: 'Compare two groups of objects and decide which has more, fewer or the same.',
      hue: '#A78BFA',
      tint: '#F5F1FF',
      gradient: 'linear-gradient(135deg, #88DAFF 0%, #4AA8FF 55%, #5B7CFF 100%)',
      ring: 'ring-[#D9F2FF]',
    },
    load: () => import('@/games/comparing-quantities/GamePage'),
  },
  {
    // `key`, `slug`, `route` and `progressKey` are IDENTITY and never change.
    // The game was rebuilt on Phaser (GamePage.jsx) but kept the same identity,
    // so saved play sessions and existing unlock rows still resolve.
    key: '3',
    slug: 'which-number',
    route: '/25814',
    term: 3,
    progressKey: 'game3',
    meta: {
      emoji: '\uD83D\uDC19',
      label: 'Which Number?',
      title: 'Which Number?',
      subtitle: 'Numeral & Number Word\n(Before & After Ed.)',
      description: 'Find the number that comes just before or just after the target numeral.',
      hue: '#FB7185',
      tint: '#FFF0F2',
      gradient: 'linear-gradient(135deg, #C7A6FF 0%, #9A7BFF 55%, #FF7AD9 100%)',
      ring: 'ring-[#EAD9FF]',
    },
    load: () => import('@/games/which-number/GamePage'),
  },
  {
    key: '4',
    slug: 'compare-dice-dominoes',
    route: '/61947',
    term: 3,
    progressKey: 'game4',
    meta: {
      emoji: '🎲',
      label: 'Compare Die and Dominoes',
      title: 'Compare Die and Dominoes',
      subtitle: 'Comparing 2 Sets\n(subitising)',
      description: 'Read dice and dominoes and compare the two amounts using quick subitising.',
      hue: '#FBBF24',
      tint: '#FFF9E8',
      gradient: 'linear-gradient(135deg, #FFD76A 0%, #FFB347 55%, #FF7A59 100%)',
      ring: 'ring-[#FFEBC0]',
    },
    load: () => import('@/games/compare-dice-dominoes/GamePage'),
  },
  {
    key: '5',
    slug: 'making-splitting-groups',
    route: '/83026',
    term: 3,
    progressKey: 'game5',
    meta: {
      emoji: '🚀',
      label: 'Making & Splitting Groups',
      title: 'Making & Splitting Groups',
      subtitle: 'Number Bonds\n(1-5)',
      description: 'Make and split groups up to five to build early number-bond understanding.',
      hue: '#34D399',
      tint: '#EEFCF6',
      gradient: 'linear-gradient(135deg, #A7EE7E 0%, #4DD4A6 55%, #2CB5D8 100%)',
      ring: 'ring-[#DCF8C6]',
    },
    load: () => import('@/games/making-splitting-groups/GamePage'),
  },
  {
    key: '6',
    slug: 'part-part-whole',
    route: '/14759',
    term: 3,
    progressKey: 'game6',
    meta: {
      emoji: '🗝️',
      label: 'Part-Part-Whole!',
      title: 'Part-Part-Whole!',
      subtitle: 'Number Bonds\n(1-10)',
      description: 'Explore part-part-whole number bonds for totals from one to ten.',
      hue: '#2DD4BF',
      tint: '#EBFBF9',
      gradient: 'linear-gradient(135deg, #FF9AAE 0%, #FF6F91 55%, #FF4D6D 100%)',
      ring: 'ring-[#FFD6DE]',
    },
    load: () => import('@/games/part-part-whole/Game'),
  },
  {
    key: 'b1',
    slug: 'number-pop',
    route: '/20475',
    term: 3,
    progressKey: 'bonusGame1',
    isBonus: true,
    meta: {
      emoji: '9️⃣',
      label: 'Number Pop! (Bonus)',
      title: 'Number Pop!',
      subtitle: 'Numeral & Number Word\n(Ascending & Descending Order)',
      description: 'Pop the numbered bubbles in rising and falling order to master sequencing.',
      hue: '#E879F9',
      tint: '#FDF1FE',
      gradient: 'linear-gradient(135deg, #FF9ED1 0%, #FF6FB1 55%, #9B5CFF 100%)',
      ring: 'ring-[#FFD8EE]',
    },
    load: () => import('@/games/number-pop/GamePage'),
  },
  {
    key: '7',
    slug: 'mama-birds-eggs',
    route: '/59283',
    term: 3,
    progressKey: 'game7',
    meta: {
      emoji: '🥚',
      label: "Mama Bird's Eggs",
      title: "Mama Bird's Eggs",
      subtitle: 'Number Bonds\n(1-10)',
      description: 'Help Mama Bird hatch the right number of eggs to complete each number bond.',
      hue: '#FFBB54',
      tint: '#FFF7EB',
      gradient: 'linear-gradient(135deg, #FFD76A 0%, #FFB347 55%, #FF7A59 100%)',
      ring: 'ring-[#FFEBC0]',
    },
    load: () => import('@/games/mama-birds-eggs/GamePage'),
  },
  {
    key: '8',
    slug: 'pizza-order',
    route: '/36501',
    term: 3,
    progressKey: 'game8',
    meta: {
      emoji: '\uD83C\uDF55',
      label: 'Pizza Order!',
      title: 'Pizza Order!',
      subtitle: 'Number Bonds\n(1-10)',
      description: 'Take pizza orders by matching the correct number of toppings to each bond.',
      hue: '#FB923C',
      tint: '#FFF4E8',
      gradient: 'linear-gradient(135deg, #FFC46B 0%, #FF8A5C 55%, #FF5F6D 100%)',
      ring: 'ring-[#FFE3C0]',
    },
    load: () => import('@/games/pizza-order/GamePage'),
  },
  {
    key: '9',
    slug: 'pollys-treasure-quest',
    route: '/72048',
    term: 3,
    progressKey: 'game9',
    meta: {
      emoji: '\uD83E\uDD9C',
      label: "Polly's Treasure Quest",
      title: "Polly's Treasure Quest",
      subtitle: 'Number Bonds\n(1-10)',
      description: 'Sail with Polly and collect treasure by solving number bonds up to ten.',
      hue: '#F59E0B',
      tint: '#FFF7E6',
      gradient: 'linear-gradient(135deg, #FFD76A 0%, #F59E0B 55%, #D97706 100%)',
      ring: 'ring-[#FFEBC0]',
    },
    load: () => import('@/games/pollys-treasure-quest/GamePage'),
  },
  {
    key: '10',
    slug: 'feed-me-shapes',
    route: '/98416',
    term: 4,
    progressKey: 'game10',
    meta: {
      emoji: '\uD83C\uDF55',
      label: 'Feed Me Shapes',
      title: 'Feed Me Shapes',
      subtitle: '4 Basic Shapes\n(Circle, Square, Triangle, Rectangle)',
      description: 'Feed the monster the shapes it asks for — first by name, then by their properties — by catching the right food as it falls.',
      hue: '#22C55E',
      tint: '#ECFDF5',
      gradient: 'linear-gradient(135deg, #6EE7B7 0%, #22C55E 55%, #15803D 100%)',
      ring: 'ring-[#C7F5DC]',
    },
    load: () => import('@/games/feed-me-shapes/GamePage'),
  },
  {
    // Identity for "Mirror Me!". Change label/title/subtitle only in tandem with
    // GamePage.jsx's gate labels, or the lock screen and the card disagree.
    key: '11',
    slug: 'game-11',
    route: '/51730',
    term: 4,
    progressKey: 'game11',
    meta: {
      emoji: '\uD83E\uDDE9',
      label: 'Mirror Me!',
      title: 'Mirror Me!',
      subtitle: 'Symmetry',
      description: 'Rebuild each picture by dragging its pieces into the matching spot on its mirror image.',
      hue: '#0EA5E9',
      tint: '#E0F2FE',
      gradient: 'linear-gradient(135deg, #7DD3FC 0%, #0EA5E9 55%, #0369A1 100%)',
      ring: 'ring-[#BAE6FD]',
    },
    load: () => import('@/games/game-11/GamePage'),
  },
  {
    // "Position Mission!" — change label/title/subtitle only in tandem with
    // GamePage.jsx's gate labels, or the lock screen and the card disagree.
    key: '12',
    slug: 'game-12',
    route: '/84037',
    term: 4,
    progressKey: 'game12',
    meta: {
      emoji: '\uD83D\uDCCD',
      label: 'Position Mission!',
      title: 'Position Mission!',
      subtitle: 'Positional Language\n(in front, behind, top, bottom)',
      description: 'Follow the prompt and drop each character in the right spot — in front, behind, on top or at the bottom.',
      hue: '#8B5CF6',
      tint: '#F3F0FF',
      gradient: 'linear-gradient(135deg, #C4B5FD 0%, #8B5CF6 55%, #6D28D9 100%)',
      ring: 'ring-[#DDD6FE]',
    },
    load: () => import('@/games/game-12/GamePage'),
  },
  {
    // Lane Switch — change label/title/subtitle only in tandem with
    // GamePage.jsx's gate labels, or the lock screen and the card disagree.
    key: '13',
    slug: 'game-13',
    route: '/29164',
    term: 4,
    progressKey: 'game13',
    meta: {
      emoji: '\uD83D\uDE97',
      label: 'Lane Switch',
      title: 'Lane Switch',
      subtitle: `Positional Language \n (Right & Left) `,
      description: 'Read the LEFT or RIGHT prompt and switch lanes to dodge the oncoming traffic. Clear all 10 rounds without crashing!',
      hue: '#10B981',
      tint: '#ECFDF5',
      gradient: 'linear-gradient(135deg, #6EE7B7 0%, #10B981 55%, #047857 100%)',
      ring: 'ring-[#A7F3D0]',
    },
    load: () => import('@/games/game-13/GamePage'),
  },
  {
    // Choo-Choo to the Zoo! — change label/title/subtitle only in tandem with
    // GamePage.jsx's gate labels, or the lock screen and the card disagree.
    key: '14',
    slug: 'game-14',
    route: '/60815',
    term: 4,
    progressKey: 'game14',
    meta: {
      emoji: '\uD83D\uDE82',
      label: 'Choo-Choo to the Zoo!',
      title: 'Choo-Choo to the Zoo!',
      subtitle: 'Ordinal Numbers',
      description:
        'Drive the train and help every animal find its car — first, second, third and beyond — across three rolling levels.',
      hue: '#6366F1',
      tint: '#EEF2FF',
      gradient: 'linear-gradient(135deg, #A5B4FC 0%, #6366F1 55%, #4338CA 100%)',
      ring: 'ring-[#C7D2FE]',
    },
    load: () => import('@/games/game-14/GamePage'),
  },
  {
    // Grocery Run! — change label/title/subtitle only in tandem with
    // GamePage.jsx's gate labels, or the lock screen and the card disagree.
    //
    // `key`, `slug`, `route` and `progressKey` are IDENTITY and never change:
    // they are what saved play sessions, unlock state and the catalogue
    // reference. Only the human-facing meta below is renamable.
    key: '15',
    slug: 'game-15',
    route: '/73492',
    term: 4,
    progressKey: 'game15',
    meta: {
      // Bear face, per the requested icon. This is the EMOJI slot: it always
      // renders. The per-game IMAGE icon is a separate map (gameIcons.js) and
      // expects a real file/URL — putting an emoji there would render a broken
      // <img>, so the bear lives here until a PNG exists.
      emoji: '\uD83D\uDC3B',
      label: 'Grocery Run!',
      title: 'Grocery Run!',
      subtitle: `Ordinal Numbers & Positional Language \n (Right & Left)`,
      description:
        'Push the cart along the supermarket shelf and pick the product the prompt names — third from the left, fifth from the right — across four busy rounds.',
      hue: '#F97316',
      tint: '#FFF7ED',
      gradient: 'linear-gradient(135deg, #FDBA74 0%, #F97316 55%, #C2410C 100%)',
      ring: 'ring-[#FED7AA]',
    },
    load: () => import('@/games/game-15/GamePage'),
  },
  {
    // CHALLENGE TIME! — four mini-games in one run.
    //
    // `label` / `title` here must match GamePage.jsx's `gameLabel` values and the
    // run's own framing, or the lock screen and the card disagree.
    //
    // `key`, `slug`, `route` and `progressKey` are IDENTITY and never change:
    // they are what saved play sessions, unlock state and the catalogue
    // reference. The NAME below is the renamable part.
    //
    // PUBLISHED: the old `preview: true` flag is gone now that the four scenes
    // work, so the card sits in the Term 4 folder where a teacher can add it to a
    // class from the Catalogue rather than in the Preview group.
    key: '16',
    slug: 'game-16',
    route: '/48137',
    term: 4,
    progressKey: 'game16',
    meta: {
      // A trophy: the game is a "challenge", and the balloon it used as a
      // placeholder implied no mechanic at all.
      emoji: '\uD83C\uDFC6',
      label: 'Challenge time!',
      title: 'Challenge time!',
      // The four mini-games, in the order a run plays them.
      subtitle: 'Shapes, Symmetry, Positions, Ordinal numbers',
      description: 'Shapes, Symmetry, Positions, Ordinal numbers.',
      // Kept as the sky blue the placeholder used: it is already distinct from
      // game 15's orange and does not clash with any of the four scenes' pastels.
      hue: '#0EA5E9',
      tint: '#E0F2FE',
      gradient: 'linear-gradient(135deg, #7DD3FC 0%, #0EA5E9 55%, #0369A1 100%)',
      ring: 'ring-[#BAE6FD]',
    },
    load: () => import('@/games/game-16/GamePage'),
  },
];

// The catalogue shape the UI consumes: identity + routing + metadata, flattened.
// `to` is the route (the UI's name for it); everything else is passed through.
export const GAME_CATALOG = GAME_REGISTRY.map((game) => ({
  key: game.key,
  term: game.term,
  to: game.route,
  progressKey: game.progressKey,
  ...(game.isBonus ? { isBonus: true } : {}),
  // Unpublished games keep their entry but are grouped separately in the admin
  // Catalogue (see splitCatalogByPreview in gameAccess.js). Only spread when
  // true, so a published game carries no `preview` key at all and a
  // `game.preview` check is a simple truthiness test.
  ...(game.preview ? { preview: true } : {}),
  ...game.meta,
}));

export const GAME_KEYS = GAME_CATALOG.map((game) => game.key);

// Published games only. Used by the kid-facing surfaces (home grid, public
// landing) so an unfinished game can never appear there, even if a class's
// access row somehow still references it from before it was unpublished.
export const PUBLISHED_GAMES = GAME_CATALOG.filter((game) => !game.preview);

// Prefetch every game the current player can actually open, so a card click is
// instant. Takes the caller's unlock predicate rather than importing the store,
// keeping this module dependency-free (it is in the eager entry graph).
//
// Unpublished games are skipped: they are on no card, so prefetching one would
// download an unfinished chunk on every home-page visit for nothing. Staff reach
// them from the Catalogue's Preview folder, where the route loads on demand.
//
// Deliberately fire-and-forget: a prefetch is an optimisation, so a failed
// import must be swallowed — the real navigation will surface the error.
export function prefetchUnlockedGames(isUnlockedNow, isTeacher) {
  for (const game of GAME_REGISTRY) {
    if (!game.preview && isUnlockedNow(game.key, isTeacher)) {
      game.load().catch(() => {});
    }
  }
}
