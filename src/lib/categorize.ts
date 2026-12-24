import type { Category } from "./types";
import { normalizeMerchant } from "./finance/calculations";

export interface Suggestion {
  category: Category;
  source: "your rule" | "merchant" | "keyword" | "none";
}

type Rule = [RegExp, Category];

const w = (list: string) => new RegExp(`(^|[^\\p{L}])(${list})([^\\p{L}]|$)`, "u");

/** Specific merchants, checked before generic keywords. Order matters. */
const MERCHANTS: Rule[] = [
  [w("uber ?eats|doordash|grubhub|deliveroo|zomato|swiggy|just eat"), "Food and Dining"],
  [w("prime video|amazon prime|netflix|spotify|hulu|disney\\+?|hotstar|youtube premium|apple music|icloud|google one|dropbox|adobe|chatgpt|openai|claude pro|notion|canva|github|figma|audible|hbo|paramount\\+?|patreon|microsoft 365|nytimes|duolingo"), "Subscriptions"],
  [w("uber|lyft|ola|rapido|bolt|grab|shell|chevron|exxon|bp|metro|amtrak|clipper|mta|tfl|irctc|parkmobile"), "Transport"],
  [w("starbucks|mcdonald'?s|kfc|subway|chipotle|domino'?s|pizza hut|burger king|dunkin|sweetgreen|panera|whole foods|trader joe'?s|safeway|kroger|aldi|tesco|sainsbury'?s|lidl|bigbasket|blinkit|zepto|blue bottle|philz"), "Food and Dining"],
  [w("amazon|ebay|walmart|target|ikea|zara|h&m|uniqlo|nike|best buy|flipkart|myntra|etsy|apple store|asos|decathlon"), "Shopping"],
  [w("coursera|udemy|edx|khan academy|skillshare|pearson|chegg|codecademy"), "Education"],
  [w("amc|regal|cinemark|steam|playstation|xbox|nintendo|ticketmaster|eventbrite|bookmyshow|pvr"), "Entertainment"],
  [w("cvs|walgreens|boots|apollo|medplus|fitness|gym|planet fitness|peloton|kaiser"), "Health"],
  [w("comcast|xfinity|verizon|at&t|t-mobile|vodafone|airtel|jio|pg&e|con edison|city power"), "Utilities"],
  [w("airbnb|booking|expedia|marriott|hilton|delta|united airlines|ryanair|easyjet|indigo|makemytrip"), "Travel"],
  [w("sephora|ulta|supercuts|great clips|nykaa"), "Personal Care"],
];

const KEYWORDS: Rule[] = [
  [w("salary|payroll|paycheck|payslip|freelance|invoice|dividend|refund|stipend|bonus"), "Income"],
  [w("rent|landlord|lease|apartments?"), "Rent"],
  [w("subscription|membership"), "Subscriptions"],
  [w("lunch|dinner|breakfast|brunch|coffee|cafe|café|restaurant|pizza|burger|snacks?|grocer(?:y|ies)|supermarket|food|bakery|sushi|tacos?|drinks?|tea|meal|diner|kitchen|bistro|deli"), "Food and Dining"],
  [w("taxi|cab|bus|train|fuel|petrol|gas station|parking|toll|ride|transit"), "Transport"],
  [w("electricity|electric|water bill|internet|wifi|broadband|phone bill|mobile bill|gas bill|utility|utilities"), "Utilities"],
  [w("flight|hotel|hostel|airlines?|airport|visa fee|luggage|trip"), "Travel"],
  [w("doctor|dentist|pharmacy|medicine|clinic|hospital|therapy|vitamins|yoga"), "Health"],
  [w("haircut|salon|spa|barber|skincare|cosmetics|makeup|nails"), "Personal Care"],
  [w("course|tuition|textbooks?|books?|exam|class|workshop|school|college|university|stationery"), "Education"],
  [w("movie|movies|cinema|concert|games?|theatre|theater|museum|party|bowling|tickets?"), "Entertainment"],
  [w("shoes|clothes|shirt|dress|jacket|headphones|laptop|phone|gift|furniture|electronics|shopping|store|mall"), "Shopping"],
];

/**
 * Suggest a category: the user's own rules first, then known merchants, then
 * keywords in the merchant or description.
 */
export function suggestCategory(
  merchant: string,
  description = "",
  rules: Record<string, Category> = {},
): Suggestion {
  const key = normalizeMerchant(merchant);
  if (key && Object.hasOwn(rules, key)) return { category: rules[key], source: "your rule" };
  const name = merchant.toLowerCase();
  const all = `${name} ${description.toLowerCase()}`;
  for (const [re, category] of MERCHANTS) if (re.test(name)) return { category, source: "merchant" };
  for (const [re, category] of KEYWORDS) if (re.test(all)) return { category, source: "keyword" };
  for (const [re, category] of MERCHANTS) if (re.test(all)) return { category, source: "merchant" };
  return { category: "Other", source: "none" };
}
