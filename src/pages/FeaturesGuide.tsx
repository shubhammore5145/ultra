import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Search,
  Languages,
  ShoppingCart,
  Package,
  Warehouse,
  Users,
  BarChart3,
  Settings,
  ArrowRight,
  CheckCircle2,
  Keyboard,
  Sparkles,
  Lightbulb
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { useAuth } from '../contexts/AuthContext';
import { getShopJson, setShopJson } from '../lib/shopStorage';

type Lang = 'mr' | 'en';
type CategoryId = 'all' | 'pos' | 'products' | 'inventory' | 'udhar' | 'reports' | 'settings';

interface BiText {
  en: string;
  mr: string;
}

interface GuideFeature {
  id: string;
  category: Exclude<CategoryId, 'all'>;
  route: string;
  routeLabel: BiText;
  badge?: BiText;
  title: BiText;
  summary: BiText;
  steps: {
    en: string[];
    mr: string[];
  };
  tip?: BiText;
}

const CATEGORIES: Array<{ id: CategoryId; label: BiText; icon: any }> = [
  { id: 'all', label: { en: 'All Features', mr: 'सर्व फीचर्स' }, icon: Sparkles },
  { id: 'pos', label: { en: 'POS & Billing', mr: 'POS बिलिंग' }, icon: ShoppingCart },
  { id: 'products', label: { en: 'Products & Barcodes', mr: 'प्रॉडक्ट्स व बारकोड' }, icon: Package },
  { id: 'inventory', label: { en: 'Inventory & Purchases', mr: 'स्टॉक व खरेदी' }, icon: Warehouse },
  { id: 'udhar', label: { en: 'Udhar & Customers', mr: 'उधारी व ग्राहक' }, icon: Users },
  { id: 'reports', label: { en: 'Reports & Accounts', mr: 'रिपोर्ट्स व हिशोब' }, icon: BarChart3 },
  { id: 'settings', label: { en: 'Settings & Backup', mr: 'सेटिंग्ज व बॅकअप' }, icon: Settings }
];

const SHORTCUTS: Array<{ keyCombo: string; en: string; mr: string }> = [
  { keyCombo: 'Ctrl + K', en: 'Focus Product / Barcode Search', mr: 'प्रॉडक्ट किंवा बारकोड सर्च बॉक्सवर जा' },
  { keyCombo: 'F2', en: 'Hold / Park Active Bill', mr: 'चालू बिल तात्पुरते Hold करा' },
  { keyCombo: 'F4', en: 'Instant Cash Checkout', mr: 'झटपट कॅश (Cash) बिल पूर्ण करा' },
  { keyCombo: 'F8', en: 'Instant UPI Checkout', mr: 'झटपट UPI बिल पूर्ण करा' },
  { keyCombo: 'F9', en: 'Udhar / Split Payment Checkout', mr: 'उधारी (Udhar) किंवा Split पेमेंट उघडा' },
  { keyCombo: 'Enter', en: 'Print Receipt When Bill Ready', mr: 'बिल तयार झाल्यावर थर्मल प्रिंट काढा' }
];

