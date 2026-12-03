// Upload JSON check on verify.html. Usage: node scripts/upload-check.mjs <origin> <basePath> [shotPrefix]
// PW_CHANNEL=chrome uses installed Chrome. Mobile emulation 390x844 touch.
import { chromium } from "playwright";
const [origin, base, prefix] = [process.argv[2], process.argv[3], process.argv[4]];
const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const out = { errors: [] };
for (const [w, h] of [[390, 844], [390, 700], [320, 640]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => out.errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && out.errors.push(m.text()));
  await page.goto(origin + base + "verify.html");
  await page.waitForSelector("#btn-upload");
  const hit = await page.evaluate(() => { const e = document.querySelector("#btn-upload"); const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e === t; });
  const r = { hit };
  if (prefix && w === 390 && h === 844) await page.screenshot({ path: `evidence/design/${prefix}-empty-390.png` });
  for (const round of ["first", "afterAnother"]) {
    const [fc] = await Promise.all([page.waitForEvent("filechooser", { timeout: 3000 }).catch(() => null), page.tap("#btn-upload")]);
    r[round + "Chooser"] = !!fc;
    if (fc) {
      await fc.setFiles("public/demo/sample-passport.json");
      await page.waitForSelector("#verify-result:not(.hidden)", { timeout: 5000 }).catch(() => {});
      r[round + "Result"] = await page.textContent("#verify-status");
      if (prefix && w === 390 && h === 844 && round === "first") await page.screenshot({ path: `evidence/design/${prefix}-after-file-390.png` });
      await page.tap("#btn-verify-another");
    }
  }
  out[`${w}x${h}`] = r;
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
await b.close();
