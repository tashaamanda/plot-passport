# Plot Passport — Product Steering

## What This Project Is

Plot Passport is a Phase 1 hackathon single-page application (SPA) for offline plot capture, forest-loss screening, and signed passport creation. It enables a field officer of a coffee cooperative to draw a farm plot polygon on a mobile phone — including while offline — run an automatic pre-check against public satellite forest-loss data, and produce a cryptographically signed "passport" that a buyer can verify has not been tampered with.

This is a Kiroween 2026 hackathon entry (Frankenstein category, due 4 Dec 2026). The app runs with no paid services and no accounts. The built app is hosted as static files on GitHub Pages for judging (demo data only, no backend, no user data).

---

## Demo-Data-Only Rule

**All plots in Plot Passport are synthetic (fictional).** This rule applies at all times and in all contexts.

- Always label cooperative data as: **"Koperasi Kopi Demo Kintamani — demo data"**
- Never store real farmer names anywhere in the app, in passport records, or in any generated files.
- Never store real plot identifiers anywhere in the app, in passport records, or in any generated files.

This label must appear on the map view, in every Plot Passport record, and in any displayed cooperative reference.

---

## Mandatory UI Labels

The following four labels have exact, fixed text. Never paraphrase, shorten, or alter them. (Approved Task 19 change: the File integrity label has two fixed texts, chosen by verification outcome as shown below; the invalid-signature key provenance text is likewise fixed.)

| Label constant         | Exact display text                                                                                            |
|------------------------|---------------------------------------------------------------------------------------------------------------|
| `File_Integrity_Label` | File integrity — unchanged since signed *(ONLY when the signature is valid)*                                  |
| `File_Integrity_Label` | File integrity — could not verify integrity *(signature invalid, input unreadable, or before any input)*      |
| `Satellite_Risk_Label` | Satellite risk screening — pre-check only, not proof                                                          |
| `EUDR_Compliance_Label`| EUDR compliance — NOT claimed                                                                                 |
| `KnownKey_Label`       | Key provenance — known cooperative demo key *(when the signer's public key is in the known-keys list)*        |
| `KnownKey_Label`       | Key provenance — unknown signer *(when the signer's public key is NOT in the known-keys list, or the input is unreadable)* |
| `KnownKey_Label`       | Key provenance — not established, signature invalid *(signature invalid: the claimed key is not trusted)*     |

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
