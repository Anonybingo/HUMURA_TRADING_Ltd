import type { Messages } from './en';

// REVIEW-i18n: the whole Kinyarwanda file needs a native-speaker review before launch. Meat, food-safety
// and logistics terms are the ones most likely to be wrong.
const rw = {
  Metadata: {
    title: 'HUMURA Trading Ltd | Inyama nshya zigikonje, Kamonyi',
    titleTemplate: '%s | HUMURA Trading Ltd',
    description:
      "HUMURA Trading Ltd itunganya, igenzura, ikonjesha kandi igeza inyama nshya kuva i Kamonyi ku maduka y'inyama, amahoteli, resitora n'abaranguza i Kigali no mu Rwanda hose.", // REVIEW-i18n
  },
  Common: {
    skipToContent: "Simbukira ku by'ingenzi", // REVIEW-i18n
    location: 'Akarere ka Kamonyi, Rwanda',
    tagline: 'Inyama nshya, zihora zikonje.',
  },
  Nav: {
    main: "Ibikubiyemo by'ibanze",
    coldChain: "Uruhererekane rw'ubukonje", // REVIEW-i18n
    products: 'Ibicuruzwa',
    delivery: 'Kugeza ibicuruzwa',
  },
  LanguageSwitcher: {
    label: 'Hitamo ururimi',
  },
  Home: {
    eyebrow: 'Gutunganya inyama no kuzigeza ku bakiriya zigikonje', // REVIEW-i18n
    title: 'Kuva zakirwa kugeza iwawe, inyama ziguma zikonje.', // REVIEW-i18n
    ctaColdChain: 'Reba uko tubikonjesha',
    ctaProducts: 'Ibyo dutunganya',
    blueprintAlt:
      "Igishushanyo cy'uruganda: aho bakirira amatungo, umurongo wo hejuru, icyumba gikonjesha n'ikamyo ikonjesha.", // REVIEW-i18n
  },
  Blueprint: {
    intake: 'Kwakira',
    rail: 'Umurongo',
    chill: 'Gukonjesha',
    dispatch: 'Gutwara',
  },
  ColdChain: {
    title: 'Uko turinda ubukonje', // REVIEW-i18n
    intro: 'Ibyiciro bitandatu bigenzurwa, buri tsinda rigakurikiranwa.', // REVIEW-i18n
    step: 'Intambwe ya {number}',
    intake: {
      title: 'Kugura no kwakira amatungo',
      body: 'Amatungo yakirwa akandikwa mu matsinda. Buri tsinda rigira ubwoko bumwe gusa.', // REVIEW-i18n
    },
    processing: {
      title: 'Kubaga mu buryo bwubahiriza amatungo', // REVIEW-i18n
      body: "Gutunganya ku murongo wo hejuru mu isuku, amoko y'amatungo atandukanijwe.", // REVIEW-i18n
    },
    inspection: {
      title: 'Igenzura rya veterineri',
      body: "Nta tsinda ryandikwa ngo rigurishwe ridafite nimero y'igenzura.", // REVIEW-i18n
    },
    chilling: {
      title: 'Gukonjesha vuba',
      body: 'Inyama zikonjeshwa vuba, hanyuma zikabikwa hagati ya 0 na 4 °C.', // REVIEW-i18n
    },
    cutting: {
      title: 'Gukata neza',
      body: 'Gukata, gupfunyika no gupima. Ibicuruzwa bipimwa byishyurwa hakurikijwe ibiro byapimwe koko.', // REVIEW-i18n
    },
    dispatch: {
      title: 'Kohereza mu makamyo akonjesha', // REVIEW-i18n
      body: "Ibicuruzwa bitwarwa mu makamyo akonjesha kuva i Kamonyi kugera i Kigali n'ahandi.",
    },
  },
  Products: {
    title: 'Ibyo dutunganya',
    intro:
      "Inyama z'inka ni zo ziza imbere. Iz'ihene, intama n'inkoko zigengwa n'amategeko amwe y'ubukonje.", // REVIEW-i18n
    storedAt: 'Zibikwa kuri {range}', // REVIEW-i18n
    beef: {
      name: "Inyama y'inka",
      cuts: 'Sirloin, ribeye, brisket, chuck, round, imbavu na shank.', // REVIEW-i18n
    },
    goat: {
      name: "Inyama y'ihene",
      cuts: "Inyamaswa yose, ibice bibiri, bine n'ibice bito.", // REVIEW-i18n
    },
    mutton: {
      name: "Inyama y'intama",
      cuts: "Inyamaswa yose, ibice bibiri, bine n'ibice bito.", // REVIEW-i18n
    },
    poultry: {
      name: "Inyama y'inkoko",
      cuts: 'Inkoko yose cyangwa ibice byayo.', // REVIEW-i18n
    },
  },
  Delivery: {
    title: 'Aho tugeza ibicuruzwa',
    intro: 'Uturere tugezwaho ibicuruzwa mu gihe cyagenwe, cyangwa ukabifatira ku ruganda.', // REVIEW-i18n
    kamonyi: 'Akarere ka Kamonyi',
    kigali: 'Umujyi wa Kigali',
    southern: "Intara y'Amajyepfo",
    pickup: 'Gufatira ku ruganda (Kamonyi)', // REVIEW-i18n
  },
  Footer: {
    copyright: '© {year} HUMURA Trading Ltd',
  },
  NotFound: {
    title: 'Paji ntiyabonetse',
    body: 'Paji mushaka ntibaho cyangwa yarimuwe.', // REVIEW-i18n
    home: 'Subira ahabanza',
  },
  ErrorPage: {
    title: 'Habaye ikibazo',
    body: 'Ongera ugerageze. Nibikomeza, tubimenyeshe.',
    retry: 'Ongera ugerageze',
  },
  Offline: {
    title: 'Nta murandasi uhari', // REVIEW-i18n
    body: 'Reba niba ufite murandasi, wongere ugerageze. Paji zikeneye amakuru mashya ntizishobora kugaragara udafite murandasi.', // REVIEW-i18n
    retry: 'Ongera ugerageze',
  },
} satisfies Messages;

export default rw;
