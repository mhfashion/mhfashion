import { redirect } from "next/navigation";

// One screen owns this now: options, values, combinations and prices all live on /admin/pricing.
export default function AdminRedirect() {
  redirect("/admin/pricing");
}
