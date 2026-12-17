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
- Order status changes and driver management go through SECURITY DEFINER SQL functions (`assign_order`, `admin_cancel_order`, `mark_delivered`, `cancel_order`, `add_driver`, `remove_driver`) called with `supabase.rpc`. Why: role checks stay in the database.
- Existing admin grants are preserved; `claim_roles()` grants only approved driver roles. Read verified accounts through `useAuth`; `requireArea` guards each protected content route before loaders. Why: no public admin bootstrap or cross-role pages.
- Driver navigation uses Google Maps directions links built from the order's stored coordinates in `src/lib/route.ts`. Customers set a location only through `LocationPicker` (`src/components/location-picker.tsx`: Maps JS pin via `google-maps-loader.ts`, search, or device position); the readable address always comes from the auth-checked `lookupPinAddress` server function (gateway reverse geocoding, shaped by `summarizeGeocode`) for the confirmed pin, never from typed text. Why: the pin is the source of truth and the server key stays private.
- Signed-in pages live under `src/routes/_authenticated/` and render inside `AppShell`; public pages wrap themselves in `AppShell`, except the homepage, which is a compact app-first ordering screen using `SiteHeader`/`SiteFooter` from `src/components/site-chrome.tsx`. Driver and admin login links appear only on `/staff`, never on the homepage body.
- The homepage's `beforeLoad` sends a signed-in customer to their own dashboard using the same `authQueryOptions` read as `useAuth`; visitors and signed-in staff still get the storefront. Why: returning customers open on their dashboard, and the session only exists in the browser, so the check is a client-side redirect rather than a server gate.

- Shared login screens use existing OAuth and redirect by the database role, never by the selected entry point. Why: selecting Admin cannot grant admin access.
- Saved addresses use owner-scoped RLS and initial query loaders; booking reuses their coordinates. Why: address privacy and consistent delivery validation.
- New order dates are assigned by a database trigger; daily route generation persists factory-start sequences and validates vehicle capacity atomically. Why: neither scheduling nor driver sequencing may depend on a browser staying open.
- Road calculations use the authenticated Google Maps Routes connector only, in bounded server-side batches; unreachable stops stay queued, never substituted with straight-line distances. Why: saved sequences must reflect usable roads.
- Legacy orders without delivery dates retain their original management flow; scheduled orders use protected daily batches and saved stop order. Why: preserve historical records without bypassing new delivery-cycle rules.
- Order numbers come from the `orders.order_number` column default (a Postgres sequence) and an update trigger keeps them fixed; app code only reads them. Why: concurrent orders must never share or change a number.
- Customer details live in `public.profiles` (created by a trigger on signup); `requireArea` sends customers without a customer type to `/onboarding`, and `placeOrder` re-checks it. Why: onboarding must hold even when the page guard is bypassed.
- Driver logins are created only by the admin-checked `authorizeDriver` server function; public sign-up never grants a role. Why: drivers cannot self-register.
- Lab reports sit in a private storage bucket; visitors get only the published one through `/api/public/water-quality-report`, and publishing goes through `publish_water_quality_report`. Why: archived and unpublished reports stay admin-only.
- Homepage business details (FSSAI, support phone) are columns on `delivery_settings`, readable by visitors column-by-column and saved via `save_business_settings`; both read policies must use `id IS TRUE` to allow only the singleton row. Why: factory coordinates stay hidden from signed-out visitors and no future settings row becomes broadly readable.
- Delivery-day capacity (available drivers' jar total) and the chosen delivery date are enforced in the `schedule_new_order` insert trigger under an advisory lock; the UI reads `delivery_availability()` and `placeOrder` maps `DELIVERY_DATE_FULL`/`DELIVERY_DATE_CLOSED`. Why: no overbooking under concurrent orders, and all dates come from the database clock in Asia/Kolkata.
- Customer cancellation is decided by `order_cancellation_open()` inside `cancel_order`; the UI lists cancellable orders from `my_cancellable_order_ids()`. Why: the cutoff cannot be bypassed by a device clock or direct request.
- The admin Excel export is built in the browser (`src/lib/order-export.ts`, `write-excel-file/browser`) from admin-RLS reads; `orders.delivery_instructions` is deprecated and unused. Why: the owner does not collect delivery instructions.
- Sessions persist via the generated Supabase client; `LoginScreen` waits for `useAuth`, and `useAuth` and the `_authenticated` gate rethrow retryable `getUser()` network errors instead of signing out. Why: no login flash or bounce on a dropped connection.
- The default delivery address is the `addresses` row with `is_default` (one per user); `placeOrder` snapshots address, locality, PIN and coordinates onto the order, then calls `save_default_address` under the caller's RLS; shared validation in `src/lib/address-schema.ts`. Why: orders keep an unchangeable copy.
- Admin dashboard is per delivery cycle: `delivery_cycle_clock()` (DB clock + cutoff) names the active date, `delivery_cycle_summaries()` aggregates, `src/lib/delivery-cycles.ts` decides phase/read-only; the cycle is in the `/owner` URL.
- `orders` is in the realtime publication; only the admin dashboard subscribes (`useOrdersLive` + a minute refresh).
- `orders.quantity` = all filled jars; `new_jar_quantity` of them are bought at `new_jar_unit_price_paise`, copied by `placeOrder` from admin-set `delivery_settings.new_jar_price_paise` (never a code constant); a DB CHECK ties `total_paise` to the breakdown; counts/labels live in `src/lib/order-jars.ts`. `mark_delivered(_id, _empties)` keeps `_empties` optional for admin and older clients. Why: one calculation everywhere.
