import type { Metadata } from "next";
import AdminPackCheck from "@/components/admin/AdminPackCheck";

export const metadata: Metadata = {
  title: "Pack check — MH Fashion Admin",
  robots: { index: false, follow: false },
};

export default function AdminPackCheckPage() {
  return <AdminPackCheck />;
}
