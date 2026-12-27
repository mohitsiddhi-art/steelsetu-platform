import type { DashboardCard, DashboardSection, ErpLinkCard, ErpTabKey } from '@/types/platform';

/**
 * Bilingual copy for the user portal.
 *
 * The portal is the surface a Bengali-speaking contractor or a Delhi fabricator
 * is most likely to meet first, so the labels, the validation messages and the
 * dashboard tiles all carry a Hindi translation. The translation lives here
 * rather than inside the components so the same string is never spelled two
 * different ways in two places.
 *
 * The English string is always the source of truth. A Hindi string that
 * drifts from it is a translation bug, not a layout bug, and is much easier
 * to spot when both sit side by side in one file.
 */

export type PortalLang = 'en' | 'hi';

/** Pick the right side of a bilingual pair. */
export function pick<T>(lang: PortalLang, en: T, hi: T): T {
  return lang === 'hi' ? hi : en;
}

/**
 * The Devanagari font stack for Hindi text.
 *
 * `Noto Sans Devanagari` is loaded as a Next font with a CSS variable, so the
 * stack falls back gracefully if the font fails to load.
 */
export const DEVA_STACK =
  "var(--ss-deva), 'Noto Sans Devanagari', 'Nirmala UI', system-ui, sans-serif";

// ===========================================================================
// Sign-in / sign-up
// ===========================================================================

export const AUTH_COPY = {
  tagline: {
    en: 'Your steel procurement portal',
    hi: 'आपका स्टील प्रोक्योरमेंट पोर्टल',
  },
  subtitle: {
    en: 'Sign in to track inquiries, save products and get quotes from verified mills.',
    hi: 'अपनी पूछताछ, सहेजे गए उत्पादों और सत्यापित मिलों से कोटेशन पर नज़र रखें।',
  },
  signIn: { en: 'Sign In', hi: 'साइन इन करें' },
  signUp: { en: 'Create Account', hi: 'खाता बनाएँ' },
  signInTab: { en: 'Sign In', hi: 'साइन इन' },
  signUpTab: { en: 'Sign Up', hi: 'साइन अप' },
  firstName: { en: 'First Name', hi: 'पहला नाम' },
  lastName: { en: 'Last Name', hi: 'अंतिम नाम' },
  email: { en: 'Email Address', hi: 'ईमेल पता' },
  password: { en: 'Password', hi: 'पासवर्ड' },
  role: { en: 'I am a', hi: 'मैं हूँ' },
  roleBuyer: { en: 'Buyer', hi: 'खरीदार' },
  roleSeller: { en: 'Seller', hi: 'विक्रेता' },
  roleBuyerHint: {
    en: 'I buy steel for projects — contractors, fabricators, builders.',
    hi: 'मैं परियोजनाओं के लिए स्टील खरीदता हूँ — ठेकेदार, फैब्रिकेटर, बिल्डर।',
  },
  roleSellerHint: {
    en: 'I sell steel — mills, stockists and distributors.',
    hi: 'मैं स्टील बेचता हूँ — मिल, स्टॉकिस्ट और डिस्ट्रीब्यूटर।',
  },
  passwordHint: {
    en: 'At least 8 characters.',
    hi: 'कम से कम 8 अक्षर।',
  },
  submitSignIn: { en: 'Sign In', hi: 'साइन इन करें' },
  submitSignUp: { en: 'Create Account', hi: 'खाता बनाएँ' },
  signingIn: { en: 'Signing in…', hi: 'साइन इन हो रहा है…' },
  creatingAccount: { en: 'Creating account…', hi: 'खाता बन रहा है…' },
  noAccount: {
    en: "Don't have an account?",
    hi: 'खाता नहीं है?',
  },
  haveAccount: {
    en: 'Already have an account?',
    hi: 'पहले से खाता है?',
  },
  createOne: { en: 'Create one', hi: 'खाता बनाएँ' },
  signInInstead: { en: 'Sign in instead', hi: 'साइन इन करें' },
  staffEntry: {
    en: 'SteelSetu staff?',
    hi: 'स्टीलसेटु स्टाफ?',
  },
  staffEntryHint: {
    en: 'Staff members sign in at the trade desk.',
    hi: 'स्टाफ सदस्य ट्रेड डेस्क पर साइन इन करते हैं।',
  },
  tradeDesk: { en: 'Staff Trade Desk', hi: 'स्टाफ ट्रेड डेस्क' },
  securityNote: {
    en: 'Your details stay private. SteelSetu never sells your data.',
    hi: 'आपका विवरण निजी रहता है। स्टीलसेटु कभी आपका डेटा नहीं बेचता।',
  },
} as const;

/**
 * Validation messages, keyed by field.
 *
 * These are deliberately *friendly* rather than terse — the spec calls for
 * friendly validation messages, and "Password must be at least 8 characters"
 * is friendlier than "invalid password".
 */
