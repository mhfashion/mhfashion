-- The artwork a product's 3D mockup wears. `order_items.design_svg_url` (0001) records what was
-- printed on one line; this column is the product's own design file, so the storefront can show the
-- 3D garment with its design instead of a blank shirt.
--
-- Store the file's URL (R2 `designs/<slug>/design.svg`, or a data URL while the bucket is not bound).
-- The editor's 1000 x 1200 artwork space is what the 3D decal maps onto the chest.
alter table public.products
  add column if not exists design_svg_url text;

comment on column public.products.design_svg_url is
  'Design SVG printed on the 3D mockup (R2 designs/<slug>/design.svg or a data URL).';
