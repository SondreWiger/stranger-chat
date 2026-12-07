const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const root = process.argv[2];
const jobs = [
  ['logo/icon.svg', [[512,'logo/icon-512.png'],[1024,'logo/icon-1024.png'],[128,'logo/icon-128.png']]],
  ['logo/avatar.svg', [[512,'logo/avatar-512.png'],[1024,'logo/avatar-1024.png']]],
  ['logo/icon-dark.svg', [[512,'logo/icon-dark-512.png']]],
  ['logo/mark.svg', [[512,'logo/mark-512.png']]],
  ['logo/logo-horizontal.svg', [[2,'logo/logo-horizontal.png']]],
  ['logo/logo-horizontal-white.svg', [[2,'logo/logo-horizontal-white.png']]],
  ['discord/server-banner.svg', [[1,'discord/server-banner-960x540.png'],[2,'discord/server-banner-1920x1080.png']]],
  ['discord/invite-splash.svg', [[1,'discord/invite-splash-1920x1080.png']]],
  ['discord/bot-profile-banner.svg', [[1,'discord/bot-profile-banner-680x240.png'],[2,'discord/bot-profile-banner-1360x480.png']]],
  ['discord/social-preview.svg', [[1,'discord/social-preview-1200x630.png']]],
];
(async () => {
  const b = await chromium.launch();
  for (const [src, outs] of jobs) {
    const s = fs.readFileSync(path.join(root, src), 'utf8');
    const w = +s.match(/width="(\d+)"/)[1], h = +s.match(/height="(\d+)"/)[1];
    for (const [k, out] of outs) {
      // k > 8 means a target pixel width for square icons, else a scale factor
      const scale = k > 8 ? k / w : k;
      const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
      await p.setContent(`<html><body style="margin:0;background:transparent">${s}</body></html>`);
      await p.screenshot({ path: path.join(root, out), omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
      await p.close();
    }
  }
  await b.close();
})();