export const VALIDATION_COPY = {
  firstNameRequired: {
    en: 'Please tell us your first name.',
    hi: 'कृपया अपना पहला नाम बताएँ।',
  },
  firstNameShort: {
    en: 'That looks a little short — please enter at least 2 characters.',
    hi: 'यह थोड़ा छोटा लग रहा है — कृपया कम से कम 2 अक्षर दर्ज करें।',
  },
  lastNameRequired: {
    en: 'Please enter your last name.',
    hi: 'कृपया अपना अंतिम नाम दर्ज करें।',
  },
  emailRequired: {
    en: 'Please enter your email address.',
    hi: 'कृपया अपना ईमेल पता दर्ज करें।',
  },
  emailInvalid: {
    en: 'That email address does not look right. Please check it.',
    hi: 'यह ईमेल पता सही नहीं लगता। कृपया इसे जाँचें।',
  },
  passwordRequired: {
    en: 'Please enter your password.',
    hi: 'कृपया अपना पासवर्ड दर्ज करें।',
  },
  passwordShort: {
    en: 'Your password needs at least 8 characters.',
    hi: 'आपके पासवर्ड में कम से कम 8 अक्षर होने चाहिए।',
  },
  roleRequired: {
    en: 'Please choose whether you are a buyer or a seller.',
    hi: 'कृपया चुनें कि आप खरीदार हैं या विक्रेता।',
  },
  emailNotConfirmed: {
    en: 'This email has not been confirmed yet, so we cannot sign you in. Please use the confirmation link we mailed you, or contact the Steelsetu trade desk and we will help you in.',
    hi: 'यह ईमेल अभी पुष्ट नहीं हुआ है, इसलिए हम आपको साइन इन नहीं कर सकते। कृपया हमारे भेजे पुष्टि लिंक का उपयोग करें, या Steelsetu ट्रेड डेस्क से संपर्क करें — हम आपकी मदद करेंगे।',
  },
  credentialsRejected: {
    en: 'That email and password combination did not match. Please try again.',
    hi: 'ईमेल और पासवर्ड का यह संयोजन सही नहीं है। कृपया पुनः प्रयास करें।',
  },
  accountExists: {
    en: 'An account with that email already exists. Try signing in instead.',
    hi: 'उस ईमेल से पहले से खाता मौजूद है। साइन इन करने का प्रयास करें।',
  },
  signUpFailed: {
    en: 'We could not create your account just now. Please try again.',
    hi: 'हम अभी आपका खाता नहीं बना सके। कृपया पुनः प्रयास करें।',
  },
  tooManyAttempts: {
    en: 'Too many attempts from this connection. Please wait a few minutes and try again.',
    hi: 'इस कनेक्शन से बहुत अधिक प्रयास हुए। कृपया कुछ मिनट रुककर पुनः प्रयास करें।',
  },
  signInFailed: {
    en: 'We could not sign you in just now. Please try again.',
    hi: 'हम अभी आपको साइन इन नहीं कर सके। कृपया पुनः प्रयास करें।',
  },
  emailInUse: {
    en: 'That email is already registered. Please sign in instead.',
    hi: 'यह ईमेल पहले से पंजीकृत है। कृपया साइन इन करें।',
  },
  actionFailed: {
    en: 'That did not go through. Please try again in a moment.',
    hi: 'यह काम पूरा नहीं हुआ। कृपया थोड़ी देर बाद पुनः प्रयास करें।',
  },
  subjectRequired: {
    en: 'Please give your ticket a subject.',
    hi: 'कृपया अपने टिकट के लिए एक विषय दें।',
  },
  messageRequired: {
    en: 'Please write your message.',
    hi: 'कृपया अपना संदेश लिखें।',
  },
  searchNameRequired: {
    en: 'Please name this search so you can find it later.',
    hi: 'कृपया इस सर्च को एक नाम दें ताकि बाद में मिल सके।',
  },
  gstinInvalid: {
    en: 'GSTIN must be exactly 15 characters.',
    hi: 'जीएसटीआईएन ठीक 15 अक्षर का होना चाहिए।',
  },
  tonsInvalid: {
    en: 'Please enter a tonnage greater than zero.',
    hi: 'कृपया शून्य से अधिक टन भार दर्ज करें।',
  },
  unknownProduct: {
    en: 'We could not find that product in the catalogue.',
    hi: 'हम कैटलॉग में वह उत्पाद नहीं ढूँढ सके।',
  },
  belowMoq: {
    en: 'That is below the minimum order quantity for this grade.',
    hi: 'यह इस ग्रेड की न्यूनतम ऑर्डर मात्रा से कम है।',
  },
  exceedsStock: {
    en: 'Only the spot stock available can be ordered right now.',
    hi: 'अभी केवल उपलब्ध स्पॉट स्टॉक ही ऑर्डर किया जा सकता है।',
  },
} as const;

export type ValidationKey = keyof typeof VALIDATION_COPY;

// ===========================================================================
// Dashboard
// ===========================================================================

export const DASHBOARD_COPY = {
  greeting: { en: 'Hello,', hi: 'नमस्ते,' },
  buyerRole: { en: 'Buyer', hi: 'खरीदार' },
  sellerRole: { en: 'Seller', hi: 'विक्रेता' },
  subtitleBuyer: {
    en: 'Track your inquiries, saved products and supplier quotes in one place.',
    hi: 'अपनी पूछताछ, सहेजे गए उत्पाद और सप्लायर कोटेशन एक जगह देखें।',
  },
  subtitleSeller: {
    en: 'Manage your listings, incoming inquiries and buyer conversations.',
    hi: 'अपनी लिस्टिंग, आने वाली पूछताछ और खरीदार बातचीत प्रबंधित करें।',
  },
  logout: { en: 'Logout', hi: 'लॉग आउट' },
  backToSite: { en: 'Back to site', hi: 'साइट पर वापस जाएँ' },
  /* --- Dual-layer navigation: marketplace vs private ERP (Phase C) ------- */
  erpLink: { en: 'My Business ERP', hi: 'मेरा बिज़नेस ERP' },
  erpLinkShort: { en: 'My ERP', hi: 'मेरा ERP' },
  erpPrivate: { en: 'Private', hi: 'निजी' },
  erpPrivateCue: {
    en: 'Private workspace — only your account can see it',
    hi: 'निजी वर्कस्पेस — केवल आपका खाता इसे देख सकता है',
  },
  /**
   * The marketplace half's heading. Buyer and seller both have a marketplace
   * layer and a private ERP layer — the layer is what matters, so only the
   * centre's NAME changes with the role.
   */
  buyerCentreHeading: { en: 'Marketplace — Buyer Centre', hi: 'मार्केटप्लेस — बायर सेंटर' },
  buyerCentreBlurb: {
    en: 'How you find steel, ask for a rate and follow what you have raised. The Singhi desk mediates every step.',
    hi: 'स्टील कैसे खोजें, रेट कैसे माँगें और अपनी की गई पूछताछ कैसे देखें। हर चरण का माध्यम सिंघी डेस्क है।',
  },
  sellerCentreHeading: { en: 'Marketplace — Seller Centre', hi: 'मार्केटप्लेस — सेलर सेंटर' },
  sellerCentreBlurb: {
    en: 'How buyers and the trade desk reach you: matched requirements, your offers, your community and support.',
    hi: 'खरीदार और ट्रेड डेस्क आपसे कैसे जुड़ते हैं: मैच किए गए अनुरोध, आपके ऑफ़र, समुदाय और सहायता।',
  },
  erpHeading: { en: 'My Business ERP — private workspace', hi: 'मेरा बिज़नेस ERP — निजी वर्कस्पेस' },
  erpBlurb: {
    en: 'Your own khata, documents, stock and registers. No other tenant and no buyer can see any of it.',
    hi: 'आपका खुद का खाता, दस्तावेज़, स्टॉक और रजिस्टर। कोई अन्य टेनेंट या खरीदार इसे नहीं देख सकता।',
  },
  erpOpen: { en: 'Open in ERP', hi: 'ERP में खोलें' },
  emptyWishlist: {
    en: 'No saved products yet.',
    hi: 'अभी तक कोई उत्पाद सहेजा नहीं गया।',
  },
  emptyInquiries: {
    en: 'No inquiries raised yet.',
    hi: 'अभी तक कोई पूछताछ नहीं की गई।',
  },
  emptyTickets: {
    en: 'No support tickets raised yet.',
    hi: 'अभी तक कोई सहायता टिकट नहीं बनाया गया।',
  },
  emptySearches: {
    en: 'No saved searches yet.',
    hi: 'अभी तक कोई सर्च सेव नहीं है।',
  },
  emptyRfqs: {
    en: 'No RFQs raised yet.',
    hi: 'अभी तक कोई RFQ नहीं भेजा गया।',
  },
  browseCatalogue: { en: 'Browse the catalogue', hi: 'कैटलॉग देखें' },
  postRequirement: { en: 'Post a requirement', hi: 'आवश्यकता पोस्ट करें' },
  totalLabel: { en: 'Total', hi: 'कुल' },
  lastUpdated: { en: 'Last updated', hi: 'अंतिम अपडेट' },
  recentActivity: { en: 'Recent Activity', hi: 'हाल की गतिविधि' },
  quickActions: { en: 'Quick Actions', hi: 'त्वरित क्रियाएँ' },
  profileDetails: { en: 'Profile', hi: 'प्रोफ़ाइल' },
  memberSince: { en: 'Member since', hi: 'सदस्य बने' },
  whatsappUs: { en: 'Chat on WhatsApp', hi: 'व्हाट्सएप पर चैट करें' },
  overview: { en: 'Overview', hi: 'अवलोकन' },
  saved: { en: 'Saved', hi: 'सहेजे गए' },
  status: { en: 'Status', hi: 'स्थिति' },
  reference: { en: 'Reference', hi: 'संदर्भ' },
  quantity: { en: 'Quantity', hi: 'मात्रा' },
  product: { en: 'Product', hi: 'उत्पाद' },
  raisedOn: { en: 'Raised on', hi: 'तारीख' },
  subject: { en: 'Subject', hi: 'विषय' },
  priority: { en: 'Priority', hi: 'प्राथमिकता' },
  noResults: {
    en: 'Nothing here yet.',
    hi: 'यहाँ अभी कुछ नहीं है।',
  },
  loading: { en: 'Loading…', hi: 'लोड हो रहा है…' },
} as const;