const FEATURES: GuideFeature[] = [
  {
    id: 'pos-scan-search',
    category: 'pos',
    route: '/pos',
    routeLabel: { en: 'Open POS Billing', mr: 'POS बिलिंग उघडा' },
    badge: { en: 'Core', mr: 'मुख्य' },
    title: {
      en: 'Fast Barcode, Camera & Quick-Code Billing',
      mr: 'जलद बारकोड, कॅमेरा व क्विक-कोड बिलिंग'
    },
    summary: {
      en: 'Add items to cart in milliseconds using a USB barcode gun, phone camera, product name, or short quick codes.',
      mr: 'USB बारकोड स्कॅनर, मोबाईल कॅमेरा, प्रॉडक्टचे नाव किंवा शॉर्ट कोड टाकून सेकंदात बिलात माल जोडा.'
    },
    steps: {
      en: [
        'Open POS Billing. Keep the cursor anywhere on the screen and scan a barcode with your USB scanner, or click Camera Scan.',
        'You can also type product name, brand, or Quick Code in the top search bar (press Ctrl+K anytime).',
        'If an unknown barcode is scanned, POS searches your shop first and then Open Food Facts to pre-fill the Quick Add form.'
      ],
      mr: [
        'POS Billing उघडा. स्क्रीनवर कुठेही असताना USB स्कॅनरने बारकोड स्कॅन करा किंवा Camera Scan बटणावर क्लिक करा.',
        'वरच्या सर्च बॉक्समध्ये प्रॉडक्टचे नाव, ब्रँड किंवा Quick Code टाकूनही माल शोधता येतो (Ctrl+K दाबून थेट सर्चवर जाता येते).',
        'नवीन बारकोड स्कॅन झाल्यास सिस्टिम आधी तुमच्या दुकानात शोधते आणि नसल्यास Open Food Facts वरून माहिती भरून Quick Add उघडते.'
      ]
    },
    tip: {
      en: 'Use the "Best Sellers" and "Quick Items" bars above the grid for 1-click billing of your daily top-selling items.',
      mr: 'दररोज सर्वाधिक विकल्या जाणाऱ्या वस्तूंसाठी वर दिलेली "Best Sellers" आणि "Quick Items" पट्टी वापरा.'
    }
  },
  {
    id: 'pos-loose-custom',
    category: 'pos',
    route: '/pos',
    routeLabel: { en: 'Open POS Billing', mr: 'POS बिलिंग उघडा' },
    title: {
      en: 'Loose Weights (250g/500g/1kg) & Custom ₹ Item',
      mr: 'सुटे माल वजन बटणे (250g/500g/1kg) व Custom ₹'
    },
    summary: {
      en: 'Tap cumulative weight chips for loose grocery or add uncatalogued small items directly by ₹ amount.',
      mr: 'सुट्या मालाचे वजन थेट बटणाने वाढवा किंवा लिस्टमध्ये नसलेली छोटी वस्तू थेट ₹ किंमतीने बिलात टाका.'
    },
    steps: {
      en: [
        'For loose items (kg/gm/ltr), click 100g, 250g, 500g, or 1kg chips under the cart item — clicking repeatedly adds to the weight (e.g. 1kg + 1kg = 2kg), or tap "Weight / ₹ Rupees" to type grams or rupees directly.',
        'For misc items not saved in products, tap the orange "+ Custom ₹" button beside POS Search, enter item name (optional) and ₹ price, then press Add.'
      ],
      mr: [
        'सुट्या मालासाठी (kg/gm/ltr) कार्टमधील आयटमखालील 100g, 250g, 500g किंवा 1kg बटणांवर क्लिक करा — पुन्हा क्लिक केल्यास वजन वाढत जाते (उदा. 1kg वर पुन्हा क्लिक केल्यास 2kg), किंवा "Weight / ₹ Rupees" वरून थेट ग्रॅम/रुपये टाका.',
        'जी वस्तू प्रॉडक्ट लिस्टमध्ये सेव्ह नाही अशा छोट्या वस्तूसाठी सर्चच्या बाजूचे पिवळे "+ Custom ₹" बटण दाबा, नाव (ऐच्छिक) आणि रक्कम टाकून बिलात जोडा.'
      ]
    }
  },
  {
    id: 'pos-hold-shortcuts',
    category: 'pos',
    route: '/pos',
    routeLabel: { en: 'Open POS Billing', mr: 'POS बिलिंग उघडा' },
    title: {
      en: 'Hold / Park Bills (F2) & Fast Pay Shortcuts (F4/F8/F9)',
      mr: 'बिल Hold करणे (F2) आणि झटपट पेमेंट शॉर्टकट्स'
    },
    summary: {
      en: 'Pause a customer bill to serve the next person in queue and check out bills with single-key shortcuts.',
      mr: 'ग्राहक सामान आणायला गेल्यास बिल तात्पुरते बाजूला ठेवा (Hold) आणि एका बटणावर Cash/UPI/Udhar बिल काढा.'
    },
    steps: {
      en: [
        'Press F2 (or click Hold Bills) while a cart has items to park that bill safely and clear the counter for the next customer.',
        'Click "Held Bills (N)" at the top of POS anytime to resume or delete any parked bill.',
        'Use F4 for instant Cash, F8 for instant UPI, or F9 for Udhar/Split Pay. Tap Cash Quick Suggestions to calculate exact change automatically.'
      ],
      mr: [
        'बिल चालू असताना F2 दाबून (किंवा Held Bills वरून) ते बिल तात्पुरते Park/Hold करा आणि पुढच्या ग्राहकाचे बिल लगेच सुरू करा.',
        'वरच्या "Held Bills" बटणावर क्लिक करून थांबवलेले कोणतेही बिल पुन्हा उघडता येते.',
        'F4 दाबून लगेच Cash, F8 दाबून UPI आणि F9 दाबून Udhar/Split पेमेंट करा. दिलेली कॅश टाकल्यास सुट्टे पैसे (Change) आपोआप दिसतात.'
      ]
    }
  },
  {
    id: 'pos-roundoff-counter',
    category: 'pos',
    route: '/pos',
    routeLabel: { en: 'Open POS Billing', mr: 'POS बिलिंग उघडा' },
    badge: { en: 'New', mr: 'नवीन' },
    title: {
      en: '1-Tap Round-Off (₹), Live Today Counter & Shift Z-Report',
      mr: '१-क्लिक राउंड ऑफ (₹), आजचा गल्ला व शिफ्ट रजिस्टर'
    },
    summary: {
      en: 'Drop fractional paise in 1 click, watch live Cash/UPI/Udhar counter totals, and close your daily cash drawer.',
      mr: 'बिलातील पैसे (उदा. ₹१४३.५० चे ₹१४३) एका क्लिकवर राउंड करा, आजची एकूण विक्री पहा आणि संध्याकाळी गल्ला तपासा.'
    },
    steps: {
      en: [
        'Next to Total in POS cart, tap the "Round ₹..." pill to round down fractional paise cleanly.',
        'Check the dark "Today Counter" strip at the top of POS for live Bills Count, Cash, UPI, Udhar, and Total Sales (click it anytime to collapse/expand).',
        'At day end, click "Shift Register" in the POS toolbar to count cash notes and save your Z-Report.'
      ],
      mr: [
        'POS कार्टमध्ये Total च्या बाजूला असलेल्या "Round ₹..." बटणावर क्लिक करून बिलातील वरचे पैसे एका क्लिकवर कमी करा.',
        'POS च्या सर्वात वरच्या "Today Counter" पट्टीवर आजची एकूण बिले, Cash, UPI आणि Udhar लाईव्ह दिसतात (हवी असल्यास ती पट्टी लहान/मोठी करता येते).',
        'दिवसाअखेरीस POS मधील "Shift Register" वर क्लिक करून कॅश मोजून Z-Report बंद करा.'
      ]
    }
  },
  {
    id: 'pos-offline-voice',
    category: 'pos',
    route: '/pos',
    routeLabel: { en: 'Open POS Billing', mr: 'POS बिलिंग उघडा' },
    title: {
      en: 'Offline Billing Sync, Wholesale Toggle & Voice Billing',
      mr: 'ऑफलाईन बिलिंग सिंक, होलसेल रेट व व्हॉईस बिलिंग'
    },
    summary: {
      en: 'Keep billing even without internet, switch Retail/Wholesale pricing in 1 tap, or add items using your mic.',
      mr: 'इंटरनेट बंद असले तरी बिलिंग थांबत नाही; १-क्लिकने होलसेल दर लावा किंवा बोलून आयटम जोडा.'
    },
    steps: {
      en: [
        'If internet drops, bills save locally in your browser queue and sync automatically to MongoDB Atlas when back online.',
        'Click "Retail Pricing / Wholesale Pricing" in POS to toggle wholesale rates for bulk buyers (pack discounts like 6 Pack also apply automatically when qty meets threshold).',
        'Click the Mic button in POS search to speak product names and quantities.'
      ],
      mr: [
        'इंटरनेट बंद पडल्यास बिले ब्राउझरमध्ये सेव्ह होतात आणि नेटवर्क आल्यावर आपोआप सर्व्हरवर सिंक होतात.',
        'मोठ्या ग्राहकांसाठी POS मधील "Retail / Wholesale Pricing" बटण वापरून होलसेल दर लावा (तसेच ठराविक नगांवर पॅक ऑफर आपोआप लागू होते).',
        'सर्च बॉक्समधील Mic (माइक) बटणावर क्लिक करून बोलूनही प्रॉडक्ट बिलात टाकता येते.'
      ]
    }
  },
  {
    id: 'prod-off-lookup',
    category: 'products',
    route: '/products',
    routeLabel: { en: 'Open Products', mr: 'प्रॉडक्ट्स उघडा' },
    badge: { en: 'Smart', mr: 'स्मार्ट' },
    title: {
      en: 'Universal Multi-Source Lookup (Food + Gym DSLD + Beauty + Household + Pet)',
      mr: 'मल्टी-सोर्स ऑटो बारकोड सर्च (किराणा + जिम सप्लिमेंट्स + कॉस्मेटिक्स + इलेक्ट्रॉनिक्स + पेट)'
    },
    summary: {
      en: 'Auto-fetch Product Name, Brand, Manufacturer, Category (12 Retail Groups), Subcategory, Weight, and Images across 5 verified APIs including NIH DSLD Gym Supplements.',
      mr: 'बारकोड स्कॅन किंवा सर्च करताच Food, Gym Supplements (NIH DSLD), Beauty, Household व Pet डेटाबेसमधून नाव, ब्रँड, कंपनी, १२ कॅटेगरी व फोटो आपोआप येतात.'
    },
    steps: {
      en: [
        'Click "Search Product DB" in POS or Products, choose a scope (e.g. All Sources or Gym & Supplements DSLD), or scan any barcode in POS / Add Product.',
        'The app checks Local Shop Inventory first, then Offline Indian FMCG + external APIs (Open Food/Beauty/Products/Pet Facts & NIH DSLD).',
        'Use the Product Master Dashboard filter pills in Products (Imported / Manual / No Barcode / No Image / Duplicates / Low Stock / Expiring) and local SQLite backup anytime.'
      ],
      mr: [
        'POS किंवा Products मधील "Search Product DB" वर क्लिक करून विभाग निवडा (उदा. Gym & Supplements किंवा All Sources) किंवा बारकोड स्कॅन करा.',
        'सिस्टिम आधी दुकानातील डेटाबेस तपासते आणि नंतर Open Food/Beauty/Products/Pet Facts व NIH DSLD जिम सप्लिमेंट API वरून माहिती आणते.',
        'Products मधील डॅशबोर्ड फिल्टर्सवरून Imported, No Barcode, No Image, Low Stock किंवा Expiring माल एका क्लिकवर पहा व SQLite बॅकअप घ्या.'
      ]
    }
  },
  {
    id: 'prod-bulk-merge',
    category: 'products',
    route: '/products',
    routeLabel: { en: 'Open Products', mr: 'प्रॉडक्ट्स उघडा' },
    title: {
      en: 'Bulk CSV/Excel/JSON/SQLite Import, Retry Report & Duplicate Merger',
      mr: 'बल्क CSV/Excel/JSON/SQLite इम्पोर्ट, रिपोर्ट व डुप्लिकेट बारकोड मर्जर'
    },
    summary: {
      en: 'Upload products via CSV, Excel (.xlsx), JSON, or local SQLite (.db), retry failed rows, export audit reports, and merge duplicates safely.',
      mr: 'CSV, Excel, JSON किंवा SQLite (.db) फाईलमधून हजारो प्रॉडक्ट्स अपलोड करा, अयशस्वी ओळी पुन्हा ट्राय करा व रिपोर्ट डाउनलोड करा.'
    },
    steps: {
      en: [
        'Go to Products -> Import Products. Download Sample CSV/Excel/JSON or load local SQLite (kirana.db), preview & validate rows, then import in batches.',
        'Download the import summary report or click Retry Failed if any network error occurred; click Merge Duplicates if identical barcodes exist.'
      ],
      mr: [
        'Products मधील "Import Products" उघडून Sample CSV/Excel/JSON डाउनलोड करा किंवा kirana.db लोड करून बॅचमध्ये Import करा.',
        'इम्पोर्टनंतर Download Report घ्या, चूक असल्यास Retry Failed दाबा आणि डुप्लिकेट बारकोड Merge Duplicates ने एकत्र करा.'
      ]
    }
  },
  {
    id: 'prod-barcode-print',
    category: 'products',
    route: '/barcode-print',
    routeLabel: { en: 'Open Barcode & Print Hub', mr: 'बारकोड व प्रिंट हब उघडा' },
    title: {
      en: 'A–Z Quick Code Print Sheet & Custom Barcode Labels',
      mr: 'A–Z क्विक-कोड चार्ट प्रिंट आणि बारकोड लेबल प्रिंटिंग'
    },
    summary: {
      en: 'Print grouped A–Z counter charts for non-barcode/loose items (with SVG barcodes & Quick Codes) or sticker labels.',
      mr: 'बारकोड नसलेल्या वस्तूंसाठी A ते Z अक्षरांनुसार काऊंटर चार्ट प्रिंट करा किंवा बारकोड स्टिकर काढा.'
    },
    steps: {
      en: [
        'Open Barcode Print from the sidebar.',
        'Click "Print Non-Barcode / Quick Sheet" to generate an A–Z grouped counter reference sheet showing Product Name, Selling Price, Quick Code, and Barcode SVG.',
        'Select any barcoded items and quantities to print sticker labels for shelves or packets.'
      ],
      mr: [
        'मेनूमधून "Barcode Print" उघडा.',
        '"Print Non-Barcode / Quick Sheet" वर क्लिक करून A–Z गटांनुसार (S वाल्या वस्तू एका भागात, P वाल्या एका भागात) नाव, किंमत, क्विक कोड व बारकोड चार्ट प्रिंट करा.',
        'पाहिजे त्या प्रॉडक्ट्सचे स्टिकर लेबल निवडून बारकोड प्रिंटर किंवा A4 वर प्रिंट काढा.'
      ]
    }
  },
  {
    id: 'inv-expiry-whatsapp',
    category: 'inventory',
    route: '/inventory',
    routeLabel: { en: 'Open Inventory & AI', mr: 'इन्व्हेंटरी व स्टॉक उघडा' },
    badge: { en: 'New', mr: 'नवीन' },
    title: {
      en: 'Expiry Clearance Discounts & Low-Stock WhatsApp Reorder',
      mr: 'एक्सपायरी क्लिअरन्स डिस्काउंट व WhatsApp री-ऑर्डर लिस्ट'
    },
    summary: {
      en: 'Cut prices on near-expiry stock by 10%/20%/50% in 1 click and send low-stock purchase lists straight to WhatsApp.',
      mr: 'जवळ आलेल्या एक्सपायरी मालावर १-क्लिकने १०%/२०%/५०% सूट लावा आणि कमी स्टॉकची यादी थेट WhatsApp वर पाठवा.'
    },
    steps: {
      en: [
        'Go to Inventory & AI -> Expiry Management tab. Click "10% OFF", "20% OFF", or "50% OFF" next to expiring products to immediately lower their selling price.',
        'Click "WhatsApp Reorder" at the top of Inventory (or in Purchases -> Low Stock tab) to generate a formatted purchase order for all low/zero-stock items.',
        'Also check the Abnormal Stock banner if any item has corrupted huge stock numbers and fix it inline.'
      ],
      mr: [
        'Inventory & AI मधील "Expiry Management" टॅब उघडा. एक्सपायर होणाऱ्या मालासमोर "10% OFF", "20% OFF" किंवा "50% OFF" दाबून लगेच विक्री दर कमी करा.',
        'कमी झालेल्या मालाची यादी होलसेलरला पाठवण्यासाठी वरच्या "WhatsApp Reorder" (किंवा Purchases मधील Low Stock टॅब) बटणावर क्लिक करा.',
        'स्टॉक चुकून खूप मोठा दिसल्यास वर दिसणाऱ्या Abnormal Stock सूचनेतून तो थेट दुरुस्त करा.'
      ]
    }
  },
  {
    id: 'inv-purchases-suppliers',
    category: 'inventory',
    route: '/purchases',
    routeLabel: { en: 'Open Purchases & Suppliers', mr: 'खरेदी व सप्लायर्स उघडा' },
    badge: { en: 'New', mr: 'नवीन' },
    title: {
      en: 'Purchase Bills, AI Bill Scanner & Supplier Payment Ledger',
      mr: 'खरेदी बिल एन्ट्री, AI बिल स्कॅनर आणि सप्लायर पेमेंट खाते'
    },
    summary: {
      en: 'Scan wholesaler bills with AI/OCR to auto-update stock and track or settle pending supplier payables via Cash, UPI, or Bank.',
      mr: 'होलसेलरचे बिल फोटोने स्कॅन करून स्टॉक वाढवा आणि सप्लायर्सना दिलेले पैसे (Cash/UPI/Bank) नोंदवून बाकी उधारी मोजा.'
    },
    steps: {
      en: [
        'In Purchases, click "+ New Purchase Bill" to add stock manually or "Scan Wholesaler Bill (AI)" to extract items from a photo.',
        'Switch to the Suppliers tab to see Pending Payables for every distributor.',
        'Click "Pay Supplier" on any card, select Cash / UPI / Bank, enter amount and save — supplier balance reduces atomically and records in Payment History.'
      ],
      mr: [
        'Purchases मध्ये "+ New Purchase Bill" ने बिल नोंदवा किंवा "Scan Wholesaler Bill (AI)" ने बिलाचा फोटो स्कॅन करून स्टॉक वाढवा.',
        'Suppliers टॅबवर प्रत्येक होलसेलरची किती रक्कम देणे बाकी (Pending Payable) आहे ते दिसते.',
        '"Pay Supplier" बटणावर क्लिक करून Cash / UPI / Bank द्वारे दिलेले पैसे सेव्ह करा — बाकी देणे आपोआप कमी होते आणि हिशोब खाली दिसतो.'
      ]
    }
  },
  {
    id: 'udhar-direct-limit',
    category: 'udhar',
    route: '/udhar',
    routeLabel: { en: 'Open Udhar Book', mr: 'उधारी खाते उघडा' },
    badge: { en: 'New', mr: 'नवीन' },
    title: {
      en: 'Direct Udhar Entry, Popup Passbook & Credit Limit Block',
      mr: 'डायरेक्ट उधारी एन्ट्री, पासबुक पॉपअप व उधारी लिमिट (मर्यादा)'
    },
    summary: {
      en: 'Add a customer and Udhar entry in one popup, set maximum Credit Limits to block excess POS Udhar, and send WhatsApp reminders.',
      mr: 'एकाच पॉपअपमध्ये नवीन ग्राहक व उधारी जोडा, कमाल उधारी मर्यादा (Credit Limit) ठरवा आणि WhatsApp रिमाइंडर पाठवा.'
    },
    steps: {
      en: [
        'In Udhar Book, click "Add New Customer & Udhari" to create a customer and record their opening credit/payment in one step.',
        'Click "+ Credit Limit" (or the Limit badge) on any customer card to set a maximum allowed Udhar balance (e.g. ₹5,000). Both POS Billing and Udhar Book show the remaining limit ("Limit Ended" once full) and strictly block/disable Udhar exceeding that limit.',
        'Tap "Passbook Statement" on any card to open full transaction history in a clean popup, or "Reminder" to send a WhatsApp due alert.'
      ],
      mr: [
        'Udhar Book मधील "Add New Customer & Udhari" वर क्लिक करून एकाच वेळी ग्राहक बनवा आणि उधारी किंवा जमा रक्कम लिहा.',
        'कोणत्याही ग्राहकाच्या कार्डवर "+ Credit Limit" वर क्लिक करून कमाल मर्यादा (उदा. ₹५,०००) सेट करा. मर्यादा पूर्ण झाल्यावर POS बिलिंग आणि Udhar Book मध्ये "Limit Ended" दिसते आणि मर्यादेपेक्षा जास्त उधारी देणे बंद होते.',
        '"Passbook Statement" वर क्लिक करून संपूर्ण हिशोब पॉपअपमध्ये पहा किंवा "Reminder" ने WhatsApp मेसेज पाठवा.'
      ]
    }
  },
  {
    id: 'udhar-loyalty',
    category: 'udhar',
    route: '/pos',
    routeLabel: { en: 'Try on POS', mr: 'POS वर पहा' },
    badge: { en: 'New', mr: 'नवीन' },
    title: {
      en: 'Customer Loyalty Points Earn & 1-Click POS Redemption',
      mr: 'ग्राहक लॉयल्टी पॉईंट्स जमा करणे व बिलात सूट देणे'
    },
    summary: {
      en: 'Customers earn 1 loyalty point per ₹100 billed and can redeem points (1 pt = ₹1) directly inside the POS cart.',
      mr: 'प्रत्येक ₹१०० च्या खरेदीवर ग्राहकाला १ पॉईंट मिळतो आणि ते पॉईंट्स (१ पॉईंट = ₹१) पुढच्या बिलात सूट म्हणून वापरता येतात.'
    },
    steps: {
      en: [
        'Select a registered customer (by name or 10-digit mobile) in the POS cart before completing checkout.',
        'After checkout, the customer automatically earns 1 loyalty point for every ₹100 spent.',
        'On their next visit, once selected in POS, their available points appear — click "Redeem (-₹...)" to apply the discount instantly.'
      ],
      mr: [
        'बिल काढताना POS कार्टमध्ये ग्राहकाचे नाव किंवा १०-अंकी मोबाईल नंबर निवडा.',
        'बिल पूर्ण झाल्यावर प्रत्येक ₹१०० मागे १ लॉयल्टी पॉईंट ग्राहकाच्या खात्यात आपोआप जमा होतो.',
        'पुढच्या वेळी तोच ग्राहक निवडल्यावर त्याचे पॉईंट्स दिसतात — "Redeem (-₹...)" दाबून तेवढ्या रुपयांची सूट लगेच द्या.'
      ]
    }
  },
  {
    id: 'rep-excel-audit',
    category: 'reports',
    route: '/reports',
    routeLabel: { en: 'Open Reports & Audit Log', mr: 'रिपोर्ट्स व ऑडिट लॉग उघडा' },
    badge: { en: 'New', mr: 'नवीन' },
    title: {
      en: 'CA Monthly Excel (.xlsx) Export & Cashier Action Audit Log',
      mr: 'CA मासिक Excel (.xlsx) फाईल आणि स्टाफ ऑडिट लॉग'
    },
    summary: {
      en: 'Download a 4-sheet Accountant Excel workbook in 1 click and monitor every price change, bill delete, or supplier payment.',
      mr: 'CA साठी ४-शीट Excel बुक एका क्लिकवर डाउनलोड करा आणि कोणी भाव बदलले किंवा बिल डिलीट केले त्याचा पूर्ण लॉग पहा.'
    },
    steps: {
      en: [
        'Go to Reports, choose your Date/Month filter (Today, This Month, or pick any Month), and open "CSV & Excel Export Center".',
        'Click "Download CA Excel (.xlsx)" to get a single workbook containing Sales Register, GSTR-1 Summary, Expenses, and Product Summary.',
        'Open the "Audit Log" tab in Reports to review all product price/stock edits, deleted bills, deleted products, and supplier payments with staff name & timestamp.'
      ],
      mr: [
        'Reports मध्ये जाऊन हवी ती तारीख किंवा महिना निवडा आणि "CSV & Excel Export Center" टॅब उघडा.',
        '"Download CA Excel (.xlsx)" वर क्लिक करा — तुम्हाला एकाच Excel फाईलमध्ये Sales Register, GSTR-1, Expenses आणि Product Summary मिळेल.',
        'कोणत्या स्टाफने कधी प्रॉडक्टचा भाव/स्टॉक बदलला किंवा बिल डिलीट केले हे पाहण्यासाठी "Audit Log" टॅब उघडा.'
      ]
    }
  },
  {
    id: 'rep-bills-returns',
    category: 'reports',
    route: '/bill-store',
    routeLabel: { en: 'Open Bill Store', mr: 'बिल स्टोअर उघडा' },
    title: {
      en: 'Bill Store, Sales Return & Shop Expenses',
      mr: 'जुनी बिले (Bill Store), माल रिटर्न व दुकान खर्च'
    },
    summary: {
      en: 'Reprint or WhatsApp any historical bill, process customer item returns/exchanges, and log rent, electricity & shop expenses.',
      mr: 'कोणत्याही जुन्या बिलाची प्रिंट काढा किंवा WhatsApp वर पाठवा, ग्राहकाने परत केलेला माल जमा घ्या आणि दुकान खर्च नोंदवा.'
    },
    steps: {
      en: [
        'Use Bill Store (/bill-store) to search past bills by date/customer and reprint thermal receipts.',
        'Use Sales Return (/sales-return or "Return / Exchange" on POS) to return items back to stock and refund via Cash, UPI, or Credit Note.',
        'Track daily shop costs (Salary, Electricity, Rent, Stock, Maintenance) in Expenses (/expenses) for accurate Net Profit in Analytics & Dashboard.'
      ],
      mr: [
        'Bill Store मध्ये जुन्या तारखेचे किंवा ग्राहकाचे कोणतेही बिल शोधून पुन्हा प्रिंट करा किंवा WhatsApp करा.',
        'Sales Return (किंवा POS मधील "Return / Exchange") वरून परत आलेला माल पुन्हा स्टॉकमध्ये घ्या आणि कॅश/UPI/क्रेडिट नोटने परतफेड नोंदवा.',
        'अचूक नफा (Net Profit) पाहण्यासाठी दुकान भाडे, वीज बिल, चहा-पाणी खर्च Expenses मध्ये नोंदवा.'
      ]
    }
  },
  {
    id: 'set-backup-hardware',
    category: 'settings',
    route: '/settings',
    routeLabel: { en: 'Open Settings & Vault', mr: 'सेटिंग्ज व डेटा बॅकअप उघडा' },
    badge: { en: 'Safe', mr: 'सुरक्षित' },
    title: {
      en: 'Full Shop Data Vault (Backup/Restore), WhatsApp Bot & Print Settings',
      mr: 'पूर्ण दुकान डेटा बॅकअप/रिस्टोर, WhatsApp बॉट आणि प्रिंट सेटिंग्ज'
    },
    summary: {
      en: 'Download a complete JSON backup of your entire shop, link WhatsApp for auto-bills, and customize thermal receipt options.',
      mr: 'संपूर्ण दुकानाचा डेटा फाईलमध्ये सुरक्षित डाउनलोड करा, WhatsApp लिंक करा आणि थर्मल प्रिंटर साईझ सेट करा.'
    },
    steps: {
      en: [
        'Go to Settings -> Data Vault tab and click "Download Full Shop Backup" periodically so you always have an offline safety copy of products, bills, customers & Udhar.',
        'In Settings -> WhatsApp Bot tab, link your WhatsApp via QR or toggle automatic bill sending ON/OFF.',
        'In Hardware & Print settings, pick paper size (58mm / 80mm / A4) and toggle "Show Return Barcode on Receipt" ON or OFF (Note: UPI QR is automatically hidden on Cash bills).'
      ],
      mr: [
        'Settings -> Data Vault मधून अधूनमधून "Download Full Shop Backup" दाबून तुमच्या सर्व मालाचा, बिलांचा व उधारीचा संपूर्ण बॅकअप सेव्ह करून ठेवा (गरज पडल्यास Restore करता येतो).',
        'Settings -> WhatsApp Bot मध्ये QR स्कॅन करून ऑटो-बिल मेसेज चालू किंवा बंद करा.',
        'प्रिंटर सेटिंग्जमधून बिलाची साईझ (58mm / 80mm / A4) आणि बिलावर Return Barcode हवा की नको ते ठरवा (Cash बिलावर UPI QR आपोआप बंद राहतो).'
      ]
    }
  },
  {
    id: 'set-staff-recycle',
    category: 'settings',
    route: '/staff',
    routeLabel: { en: 'Open Staff & Salary', mr: 'स्टाफ व पगार उघडा' },
    title: {
      en: 'Staff Permissions, Attendance, Salary & Recycle Bin Recovery',
      mr: 'स्टाफ अधिकार, हजेरी-पगार आणि Recycle Bin मधून डेटा परत मिळवणे'
    },
    summary: {
      en: 'Control what cashiers can access, track daily staff attendance and salary payouts, and recover deleted records safely.',
      mr: 'कर्मचाऱ्यांना कोणते पेज दिसावेत ते ठरवा, त्यांची हजेरी व पगार नोंदवा आणि चुकून डिलीट झालेली माहिती परत मिळवा.'
    },
    steps: {
      en: [
        'In Staff & Salary (/staff), add staff members, mark daily Present / Half-day / Absent, and record salary or advance payments.',
        'In Settings -> Staff Permissions, control which screens each cashier is allowed to open.',
        'If a product, customer, or bill is deleted by mistake, open Recycle Bin (/recycle-bin) to restore it immediately.'
      ],
      mr: [
        'Staff & Salary मध्ये कर्मचाऱ्यांची नोंद करा, रोजची हजेरी लावा आणि पगार किंवा अ‍ॅडव्हान्स नोंदवा.',
        'Settings मधून प्रत्येक कर्मचाऱ्याला कोणते मेनू वापरता येतील याचे अधिकार (Permissions) ठरवा.',
        'चुकून कोणतेही प्रॉडक्ट, ग्राहक किंवा बिल डिलीट झाल्यास Recycle Bin मधून ते लगेच Restore करा.'
      ]
    }
  }
];

