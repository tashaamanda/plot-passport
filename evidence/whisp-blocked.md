# Whisp comparison blocked (task 11.3)

**Status: Requirement 5 is DEFERRED, not passed.** Whisp was not run on any plot.

Dataset: Koperasi Kopi Demo Kintamani — demo data (20 synthetic plots).

## Findings

Whisp can be run in three ways. Each one needs an account or credential, so none was attempted.

| Route | Credential needed | Source |
|---|---|---|
| Hosted Whisp API (`/api/submit/geojson`) | Whisp API key, sent as the `X-API-KEY` header. The key comes from registering at whisp.openforis.org (Keycloak sign-in). | [Whisp FAQs](https://www.openforis.org/whisp-faqs/), [whisp-app README](https://github.com/forestdatapartnership/whisp-app/blob/main/README.md) |
| Whisp web app | Signed-in account with an active API key. The README says web UI submissions are gated on having a key. | [whisp-app README](https://github.com/forestdatapartnership/whisp-app/blob/main/README.md) |
| `openforis-whisp` Python package or notebooks | Your own Google Earth Engine credentials. The package runs its analysis on Earth Engine. | [Whisp FAQs](https://www.openforis.org/whisp-faqs/), [Earth Engine auth guide](https://developers.google.com/earth-engine/guides/auth) |

The FAQ says a GEE account is not needed for the Whisp app or API. That is true, but the app and API need a Whisp account and API key instead.

## Decision

The task forbids signing up or using credentials. I did not register, authenticate, or send the plots to any service. The 20 synthetic plots were not uploaded anywhere.

## To unblock

A project owner registers at whisp.openforis.org and generates an API key. Then POST `evidence/synthetic-plots.geojson` to `/api/submit/geojson` and fill the whisp columns in `evidence/whisp-comparison.md`. Alternatively, run the `openforis-whisp` package with the owner's own GEE credentials.
