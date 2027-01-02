import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { doorRefusal, takeDoor, type AccountDoor } from "@/lib/account-door";

/**
 * Guards a sign-in screen: an account that signs in here but belongs to the other account type
 * is signed out again with a message. `ready` turns true once the signed-in account may continue.
 * The check runs after the email is verified, so nobody can probe which emails are registered.
 */
export function useAccountDoor(door: AccountDoor | null) {
  const { user, role, isLoading } = useAuth();
  const queryClient = useQueryClient();
  const signedInHere = useRef(false);
  const [cleared, setCleared] = useState<string | null>(null);
  const [refusal, setRefusal] = useState("");
  const userId = user?.id ?? null;

  useEffect(() => {
    if (isLoading) return;
    if (door && takeDoor(door)) signedInHere.current = true;
    if (!userId) { signedInHere.current = true; setCleared(null); return; }
    if (cleared === userId) return;
    // Someone who was already signed in when the page opened is simply sent to their own account.
    if (!door || role !== "customer" || !signedInHere.current) { setCleared(userId); return; }
    let cancelled = false;
    void doorRefusal(door, userId).then(async (message) => {
      if (cancelled) return;
      if (!message) { setCleared(userId); return; }
      setRefusal(message);
      await supabase.auth.signOut();
      await queryClient.invalidateQueries({ queryKey: ["auth"] });
    });
    return () => { cancelled = true; };
  }, [isLoading, userId, role, door, cleared, queryClient]);

  return { ready: userId !== null && cleared === userId, refusal };
}