export default function FeaturesGuide() {
  const { shopData } = useAuth();
  const [lang, setLang] = useState<Lang>(() => {
    const saved = getShopJson<string>('guide_preferred_lang', 'mr', shopData?.shopId);
    return saved === 'en' ? 'en' : 'mr';
  });
  const [category, setCategory] = useState<CategoryId>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const switchLang = (next: Lang) => {
    setLang(next);
    setShopJson('guide_preferred_lang', next, shopData?.shopId);
  };

  const filteredFeatures = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return FEATURES.filter((f) => {
      if (category !== 'all' && f.category !== category) return false;
      if (!q) return true;
      const haystack = [
        f.title.en,
        f.title.mr,
        f.summary.en,
        f.summary.mr,
        ...f.steps.en,
        ...f.steps.mr,
        f.tip?.en || '',
        f.tip?.mr || ''
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [category, searchTerm]);

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto animate-fadeInUp">
      {/* Header with Bilingual Toggle */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground flex items-center gap-2.5">
            <BookOpen className="h-7 w-7 text-primary shrink-0" />
            <span>
              {lang === 'mr'
                ? 'सॉफ्टवेअर फीचर्स व वापर मार्गदर्शक (User Guide)'
                : 'Complete Software Features & User Guide'}
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            {lang === 'mr'
              ? 'या सॉफ्टवेअरमधील सर्व सुविधांची यादी आणि प्रत्येक फीचर कसे वापरावे याची सोपी माहिती.'
              : 'Every feature available in your Kirana POS software with clear step-by-step instructions.'}
          </p>
        </div>

        {/* Language Toggle Pill */}
        <div className="flex items-center gap-2 bg-muted/60 p-1.5 rounded-2xl border border-border shrink-0 self-start md:self-auto">
          <span className="text-xs font-bold text-muted-foreground px-2 flex items-center gap-1">
            <Languages className="h-4 w-4 text-primary" />
            {lang === 'mr' ? 'भाषा:' : 'Language:'}
          </span>
          <button
            type="button"
            onClick={() => switchLang('mr')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
              lang === 'mr'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            मराठी (Marathi)
          </button>
          <button
            type="button"
            onClick={() => switchLang('en')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
              lang === 'en'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            English
          </button>
        </div>
      </div>

      {/* Search & Category Filters */}
      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              lang === 'mr'
                ? 'फीचर शोधा (उदा. उधारी, बारकोड, Excel, राउंड ऑफ)...'
                : 'Search any feature (e.g. Udhar, Barcode, Excel, Round Off)...'
            }
            className="pl-9 h-10 rounded-xl bg-card"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide">
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = category === cat.id;
            const count =
              cat.id === 'all' ? FEATURES.length : FEATURES.filter((f) => f.category === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                    : 'bg-card text-muted-foreground border-border hover:text-foreground'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{cat.label[lang]}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                    active ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Keyboard Shortcuts Quick Card */}
      {(category === 'all' || category === 'pos') && !searchTerm.trim() && (
        <div className="bg-gradient-to-r from-indigo-500/10 via-blue-500/5 to-emerald-500/10 border border-indigo-200 dark:border-indigo-900 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center gap-2 mb-3">
            <Keyboard className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="font-black text-sm sm:text-base text-foreground">
              {lang === 'mr'
                ? 'POS झटपट कीबोर्ड शॉर्टकट्स (Keyboard Shortcuts)'
                : 'POS Counter Keyboard Shortcuts'}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {SHORTCUTS.map((sc) => (
              <div
                key={sc.keyCombo}
                className="flex items-center gap-2.5 bg-card/90 border border-border/80 rounded-xl px-3 py-2"
              >
                <kbd className="px-2 py-1 text-[11px] font-black font-mono rounded-lg bg-muted border border-border text-foreground shrink-0">
                  {sc.keyCombo}
                </kbd>
                <span className="text-xs font-semibold text-foreground">{sc[lang]}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Feature Cards Grid */}
      {filteredFeatures.length === 0 ? (
        <div className="bg-card border rounded-2xl p-10 text-center text-muted-foreground text-sm">
          {lang === 'mr'
            ? 'तुमच्या शोधाशी जुळणारे फीचर सापडले नाही. वेगळा शब्द वापरून पहा.'
            : 'No features matched your search. Try a different keyword.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredFeatures.map((feat) => (
            <div
              key={feat.id}
              className="bg-card border border-border/80 rounded-2xl p-5 shadow-2xs flex flex-col justify-between gap-4 hover:border-primary/40 transition-colors"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-extrabold text-base text-foreground leading-snug">
                        {feat.title[lang]}
                      </h3>
                      {feat.badge && (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                          {feat.badge[lang]}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{feat.summary[lang]}</p>
                  </div>
                </div>

                {/* Step-by-step How To Use */}
                <div className="bg-muted/35 border border-border/60 rounded-xl p-3.5 space-y-2">
                  <p className="text-[11px] font-black uppercase tracking-wider text-primary">
                    {lang === 'mr' ? 'कसे वापरावे (Step-by-Step):' : 'How to Use (Step-by-Step):'}
                  </p>
                  <ul className="space-y-1.5">
                    {feat.steps[lang].map((step, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs text-foreground leading-relaxed">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {feat.tip && (
                  <div className="flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-xl px-3 py-2">
                    <Lightbulb className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>{lang === 'mr' ? 'टीप: ' : 'Tip: '}</strong>
                      {feat.tip[lang]}
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-border/60 flex justify-end">
                <Link to={feat.route}>
                  <Button size="sm" variant="outline" className="h-8 text-xs font-bold rounded-xl">
                    {feat.routeLabel[lang]} <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                  </Button>
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
