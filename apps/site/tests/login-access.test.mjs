import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../scripts/serve.mjs';

// Temporary (2026-12-09): the beta tunnel is down, so Masuk and Daftar point to the on-page outage notice.
// Restore the https://beta.sentrapedia.com/sign-in and /sign-up expectations when the beta is back.
test('desktop and mobile menus send Masuk and Daftar to the beta outage notice', async () => {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const html = await (await fetch(`http://127.0.0.1:${server.address().port}/`)).text();
    const desktop = html.slice(html.indexOf('<header '), html.indexOf('</header>'));
    const mobile = html.slice(html.indexOf('<div id="mobile-menu"'), html.indexOf('<div id="awwwards"'));
    const desktopNavigation = desktop.match(/<ul id="menu-main-menu-de"[\s\S]*?<\/ul>/)?.[0] ?? '';
    assert.match(desktopNavigation, /<li\b[^>]*class="menu-item"[^>]*><a href="#beta-status">Masuk<\/a><\/li>/, 'login belongs to the same primary menu as the other navigation entries');
    assert.match(html, /<div class="wip-notice" id="beta-status" role="status">Beta sedang dalam perbaikan/, 'the links land on a visible outage notice');
    for (const menu of [desktop, mobile]) {
      const links = [...menu.matchAll(/<a\b([^>]*)>Masuk<\/a>/g)];
      assert.equal(links.length, 1, 'each navigation has exactly one login entry');
      assert.match(links[0][1], /href="#beta-status"/);
      assert.doesNotMatch(links[0][1], /target=|onclick=/, 'login uses ordinary same-tab navigation');
      const requests = [...menu.matchAll(/<a\b([^>]*)>Daftar<\/a>/g)];
      assert.equal(requests.length, 1, 'each navigation has one user registration entry');
      assert.match(requests[0][1], /href="#beta-status"/);
      assert.doesNotMatch(requests[0][1], /target=|onclick=/);
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
});
