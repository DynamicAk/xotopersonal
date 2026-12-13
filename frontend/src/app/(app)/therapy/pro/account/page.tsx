import type { Metadata } from "next";
import { AccountHome } from "@/components/shared/AccountHome";

export const metadata: Metadata = { title: "Account · Xoto" };

export default function Page() {
  return <AccountHome />;
}
