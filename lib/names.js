// Words people use that differ from the words in the data: short names for entities, country names and adjectives,
// sector words, and topic words that lead to a page. Keys are in the form norm() gives, lowercase with no accents or
// punctuation. A short name belongs here only when it can mean one entity. Unclear ones (boc, nse, hdfc, deutsche)
// stay out on purpose, so a tool answers with candidates and never with a guess.
const flat = (o) => new Map(Object.entries(o).flatMap(([id, names]) => names.split("|").map((n) => [n, id])));

// Entity id: short names. An id that leaves the data is skipped at run time and fails the smoke test.
const SHORT = flat({
  // Banks
  jpmorgan: "jpm|jpmc|jp morgan|j p morgan|chase|chase bank", "bank-of-america": "boa|bofa", citi: "citibank", "goldman-sachs": "goldman",
  bny: "bny mellon|bank of new york|bank of new york mellon", "us-bancorp": "us bank|u s bank", "charles-schwab": "schwab", "td-bank": "toronto dominion",
  hsbc: "hsbc holdings|hsbc bank", lloyds: "lloyds bank", barclays: "barclays bank", "standard-chartered": "stanchart|standard chartered bank",
  ubs: "ubs group", "bnp-paribas": "bnp", "societe-generale": "socgen", "abn-amro": "abn", "intesa-sanpaolo": "intesa", ing: "ing bank",
  mufg: "mitsubishi ufj|mufg bank", smfg: "smbc", mizuho: "mizuho bank", "china-construction-bank": "ccb", "icici-bank": "icici", "kotak-mahindra-bank": "kotak",
  "commonwealth-bank": "cba|commbank", "first-abu-dhabi-bank": "fab", "abu-dhabi-commercial-bank": "adcb", "itau-unibanco": "itau", sberbank: "sber",
  // Central banks
  "federal-reserve": "fed|us fed|us federal reserve|federal reserve system|federal reserve board|federal reserve bank", "bank-of-england": "boe",
  "bank-of-japan": "boj", "bank-of-korea": "bok", "banque-de-france": "bank of france", "banca-ditalia": "bank of italy",
  "bangko-sentral-ng-pilipinas": "bsp", "bank-negara-malaysia": "bnm", "central-bank-of-nigeria": "cbn",
  // Payments
  "american-express": "amex", block: "square|cash app", "upi-npci": "unified payments interface", "wechat-pay": "wechat", zelle: "early warning services", "epi-wero": "wero",
  // Market infrastructure
  "cme-group": "cme|chicago mercantile exchange", lseg: "lse|london stock exchange|london stock exchange group",
  dtcc: "depository trust and clearing corporation|depository trust clearing corporation", hkex: "hong kong stock exchange", sgx: "singapore stock exchange",
  "johannesburg-stock-exchange": "jse", "tmx-group": "tsx|toronto stock exchange", "saudi-exchange": "tadawul", "moscow-exchange": "moex",
  "cls-group": "cls|cls bank", "bolsa-mexicana-de-valores": "bmv|mexican stock exchange",
  // Crypto firms
  coinbase: "coinbase global", circle: "circle internet|circle internet group|circle internet financial", "upbit-dunamu": "dunamu", "anchorage-digital": "anchorage",
  ripple: "ripple labs", okx: "okex",
  // Blockchains and stablecoins
  ethereum: "ethereum mainnet", "bnb-chain": "bnb|bsc|binance smart chain|bnb smart chain|binance chain|binance coin", polygon: "matic|polygon pos", xrpl: "xrp|xrp ledger",
  stellar: "lumens|stellar lumens", ton: "toncoin|open network", cosmoshub: "cosmos", icp: "internet computer protocol|dfinity", optimism: "op mainnet", arbitrum: "arbitrum one",
  vaulta: "eos", kaia: "klaytn", multiversx: "elrond", hyperliquid: "hyperliquid l1", "stable-sky-dollar": "usds", "stable-ethena-usde": "usde",
});

