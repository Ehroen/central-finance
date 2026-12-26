import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { SideNav } from "@/components/side-nav";
import { DataGate } from "@/components/ui/data-gate";
import { StoreProvider } from "@/lib/store";

/** Les pages de l'application, réservées aux personnes connectées (la page /connexion est à part). */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <StoreProvider>
      <div className="flex min-h-screen flex-col lg:flex-row">
        <SideNav />
        <div className="min-w-0 flex-1">
          <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-7 px-5 pb-12 pt-7 sm:px-8 lg:px-12 lg:pt-10">
            <DataGate>{children}</DataGate>
          </div>
        </div>
      </div>
      <AssistantPanel />
    </StoreProvider>
  );
}
