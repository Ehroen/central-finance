import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { TopNav } from "@/components/top-nav";
import { DataGate } from "@/components/ui/data-gate";
import { StoreProvider } from "@/lib/store";

/** Les pages de l'application, réservées aux personnes connectées (la page /connexion est à part). */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <StoreProvider>
      <div className="relative mx-auto flex w-full max-w-[1280px] flex-col gap-8 px-5 pb-12 pt-6 sm:px-8 lg:px-12">
        <TopNav />
        <DataGate>{children}</DataGate>
      </div>
      <AssistantPanel />
    </StoreProvider>
  );
}