// Country value in the data: its two letter code first, then other names and adjectives. In a sentence the codes are ignored,
// because in, it, is, no and be are also words.
const COUNTRIES = {
  US: "us|usa|u s|u s a|united states|united states of america|america|american", UK: "gb|u k|united kingdom|great britain|britain|british|england",
  UAE: "ae|united arab emirates|emirates|emirati|dubai|abu dhabi", India: "in|indian", China: "cn|chinese|prc|mainland china", Japan: "jp|japanese", Brazil: "br|brazilian|brasil",
  Australia: "au|australian", "South Korea": "kr|korea|korean|south korean|republic of korea", Nigeria: "ng|nigerian", Germany: "de|german|deutschland", Canada: "ca|canadian",
  Singapore: "sg|singaporean", Turkey: "tr|turkish|turkiye", France: "fr|french", Mexico: "mx|mexican", Indonesia: "id|indonesian", Argentina: "ar|argentine|argentinian",
  "South Africa": "za|south african", Russia: "ru|russian|russian federation", Philippines: "ph|philippine|filipino", Vietnam: "vn|vietnamese|viet nam", Pakistan: "pk|pakistani",
  Switzerland: "ch|swiss", "Euro area": "ez|eurozone|euro zone|eurosystem", "Hong Kong": "hk", "Saudi Arabia": "sa|saudi|ksa", Taiwan: "tw|taiwanese", Spain: "es|spanish",
  Italy: "it|italian", Thailand: "th|thai", Egypt: "eg|egyptian", Malaysia: "my|malaysian", Colombia: "co|colombian", Bangladesh: "bd|bangladeshi", Netherlands: "nl|dutch|holland",
  Sweden: "se|swedish", Kenya: "ke|kenyan", Poland: "pl|polish", Greece: "gr|greek", Qatar: "qa|qatari", Israel: "il|israeli", Austria: "at|austrian", Czechia: "cz|czech|czech republic",
  Chile: "cl|chilean", Peru: "pe|peruvian", Belgium: "be|belgian", Ghana: "gh|ghanaian", Kuwait: "kw|kuwaiti", Kazakhstan: "kz|kazakh", "Sri Lanka": "lk|sri lankan", Luxembourg: "lu",
  Portugal: "pt|portuguese", Morocco: "ma|moroccan", Romania: "ro|romanian", Finland: "fi|finnish", Denmark: "dk|danish", "New Zealand": "nz", Ireland: "ie|irish", Hungary: "hu|hungarian",
  Uruguay: "uy|uruguayan", Ukraine: "ua|ukrainian", Ethiopia: "et|ethiopian", Norway: "no|norwegian", Bahrain: "bh|bahraini", Uganda: "ug|ugandan", Tanzania: "tz|tanzanian",
  "Cayman Islands": "ky|cayman", Seychelles: "sc", Iceland: "is|icelandic", Oman: "om|omani", Jordan: "jo|jordanian", Nepal: "np|nepali|nepalese", Bhutan: "bt|bhutanese",
  Bahamas: "bs|bahamian", Jamaica: "jm|jamaican", Rwanda: "rw|rwandan", Zambia: "zm|zambian", Mauritius: "mu|mauritian", Tunisia: "tn|tunisian", Algeria: "dz|algerian",
  Croatia: "hr|croatian", Slovakia: "sk|slovak", Lithuania: "lt|lithuanian", Estonia: "ee|estonian", Latvia: "lv|latvian", Malta: "mt|maltese", Cyprus: "cy|cypriot", Slovenia: "si|slovenian",
};
// Regions, for questions such as European banks. Turkey and Russia are left out because lists differ on them.
const EU = ["Austria", "Belgium", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia", "Euro area", "Finland", "France", "Germany", "Greece", "Hungary", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta", "Netherlands", "Poland", "Portugal", "Romania", "Slovakia", "Slovenia", "Spain", "Sweden"];
const REGIONS = {
  EU, Europe: [...EU, "UK", "Switzerland", "Norway", "Iceland", "Ukraine"], "Latin America": ["Argentina", "Brazil", "Chile", "Colombia", "Mexico", "Peru", "Uruguay"],
  Asia: ["Bangladesh", "Bhutan", "China", "Hong Kong", "India", "Indonesia", "Japan", "Kazakhstan", "Malaysia", "Nepal", "Pakistan", "Philippines", "Singapore", "South Korea", "Sri Lanka", "Taiwan", "Thailand", "Vietnam"],
  "Middle East": ["Bahrain", "Israel", "Jordan", "Kuwait", "Oman", "Qatar", "Saudi Arabia", "UAE"],
  Africa: ["Algeria", "Egypt", "Ethiopia", "Ghana", "Kenya", "Mauritius", "Morocco", "Nigeria", "Rwanda", "Seychelles", "South Africa", "Tanzania", "Tunisia", "Uganda", "Zambia"],
};
const REGION_WORDS = { EU: "european union", Europe: "european", "Latin America": "latin american|south american|south america", Asia: "asian", "Middle East": "middle eastern|gulf", Africa: "african" };
const COUNTRY = flat(Object.fromEntries(Object.entries({ ...COUNTRIES, ...REGION_WORDS }).map(([name, words]) => [name, `${name.toLowerCase()}|${words}`])));

