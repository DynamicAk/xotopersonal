import { notFound } from "next/navigation";
import { AgoraVoiceTest } from "@/components/rtc/AgoraVoiceTest";

export default function AgoraVoiceTestPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <AgoraVoiceTest />;
}
