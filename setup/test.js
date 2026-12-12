// Self-tests for the setup page logic in core.js. They mirror the tablet app's own tests
// (SetupCodeTest) so the page and the tablet agree on what is accepted and why.
// Results are listed on test.html; the last line (id="summary") says ALL PASS or N FAILED.
import {
  parseManifest, checkValue, codeJson, packCode, unpackCode, isHomeIpv4, findField, keyFor,
  compressionSupported,
} from './core.js';

// The sample code from the tablet app's test resources.
const SAMPLE_CODE = 'gridwork://setup?d=XYtNC4IwGID_y3u20YIi39vSWaMykXWIiCG5RPyYLK1A_O-Njl2fjxEexjZZD0g96OqhKNsn4HWEMgeEwpb529iK3I3V4MErqwft_AhJKmLJUyUSl1F_QehqTShZzl2VBOrIAscZw80GgwDDEDnHKHJSni9MHcR2J-n_7P9moeRpz2Nn9CdrulrPelPpFqbpNn0B';

const results = [];

function test(name, fn) {
  results.push({ name, fn });
}

function eq(actual, expected, what) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error((what ? what + ': ' : '') + 'expected ' + e + ' but got ' + a);
}

const ip = { kind: 'ip', pattern: null };
const mac = { kind: 'mac', pattern: null };
const txt = { kind: 'text', pattern: null };

// ------------------------------------------------------------------- values

test('IP: malformed addresses are "Not a valid IP address"', () => {
  for (const bad of ['192.168.1.256', '192.168.01.1', '1.2.3', '1.2.3.4.5', 'a.b.c.d', '192.168.1.-1',
    '1..2.3', '1.2.3.4 5', '1.2.3.0004']) {
    eq(checkValue(ip, bad), { error: 'Not a valid IP address' }, bad);
  }
});

test('IP: home addresses are accepted', () => {
  for (const good of ['10.0.0.5', '172.16.4.2', '192.168.1.50', '169.254.3.4', '172.31.0.1']) {
    eq(checkValue(ip, good), { value: good }, good);
  }
});

test('IP: non-home addresses are "Must be a home-network address"', () => {
  for (const bad of ['127.0.0.1', '0.0.0.0', '8.8.8.8', '224.0.0.1', '192.168.1.255', '172.32.0.1',
    '172.15.0.1', '192.168.1.0', '255.255.255.255']) {
    eq(checkValue(ip, bad), { error: 'Must be a home-network address' }, bad);
  }
});

test('IP: isHomeIpv4 rule', () => {
  eq(isHomeIpv4('192.168.1.50'), true);
  eq(isHomeIpv4('8.8.8.8'), false);
  eq(isHomeIpv4('10.0.0'), false);
  eq(isHomeIpv4('10.0.0.01'), false);
});

test('Blank and spaces-only values are left out', () => {
  eq(checkValue(ip, ''), { blank: true });
  eq(checkValue(txt, '   '), { blank: true });
});

test('Values are trimmed', () => {
  eq(checkValue(ip, '  192.168.1.70 '), { value: '192.168.1.70' });
  eq(checkValue(txt, '  abcd '), { value: 'abcd' });
});

test('MAC: dashes and lowercase are normalized to uppercase colons', () => {
  eq(checkValue(mac, 'aa-bb-cc-dd-ee-ff'), { value: 'AA:BB:CC:DD:EE:FF' });
  eq(checkValue(mac, 'aa:bb:cc:dd:ee:ff'), { value: 'AA:BB:CC:DD:EE:FF' });
});

test('MAC: bad forms are "Not a valid MAC address"', () => {
  for (const bad of ['aa:bb-cc:dd-ee:ff', 'aa:bb:cc:dd:ee', 'aabbccddeeff', 'gg:bb:cc:dd:ee:ff',
    'aa:bb:cc:dd:ee:ff:00']) {
    eq(checkValue(mac, bad), { error: 'Not a valid MAC address' }, bad);
  }
});

test('Text: length, hidden characters and spaces', () => {
  eq(checkValue(txt, 'x'.repeat(65)), { error: 'Too long' });
  eq(checkValue(txt, 'x'.repeat(64)).value.length, 64);
  eq(checkValue(txt, 'ab cd'), { error: 'Has spaces' });
  eq(checkValue(txt, 'ab\ncd'), { error: 'Has hidden characters' });
  eq(checkValue(txt, 'ab\u0000cd'), { error: 'Has hidden characters' });
});

test('Pattern: whole value must match', () => {
  const serial = { kind: 'text', pattern: new RegExp('^(?:[A-Za-z0-9]{1,32})$') };
  eq(checkValue(serial, 'ABC123'), { value: 'ABC123' });
  eq(checkValue(serial, 'ab-cd'), { error: 'Not in the right format' });
  eq(checkValue(serial, 'a'.repeat(33)), { error: 'Not in the right format' });
});

// ----------------------------------------------------------------- manifest

const MINI = {
  format: 1, id: 'example.demo', name: 'Demo', version: '1.0.0',
  sections: [{ id: 'main', title: 'Main', fields: [{ key: 'DEMO_IP', label: 'IP', kind: 'ip' }] }],
};

function problemsOf(change) {
  const m = JSON.parse(JSON.stringify(MINI));
  change(m);
  const r = parseManifest(JSON.stringify(m));
  return r.ok ? [] : r.problems;
}

test('Manifest: minimal one is accepted', () => {
  eq(parseManifest(JSON.stringify(MINI)).ok, true);
});