/**
 * The page-level copy for each dashboard section.
 *
 * Each section is a real page with a heading and a supporting line, so the
 * copy lives here rather than being spelled out in each route file.
 */
export const SECTION_COPY: Record<
  DashboardSection,
  {
    title: { en: string; hi: string };
    description: { en: string; hi: string };
    /** Seller wording, used only where the buyer wording asserts buying behaviour. */
    titleSeller?: { en: string; hi: string };
    descriptionSeller?: { en: string; hi: string };
  }
> = {
  wishlist: {
    title: { en: 'Saved Products', hi: 'सहेजे गए उत्पाद' },
    description: {
      en: 'Every product you bookmarked from the catalogue, with its live rate.',
      hi: 'कैटलॉग से बुकमार्क किए गए सभी उत्पाद, उनकी लाइव दर के साथ।',
    },
    descriptionSeller: {
      en: 'Products you have saved from the catalogue, with their live rate.',
      hi: 'कैटलॉग से सहेजे गए उत्पाद, उनकी लाइव दर के साथ।',
    },
  },
  inquiries: {
    title: { en: 'My Inquiries', hi: 'मेरी पूछताछ' },
    description: {
      en: 'Quote requests you have raised and where each one stands.',
      hi: 'आपके द्वारा किए गए कोटेशन अनुरोध और उनकी वर्तमान स्थिति।',
    },
    descriptionSeller: {
      en: 'Requests you have raised with the Singhi desk and where each one stands.',
      hi: 'सिंघी डेस्क के साथ की गई आपकी पूछताछ और उनकी वर्तमान स्थिति।',
    },
  },
  rfqs: {
    title: { en: 'My RFQs', hi: 'मेरे RFQ' },
    description: {
      en: 'Multi-mill requests sent to the Burrabazar trade desk.',
      hi: 'बराबाज़ार ट्रेड डेस्क को भेजे गए मल्टी-मिल अनुरोध।',
    },
    descriptionSeller: {
      en: 'Your multi-mill requests, routed through the Burrabazar desk.',
      hi: 'बराबाज़ार डेस्क से भेजे गए आपके मल्टी-मिल अनुरोध।',
    },
  },
  chat: {
    title: { en: 'Chat', hi: 'चैट' },
    description: {
      en: 'Talk to the Singhi desk on WhatsApp about a live requirement.',
      hi: 'लाइव आवश्यकता पर सिंघी डेस्क से व्हाट्सएप पर बात करें।',
    },
  },
  community: {
    title: { en: 'Community Groups', hi: 'समुदाय समूह' },
    description: {
      en: 'Fabricator and contractor groups for your trade.',
      hi: 'आपके व्यवसाय के फैब्रिकेटर और ठेकेदार समूह।',
    },
  },
  tickets: {
    title: { en: 'Support Tickets', hi: 'सहायता टिकट' },
    description: {
      en: 'Raise a ticket and follow it through to resolution.',
      hi: 'टिकट बनाएँ और उसके निपटान तक देखें।',
    },
  },
  searches: {
    title: { en: 'Saved Searches & Alerts', hi: 'सर्च और अलर्ट' },
    description: {
      en: 'Rate alerts on the grades and sizes you buy most.',
      hi: 'आपकी सबसे खरीदी जाने वाली ग्रेड और साइज़ पर रेट अलर्ट।',
    },
    descriptionSeller: {
      en: 'Rate alerts on the grades and sizes you follow.',
      hi: 'आपकी नज़र रखने वाली ग्रेड और साइज़ पर रेट अलर्ट।',
    },
  },
  settings: {
    title: { en: 'Profile Settings', hi: 'प्रोफ़ाइल सेटिंग्स' },
    description: {
      en: 'Company details, GSTIN, city and preferred language.',
      hi: 'कंपनी विवरण, GSTIN, शहर और पसंदीदा भाषा।',
    },
  },
  // --- seller-only (Phase C). A buyer never reaches these pages; the wording
  //     says what a mill sees, and nothing about who the buyer is.
  matched: {
    title: { en: 'Matched RFQs', hi: 'मैच किए गए RFQ' },
    description: {
      en: 'Requirements the desk has routed to your mill — grade, spec, quantity, PIN and delivery window, and nothing about the buyer.',
      hi: 'डेस्क ने आपकी मिल को जो अनुरोध भेजे — ग्रेड, स्पेक, मात्रा, पिन और डिलीवरी समय; खरीदार के बारे में कुछ नहीं।',
    },
  },
  offers: {
    title: { en: 'My Offers', hi: 'मेरे ऑफ़र' },
    description: {
      en: 'The rates you have quoted to the Singhi desk, and where each one stands.',
      hi: 'आपने सिंघी डेस्क को जो दरें दीं, और हर एक की स्थिति।',
    },
  },
};

/**
 * The nav order per role.
 *
 * The Buyer set is exactly the eight original sections. The Seller set puts the
 * two marketplace-workflow sections first — a seller opens the portal to answer
 * a requirement, not to browse a wishlist — and keeps the shared eight after
 * them. Order is data, so a new section is added in one place.
 */
export const SECTION_ORDER_BUYER: DashboardSection[] = [
  'wishlist',
  'inquiries',
  'rfqs',
  'chat',
  'community',
  'tickets',
  'searches',
  'settings',
];

export const SECTION_ORDER_SELLER: DashboardSection[] = [
  'matched',
  'offers',
  'wishlist',
  'inquiries',
  'rfqs',
  'chat',
  'community',
  'tickets',
  'searches',
  'settings',
];

