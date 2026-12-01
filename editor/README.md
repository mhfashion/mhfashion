# MH Fashion Editor Module

ဒီ folder သည် `mhfashion` repository အတွင်းရှိ standalone Editor module ဖြစ်သည်။ သီးခြား repository/project မဟုတ်ပါ။ Main Web App နှင့် Editor ကို folder boundary ဖြင့် ခွဲထားပြီး Web App သည် Editor internal components များကို တိုက်ရိုက်မသုံးရပါ။

## Boundary

- `src/components/`, `src/engine/`, `src/model/`, `src/state/`, `src/services/` သည် Editor internal implementation ဖြစ်သည်။
- `src/index.ts` နှင့် `src/contracts.ts` သည် Main Web App ချိတ်ဆက်ရန် public boundary ဖြစ်သည်။
- `Plan/` နှင့် `Doc/` သည် Editor-specific planning နှင့် work log ဖြစ်သည်။
- `tests/` သည် Editor-specific tests အတွက် ဖြစ်သည်။

လက်ရှိ checkout တွင် dependency source အချို့ မပါသေးသောကြောင့် migration ကို staged အဖြစ်ထားထားသည်။ Missing Editor dependencies များ ပြန်ရရှိပြီးမှ Web App route adapter ကို public entry point သို့ ပြောင်းရမည်။