// Sector id: words that mean the whole sector. crypto on its own means blockchains unless another sector is named.
const each = (s) => s.split("|").flatMap((w) => [w, `${w}s`]).join("|");
const SECTOR = flat({
  chain: each("blockchain|chain|layer 1|layer 2|l1|l2|rollup|crypto currency|coin|altcoin|blockchain network|crypto network") + "|cryptocurrency|cryptocurrencies",
  asset: each("stablecoin|stable coin|crypto dollar") + "|assets",
  perp_dex: each("perp|perp dex|perpetual|perpetual exchange|dex|decentralized exchange|decentralised exchange|perp venue") + "|perp dexes|dexes",
  bank: each("bank|lender|commercial bank|investment bank|retail bank") + "|banking",
  payments: each("payment|payment network|payment system|payment processor|payment firm|payment rail|payment provider|payment app|card network|fintech") + "|payment company|payment companies|card schemes",
  market_infra: each("market infrastructure|financial market infrastructure|stock exchange|stock market|securities exchange|futures exchange|clearing house|clearinghouse|clearer|depository system|csd|ccp|exchange operator")
    + "|clearing|settlement|clearing and settlement|depository|depositories",
  central_bank: each("central bank|reserve bank") + "|central banking|monetary authority|monetary authorities|cbdc|cbdcs",
  crypto_firm: each("crypto firm|crypto exchange|cex|centralized exchange|centralised exchange|custodian|crypto custodian|wallet|crypto wallet|hardware wallet|stablecoin issuer|issuer|crypto business") + "|crypto company|crypto companies|crypto businesses|custody|crypto custody",
});
// Words that cover several sectors at once.
const GROUP = new Map([
  ...each("institution|financial institution|financial firm|financial company").split("|").concat("financial services", "financial system", "financial sector", "finance", "financial companies").map((w) => [w, ["bank", "central_bank", "payments", "market_infra"]]),
  ...each("token|crypto token|crypto asset|digital asset").split("|").map((w) => [w, ["chain", "asset"]]),
  ...each("exchange").split("|").map((w) => [w, ["crypto_firm", "market_infra"]]),
]);

// Topic words by page. strong ones ask about the topic itself and put the page first. weak ones also occur in questions about
// a sector or an entity, so the page only follows.
const TOPICS = {
  "page:deadlines": {
    strong: "deadline|deadlines|by when|must migrate|must move|have to migrate|have to move|has to move|need to migrate|due date|due dates|mandate|mandates|mandatory|required by|regulator|regulators|regulation|regulations|regulatory|executive order|disallowed|deprecated|ir 8547|bafin|finma|q safe|cnsa",
    weak: "2030|2035|nist|ncsc|nsa|g7|supervisor|supervisors|compliance",
  },
  "page:research": {
    strong: "q day|qday|y2q|nist|nsa|ncsc|fips|fips 203|fips 204|fips 205|harvest now|harvest now decrypt later|hndl|decrypt later|store now|shor|shors|shor s|grover|grover s|qubit|qubits"
      + "|rsa|ecdsa|elliptic curve|secp256k1|ed25519|lattice|lattices|ml dsa|ml kem|slh dsa|fn dsa|dilithium|kyber|sphincs|falcon|hash based|bip 360|bip 361|satoshi|dormant coins|lost coins|how soon|when will|when can|when could"
      + "|anthropic|openai|google|ibm|willow|gidney|artificial intelligence|ai|research|paper|note|study",
    weak: "break|breaks|broken|crack|cracked|crack bitcoin|standard|standards|encryption|encrypted|exposed|dormant",
  },
  "page:method": {
    strong: "method|methods|methodology|model|qel|expected loss|quantum expected loss|calculate|calculated|calculation|computed|formula|mean|means|meaning|explain|explained|definition|define|band|bands|notch|notches|parameter|parameters"
      + "|assumption|assumptions|scenario|scenarios|arrival|probability|likelihood|odds|crqc|cryptographically relevant|q day|qday|y2q|when will|how soon|independent|independence|who pays|pqai|global risk institute",
    weak: "grade|grades|graded|grading|score|scores|scored|rating|ratings|stage|stages|evidence|default|defaults|risk|risks",
  },
  "page:roadmap": { strong: "", weak: "roadmap|roadmaps|timeline|timelines|milestone|milestones|plan|plans|upgrade|upgrades|ml dsa|falcon" },
  "page:changes": { strong: "changelog|change log|recent changes|what changed|upgraded|downgraded", weak: "change|changes|changed|news|updates" },
  "page:agents": { strong: "api|mcp|json|openapi|endpoint|endpoints|sdk|dataset|developers|how to cite|cite|citation", weak: "data|download|agents" },
};
const TOPIC = Object.entries(TOPICS).flatMap(([page, w]) => ["strong", "weak"].flatMap((k) => w[k].split("|").filter(Boolean).map((words) => ({ page, words, strong: k === "strong" }))));
const HACK = new Set("hack hacks hacked hacker hackers exploit exploits exploited stolen theft thefts heist breach breaches".split(" "));

