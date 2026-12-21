const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = __dirname;
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const jsFiles = ['app-part1.js', 'app-part2.js', 'app-part3.js', 'app-part4.js', 'firebase-init.js', 'pwa.js', 'sw.js'];
const sources = Object.fromEntries(jsFiles.map((file) => [file, fs.readFileSync(path.join(root, file), 'utf8')]));
const allSource = `${html}\n${Object.values(sources).join('\n')}`;

for (const [file, source] of Object.entries(sources)) {
  try {
    new Function(source);
  } catch (error) {
    throw new Error(`${file} has a syntax error: ${error.message}`);
  }
}

const requiredTokens = [
  'function saveCurrentDraft(sectionId)',
  'function scheduleDraftSave(sectionId)',
  'data-action="discard-draft"',
  'clearFormDraft(sectionId)',
  'placeholder="YYYY-MM-DD"',
  'readyForDispatch',
  "label:{ar:'كمية NC', en:'NC Quantity'}",
  'function uploadProfilePicture(file)',
  'async function notifyReportSaved(filename)',
  'Quality & Supply Chain Operations',
  'function recordMatchesSectionFilters(sectionId, record)',
  'data-filter-key="blNumber"',
  'data-filter-key="containerNo"',
  'data-filter-key="truckNo"',
  'data-filter-key="product"',
  'data-filter-key="month"',
  'export-filtered-xlsx',
  'async function shareFilteredPDF(sectionId)',
  'operations-shell',
  'home-shell',
];
for (const token of requiredTokens) {
  if (!allSource.includes(token)) throw new Error(`Missing required token: ${token}`);
}

if (allSource.includes("key:'batchNumber'")) throw new Error('Shipment batch number field should not remain in the schema.');
if (/type=["']date["']/.test(allSource)) throw new Error('Date fields must support manual entry rather than browser date-only controls.');

const part2 = sources['app-part2.js'];
const helperStart = part2.indexOf('function filterDefaults(sectionId)');
const helperEnd = part2.indexOf('/* ---- Professional operations workspace / List view ---- */', helperStart);
if (helperStart < 0 || helperEnd < 0) throw new Error('Unable to locate section filtering helpers.');

const filterContext = {
  state: { sectionFilters: {} },
  asArray: (value) => Array.isArray(value) ? value : [],
  getRecords: () => [],
  LANG: 'ar',
  t: (value) => value,
  recordMonthKey: (record) => String(record?.date || '').slice(0, 7),
};
vm.createContext(filterContext);
vm.runInContext(`${part2.slice(helperStart, helperEnd)}`, filterContext);

filterContext.setSectionFilter('containers', 'blNumber', 'BL-2026');
assert.equal(filterContext.recordMatchesSectionFilters('containers', { blNumber: 'BL-2026-0142', date: '2026-08-13' }), true);
assert.equal(filterContext.recordMatchesSectionFilters('containers', { blNumber: 'BL-2025-0142', date: '2026-08-13' }), false);
filterContext.clearSectionFilters('containers');
filterContext.setSectionFilter('containers', 'containerNo', 'MSCU');
filterContext.setSectionFilter('containers', 'month', '2026-08');
assert.equal(filterContext.recordMatchesSectionFilters('containers', { date: '2026-08-13', containerDetails: [{ containerNo: 'MSCU 8031' }] }), true);

filterContext.clearSectionFilters('trucks');
filterContext.setSectionFilter('trucks', 'truckNo', '2841');
filterContext.setSectionFilter('trucks', 'product', 'سكر');
filterContext.setSectionFilter('trucks', 'month', '2026-08');
assert.equal(filterContext.recordMatchesSectionFilters('trucks', { date: '2026-08-07', truckNo: '2841 د ب ع', products: [{ product: 'سكر أبيض' }] }), true);
assert.equal(filterContext.recordMatchesSectionFilters('trucks', { date: '2026-08-07', truckNo: '2841 د ب ع', products: [{ product: 'دقيق' }] }), false);

filterContext.clearSectionFilters('rebacking');
filterContext.setSectionFilter('rebacking', 'month', '2026-08');
filterContext.setSectionFilter('rebacking', 'product', 'سكر');
assert.equal(filterContext.recordMatchesSectionFilters('rebacking', { date: '2026-08-12', product: 'سكر معاد معالجته' }), true);
assert.equal(filterContext.recordMatchesSectionFilters('rebacking', { date: '2026-07-12', product: 'سكر معاد معالجته' }), false);
assert.equal(filterContext.hasActiveSectionFilters('rebacking'), true);

console.log(`Validated ${jsFiles.length} JavaScript files, required application tokens, and live section-filter logic.`);
