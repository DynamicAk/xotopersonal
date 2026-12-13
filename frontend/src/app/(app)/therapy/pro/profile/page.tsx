import type { Metadata } from "next";
import { ProProfile } from "@/components/therapy/ProProfile";

export const metadata: Metadata = { title: "Your profile · Xoto" };

export default function Page() {
  return <ProProfile />;
}
