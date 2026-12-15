import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { CloudOff, Compass } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  console.error(error);
  return (
    <div className="py-10">
      <EmptyState icon={CloudOff} title="This page didn't load" text="Check your connection and try again.">
        <Button
          className="h-11 rounded-full px-6"
          onClick={() => {
            void router.invalidate();
            reset();
          }}
        >
          Try again
        </Button>
      </EmptyState>
    </div>
  );
}

export function RouteNotFound() {
  return (
    <div className="py-10">
      <EmptyState icon={Compass} title="Page not found">
        <Button asChild className="h-11 rounded-full px-6">
          <Link to="/">Go home</Link>
        </Button>
      </EmptyState>
    </div>
  );
}
