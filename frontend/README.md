# FrostWatch frontend

React, TypeScript and Vite. [Setup and workflow](../README.md) · [Deployment](../docs/ARCHITECTURE.md)

The root opens Daily plan. Nursery, Inspections and Transport use the query values `?view=nursery`, `?view=log` and `?view=transport`. All share the same browser-local records. Old links open Daily plan. Only this workspace is imported by the public entry point.

Set VITE_API_BASE_URL to the approved HTTP API origin at build time for scheduled forecasts. Direct Open-Meteo requests work without a configured API. Keep credentials out of Vite. Serve the generated Cedar WASM asset alongside the JavaScript.
