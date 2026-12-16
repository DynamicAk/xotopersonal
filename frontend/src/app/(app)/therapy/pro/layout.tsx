import { ProOnly } from "@/components/shared/RoleGate";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 flex-col has-[[data-fill]]:min-h-0">
      <ProOnly>{children}</ProOnly>
    </main>
  );
}
