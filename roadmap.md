# Roadmap

## Done
- Add "Our Manufacturing Facility" trust section at the bottom of the homepage, before the footer (factory name Aquamarine, SIDCO Phase 3 Khunmoh address, 15-years statement, no photograph).
- Persistent customer login: login form waits for the saved sign-in, dropped connections no longer look like a sign-out.
- Signed-in customers reopening the app land straight on their dashboard instead of the homepage.
- Saved delivery address: first order collects address, locality, PIN and GPS; later orders reuse it; "Change Delivery Address" updates the default; orders keep their own copy.
- Admin dashboard rebuilt around delivery cycles: Live Operations (active cycle, countdown to cutoff, live updates), Delivery Cycle History with read-only past cycles, per-cycle Excel export.
- New jar purchase and empty jar return: Water Refill / Water with New Jar at checkout, admin-set jar price (₹250), price breakdown and empty-jar reminder, admin labels and counts, Excel breakdown, driver records empties collected.

## Open
- Delete test leftovers once the data tool is back from maintenance (was down until 15:00 UTC, 15 Dec 2026): cancelled test orders KB-000024 (id f2b24010-3338-4152-859c-f699a49998d7) and KB-000025 (id c3467680-cd4e-4f91-8b9a-122fc74a1e74), and the address rows of test user 417b2b92-4431-4c7c-8202-b2d572a97539.
- Check the driver screen live (jar counts, entering empties collected, completing a delivery): could not be set up on 15 Dec 2026 because the data tool was down.
- Collect payments from customers (owner asked on 15 Dec 2026; still undecided — customers currently pay the driver at the door).