/**
 * The eight dashboard tiles.
 *
 * Every tile is a real destination, not a placeholder — a card that goes
 * nowhere is worse than no card at all, so each one links into a section
 * that actually renders.
 *
 * The href is derived rather than stored, because the same eight sections
 * exist under both the buyer and the seller tree. See {@link dashboardHref}.
 */
export const DASHBOARD_CARDS: DashboardCard[] = [
  {
    key: 'wishlist',
    title: 'Saved Products',
    titleHi: 'सहेजे गए उत्पाद',
    description: 'Everything you bookmarked from the catalogue, in one list.',
    descriptionHi: 'कैटलॉग से बुकमार्क किए गए सभी उत्पाद, एक सूची में।',
    accent: '#2563EB',
  },
  {
    key: 'inquiries',
    title: 'My Inquiries',
    titleHi: 'मेरी पूछताछ',
    description: 'Track every quote request you have sent and where it stands.',
    descriptionHi: 'भेजे गए हर कोटेशन अनुरोध पर नज़र रखें और उसकी स्थिति जानें।',
    accent: '#F97316',
  },
  {
    key: 'rfqs',
    title: 'My RFQs',
    titleHi: 'मेरे RFQ',
    description: 'Multi-mill requests sent out for competitive quoting.',
    descriptionHi: 'प्रतिस्पर्धी कोटेशन के लिए भेजे गए मल्टी-मिल अनुरोध।',
    accent: '#0F1117',
  },
  {
    key: 'chat',
    title: 'Chat',
    titleHi: 'चैट',
    description: 'Talk to the Singhi desk on WhatsApp about a live requirement.',
    descriptionHi: 'लाइव आवश्यकता पर सिंघी डेस्क से व्हाट्सएप पर बात करें।',
    accent: '#25D366',
  },
  {
    key: 'community',
    title: 'Community Groups',
    titleHi: 'समुदाय समूह',
    description: 'Bengal fabricator and contractor groups you belong to.',
    descriptionHi: 'बंगाल के फैब्रिकेटर और ठेकेदार समूह जिनमें आप शामिल हैं।',
    accent: '#1D4ED8',
  },
  {
    key: 'tickets',
    title: 'Support Tickets',
    titleHi: 'सहायता टिकट',
    description: 'Raise a ticket and follow it through to resolution.',
    descriptionHi: 'टिकट बनाएँ और उसके निपटान तक देखें।',
    accent: '#EA580C',
  },
  {
    key: 'searches',
    title: 'Saved Searches & Alerts',
    titleHi: 'सर्च और अलर्ट',
    description: 'Rate alerts on the grades and sizes you buy most.',
    descriptionHi: 'आपकी सबसे खरीदी जाने वाली ग्रेड और साइज़ पर रेट अलर्ट।',
    accent: '#5B6478',
  },
  {
    key: 'settings',
    title: 'Profile Settings',
    titleHi: 'प्रोफ़ाइल सेटिंग्स',
    description: 'Company details, GSTIN, city and preferred language.',
    descriptionHi: 'कंपनी विवरण, GSTIN, शहर और पसंदीदा भाषा।',
    accent: '#0B1220',
  },
];

/**
 * The same eight destinations, in the **seller's** voice.
 *
 * The buyer set above asserts buying behaviour — *"Track every quote request
 * you have sent"*, *"Rate alerts on the grades and sizes you buy most"*,
 * *"groups you belong to"* — and the tile grid rendered it for both roles, so a
 * seller read a description of someone else's job. These keep the same eight
 * links (each is a real page for either role) but state them as the seller's
 * own records. Seller-specific marketplace tools (listings, received offers)
 * are a separate, later surface.
 */
export const DASHBOARD_CARDS_SELLER: DashboardCard[] = [
  {
    key: 'wishlist',
    title: 'Saved Products',
    titleHi: 'सहेजे गए उत्पाद',
    description: 'Products you have saved from the catalogue, in one list.',
    descriptionHi: 'कैटलॉग से सहेजे गए उत्पाद, एक सूची में।',
    accent: '#2563EB',
  },
  {
    key: 'inquiries',
    title: 'My Inquiries',
    titleHi: 'मेरी पूछताछ',
    description: 'Requests you have raised with the Singhi desk and where they stand.',
    descriptionHi: 'सिंघी डेस्क के साथ की गई आपकी पूछताछ और उनकी स्थिति।',
    accent: '#F97316',
  },
  {
    key: 'rfqs',
    title: 'My RFQs',
    titleHi: 'मेरे RFQ',
    description: 'Your multi-mill requests, routed through the Burrabazar desk.',
    descriptionHi: 'बराबाज़ार डेस्क से भेजे गए आपके मल्टी-मिल अनुरोध।',
    accent: '#0F1117',
  },
  {
    key: 'chat',
    title: 'Chat',
    titleHi: 'चैट',
    description: 'Talk to the Singhi desk on WhatsApp about a live requirement.',
    descriptionHi: 'लाइव आवश्यकता पर सिंघी डेस्क से व्हाट्सएप पर बात करें।',
    accent: '#25D366',
  },
  {
    key: 'community',
    title: 'Community Groups',
    titleHi: 'समुदाय समूह',
    description: 'Fabricator and contractor groups for your trade.',
    descriptionHi: 'आपके व्यवसाय के फैब्रिकेटर और ठेकेदार समूह।',
    accent: '#1D4ED8',
  },
  {
    key: 'tickets',
    title: 'Support Tickets',
    titleHi: 'सहायता टिकट',
    description: 'Raise a ticket and follow it through to resolution.',
    descriptionHi: 'टिकट बनाएँ और उसके निपटान तक देखें।',
    accent: '#EA580C',
  },
  {
    key: 'searches',
    title: 'Saved Searches & Alerts',
    titleHi: 'सर्च और अलर्ट',
    description: 'Rate alerts on the grades and sizes you follow.',
    descriptionHi: 'आपकी नज़र रखने वाली ग्रेड और साइज़ पर रेट अलर्ट।',
    accent: '#5B6478',
  },
  {
    key: 'settings',
    title: 'Profile Settings',
    titleHi: 'प्रोफ़ाइल सेटिंग्स',
    description: 'Company details, GSTIN, city and preferred language.',
    descriptionHi: 'कंपनी विवरण, GSTIN, शहर और पसंदीदा भाषा।',
    accent: '#0B1220',
  },
];

/** The eight tiles for a role. */
export function dashboardCards(role: 'buyer' | 'seller'): DashboardCard[] {
  return role === 'seller' ? DASHBOARD_CARDS_SELLER : DASHBOARD_CARDS;
}

/**
 * The private-workspace half of a dashboard, for BOTH roles.
 *
 * A buyer and a seller each have a marketplace layer and a private books layer:
 * per the platform's architecture anyone — buyer or seller — may keep their own
 * offline khata in the tenant-isolated ERP. These links deliberately LEAVE the
 * marketplace: each opens that ERP on the tab it names. The accents are a
 * different family from the marketplace cards (emerald/teal/slate vs amber/blue)
 * so one page reads as two products, and a `Lock` on every tile says why. The
 * ERP itself is unchanged — this is only a doorway.
 */