// Words that carry no name. They are dropped before the rest of a question is matched.
const STOP = new Set(("a an the this that these those there here it its is are was were be been being am do does did has have had having can could will would should may might must need needs"
  + " what which who whom whose where when why how much many any some all each every most least more less best worst better worse top good bad strongest weakest safest riskiest leading latest newest"
  + " i me my mine we us our you your they them their he she his her and or not no yes nor but if so as than then also just only still yet already ever never now today currently current soon later recent recently"
  + " of for to from in on at by with without against about into onto over under between among across through during before after via per vs versus"
  + " tell give show find get list lists rank ranks ranked ranking rankings compare compares compared comparison explain please help know think say says said tell using use uses used"
  + " going doing done do taking taken take make makes made making working work works want wants happen happens look looks like really actually"
  + " quantum post postquantum pq pqc computing computer computers computation cryptography cryptographic crypto cryptographically cryptographies cypto encryption signature signatures algorithm algorithms"
  + " safe safer safety secure secured security resistant resistance resistent resist resilient resilience proof proofed ready readiness prepared preparing prepare preparedness preparation protect protected protecting protection"
  + " risk risks risky exposure exposed expose vulnerable vulnerability vulnerabilities threat threats threatened attack attacks attacked danger dangers dangerous impact impacts affect affects affected effect"
  + " break breaks breaking broken crack cracks cracked migration migrate migrates migrating migrated transition transitioning adopt adopted adopting adoption adopters upgrade upgrades upgraded move moving"
  + " status grade grades graded grading rating ratings rated score scores scored stage stages level levels evidence public published publish publicly document documents documented plan plans planning planned roadmap roadmaps timeline"
  + " money funds fund savings account accounts value values worth holdings customers clients people person investor investors company companies firm firms entity entities sector sectors industry"
  + " world worldwide global globally international region regional western major big biggest large largest small"
  + " private retail commercial corporate online mobile modern traditional legacy famous popular trusted regulated listed advanced ahead actively officially announced start started begun testing tested test pilot piloting implemented implementing deployed deploying supporting supports support native built based available offer offers"
  + " year years month months 2024 2025 2026 2027 2028 2029 2030 2031 2035 news update updates report reports s t").split(" "));
// Entity names that are also plain words. In a longer sentence they count as names only when capitalized or next to a word such as chain.
const PLAIN = new Set(("abstract aid arc arch arch archway area art atom aura aurora avail axis baby base bean beam blast blend block bold bone boot bot buck bulk bullet camp cash chips circle clearing codi cook cookie copper core corn crab cube cyber"
  + " dash data degen duck dungeon eclipse eden empire endurance etc event extended fantom fast flare flip flow fluent form fuel fuse game gas gate gemini goat gram gum ham harmony hash home hood hype ice immutable ink interbank jewel kin ledger lens"
  + " lighter linea link live loop luna mantle mantra mass mat maya mega merlin meter mint mir mode modo moon morph move movement must nationwide near neon nets neutron oasis odyssey one open optimism order orderly origin palm paper parallel pay phantom phoenix pix play plume prom provenance"
  + " power pulse rain rally real ring ripple rise root rose rune saga scroll seed shape sonic soon space spark square stable stacks star state step stone story stream stride stripe sun swan swift taiko tempo tenet terra tomb ton toss trust unity"
  + " vision wan water waterfall wave waves wax whale win wise world zen zero").split(" "));
// Words shared by many names, too common to tell one entity from another.
const GENERIC = new Set("bank banks of the and chain network group financial finance national central capital holdings exchange stock de do la del usd dollar coin token protocol labs digital first international payments pay system systems service services board society association union united new".split(" "));

module.exports = { SHORT, COUNTRIES, REGIONS, COUNTRY, SECTOR, GROUP, TOPIC, HACK, STOP, PLAIN, GENERIC };
