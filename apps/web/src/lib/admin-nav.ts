import type { AdminModuleId } from "./admin-demo-data";

/**
 * The admin sections in the order the dashboard lists them. The shell's sidebar and the storefront menu
 * both read this list, so a new module cannot appear in one and be missing from the other.
 */
export const ADMIN_NAV: { id: AdminModuleId; label: string; href: string }[] = [
  { id: "dashboard", label: "Dashboard", href: "/admin" },
  { id: "orders", label: "Orders", href: "/admin/orders" },
  { id: "designs", label: "Designs", href: "/admin/designs" },
  { id: "products", label: "Products", href: "/admin/products" },
  { id: "pricing", label: "Options & Prices", href: "/admin/pricing" },
  { id: "photos", label: "Photos", href: "/admin/photos" },
  { id: "posts", label: "Posts", href: "/admin/posts" },
  { id: "ads", label: "Ads", href: "/admin/ads" },
  { id: "fonts", label: "Fonts", href: "/admin/fonts" },
  { id: "brushes", label: "Brush", href: "/admin/brushes" },
  { id: "patterns", label: "Pattern", href: "/admin/patterns" },
  { id: "settlements", label: "Settlements", href: "/admin/settlements" },
  { id: "loyalty", label: "Loyalty", href: "/admin/loyalty" },
  { id: "customers", label: "Customers", href: "/admin/customers" },
  { id: "inventory", label: "Inventory", href: "/admin/inventory" },
  { id: "promotions", label: "Promotions", href: "/admin/promotions" },
  { id: "reports", label: "Reports", href: "/admin/reports" },
  { id: "messages", label: "Messages", href: "/admin/messages" },
  { id: "settings", label: "Settings", href: "/admin/settings" },
];
