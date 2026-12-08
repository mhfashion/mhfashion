import {
  ArrowRight,
  Coffee,
  Heart,
  Package,
  Palette,
  ShoppingBag,
  Smartphone,
} from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import AdSlotBanner from "@/components/AdSlotBanner";
import CategoryRow from "@/components/CategoryRow";
import ProductStrip from "@/components/ProductStrip";
import T from "@/components/T";
import { getAllProducts, getBestSellers, getNewArrivals } from "@/lib/products";
import { collectionSlugForType } from "@/lib/collections";
import { fillShelf, shelfRowsByType } from "@/lib/product-shelves";

export const dynamic = "force-dynamic";

/** A row heading carries the kind's own icon: phone cover, bag, cup, anything else. */
function TypeIcon({ type }: { type: string }) {
  if (/phone|case|cover/i.test(type)) return <Smartphone size={17} className="text-accent" />;
  if (/bag|tote/i.test(type)) return <ShoppingBag size={17} className="text-accent" />;
  if (/cup|mug/i.test(type)) return <Coffee size={17} className="text-accent" />;
  return <Package size={17} className="text-accent" />;
}

export default async function HomePage() {
  const [newArrivals, bestSellers, catalogue] = await Promise.all([getNewArrivals(6), getBestSellers(6), getAllProducts(60)]);
  // A young catalogue can have one "new" product and one "old" one, which left a shelf showing a single
  // card. Both shelves fill to a full row, their own picks first.
  const popular = fillShelf(bestSellers, [...newArrivals, ...catalogue]);
  const fresh = fillShelf(newArrivals, [...bestSellers, ...catalogue]);
  const categoryRows = shelfRowsByType(catalogue);

  return (
    <main>
      <Header />
      <div className="w-full bg-bg px-4 py-4 sm:px-6 lg:px-8 lg:py-6">
        <div className="mx-auto max-w-[1480px]">
          <AdSlotBanner slot="home-hero" variant="hero">
          <section data-hero className="relative isolate h-[206px] overflow-hidden rounded-2xl bg-gradient-to-r from-[#efffdc] via-[#dcf4bc] to-[#b6e773] px-4 py-4 text-[#172810] sm:h-[250px] sm:px-10 sm:py-6 lg:h-[267px] lg:px-12 lg:py-7">
            <div className="relative z-10 max-w-[68%] sm:max-w-[47%]"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#4c9d16] sm:text-xs sm:tracking-[0.18em]">MH Fashion</p><h1 className="mt-2 text-[28px] font-black leading-[0.95] tracking-tight sm:mt-3 sm:text-[34px] lg:text-[40px]"><T k="home.heroTitle1" /><br /><span className="text-[#4d9e16]"><T k="home.heroTitle2" /></span></h1><p className="mt-2 line-clamp-2 max-w-sm text-[10px] leading-relaxed text-[#355128] sm:mt-2 sm:text-xs"><T k="home.heroSub" /></p><a href="/create" className="mt-2 inline-flex h-7 min-w-[166px] items-center justify-center rounded-full bg-[#55a918] px-3 text-[10px] font-bold leading-none text-white shadow-sm sm:mt-4 sm:h-8 sm:px-4 sm:text-xs"><T k="home.heroCta" /> <ArrowRight size={13} className="ml-1.5 sm:h-[15px] sm:w-[15px]" /></a></div><div className="absolute -right-10 -top-12 h-52 w-52 rounded-full bg-[#95d64a]/60 blur-sm sm:-right-12 sm:-top-24 sm:h-80 sm:w-80" /><div className="absolute bottom-[-75px] right-[15%] hidden h-80 w-52 rotate-[-6deg] rounded-[44%] bg-white/80 shadow-xl sm:block"><div className="absolute left-1/2 top-20 -translate-x-1/2 text-center text-3xl font-black leading-none text-[#4d9e16]">MH<br /><span className="text-sm">FASHION</span></div></div><div className="absolute bottom-3 right-3 text-2xl font-black italic leading-tight text-[#37770e]/80 sm:bottom-8 sm:right-7 sm:text-4xl"><T k="home.heroMark1" /><br /><T k="home.heroMark2" /></div><div className="absolute bottom-3 left-4 flex gap-1"><span className="h-1.5 w-1.5 rounded-full bg-accent sm:h-2 sm:w-2" /><span className="h-1.5 w-1.5 rounded-full bg-accent/40 sm:h-2 sm:w-2" /><span className="h-1.5 w-1.5 rounded-full bg-accent/40 sm:h-2 sm:w-2" /></div>
          </section>
          </AdSlotBanner>

          <CategoryRow />

          <AdSlotBanner slot="home-strip" />

          <section className="mb-6"><div className="mb-3 flex items-center justify-between"><h2 className="flex items-center gap-2 text-sm font-black sm:text-base"><Heart size={17} className="text-accent" /> <T k="home.popular" /></h2><a href="/popular" className="text-[10px] font-semibold text-accent sm:text-xs"><T k="home.viewAll" /> <ArrowRight size={13} className="ml-1 inline" /></a></div><ProductStrip products={popular} badges /></section>
          <section className="mb-6"><div className="mb-3 flex items-center justify-between"><h2 className="flex items-center gap-2 text-sm font-black sm:text-base"><Palette size={17} className="text-accent" /> <T k="home.newArrivals" /></h2><a href="/new" className="text-[10px] font-semibold text-accent sm:text-xs"><T k="home.viewAll" /> <ArrowRight size={13} className="ml-1 inline" /></a></div><ProductStrip products={fresh} badges /></section>

          {categoryRows.map(({ type, products }) => (
            <section key={type} data-category-shelf={type} className="mb-6"><div className="mb-3 flex items-center justify-between"><h2 className="flex items-center gap-2 text-sm font-black sm:text-base"><TypeIcon type={type} /> {type}</h2><a href={`/collections?category=${collectionSlugForType(type)}#collection-products`} className="text-[10px] font-semibold text-accent sm:text-xs"><T k="home.viewAll" /> <ArrowRight size={13} className="ml-1 inline" /></a></div><ProductStrip products={products} /></section>
          ))}

          <AdSlotBanner slot="home-lower" />
          <section className="mb-6 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]"><a href="/categories/t-shirts" className="group relative min-h-[168px] overflow-hidden rounded-2xl bg-gradient-to-r from-[#f5f5f2] to-[#dfe8d9] p-5 sm:p-7"><div className="relative z-10"><h2 className="text-xl font-black sm:text-2xl"><T k="home.promoTitle" /></h2><p className="mt-1 text-xs text-text-secondary"><T k="home.promoSub" /></p><span className="mt-5 inline-flex h-7 min-w-[97px] items-center justify-center rounded-full bg-accent px-3 text-[10px] font-bold leading-none text-accent-foreground"><T k="home.promoCta" /> <ArrowRight size={13} className="ml-1" /></span></div><div className="absolute -bottom-20 right-[-10px] h-48 w-48 rounded-full bg-white/80" /><span className="absolute bottom-5 right-9 text-4xl font-black text-[#85ad69]/60">MH</span></a><a href="/account" className="relative h-[252px] overflow-hidden rounded-2xl bg-gradient-to-br from-[#d7f5a8] via-[#79bf20] to-[#4e9e12] p-5 text-white sm:p-7"><p className="text-xs font-bold uppercase tracking-[0.15em] text-white/80"><T k="home.rewards" /></p><h2 className="mt-2 text-2xl font-black"><T k="home.rewardsTitle1" /><br /><T k="home.rewardsTitle2" /></h2><p className="mt-1 text-xs text-white/85"><T k="home.rewardsSub" /></p><span className="mt-4 inline-flex h-7 min-w-[129px] items-center justify-center rounded-full bg-white px-3 text-[10px] font-bold leading-none text-[#4e9e12]"><T k="home.rewardsCta" /> <ArrowRight size={13} className="ml-1" /></span><SparkleDecoration /></a></section>
        </div>
      </div>
      <Footer />
    </main>
  );
}

function SparkleDecoration() {
  return <div className="absolute bottom-[-22px] right-6 flex h-28 w-28 items-center justify-center rounded-full bg-[#f4c824] text-4xl shadow-lg">★</div>;
}
