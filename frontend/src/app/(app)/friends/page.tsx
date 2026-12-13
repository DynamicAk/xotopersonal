import type { Metadata } from "next";
import { ChatProfessionalDirectory } from "@/components/companions/ChatProfessionalDirectory";
import { MemberOnly } from "@/components/shared/RoleGate";
import { RequireSignIn } from "@/components/shared/RequireSignIn";

export const metadata: Metadata = { title: "Friends · Xoto", description: "Browse approved companions and therapists and request a private chat." };

export default function CompanionsPage() {
  return (
    <MemberOnly>
      <RequireSignIn next="/friends">
        <ChatProfessionalDirectory />
      </RequireSignIn>
    </MemberOnly>
  );
}
