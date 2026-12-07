import { AppShell } from "@/components/AppShell";
import { DemoControls } from "@/components/DemoControls";
import { GuardProvider } from "@/hooks/useGuard";
import { ToastProvider } from "@/hooks/useToast";

// Everything here depends on the signed-in user, so never prerender it.
export const dynamic = "force-dynamic";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <GuardProvider>
        <AppShell>{children}</AppShell>
        <DemoControls />
      </GuardProvider>
    </ToastProvider>
  );
}