export const PRIVATE_ERP_LINKS: ErpLinkCard[] = [
  {
    tab: 'khata',
    title: 'Khata (udhaar)',
    titleHi: 'खाता (उधार)',
    description: 'Parties, receipts, payments and every balance still owed to you.',
    descriptionHi: 'पार्टी, रसीद, भुगतान और बाकी सभी उधार।',
    accent: '#059669',
  },
  {
    tab: 'documents',
    title: 'Documents',
    titleHi: 'दस्तावेज़',
    description: 'Tax invoices, challans, proformas and purchase orders you have issued.',
    descriptionHi: 'आपके जारी किए टैक्स इनवॉइस, चालान, प्रोफ़ॉर्मा और खरीद ऑर्डर।',
    accent: '#0D9488',
  },
  {
    tab: 'stock',
    title: 'Stock',
    titleHi: 'स्टॉक',
    description: 'Your own stock items and every movement in and out.',
    descriptionHi: 'आपके स्टॉक आइटम और हर आवक-जावक।',
    accent: '#475569',
  },
  {
    tab: 'ca_export',
    title: 'CA export',
    titleHi: 'CA एक्सपोर्ट',
    description: 'The accountant-ready workbook for your own books.',
    descriptionHi: 'आपकी बही-खाता के लिए अकाउंटेंट-रेडी फ़ाइल।',
    accent: '#334155',
  },
];

/** Deep-link into one ERP tab. Unknown values fall back to the ERP's own default. */
export function erpTabHref(tab: ErpTabKey): string {
  return `/trade-desk?tab=${tab}`;
}

/**
 * A section's heading + description for a role.
 *
 * Only the sections whose buyer wording asserts buying behaviour carry a
 * seller override; everything else falls through to the one shared string.
 */
export function sectionCopy(
  section: DashboardSection,
  role: 'buyer' | 'seller'
): { title: { en: string; hi: string }; description: { en: string; hi: string } } {
  const copy = SECTION_COPY[section];
  if (role !== 'seller') return { title: copy.title, description: copy.description };
  return {
    title: copy.titleSeller ?? copy.title,
    description: copy.descriptionSeller ?? copy.description,
  };
}

/**
 * Where a dashboard tile lives.
 *
 * The route segment is the role, so a buyer's wishlist and a seller's
 * wishlist are separate trees even though they read the same table — a
 * seller and a buyer sharing a URL would leak one another's workflow
 * assumptions.
 */
export function dashboardHref(
  role: 'buyer' | 'seller',
  section: DashboardSection
): string {
  return `/dashboard/${role}/${section}`;
}

// ===========================================================================
// Overview page
// ===========================================================================

export const OVERVIEW_COPY = {
  eyebrow: { en: 'Your Steel Desk', hi: 'आपकी स्टील डेस्क' },
  title: { en: 'Dashboard', hi: 'डैशबोर्ड' },
  savedCount: { en: 'Saved products', hi: 'सहेजे गए उत्पाद' },
  inquiryCount: { en: 'Inquiries', hi: 'पूछताछ' },
  rfqCount: { en: 'RFQs', hi: 'RFQ' },
  ticketCount: { en: 'Tickets', hi: 'टिकट' },
  totalSaved: { en: 'Total saved', hi: 'कुल सहेजे गए' },
  totalInquiries: { en: 'Total inquiries', hi: 'कुल पूछताछ' },
  totalRfqs: { en: 'Total RFQs', hi: 'कुल RFQ' },
  totalTickets: { en: 'Total tickets', hi: 'कुल टिकट' },
  sections: { en: 'Your Sections', hi: 'आपके अनुभाग' },
  sectionsHint: {
    en: 'Eight workspaces, one account. Every tile below opens a real screen.',
    hi: 'आठ कार्यक्षेत्र, एक खाता। नीचे हर टाइल एक असली पेज खोलता है।',
  },
  activity: { en: 'Latest Activity', hi: 'नवीनतम गतिविधि' },
  activityHint: {
    en: 'The most recent things you raised with the desk.',
    hi: 'डेस्क के साथ आपकी की गई नवीनतम चीज़ें।',
  },
  noActivity: {
    en: 'Nothing yet — raise an inquiry or save a product to get started.',
    hi: 'अभी कुछ नहीं — शुरू करने के लिए पूछताछ करें या उत्पाद सहेजें।',
  },
  sellerTitle: { en: 'Seller Workspace', hi: 'विक्रेता कार्यक्षेत्र' },
  buyerTitle: { en: 'Buyer Workspace', hi: 'खरीदार कार्यक्षेत्र' },
} as const;

// ===========================================================================
// Section forms, statuses and small labels
// ===========================================================================

