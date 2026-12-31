import account from './account/rw';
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
    loading: 'Birimo gutegurwa…',
    skipToContent: "Simbukira ku by'ingenzi", // REVIEW-i18n
    location: 'Akarere ka Kamonyi, Rwanda',
    tagline: 'Inyama nshya, zihora zikonje.',
  },
  Nav: {
    signIn: 'Injira',
    main: "Ibikubiyemo by'ibanze",
    coldChain: "Uruhererekane rw'ubukonje", // REVIEW-i18n
    products: 'Ibicuruzwa',
    delivery: 'Kugeza ibicuruzwa',
  },
  LanguageSwitcher: {
    label: 'Hitamo ururimi',
  },
  Home: {
    title: 'Kuva zakirwa kugeza iwawe, inyama ziguma zikonje.', // REVIEW-i18n
    ctaColdChain: 'Kurikira umurongo', // REVIEW-i18n
    ctaProducts: "Reba ibice by'inyama", // REVIEW-i18n
  },
  Blueprint: {
    alt: "Igishushanyo cy'uruganda: aho bakirira amatungo, umurongo wo hejuru, icyumba gikonjesha, aho bakatira n'ikamyo ikonjesha.", // REVIEW-i18n
    intake: 'Kwakira',
    rail: 'Umurongo',
    chill: 'Gukonjesha',
    cutting: 'Gukata', // REVIEW-i18n
    dispatch: 'Gutwara',
  },
  Line: {
    label: "Uruhererekane rw'ubukonje, icyiciro ku cyiciro", // REVIEW-i18n
    intake: {
      name: 'Kwakira',
      title: "Kwakira amatungo y'amoko atandukanye", // REVIEW-i18n
      body: 'Amatungo yakirwa akandikwa mu matsinda. Buri tsinda rigira ubwoko bumwe gusa, ku buryo amoko atavangwa kuva ku ipima rya mbere.', // REVIEW-i18n
      tag: 'Itsinda rimwe, ubwoko bumwe', // REVIEW-i18n
    },
    rail: {
      name: 'Umurongo wo gutunganya', // REVIEW-i18n
      title: "Umurongo wo hejuru w'isuku", // REVIEW-i18n
      body: "Gutunganya bikorerwa ku murongo wo hejuru, amoko y'amatungo atandukanijwe.", // REVIEW-i18n
      inspection: "Nta tsinda rigurishwa ridafite nimero y'igenzura rya veterineri.", // REVIEW-i18n
      tag: "Nimero y'igenzura irakenewe", // REVIEW-i18n
    },
    chill: {
      name: 'Gukonjesha vuba', // REVIEW-i18n
      title: 'Gukonjesha inyama byihuse', // REVIEW-i18n
      body: 'Inyama zikonjeshwa vuba, hanyuma zikagumana ubukonje kugeza zivuye ku ruganda.', // REVIEW-i18n
      blast: 'Gukonjesha byihuse', // REVIEW-i18n
      storage: 'Ububiko bukonje', // REVIEW-i18n
      tag: 'Gukonjesha kuri 0 kugeza 2 °C', // REVIEW-i18n
      holdingTag: 'Ububiko kuri 0 kugeza 4 °C', // REVIEW-i18n
    },
    cuts: {
      name: 'Gukata', // REVIEW-i18n
      title: "Ibice by'inyama n'ibihari", // REVIEW-i18n
      body: "Hitamo ubwoko bw'inyama, hanyuma uhitemo igice. Ibiciro ni iby'ikilo, ibigurishwa ku biro bikishyurwa hakurikijwe ibiro byapimwe koko.", // REVIEW-i18n
      tag: 'Byishyurwa ku biro nyakuri', // REVIEW-i18n
    },
    dispatch: {
      name: 'Gutwara',
      title: 'Amakamyo akonjesha kuva i Kamonyi kugera i Kigali', // REVIEW-i18n
      body: 'Amakamyo akonjesha ageza ibyatumijwe i Kigali, ku birometero nka 25 kugeza 28, no mu tundi turere. Ushobora no kubifatira ku ruganda.', // REVIEW-i18n
      tag: 'Bikonjeshwa kugera i Kigali', // REVIEW-i18n
      route: 'Kigali, nko ku km 26', // REVIEW-i18n
    },
  },
  Hud: {
    drawing: 'Umurongo wo gutunganya', // REVIEW-i18n
    site: 'Kamonyi, Rwanda',
    wholeLine: 'Umurongo wose', // REVIEW-i18n
    overview: 'Incamake', // REVIEW-i18n
    view: 'Uko bigaragara', // REVIEW-i18n
    views: { full: '3D yuzuye', lite: 'Lite: 3D yoroheje' }, // REVIEW-i18n
    auto: { lite: 'Byikora · Lite kugira ngo bigende neza' }, // REVIEW-i18n
    reducedMotion: 'Inyeganyega zagabanyijwe · Lite', // REVIEW-i18n
    loading: '3D irimo gufunguka…', // REVIEW-i18n
    paused: '3D yahagaze', // REVIEW-i18n
    unavailable: '3D ntiboneka muri iyi mucukumbuzi ya interineti', // REVIEW-i18n
    retry: 'Ongera ugerageze', // REVIEW-i18n
    sheet: 'Urupapuro {current} kuri {total}', // REVIEW-i18n
    goTo: 'Jya ku cyiciro {number}: {name}', // REVIEW-i18n
    progress: 'Aho ugeze', // REVIEW-i18n
    sceneAlt:
      "Igishushanyo cya 3D cy'umurongo w'uruganda: ibiraro byakirirwamo amatungo, umurongo wo hejuru aho inyama ziriho ibirango zigenzurirwa, icyumba gikonjesha, aho bakatira n'ikamyo ikonjesha.", // REVIEW-i18n
  },
  Cuts: {
    species: "Ubwoko bw'inyama", // REVIEW-i18n
    choose: 'Hitamo igice', // REVIEW-i18n
    perKg: '{price} ku kilo', // REVIEW-i18n
    notListed: 'Ntabwo biri ku rutonde ubu.', // REVIEW-i18n
    nothingYet: "Nta biciro by'ubu bwoko biratangazwa.", // REVIEW-i18n
    other: 'Ibindi bihari', // REVIEW-i18n
    liveNote:
      "Ibi ni ibiciro byo kudandaza. Ingano y'ibihari igaragazwa mu byiciro, igahinduka nko buri munota.", // REVIEW-i18n
    offline: "Ibiciro n'ibihari ntibiboneka ubu.", // REVIEW-i18n
    photoAlt: '{name}, ku ruhande', // REVIEW-i18n
    photoSoon: 'Ifoto iraje vuba', // REVIEW-i18n
    closeUpAlt: '{cut}, ifoto ya hafi', // REVIEW-i18n
    packingLabel: 'Ipaki', // REVIEW-i18n
    packing: 'Ipaki ifunze idafite umwuka, yishyurwa ku biro nyakuri', // REVIEW-i18n
    storageLabel: 'Ububiko', // REVIEW-i18n
    handling: {
      separate: "Bitandukanywa n'ingurube", // REVIEW-i18n
      nonHalal: 'Si halali, bibikwa ukwabyo', // REVIEW-i18n
    },
    animal: {
      beef: 'Inka', // REVIEW-i18n
      goat: 'Ihene', // REVIEW-i18n
      mutton: 'Intama', // REVIEW-i18n
      poultry: 'Inkoko', // REVIEW-i18n
      pork: 'Ingurube', // REVIEW-i18n
      rabbit: 'Urukwavu', // REVIEW-i18n
    },
    availability: {
      in_stock: 'Birahari', // REVIEW-i18n
      low: 'Bisigaye bike', // REVIEW-i18n
      out: 'Byashize', // REVIEW-i18n
    },
    region: {
      neck: 'Ijosi', // REVIEW-i18n
      shoulder: 'Urutugu', // REVIEW-i18n
      rack: 'Imbavu zo hejuru', // REVIEW-i18n
      loin: 'Umugongo', // REVIEW-i18n
      leg: 'Ukuguru', // REVIEW-i18n
      ham: 'Ikibero', // REVIEW-i18n
      breast: 'Igituza', // REVIEW-i18n
      belly: 'Inda', // REVIEW-i18n
      hock: 'Akaguru', // REVIEW-i18n
      shank: 'Shank', // REVIEW-i18n
      sirloin: 'Sirloin', // REVIEW-i18n
      ribeye: 'Ribeye', // REVIEW-i18n
      brisket: 'Brisket', // REVIEW-i18n
      chuck: 'Chuck', // REVIEW-i18n
      round: 'Round', // REVIEW-i18n
      ribs: 'Imbavu', // REVIEW-i18n
      chickenBreast: 'Igituza', // REVIEW-i18n
      thigh: 'Ikibero', // REVIEW-i18n
      drumstick: 'Drumstick', // REVIEW-i18n
      wing: 'Ibaba', // REVIEW-i18n
      back: 'Umugongo', // REVIEW-i18n
    },
    about: {
      neck: 'Inyama ziryoshye zo ku ijosi, nziza mu isosi no mu isupu.', // REVIEW-i18n
      shoulder: 'Inyama zo ku rutugu, zoroha iyo zitetswe buhoro.', // REVIEW-i18n
      rack: "Igice cy'imbavu, cyiza ku kotsa.", // REVIEW-i18n
      loin: 'Inyama zoroshye zo ku mugongo, nziza ku kotsa.', // REVIEW-i18n
      leg: "Igice kinini cy'ukuguru kw'inyuma, cyiza ku kotsa no mu isosi.", // REVIEW-i18n
      ham: "Ikibero cy'inyuma, cyotswa cyose cyangwa gikatwamo ibisate.", // REVIEW-i18n
      breast: "Igice cyo hasi cy'igituza, cyiza iyo gitetswe buhoro.", // REVIEW-i18n
      belly: "Inyama zo ku nda zivanze n'ibinure, zitekwa buhoro cyangwa zigakarangwa.", // REVIEW-i18n
      hock: "Igice cyo hejuru y'ikinono, cyiza mu isupu no mu isosi.", // REVIEW-i18n
      shank: "Igice cyo hasi cy'ukuguru, kiryoha iyo gitetswe igihe kirekire.", // REVIEW-i18n
      sirloin: 'Inyama zoroshye zo hasi ku mugongo, nziza ku kotsa.', // REVIEW-i18n
      ribeye: "Inyama zo ku mbavu zivanze n'ibinure bike, nziza ku kotsa.", // REVIEW-i18n
      brisket: 'Inyama zo hasi ku gituza, ziryoha iyo zitetswe buhoro.', // REVIEW-i18n
      chuck: 'Inyama zo ku rutugu, nziza mu isosi no gusya.', // REVIEW-i18n
      round: "Inyama zidafite ibinure byinshi zo ku kibero cy'inyuma.", // REVIEW-i18n
      ribs: 'Imbavu zifite inyama, zotswa cyangwa zigatekwa buhoro.', // REVIEW-i18n
      chickenBreast: 'Inyama zera zidafite ibinure, zishya vuba.', // REVIEW-i18n
      thigh: "Inyama z'ikibero ziryoshye, zigumana umutobe.", // REVIEW-i18n
      drumstick: "Igice cyo hasi cy'ukuguru, cyiza gikaranze cyangwa cyokeje.", // REVIEW-i18n
      wing: 'Amababa afite uruhu, meza akaranze cyangwa yokeje.', // REVIEW-i18n
      back: 'Igice gifite amagufwa menshi, cyiza mu isupu.', // REVIEW-i18n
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
  Supply: {
    title: 'Abo tugemurira', // REVIEW-i18n
    retail: {
      title: "Amaduka n'amaboucherie", // REVIEW-i18n
      body: 'Ingano zo kudandaza, zifatirwa ku ruganda cyangwa zigezwa aho mukorera mu makamyo akonjesha.', // REVIEW-i18n
    },
    wholesale: {
      title: "Abaranguza n'abakwirakwiza", // REVIEW-i18n
      body: "Ibicuruzwa byinshi ku masosiyete n'amakoperative yanditswe afite TIN.", // REVIEW-i18n
    },
    hospitality: {
      title: "Amahoteli, resitora n'ibigo", // REVIEW-i18n
      body: "Mutubwire amasaha mwakiriraho, n'ibicuruzwa bya halal bigomba gutandukanywa.", // REVIEW-i18n
    },
    soon: 'Kwiyandikisha kuri interineti bizatangira vuba.', // REVIEW-i18n
  },
  Footer: {
    privacy: 'Amakuru bwite',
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
  ...account,
} satisfies Messages;

export default rw;
