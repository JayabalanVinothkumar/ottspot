// Turns TMDB / JustWatch watch-provider data into the groups the movie screen shows.
// Pure functions only: no network, no hard-coded provider lists.

import type { CountryProviders, ProviderEntry } from './tmdb';

export const HOME = ['IN', 'DE'] as const;

export type Category = 'free' | 'ads' | 'flatrate' | 'rent' | 'buy';

export const CATEGORY_ORDER: Category[] = ['free', 'ads', 'flatrate', 'rent', 'buy'];

export const CATEGORY_LABEL: Record<Category, string> = {
  free: 'Free',
  ads: 'Free with ads',
  flatrate: 'Subscription',
  rent: 'Rent',
  buy: 'Buy'
};

/** 'none' = no ad plan; 'only' = this service is only listed in its ad-supported plan;
 *  'also' = listed with and without ads (merged into one entry). */
export type AdPlan = 'none' | 'only' | 'also';

export interface Offer {
  country: string;
  category: Category;
  name: string;
  providerIds: number[];
  logo: string | null;
  priority: number;
  adPlan: AdPlan;
  vpn: boolean;
  tmdbLink?: string;
}

export interface CountryGroup {
  country: string;
  offers: Offer[];
}

export interface CategoryGroup {
  category: Category;
  label: string;
  home: CountryGroup[]; // India, then Germany (only those with offers)
  others: CountryGroup[]; // every other country, sorted by name
}

export interface Availability {
  netflix: CountryGroup[]; // India, Germany, then others
  groups: CategoryGroup[]; // only categories with at least one offer
  countries: string[]; // every country with any offer
}

const AD_SUFFIX = /\s*[-–(]?\s*(?:(?:standard|basic|essential)\s+)?with\s+ads\)?\s*$/i;

export function hasAdSuffix(name: string): boolean {
  return AD_SUFFIX.test(name);
}

/** "Netflix Standard with Ads" -> "Netflix"; "Prime Video with Ads" -> "Prime Video". */
export function baseName(name: string): string {
  return name.replace(AD_SUFFIX, '').trim();
}

export function isNetflix(name: string): boolean {
  return /^netflix\b/i.test(baseName(name)) && !/\bchannel\b/i.test(name);
}

let regionNames: Intl.DisplayNames | undefined;
export function countryName(code: string): string {
  try {
    regionNames ??= new Intl.DisplayNames(['en'], { type: 'region' });
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

/** India first, Germany second, then everything else by English name. */
export function compareCountries(a: string, b: string): number {
  const rank = (c: string) => {
    const i = (HOME as readonly string[]).indexOf(c);
    return i === -1 ? HOME.length : i;
  };
  const r = rank(a) - rank(b);
  return r !== 0 ? r : countryName(a).localeCompare(countryName(b));
}

export function isHome(country: string): boolean {
  return (HOME as readonly string[]).includes(country);
}

/** Offers for one country with ad-plan variants merged and duplicates removed. */
export function countryOffers(country: string, data: CountryProviders): Offer[] {
  const raw: { category: Category; p: ProviderEntry }[] = [];
  for (const category of CATEGORY_ORDER) {
    for (const p of data[category] ?? []) raw.push({ category, p });
  }

  const byKey = new Map<string, Offer>();
  const keyOf = (cat: Category, base: string) => `${cat}|${base.toLowerCase()}`;
  const flatrateBases = new Set(
    raw.filter((r) => r.category === 'flatrate' && !hasAdSuffix(r.p.provider_name)).map((r) => baseName(r.p.provider_name).toLowerCase())
  );

  for (const { category, p } of raw) {
    const adVariant = hasAdSuffix(p.provider_name);
    const base = baseName(p.provider_name);
    // An ad-supported plan of a subscription service that is also listed without ads
    // is folded into the subscription entry, keeping the ad label.
    let cat = category;
    if (adVariant && (category === 'flatrate' || category === 'ads') && flatrateBases.has(base.toLowerCase())) {
      cat = 'flatrate';
    }
    const k = keyOf(cat, base);
    const existing = byKey.get(k);
    if (existing) {
      if (!existing.providerIds.includes(p.provider_id)) existing.providerIds.push(p.provider_id);
      const nextPlan: AdPlan = adVariant ? 'only' : 'none';
      if (existing.adPlan !== nextPlan) existing.adPlan = 'also';
      existing.priority = Math.min(existing.priority, p.display_priority ?? 999);
      if (!adVariant && p.logo_path) existing.logo = p.logo_path;
      continue;
    }
    byKey.set(k, {
      country,
      category: cat,
      name: base,
      providerIds: [p.provider_id],
      logo: p.logo_path,
      priority: p.display_priority ?? 999,
      adPlan: adVariant ? 'only' : 'none',
      vpn: !isHome(country),
      tmdbLink: data.link
    });
  }
  return [...byKey.values()].sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
}

export function buildAvailability(results: Record<string, CountryProviders> | undefined): Availability {
  const countries = Object.keys(results ?? {}).sort(compareCountries);
  const netflix: CountryGroup[] = [];
  const perCategory = new Map<Category, CountryGroup[]>();
  const withAny: string[] = [];

  for (const c of countries) {
    const offers = countryOffers(c, results![c]);
    if (offers.length) withAny.push(c);
    const nf = offers.filter((o) => isNetflix(o.name));
    if (nf.length) netflix.push({ country: c, offers: nf });
    for (const o of offers) {
      if (isNetflix(o.name)) continue;
      const list = perCategory.get(o.category) ?? [];
      let g = list.find((x) => x.country === c);
      if (!g) {
        g = { country: c, offers: [] };
        list.push(g);
      }
      g.offers.push(o);
      perCategory.set(o.category, list);
    }
  }

  const groups: CategoryGroup[] = [];
  for (const category of CATEGORY_ORDER) {
    const list = perCategory.get(category);
    if (!list?.length) continue;
    groups.push({
      category,
      label: CATEGORY_LABEL[category],
      home: list.filter((g) => isHome(g.country)),
      others: list.filter((g) => !isHome(g.country))
    });
  }
  return { netflix, groups, countries: withAny };
}

/** True when the country has a free, ad-supported or subscription offer. Rent or buy alone does not count. */
export function isStreamingIn(results: Record<string, CountryProviders> | undefined, country: string): boolean {
  const d = results?.[country];
  return !!(d?.flatrate?.length || d?.free?.length || d?.ads?.length);
}

/** Stable list of what a country offers, used to spot changes on the watchlist. */
export function offerSignature(results: Record<string, CountryProviders> | undefined, country: string): string[] {
  const d = results?.[country];
  if (!d) return [];
  return countryOffers(country, d)
    .map((o) => `${o.name}|${o.category}`)
    .sort();
}