export const FORM_COPY = {
  raiseInquiry: { en: 'Raise an Inquiry', hi: 'पूछताछ करें' },
  raiseInquiryHint: {
    en: 'Tell us the grade, size and tonnage. The desk quotes within one working day.',
    hi: 'ग्रेड, साइज़ और टन भेजें। डेस्क एक कार्यदिवस में कोटेशन देता है।',
  },
  contactName: { en: 'Contact Person', hi: 'संपर्क व्यक्ति' },
  company: { en: 'Company / Enterprise', hi: 'कंपनी / उद्यम' },
  phone: { en: 'Phone', hi: 'फ़ोन' },
  email: { en: 'Email', hi: 'ईमेल' },
  productInterest: { en: 'Product / Grade', hi: 'उत्पाद / ग्रेड' },
  quantityMt: { en: 'Quantity (MT)', hi: 'मात्रा (मीट्रिक टन)' },
  message: { en: 'Message', hi: 'संदेश' },
  submitInquiry: { en: 'Send Inquiry', hi: 'पूछताछ भेजें' },
  inquirySent: { en: 'Inquiry sent to the desk.', hi: 'पूछताछ डेस्क को भेज दी गई।' },
  inquiryFailed: {
    en: 'We could not send that inquiry. Please try again.',
    hi: 'हम यह पूछताछ नहीं भेज सके। कृपया पुनः प्रयास करें।',
  },
  raiseTicket: { en: 'Raise a Support Ticket', hi: 'सहायता टिकट बनाएँ' },
  raiseTicketHint: {
    en: 'Delivery, quality, billing or a technical question — we answer in one working day.',
    hi: 'डिलीवरी, गुणवत्ता, बिलिंग या तकनीकी प्रश्न — हम एक कार्यदिवस में उत्तर देते हैं।',
  },
  subject: { en: 'Subject', hi: 'विषय' },
  category: { en: 'Category', hi: 'श्रेणी' },
  priority: { en: 'Priority', hi: 'प्राथमिकता' },
  submitTicket: { en: 'Submit Ticket', hi: 'टिकट जमा करें' },
  ticketSent: { en: 'Ticket raised.', hi: 'टिकट बन गया।' },
  ticketFailed: {
    en: 'We could not raise that ticket. Please try again.',
    hi: 'हम यह टिकट नहीं बना सके। कृपया पुनः प्रयास करें।',
  },
  saveSearch: { en: 'Save a Search', hi: 'सर्च सेव करें' },
  saveSearchHint: {
    en: 'Save a grade or size and ask us to alert you when the rate moves.',
    hi: 'कोई ग्रेड या साइज़ सेव करें और दर बदलने पर अलर्ट माँगें।',
  },
  searchName: { en: 'Name this search', hi: 'इस सर्च का नाम दें' },
  searchTerms: { en: 'Search terms', hi: 'खोज शब्द' },
  alertFrequency: { en: 'Alert frequency', hi: 'अलर्ट आवृत्ति' },
  noAlert: { en: 'No alert', hi: 'कोई अलर्ट नहीं' },
  daily: { en: 'Daily', hi: 'दैनिक' },
  weekly: { en: 'Weekly', hi: 'साप्ताहिक' },
  submitSearch: { en: 'Save Search', hi: 'सर्च सेव करें' },
  searchSaved: { en: 'Search saved.', hi: 'सर्च सेव हो गया।' },
  searchFailed: {
    en: 'We could not save that search. Please try again.',
    hi: 'हम यह सर्च सेव नहीं कर सके। कृपया पुनः प्रयास करें।',
  },
  remove: { en: 'Remove', hi: 'हटाएँ' },
  delete: { en: 'Delete', hi: 'मिटाएँ' },
  saveProduct: { en: 'Save', hi: 'सहेजें' },
  saved: { en: 'Saved', hi: 'सहेजा गया' },
  openWhatsApp: { en: 'Chat on WhatsApp', hi: 'व्हाट्सएप पर चैट करें' },
  whatsappNumber: { en: '+91 98830 51500', hi: '+91 98830 51500' },
  chatHint: {
    en: 'The trade desk is on WhatsApp between 9am and 8pm, Monday to Saturday.',
    hi: 'ट्रेड डेस्क सोमवार से शनिवार, सुबह 9 से रात 8 बजे तक व्हाट्सएप पर उपलब्ध है।',
  },
  chatPromptRate: { en: 'Share today’s rate for', hi: 'आज का दर भेजें' },
  chatPromptStock: { en: 'Check spot stock for', hi: 'स्पॉट स्टॉक देखें' },
  /** Asks about the *product* being delivered — it is filled with a product name. */
  chatPromptDelivery: { en: 'Confirm delivery timeline for', hi: 'इसकी डिलीवरी समय-सीमा बताएँ' },
  groups: { en: 'Groups', hi: 'समूह' },
  members: { en: 'Members', hi: 'सदस्य' },
  posts: { en: 'Posts', hi: 'पोस्ट' },
  join: { en: 'Join on WhatsApp', hi: 'व्हाट्सएप पर शामिल हों' },
  profileHeading: { en: 'Your Details', hi: 'आपका विवरण' },
  profileHint: {
    en: 'These details travel with every inquiry you raise, so the desk can quote without a follow-up call.',
    hi: 'ये विवरण हर पूछताछ के साथ जाते हैं, इसलिए डेस्क बिना फोन किए कोटेशन दे सकता है।',
  },
  firstName: { en: 'First Name', hi: 'पहला नाम' },
  lastName: { en: 'Last Name', hi: 'अंतिम नाम' },
  companyType: { en: 'Company Type', hi: 'कंपनी प्रकार' },
  gstin: { en: 'GSTIN', hi: 'जीएसटीआईएन' },
  city: { en: 'City', hi: 'शहर' },
  language: { en: 'Preferred Language', hi: 'पसंदीदा भाषा' },
  saveProfile: { en: 'Save Profile', hi: 'प्रोफ़ाइल सेव करें' },
  profileSaved: { en: 'Profile updated.', hi: 'प्रोफ़ाइल अपडेट हो गई।' },
  profileFailed: {
    en: 'We could not save your profile. Please try again.',
    hi: 'हम आपकी प्रोफ़ाइल सेव नहीं कर सके। कृपया पुनः प्रयास करें।',
  },
  english: { en: 'English', hi: 'अंग्रेज़ी' },
  hindi: { en: 'हिन्दी', hi: 'हिन्दी' },
  rate: { en: 'Rate', hi: 'दर' },
  perTon: { en: '/ MT', hi: '/ मीट्रिक टन' },
  stock: { en: 'In stock', hi: 'स्टॉक में' },
  outOfStock: { en: 'Out of stock', hi: 'स्टॉक समाप्त' },
  open: { en: 'Open', hi: 'खोलें' },
} as const;

export const STATUS_COPY = {
  submitted: { en: 'Submitted', hi: 'प्रस्तुत' },
  quoted: { en: 'Quoted', hi: 'कोटेशन दिया' },
  closed: { en: 'Closed', hi: 'बंद' },
  // --- supplier offers (Phase C) ---
  draft: { en: 'Draft', hi: 'ड्राफ़्ट' },
  withdrawn: { en: 'Withdrawn', hi: 'वापस लिया' },
  selected: { en: 'Selected', hi: 'चयनित' },
  rejected: { en: 'Not selected', hi: 'चयनित नहीं' },
  // --- requirement routing (Phase C) ---
  sent: { en: 'Sent', hi: 'भेजा गया' },
  viewed: { en: 'Seen', hi: 'देखा गया' },
  declined: { en: 'Declined', hi: 'अस्वीकृत' },
  no_response: { en: 'No response', hi: 'कोई जवाब नहीं' },
  open: { en: 'Open', hi: 'खुला' },
  in_progress: { en: 'In Progress', hi: 'प्रगति में' },
  resolved: { en: 'Resolved', hi: 'हल हुआ' },
  PENDING: { en: 'Pending', hi: 'लंबित' },
  ALLOCATED: { en: 'Allocated', hi: 'आवंटित' },
  REJECTED: { en: 'Rejected', hi: 'अस्वीकृत' },
  low: { en: 'Low', hi: 'कम' },
  normal: { en: 'Normal', hi: 'सामान्य' },
  high: { en: 'High', hi: 'उच्च' },
  urgent: { en: 'Urgent', hi: 'अत्यावश्यक' },
  general: { en: 'General', hi: 'सामान्य' },
  order: { en: 'Order', hi: 'ऑर्डर' },
  logistics: { en: 'Logistics', hi: 'लॉजिस्टिक्स' },
  quality: { en: 'Quality', hi: 'गुणवत्ता' },
  billing: { en: 'Billing', hi: 'बिलिंग' },
  technical: { en: 'Technical', hi: 'तकनीकी' },
} as const;

export type StatusKey = keyof typeof STATUS_COPY;

// ===========================================================================
// Wishlist
// ===========================================================================

