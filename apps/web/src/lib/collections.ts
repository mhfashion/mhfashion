/**
 * The Collections menu, the home page's kind rows and `/collections?category=` must agree on one slug per
 * product kind, or a "View All" lands on an empty collection. The menu's hrefs are the contract:
 * t-shirts, kids, phone-covers, bags, cups, hoodies.
 */
const TYPE_SLUGS: Record<string, string> = {
  "t-shirt": "t-shirts",
  "t-shirts": "t-shirts",
  tshirt: "t-shirts",
  tees: "t-shirts",
  tee: "t-shirts",
  "kids t-shirt": "kids",
  "kids t-shirts": "kids",
  kids: "kids",
  "phone cover": "phone-covers",
  "phone covers": "phone-covers",
  "phone case": "phone-covers",
  bag: "bags",
  bags: "bags",
  tote: "bags",
  cup: "cups",
  cups: "cups",
  mug: "cups",
  hoodie: "hoodies",
  hoodies: "hoodies",
};

const COLLECTION_TYPES: Record<string, RegExp> = {
  "t-shirts": /t-?shirt|tee/,
  kids: /kid/,
  "phone-covers": /phone|case|cover/,
  bags: /bag|tote/,
  cups: /cup|mug/,
  hoodies: /hood/,
};

const slugify = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function collectionSlugForType(type: string | null | undefined): string {
  const key = (type ?? "").trim().toLowerCase();
  return TYPE_SLUGS[key] ?? slugify(key);
}

export function matchesCollection(productType: string | null | undefined, collection: string | null | undefined): boolean {
  const slug = slugify(collection ?? "");
  if (!slug || slug === "all") return true;
  const type = (productType ?? "").trim().toLowerCase();
  const pattern = COLLECTION_TYPES[slug];
  if (!pattern) return collectionSlugForType(type) === slug;
  // Kids T-Shirts are their own collection, not part of the adult tee row.
  if (slug === "t-shirts" && /kid/.test(type)) return false;
  return pattern.test(type);
}
