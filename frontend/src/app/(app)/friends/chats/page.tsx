import type { Metadata } from "next";
import { MemberChats } from "@/components/companions/MemberChats";
import { MemberOnly } from "@/components/shared/RoleGate";
import { RequireSignIn } from "@/components/shared/RequireSignIn";

export const metadata: Metadata = { title: "Chats · Xoto", description: "Your chats with companions and therapists, and the people you can ask to chat." };

export default function Page() {
  return (
    <MemberOnly>
      <RequireSignIn next="/friends/chats">
        <MemberChats />
      </RequireSignIn>
    </MemberOnly>
  );
}