export const WISHLIST_COPY = {
  savedOn: { en: 'Saved on', hi: 'सहेजा गया' },
  viewProduct: { en: 'View product', hi: 'उत्पाद देखें' },
  requestQuote: { en: 'Request a quote', hi: 'कोटेशन माँगें' },
  removeConfirm: {
    en: 'Remove this product from your saved list?',
    hi: 'क्या इस उत्पाद को अपनी सहेजी सूची से हटाएँ?',
  },
  emptyHint: {
    en: 'Save a product from the catalogue and it will show up here with its live rate.',
    hi: 'कैटलॉग से कोई उत्पाद सहेजें और वह यहाँ अपनी लाइव दर के साथ दिखेगा।',
  },
} as const;

// ===========================================================================
// RFQ (the trade-desk pipeline request)
// ===========================================================================

export const RFQ_COPY = {
  pickProduct: { en: 'Product', hi: 'उत्पाद' },
  quantity: { en: 'Quantity (MT)', hi: 'मात्रा (मीट्रिक टन)' },
  /** The mill's minimum order — a *floor* for the quantity box, not the quantity. */
  minimumOrder: { en: 'Min order', hi: 'न्यूनतम ऑर्डर' },
  /** The product's spot stock — again not the quantity the buyer typed. */
  inStock: { en: 'In stock', hi: 'स्टॉक में' },
  onRequest: { en: 'On request', hi: 'अनुरोध पर' },
  pincode: { en: 'Delivery PIN code', hi: 'डिलीवरी पिन कोड' },
  gstin: { en: 'GSTIN', hi: 'जीएसटीआईएन' },
  gstinHint: {
    en: 'Exactly 15 characters — it lets the desk quote GST-inclusive rates.',
    hi: 'ठीक 15 अक्षर — इससे डेस्क GST सहित दर बता सकता है।',
  },
  submit: { en: 'Send to the trade desk', hi: 'ट्रेड डेस्क को भेजें' },
  sending: { en: 'Sending…', hi: 'भेजा जा रहा है…' },
  success: {
    en: 'Your request is in the trade desk pipeline. We will call you within one working day.',
    hi: 'आपका अनुरोध ट्रेड डेस्क पाइपलाइन में है। हम एक कार्यदिवस में आपको कॉल करेंगे।',
  },
  failure: {
    en: 'We could not register that request. Please check the fields and try again.',
    hi: 'हम यह अनुरोध दर्ज नहीं कर सके। कृपया फ़ील्ड जाँचें और पुनः प्रयास करें।',
  },
  emptyHint: {
    en: 'Requests you send from here reach the Burrabazar desk directly and stay linked to your account.',
    hi: 'यहाँ से भेजे गए अनुरोध सीधे बराबाज़ार डेस्क तक पहुँचते हैं और आपके खाते से जुड़े रहते हैं।',
  },
  reference: { en: 'Reference', hi: 'संदर्भ' },
  productName: { en: 'Product', hi: 'उत्पाद' },
  tons: { en: 'Tonnage', hi: 'टन भार' },
  pincodeLabel: { en: 'Delivering to', hi: 'डिलीवरी स्थान' },
  raisedOn: { en: 'Raised on', hi: 'तारीख' },
} as const;

// ===========================================================================
// Community & chat
// ===========================================================================

export const COMMUNITY_COPY = {
  members: { en: 'members', hi: 'सदस्य' },
  posts: { en: 'posts', hi: 'पोस्ट' },
  joinHint: {
    en: 'Groups run on WhatsApp. We add you to the next open batch for your trade.',
    hi: 'समूह व्हाट्सएप पर चलते हैं। हम आपको आपके व्यवसाय का अगला खुला बैच जोड़ते हैं।',
  },
  openGroup: { en: 'Open group', hi: 'समूह खोलें' },
} as const;

// ===========================================================================
// Seller Centre — matched requirements and offers (Phase C)
// ===========================================================================

export const MATCHED_COPY = {
  eyebrow: { en: 'Routed by the Singhi desk', hi: 'सिंघी डेस्क द्वारा भेजा गया' },
  grade: { en: 'Grade', hi: 'ग्रेड' },
  spec: { en: 'Specification', hi: 'स्पेक' },
  size: { en: 'Size', hi: 'साइज़' },
  quantity: { en: 'Quantity', hi: 'मात्रा' },
  category: { en: 'Category', hi: 'श्रेणी' },
  deliveringTo: { en: 'Delivering to', hi: 'डिलीवरी स्थान' },
  deliveryWindow: { en: 'Delivery window', hi: 'डिलीवरी समय' },
  raisedOn: { en: 'Raised on', hi: 'तारीख' },
  answer: { en: 'Quote this requirement', hi: 'इस अनुरोध का रेट दें' },
  markSeen: { en: 'Mark as seen', hi: 'देखा गया चिह्नित करें' },
  notLinked: {
    en: 'Your account is not linked to a mill yet.',
    hi: 'आपका खाता अभी किसी मिल से जुड़ा नहीं है।',
  },
  notLinkedHint: {
    en: 'The Singhi desk links a mill account before requirements can be routed to it. Ask the desk to add yours.',
    hi: 'अनुरोध भेजने से पहले सिंघी डेस्क मिल खाता जोड़ता है। डेस्क से अपना खाता जोड़ने को कहें।',
  },
  empty: {
    en: 'No requirements routed to your mill yet.',
    hi: 'आपकी मिल को अभी कोई अनुरोध नहीं भेजा गया।',
  },
  emptyHint: {
    en: 'When the desk routes a buyer requirement to you, it appears here — without the buyer’s name, company or GSTIN.',
    hi: 'जब डेस्क कोई खरीदार अनुरोध आपको भेजेगा, वह यहाँ दिखेगा — खरीदार का नाम, कंपनी या GSTIN के बिना।',
  },
  /** Explains the deliberate absence, so it does not read as a missing field. */
  anonymity: {
    en: 'Buyer identity is withheld by design. The desk mediates every requirement.',
    hi: 'खरीदार की पहचान जान-बूझकर छिपाई जाती है। हर अनुरोध का माध्यम डेस्क है।',
  },
  filterOpen: { en: 'Awaiting your quote', hi: 'आपके रेट की प्रतीक्षा' },
  filterAll: { en: 'All requirements', hi: 'सभी अनुरोध' },
} as const;

