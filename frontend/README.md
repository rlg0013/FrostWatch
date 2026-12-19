# FrostWatch dashboard

The operations dashboard opens at `/` and uses the Go API. For the public build set VITE_API_BASE_URL and optionally VITE_DEMO_SCOPE to an existing public replay scope. The agricultural overview at `/?view=agri` connects Nursery (`/?view=nursery`), Check log (`/?view=log`) and [Transport](../docs/AGRI_TRANSPORT.md). All three share a browser-local record book. The pickup desk at `/?view=transport` loads the Cedar WebAssembly module on demand. A build must serve the generated assets, including the WASM file. Run `npm.cmd ci` after updating dependencies. Use `npm.cmd test`, `npm.cmd run lint` and `npm.cmd run build` for verification.

The [nursery night watch](../docs/NURSERY_PILOT.md) needs the frontend and a network connection. Run `npm.cmd ci` and `npm.cmd run dev` in this folder. Its city directory is bundled locally. Weather and supplemental search use the public Open-Meteo endpoints. The planner never requests operator credentials.

The [India work planner](../docs/INDIA_PLANNER.md) is at `/?view=planner`. The winter examples are at `/?view=examples`. The following setup applies to the separate Delhi operator desk at `/?view=desk`.

Follow the [Windows setup](../README.md#local-setup-from-a-clean-clone-on-windows) to start the Go API and dashboard. The development server listens on `127.0.0.1:5173`.

The production build uses the live adapter. Set `VITE_API_BASE_URL` before building for a hosted API. This value is public. Enter the operator token only in the running dashboard.

See [architecture](../docs/ARCHITECTURE.md) for the HTTP contract and scope handling.
