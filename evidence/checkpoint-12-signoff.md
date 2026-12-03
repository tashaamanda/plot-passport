# Task 12 checkpoint — user sign-off

Date: 2026-12-03
Cooperative: Koperasi Kopi Demo Kintamani — demo data

## Timing (accepted)

The user accepts the five warm-cache offline iPhone timings for the hackathon demo (iPhone 15 Pro, iOS 27.2.1, Safari, airplane mode). Source: `evidence/timing-log.md`.

| Run | durationMs |
|---|---|
| 1 | 445 |
| 2 | 386 |
| 3 | 488 |
| 4 | 285 |
| 5 | 565 |

Min 285 ms, max 565 ms, mean 433.8 ms. All runs are under the 3000 ms threshold.

These were measured after an online warm-up screening run (429 ms, not counted) that loaded the lazily loaded geotiff decoder chunk.

## Cold offline launch: UNVERIFIED

Opening the app online once, closing it, then reopening in airplane mode without an online screening warm-up has not been tested. See approved follow-up task 16A.

## Whisp: DEFERRED

Requirement 5 remains DEFERRED. Whisp agreement is NOT MEASURED. See `evidence/whisp-blocked.md`. The user chose not to spend demo time on credentials.

## App screener split (20 synthetic plots)

Recounted from the `app_result` column of `evidence/whisp-comparison.md` and cross-checked against `evidence/app-screening-results.json` (both agree).

- `loss_detected`: 10 — plot-002, plot-003, plot-004, plot-005, plot-007, plot-011, plot-015, plot-016, plot-017, plot-019
- `no_loss`: 10 — plot-001, plot-006, plot-008, plot-009, plot-010, plot-012, plot-013, plot-014, plot-018, plot-020

## Correction note

An earlier orchestrator report said "0 of 20 agreements" and "11 no_loss / 9 loss_detected". Both were wrong. Agreement was not measured, and the split is 10 `loss_detected` / 10 `no_loss` per the recount above.

## Approved follow-up

Offline caching and error-message fix (task 16A in `tasks.md`). Do it after signing and verification work (task 16) and before recording the demo.
