# Plot Passport — Product Steering

## What This Project Is

Plot Passport is a Phase 1 hackathon single-page application (SPA) for offline plot capture, forest-loss screening, and signed passport creation. It enables a field officer of a coffee cooperative to draw a farm plot polygon on a mobile phone — including while offline — run an automatic pre-check against public satellite forest-loss data, and produce a cryptographically signed "passport" that a buyer can verify has not been tampered with.

This is a Kiroween 2026 hackathon entry (Frankenstein category, due 4 Dec 2026). The app runs locally with no paid services, no accounts, and no public deployment.

---

## Demo-Data-Only Rule

**All plots in Plot Passport are synthetic (fictional).** This rule applies at all times and in all contexts.

- Always label cooperative data as: **"Koperasi Kopi Demo Kintamani — demo data"**
- Never store real farmer names anywhere in the app, in passport records, or in any generated files.
- Never store real plot identifiers anywhere in the app, in passport records, or in any generated files.

This label must appear on the map view, in every Plot Passport record, and in any displayed cooperative reference.

---

## Mandatory UI Labels

The following four labels have exact, fixed text. Never paraphrase, shorten, or alter them.

| Label constant         | Exact display text                                                                                            |
|------------------------|---------------------------------------------------------------------------------------------------------------|
| `File_Integrity_Label` | File integrity — unchanged since signed                                                                       |
| `Satellite_Risk_Label` | Satellite risk screening — pre-check only, not proof                                                          |
| `EUDR_Compliance_Label`| EUDR compliance — NOT claimed                                                                                 |
| `KnownKey_Label`       | Key provenance — known cooperative demo key *(when the signer's public key is in the known-keys list)*        |
| `KnownKey_Label`       | Key provenance — unknown signer *(when the signer's public key is NOT in the known-keys list)*               |

All four labels must be rendered as distinct, separately labelled UI elements on the verify page, regardless of verification outcome or error state.

---

## EUDR Compliance — Never Claimed

**The app must never claim EUDR compliance under any circumstances.**

- Always display `"EUDR compliance — NOT claimed"` wherever compliance status is shown.
- Never display text that implies, suggests, or asserts EUDR compliance.
- This rule applies to all UI views, all generated passport records, all error states, and all edge cases.

---

## Traceability

Requirements traced: 1.7, 4.6, 8.2

---

## Verify Page Disclaimer

The following disclaimer must always appear on the verify page, verbatim and in full:

> "A valid signature confirms the file has not changed. It does not prove the land data or forest screening result are true."

This text must not be paraphrased, shortened, or omitted regardless of verification outcome.
