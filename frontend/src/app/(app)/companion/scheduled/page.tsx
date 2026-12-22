import { CompanionOnly } from "@/components/shared/RoleGate";
import { ScheduledDashboard } from "@/components/therapy/ScheduledDashboard";

export default function ScheduledPage() {
  return <CompanionOnly><ScheduledDashboard professional /></CompanionOnly>;
}
