import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "./Button";

export function ErrorState({ title = "Something went wrong", message, onRetry }: { title?: string; message?: string | null; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center rounded-3xl border border-alarm/30 bg-alarm-soft/50 px-6 py-12 text-center animate-rise">
      <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-alarm-soft text-alarm">
        <TriangleAlert className="size-6" aria-hidden />
      </div>
      <h3 className="font-display text-lg font-semibold">{title}</h3>
      {message && <p className="mt-1.5 max-w-md text-sm text-muted">{message}</p>}
      {onRetry && (
        <Button className="mt-5" onClick={onRetry} icon={<RefreshCw className="size-4" />}>
          Try again
        </Button>
      )}
    </div>
  );
}
