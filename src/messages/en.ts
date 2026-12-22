/**
 * English is the source of truth for the message shape. `rw.ts` and `fr.ts` are checked against it at
 * compile time (missing or extra keys fail `pnpm typecheck`).
 */
const en = {
  Metadata: {
    title: 'HUMURA Trading Ltd | Fresh meat and cold chain, Kamonyi',
    titleTemplate: '%s | HUMURA Trading Ltd',
    description:
      'HUMURA Trading Ltd processes, inspects, chills and delivers fresh meat from Kamonyi to butcheries, hotels, restaurants and wholesalers in Kigali and across Rwanda.',
  },
  Common: {
    skipToContent: 'Skip to content',
    location: 'Kamonyi District, Rwanda',
    tagline: 'Fresh meat, kept cold.',
  },
  Nav: {
    main: 'Main',
    coldChain: 'Cold chain',
    products: 'Products',
    delivery: 'Delivery',
  },
  LanguageSwitcher: {
    label: 'Choose language',
  },
  Home: {
    eyebrow: 'Fresh meat processing and cold-chain distribution',
    title: 'From intake to your door, kept cold the whole way.',
    ctaColdChain: 'See the cold chain',
    ctaProducts: 'What we process',
    blueprintAlt:
      'Schematic of the processing line: intake bay, overhead rail, chill room and refrigerated truck.',
  },
  Blueprint: {
    intake: 'Intake',
    rail: 'Rail',
    chill: 'Chill',
    dispatch: 'Dispatch',
  },
  ColdChain: {
    title: 'Our cold chain',
    intro: 'Six controlled stages, traced batch by batch.',
    step: 'Step {number}',
    intake: {
      title: 'Sourcing and intake',
      body: 'Animals are received and recorded in batches. A batch holds one species only.',
    },
    processing: {
      title: 'Humane processing',
      body: 'Hygienic processing on an overhead rail, with species kept separate.',
    },
    inspection: {
      title: 'Veterinary inspection',
      body: 'No batch is registered for sale without an inspection reference.',
    },
    chilling: {
      title: 'Blast chilling',
      body: 'Meat is chilled quickly and then held cold, between 0 and 4 °C.',
    },
    cutting: {
      title: 'Precision cutting',
      body: 'Cut, packed and weighed. Catch-weight items are billed on the actual scale weight.',
    },
    dispatch: {
      title: 'Cold-truck dispatch',
      body: 'Refrigerated transport from Kamonyi to Kigali and beyond.',
    },
  },
  Products: {
    title: 'What we process',
    intro: 'Beef leads the line. Goat, sheep and poultry follow the same cold-chain rules.',
    storedAt: 'Stored at {range}',
    beef: {
      name: 'Beef',
      cuts: 'Sirloin, ribeye, brisket, chuck, round, ribs and shank.',
    },
    goat: {
      name: 'Goat (chevon)',
      cuts: 'Whole carcass, halves, quarters and cuts.',
    },
    mutton: {
      name: 'Sheep (mutton)',
      cuts: 'Whole carcass, halves, quarters and cuts.',
    },
    poultry: {
      name: 'Poultry (chicken)',
      cuts: 'Whole birds and portions.',
    },
  },
  Delivery: {
    title: 'Where we deliver',
    intro: 'Scheduled cold-chain delivery zones, or collect at the factory.',
    kamonyi: 'Kamonyi District',
    kigali: 'Kigali City',
    southern: 'Southern Province',
    pickup: 'Factory pickup (Kamonyi)',
  },
  Footer: {
    copyright: '© {year} HUMURA Trading Ltd',
  },
  NotFound: {
    title: 'Page not found',
    body: 'The page you asked for does not exist or has moved.',
    home: 'Back to home',
  },
  ErrorPage: {
    title: 'Something went wrong',
    body: 'Please try again. If it keeps happening, let us know.',
    retry: 'Try again',
  },
  Offline: {
    title: 'You are offline',
    body: 'Check your connection and try again. Pages that need live data cannot be shown offline.',
    retry: 'Try again',
  },
};

export type Messages = typeof en;
export default en;
