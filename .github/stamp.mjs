// Writes a release into docs/index.html. Usage: node .github/stamp.mjs release.json [mark for site.css and site.js]
import { readFileSync, writeFileSync } from 'node:fs';

const PAGE = new URL('../docs/index.html', import.meta.url);
const KINDS = { setup: /-setup\.exe$/, msi: /\.msi$/, portable: /-portable\.zip$/, sums: /^SHA256SUMS\.txt$/ };
const release = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const mark = process.argv[3] ?? release.tag_name;
let page = readFileSync(PAGE, 'utf8');

const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
/** Every part has to be found. A page that is half new must not be published. */
function put(what, pattern, make) {
  let found = 0;
  page = page.replace(pattern, (...m) => (found++, make(...m)));
  if (!found) throw new Error(`docs/index.html has no place for ${what}`);
}

for (const [kind, name] of Object.entries(KINDS)) {
  const file = release.assets.find((a) => name.test(a.name));
  if (!file) throw new Error(`${release.tag_name} has no file for ${kind}`);
  put(`the link of ${kind}`, new RegExp(`(data-file="${kind}" href=")[^"]*`, 'g'), (_, a) => a + escape(file.browser_download_url));
  if (kind !== 'sums') put(`the size of ${kind}`, new RegExp(`(data-size="${kind}">)[^<]*`, 'g'), (_, a) => `${a}${(file.size / 1e6).toFixed(1)} MB`);
}
put('the version', /(data-version>)[^<]*/g, (_, a) => a + escape(release.tag_name.replace(/^v/, '')));
const day = new Date(release.published_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
put('the date', /(<time data-date datetime=")[^"]*(">)[^<]*/, (_, a, b) => a + release.published_at + b + day);
put('the page of the release', /(data-release href=")[^"]*/, (_, a) => a + escape(release.html_url));
put('the mark', /(site\.(?:css|js)\?v=)[^"]*/g, (_, a) => a + escape(mark));

const notes = (release.body ?? '').split(/\r?\n/).filter((l) => /^[-*] /.test(l)).slice(0, 5)
  .map((l) => escape(l.slice(2)).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`(.+?)`/g, '<code>$1</code>'));
if (notes.length) put('the notes', /(<ul data-notes>).*?(<\/ul>)/s, (_, a, b) => `${a}\n${notes.map((n) => `        <li>${n}</li>\n`).join('')}      ${b}`);

writeFileSync(PAGE, page);
console.log(`The page names ${release.tag_name} of ${day}.`);
