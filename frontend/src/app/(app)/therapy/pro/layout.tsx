import { ProOnly } from "@/components/shared/RoleGate";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 flex-col">
      <ProOnly>{children}</ProOnly>
    </main>
  );
}