export const OFFER_COPY = {
  prepare: { en: 'Prepare an offer', hi: 'ऑफ़र तैयार करें' },
  editDraft: { en: 'Edit draft', hi: 'ड्राफ़्ट संपादित करें' },
  submit: { en: 'Send to the desk', hi: 'डेस्क को भेजें' },
  saveDraft: { en: 'Save as draft', hi: 'ड्राफ़्ट सेव करें' },
  submitting: { en: 'Sending…', hi: 'भेजा जा रहा है…' },
  saving: { en: 'Saving…', hi: 'सेव हो रहा है…' },
  withdraw: { en: 'Withdraw', hi: 'वापस लें' },
  withdrawConfirm: {
    en: 'Withdraw this offer? The desk keeps the version it already saw.',
    hi: 'यह ऑफ़र वापस लें? डेस्क के पास पहले देखा गया संस्करण रहेगा।',
  },
  /**
   * The typo path, made painless.
   *
   * A submitted offer is frozen, so the only way to fix a mistake is to replace
   * it. Rather than make the mill retype every line, this copies the previous
   * offer's fields into a fresh draft — the desk keeps the version it reviewed,
   * and the mill loses nothing but a click.
   */
  revise: { en: 'Withdraw & Revise', hi: 'वापस लेकर संशोधित करें' },
  reviseHint: {
    en: 'This withdraws the offer and opens a new draft pre-filled with the same lines, rates, GST, freight, validity and notes — so fixing a typo costs one click. The desk keeps the version it already reviewed.',
    hi: 'यह ऑफ़र वापस लेकर वही पंक्तियाँ, दरें, GST, भाड़ा, वैधता और टिप्पणियाँ लेकर नया ड्राफ़्ट खोलता है — टाइपो ठीक करने में एक क्लिक लगता है। डेस्क के पास समीक्षा किया संस्करण रहता है।',
  },
  freezeNote: {
    en: 'A submitted offer cannot be edited. Use “Withdraw & Revise” — it copies every field into a new draft, so a typo costs one click, not a retype.',
    hi: 'भेजे गए ऑफ़र में संपादन नहीं हो सकता। “वापस लेकर संशोधित करें” दबाएँ — यह सारे फ़ील्ड नए ड्राफ़्ट में कॉपी कर देता है, इसलिए टाइपो ठीक करने में दोबारा टाइप नहीं करना पड़ता।',
  },
  lineShrinkNote: {
    en: 'A draft’s lines can be added to but not removed. To use fewer lines, withdraw this draft and prepare a new offer.',
    hi: 'ड्राफ़्ट में पंक्तियाँ जोड़ी जा सकती हैं, हटाई नहीं। कम पंक्तियों के लिए यह ड्राफ़्ट वापस लेकर नया ऑफ़र बनाएँ।',
  },
  rateBasis: { en: 'Rate basis', hi: 'दर का आधार' },
  perMt: { en: 'Per MT', hi: 'प्रति मीट्रिक टन' },
  perUnit: { en: 'Per unit', hi: 'प्रति इकाई' },
  rate: { en: 'Rate (₹/MT)', hi: 'दर (₹/मीट्रिक टन)' },
  quantity: { en: 'Quantity (MT)', hi: 'मात्रा (मीट्रिक टन)' },
  product: { en: 'Product', hi: 'उत्पाद' },
  leadTime: { en: 'Lead time (days)', hi: 'लीड टाइम (दिन)' },
  freight: { en: 'Freight (₹)', hi: 'भाड़ा (₹)' },
  gst: { en: 'GST %', hi: 'GST %' },
  validity: { en: 'Valid until', hi: 'वैधता तक' },
  notes: { en: 'Notes for the desk', hi: 'डेस्क के लिए टिप्पणी' },
  addLine: { en: 'Add a line', hi: 'पंक्ति जोड़ें' },
  landed: { en: 'Landed total', hi: 'कुल लागत' },
  subtotal: { en: 'Subtotal', hi: 'उप-योग' },
  gstAmount: { en: 'GST', hi: 'GST' },
  reference: { en: 'Offer', hi: 'ऑफ़र' },
  requirement: { en: 'Requirement', hi: 'अनुरोध' },
  sentOn: { en: 'Sent on', hi: 'भेजा गया' },
  empty: { en: 'You have not quoted anything yet.', hi: 'आपने अभी कोई रेट नहीं दिया।' },
  emptyHint: {
    en: 'Prepare an offer against a matched requirement and it will show up here with its status.',
    hi: 'मैच किए गए अनुरोध पर ऑफ़र तैयार करें और वह अपनी स्थिति के साथ यहाँ दिखेगा।',
  },
  saved: { en: 'Offer saved.', hi: 'ऑफ़र सेव हो गया।' },
  submittedOk: {
    en: 'Offer sent to the Singhi desk.',
    hi: 'ऑफ़र सिंघी डेस्क को भेज दिया गया।',
  },
  failed: {
    en: 'We could not save that offer. Please check the fields and try again.',
    hi: 'हम वह ऑफ़र सेव नहीं कर सके। कृपया फ़ील्ड जाँचें और पुनः प्रयास करें।',
  },
  frozenByDesk: {
    en: 'The Singhi desk has already reviewed this offer, so it can no longer be changed.',
    hi: 'सिंघी डेस्क इस ऑफ़र की समीक्षा कर चुका है, इसलिए इसे अब बदला नहीं जा सकता।',
  },
  withdrawnNote: {
    en: 'This offer was withdrawn. The desk keeps the version it received.',
    hi: 'यह ऑफ़र वापस ले लिया गया। डेस्क के पास मिला हुआ संस्करण रहता है।',
  },
} as const;

/**
 * The notice a buyer sees on a seller-only page.
 *
 * These two sections are a mill's working tools; a buyer has no mill and no
 * offers. Saying so plainly beats an empty table that looks broken.
 */
export const SELLER_ONLY_COPY = {
  title: {
    en: 'This part of the portal is for mills',
    hi: 'पोर्टल का यह हिस्सा मिलों के लिए है',
  },
  body: {
    en: 'Matched RFQs and offers are the Seller Centre’s side of the marketplace: the desk routes a buyer requirement to a mill, and the mill quotes back. Your account is a buyer account, so there is nothing here for you — your own quotes and orders are in your dashboard.',
    hi: 'मैच किए गए RFQ और ऑफ़र मार्केटप्लेस का विक्रेता पक्ष हैं: डेस्क खरीदार का अनुरोध मिल को भेजता है और मिल रेट देती है। आपका खाता खरीदार खाता है, इसलिए यहाँ आपके लिए कुछ नहीं है — आपके कोटेशन और ऑर्डर आपके डैशबोर्ड में हैं।',
  },
  toQuotes: { en: 'See your quotes', hi: 'अपने कोटेशन देखें' },
  toDashboard: { en: 'Back to your dashboard', hi: 'अपने डैशबोर्ड पर लौटें' },
} as const;

export const CHAT_COPY = {
  promptRate: { en: 'Share today’s rate for', hi: 'आज का दर भेजें' },
  promptStock: { en: 'Check spot stock for', hi: 'स्पॉट स्टॉक देखें' },
  promptDelivery: { en: 'Confirm delivery timeline for', hi: 'इसकी डिलीवरी समय-सीमा बताएँ' },
  hours: {
    en: 'Monday to Saturday, 9am – 8pm IST',
    hi: 'सोमवार से शनिवार, सुबह 9 – रात 8 बजे (IST)',
  },
} as const;
