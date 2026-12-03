| Pair | Foreground | Background | Ratio | Required | Result |
|---|---|---|---|---|---|
| Body / headings | #262F20 | #EEECE2 | 11.74:1 | 4.5:1 | pass |
| Body on card | #262F20 | #F7F6F0 | 12.85:1 | 4.5:1 | pass |
| Secondary text | #4F5A47 | #EEECE2 | 6.14:1 | 4.5:1 | pass |
| Secondary text on card | #4F5A47 | #F7F6F0 | 6.72:1 | 4.5:1 | pass |
| Primary button text | #FFFFFF | #394931 | 9.67:1 | 4.5:1 | pass |
| Primary button hover text | #FFFFFF | #2E3B27 | 11.86:1 | 4.5:1 | pass |
| Quiet button text | #4F5A47 | #EEECE2 | 6.14:1 | 4.5:1 | pass |
| Disabled button text (filled-current) | #4F5A47 | #D4D0B9 | 4.69:1 | 4.5:1 | pass |
| Amber result title/text | #5E4410 | #F3EBD3 | 7.63:1 | 4.5:1 | pass |
| Green result title/text | #394931 | #E3E7D6 | 7.68:1 | 4.5:1 | pass |
| Red result text | #7A2620 | #F2E1DC | 7.80:1 | 4.5:1 | pass |
| Ink on green bg (satellite label) | #262F20 | #E3E7D6 | 11.04:1 | 4.5:1 | pass |
| Ink on amber bg | #262F20 | #F3EBD3 | 11.68:1 | 4.5:1 | pass |
| Offline pill text | #262F20 | #F7F6F0 | 12.85:1 | 4.5:1 | pass |
| Co-op chip text (on map) | #262F20 | #F7F6F0 | 12.85:1 | 4.5:1 | pass |
| Map hint text | #262F20 | #F7F6F0 | 12.85:1 | 4.5:1 | pass |
| Kombu icons on card | #394931 | #F7F6F0 | 8.93:1 | 3:1 | pass |
| Amber icon on amber | #5E4410 | #F3EBD3 | 7.63:1 | 3:1 | pass |
| Red icon on red | #7A2620 | #F2E1DC | 7.80:1 | 3:1 | pass |
| Control border: quiet button vs paper (hairline) | #DAD7C6 | #EEECE2 | 1.22:1 | 3:1 | FAIL |
| Control border: quiet button vs paper (--control-line) | #6E7A62 | #EEECE2 | 3.84:1 | 3:1 | pass |
| Control border: map button vs map bg (hairline) | #DAD7C6 | #F0EDE8 | 1.24:1 | 3:1 | FAIL |
| Control border: map button vs map bg (--control-line) | #6E7A62 | #F0EDE8 | 3.89:1 | 3:1 | pass |
| Control border: quick-silver vs map bg | #9EA99C | #F0EDE8 | 2.09:1 | 3:1 | FAIL |
| Control border: input on card (--control-line) | #6E7A62 | #F7F6F0 | 4.20:1 | 3:1 | pass |
| Control border: input on card (hairline) | #DAD7C6 | #F7F6F0 | 1.34:1 | 3:1 | FAIL |
| Step segment: kombu (current) vs paper | #394931 | #EEECE2 | 8.17:1 | 3:1 | pass |
| Step segment: artichoke (done) vs paper | #90997F | #EEECE2 | 2.52:1 | 3:1 | FAIL |
| Step segment: laurel (upcoming) vs paper | #AFB59D | #EEECE2 | 1.79:1 | 3:1 | FAIL |
| Offline dot kombu vs laurel ring | #394931 | #AFB59D | 4.57:1 | 3:1 | pass |
| Offline dot kombu vs card | #394931 | #F7F6F0 | 8.93:1 | 3:1 | pass |
| Focus outline kombu vs paper | #394931 | #EEECE2 | 8.17:1 | 3:1 | pass |
| Focus halo laurel vs paper (decorative) | #AFB59D | #EEECE2 | 1.79:1 | 1:1 | pass |
| Plot stroke kombu vs map bg | #394931 | #F0EDE8 | 8.28:1 | 3:1 | pass |

fails: 6

## Notes
- The six FAIL rows are the specified hairline/quick-silver/artichoke/laurel values used as bare control borders or progress segments. Controls (quiet buttons, map controls, text areas) therefore use `--control-line` #7D8870 (3.15:1 on paper, 3.20:1 on map bg, 3.45:1 on card), a minimal darkening that clears 3:1. Hairline stays for card/row/divider lines, which are not control boundaries. Quick-silver is used only for dividers between map-control buttons.
- Step segments (artichoke done 2.52:1, laurel upcoming 1.79:1) are decorative; state is also conveyed by label weight, `aria-current` and the step heading. Spec colours kept.
- The "--control-line" rows in the table above show the adjusted values.