test('Manifest: newer format, bad json and missing parts are refused', () => {
  eq(problemsOf((m) => { m.format = 2; }), ['Needs a newer setup page']);
  eq(parseManifest('nope').problems, ['Not valid JSON']);
  eq(problemsOf((m) => { delete m.name; }), ['Manifest: missing "name"']);
  eq(problemsOf((m) => { m.id = 'Bad'; }), ['Manifest: bad id "Bad"']);
  eq(problemsOf((m) => { m.sections = []; }), ['Manifest needs at least one section']);
});

test('Manifest: kinds, keys and {n} rules', () => {
  eq(problemsOf((m) => { m.sections[0].fields[0].kind = 'url'; }).length > 0, true);
  eq(problemsOf((m) => { m.sections[0].fields[0].key = 'lower'; }).length > 0, true);
  eq(problemsOf((m) => { m.sections[0].fields[0].key = 'A_{n}'; }).length > 0, true);
  eq(problemsOf((m) => { m.sections[0].fields.push({ key: 'DEMO_IP', label: 'Again', kind: 'ip' }); }).length > 0, true);
  eq(problemsOf((m) => {
    m.sections[0].repeat = { max: 3, label: 'Thing {n}' };
    m.sections[0].fields[0].key = 'DEMO_{n}_IP';
  }), []);
  eq(problemsOf((m) => { m.sections[0].repeat = { max: 3, label: 'Thing {n}' }; }).length > 0, true);
  eq(problemsOf((m) => {
    m.sections[0].repeat = { max: 21, label: 'Thing {n}' };
    m.sections[0].fields[0].key = 'DEMO_{n}_IP';
  }).length > 0, true);
});

test('Manifest: pattern must compile and be at most 100 characters', () => {
  eq(problemsOf((m) => { m.sections[0].fields[0].pattern = '['; }).length > 0, true);
  eq(problemsOf((m) => { m.sections[0].fields[0].pattern = 'a'.repeat(101); }).length > 0, true);
  eq(problemsOf((m) => { m.sections[0].fields[0].pattern = '[0-9]+'; }), []);
});

test('Manifest: risky patterns are refused', () => {
  for (const bad of ['(a+)+', '(a|a)*', '(?=a)a', '(?!a)b', '(?<=a)b', '(?<!a)b', '(a)\\1', '(?<x>a)\\k<x>', '(ab){2}', '(ab)?']) {
    eq(problemsOf((m) => { m.sections[0].fields[0].pattern = bad; }).some((x) => x.includes('too complex')), true, bad);
  }
  for (const good of ['[A-Za-z0-9]{1,32}', '[()]+', '(?:ab|cd)', 'a\\)+']) {
    eq(problemsOf((m) => { m.sections[0].fields[0].pattern = good; }), [], good);
  }
});

test('Manifest: unknown properties are ignored', () => {
  eq(problemsOf((m) => { m.future = { a: 1 }; m.sections[0].extra = true; }), []);
});

test('Manifest: the built-in core manifest is valid and keys match', async () => {
  const r = await fetch('../plugins/gridwork.core/deskdash-plugin.json', { cache: 'no-store' });
  const parsed = parseManifest(await r.text());
  eq(parsed.ok, true, 'core manifest');
  const m = parsed.manifest;
  eq(m.id, 'gridwork.core');
  eq(findField(m, 'TUYA_LIGHT2_IP').n, 2);
  eq(findField(m, 'TUYA_LIGHT0_IP'), null);
  eq(findField(m, 'TUYA_LIGHT01_IP'), null);
  eq(findField(m, 'NOT_A_KEY'), null);
  const lights = m.sections.find((s) => s.id === 'lights');
  eq(keyFor(lights.fields[0], lights, 3), 'TUYA_LIGHT3_IP');
  const serial = m.sections[0].fields.find((f) => f.key === 'PRINTER_SERIAL');
  eq(checkValue(serial, 'ab-cd'), { error: 'Not in the right format' });
});

// -------------------------------------------------------------------- codes

test('Code: browser can compress', () => {
  eq(compressionSupported(), true);
});

test('Code: pack then unpack gives identical JSON', async () => {
  const json = codeJson('gridwork.core', { PRINTER_IP: '192.168.1.50', PI_TOKEN: 'héllo ✓' });
  const code = await packCode(json);
  eq(code.startsWith('gridwork://setup?d='), true);
  eq(/^[A-Za-z0-9_-]+$/.test(code.slice('gridwork://setup?d='.length)), true, 'base64url, no padding');
  eq(await unpackCode(code), json);
});

test('Code: JSON has the exact shape and key order', () => {
  eq(codeJson('gridwork.core', { A: 'b' }), '{"format":1,"plugins":[{"id":"gridwork.core","values":{"A":"b"}}]}');
});

test('Code: the tablet app sample unpacks to the expected values', async () => {
  const data = JSON.parse(await unpackCode(SAMPLE_CODE));
  eq(data.format, 1);
  eq(data.plugins.length, 1);
  eq(data.plugins[0].id, 'gridwork.core');
  const v = data.plugins[0].values;
  eq(v.PRINTER_IP, '192.168.1.50');
  eq(v.PC_MAC, 'AA:BB:CC:DD:EE:FF');
  eq(v.TUYA_LIGHT1_IP, '192.168.1.90');
  eq(v.PI_TOKEN, 'example-token');
});

// ------------------------------------------------------------------- runner

async function run() {
  const list = document.getElementById('results');
  let failed = 0;
  for (const t of results) {
    const li = document.createElement('li');
    try {
      await t.fn();
      li.textContent = 'PASS  ' + t.name;
    } catch (e) {
      failed++;
      li.textContent = 'FAIL  ' + t.name + ' - ' + (e && e.message ? e.message : e);
    }
    list.append(li);
  }
  const summary = document.getElementById('summary');
  summary.textContent = failed === 0 ? 'ALL PASS' : failed + ' FAILED';
  summary.classList.toggle('error', failed !== 0);
}

run();
