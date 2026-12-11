<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Price, quantity limit and delivery-area bounds live only in `src/lib/pricing.ts` and `src/lib/srinagar.ts`; the DB lat/lng CHECKs on `orders` mirror the bounds. Why: one source for business values.
- Orders are inserted only by the `placeOrder` server function (service client after `requireSupabaseAuth`); `authenticated` has SELECT only on `orders`. Why: customers must never set price or status.
- Order status changes and driver management go through SECURITY DEFINER SQL functions (`take_orders`, `mark_delivered`, `cancel_order`, `add_driver`, `remove_driver`) called with `supabase.rpc`. Why: role checks stay in the database.
- Roles are granted by `claim_roles()` on sign-in: first account becomes `admin` (owner), emails in `driver_emails` become `driver`. Read them through `useAuth` (`src/hooks/use-auth.ts`).
- Driver navigation uses Google Maps directions links built in `src/lib/route.ts`; there is no in-app map or maps key.
- Signed-in pages live under `src/routes/_authenticated/` and render inside `AppShell`; public pages wrap themselves in `AppShell`.
