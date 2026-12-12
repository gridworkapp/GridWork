// The pure logic behind the GridWork setup page: no page elements here, so it can also be
// tested (see test.html). It does three jobs:
//   1. checks a plugin manifest (deskdash-plugin.json) with the same rules the tablet app uses,
//   2. checks one typed value (IP, MAC or text) and gives the same plain-English reason the
//      tablet would give,
//   3. packs values into a setup code (and unpacks one, for the tests).
//
// Setup code format: gridwork://setup?d=<data>
//   data = base64url (no padding) of raw DEFLATE of UTF-8 JSON
//   {"format":1,"plugins":[{"id":"gridwork.core","values":{"PRINTER_IP":"192.168.1.50"}}]}
//
// Nothing in this file touches the network, storage or the page.

export const FORMAT = 1;
export const CODE_PREFIX = 'gridwork://setup?d=';
export const MAX_VALUE_CHARS = 64;
const MAX_PATTERN = 100;
const N = '{n}';

const ID_RE = /^[a-z0-9]+(\.[a-z0-9-]+)+$/;
const SECTION_RE = /^[a-z0-9-]+$/;
const KEY_RE = /^[A-Z][A-Z0-9_]*$/;
const MAC_RE = /^[0-9A-Fa-f]{2}([:-])[0-9A-Fa-f]{2}(\1[0-9A-Fa-f]{2}){4}$/;

// ---------------------------------------------------------------- manifest

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// Reads a string property. A required one must be present and not blank. Returns null if absent.
function text(o, name, place, problems, required) {
  const v = o[name];
  if (v === undefined || v === null) {
    if (required) problems.push(place + ': missing "' + name + '"');
    return null;
  }
  if (typeof v !== 'string') {
    problems.push(place + ': "' + name + '" must be text');
    return null;
  }
  if (v.trim() === '') {
    if (required) problems.push(place + ': "' + name + '" is blank');
    return null;
  }
  return v;
}

function flag(o, name, place, problems) {
  const v = o[name];
  if (v === undefined || v === null) return false;
  if (typeof v === 'boolean') return v;
  problems.push(place + ': "' + name + '" must be true or false');
  return false;
}

/**
 * Checks manifest JSON text. Never throws.
 * Returns {ok:true, manifest} or {ok:false, problems:[...]}.
 */
export function parseManifest(jsonText) {
  let root;
  try {
    root = JSON.parse(jsonText);
  } catch (e) {
    return { ok: false, problems: ['Not valid JSON'] };
  }
  if (!isObject(root)) return { ok: false, problems: ['Not valid JSON'] };
  const problems = [];

  const format = root.format;
  if (!Number.isInteger(format)) {
    problems.push('Missing or invalid "format"');
  } else if (format > 1) {
    problems.push('Needs a newer setup page');
  } else if (format !== 1) {
    problems.push('Unknown format ' + format);
  }

  const id = text(root, 'id', 'Manifest', problems, true);
  if (id !== null && !ID_RE.test(id)) problems.push('Manifest: bad id "' + id + '"');
  const name = text(root, 'name', 'Manifest', problems, true);
  const version = text(root, 'version', 'Manifest', problems, true);
  const description = text(root, 'description', 'Manifest', problems, false);

  const dependsOn = [];
  if (root.dependsOn !== undefined && root.dependsOn !== null) {
    if (!Array.isArray(root.dependsOn)) {
      problems.push('Manifest: "dependsOn" must be a list');
    } else {
      root.dependsOn.forEach((dep, i) => {
        if (typeof dep !== 'string' || !ID_RE.test(dep)) problems.push('Manifest: bad dependency #' + (i + 1));
        else if (dep === id) problems.push('Manifest: cannot depend on itself');
        else dependsOn.push(dep);
      });
    }
  }

  const setup = [];
  if (root.setup !== undefined && root.setup !== null) {
    if (!Array.isArray(root.setup)) {
      problems.push('Manifest: "setup" must be a list');
    } else {
      root.setup.forEach((o, i) => {
        const place = 'Setup step ' + (i + 1);
        if (!isObject(o)) {
          problems.push(place + ': must be an object');
          return;
        }
        const title = text(o, 'title', place, problems, false);
        const body = text(o, 'text', place, problems, true);
        if (body !== null) setup.push({ title: title || '', text: body });
      });
    }
  }

  const sections = [];
  const seenSections = new Set();
  const seenKeys = new Set();
  if (!Array.isArray(root.sections) || root.sections.length === 0) {
    problems.push('Manifest needs at least one section');
  } else {
    root.sections.forEach((o, i) => {
      if (!isObject(o)) {
        problems.push('Section #' + (i + 1) + ': must be an object');
        return;
      }
      const s = parseSection(o, i, seenSections, seenKeys, problems);
      if (s) sections.push(s);
    });
  }

  if (problems.length > 0 || id === null || name === null || version === null) {
    return { ok: false, problems: problems.length ? problems : ['Manifest is incomplete'] };
  }
  return { ok: true, manifest: { format, id, name, version, description, dependsOn, setup, sections } };
}

function parseSection(o, index, seenSections, seenKeys, problems) {
  const sid = text(o, 'id', 'Section #' + (index + 1), problems, true);
  const place = sid !== null ? 'Section "' + sid + '"' : 'Section #' + (index + 1);
  if (sid !== null) {
    if (!SECTION_RE.test(sid)) problems.push(place + ': bad id');
    if (seenSections.has(sid)) problems.push(place + ': id used twice');
    seenSections.add(sid);
  }
  const title = text(o, 'title', place, problems, true);
  const help = text(o, 'help', place, problems, false);

  let repeat = null;
  const isRepeat = o.repeat !== undefined && o.repeat !== null;
  if (isRepeat) {
    if (!isObject(o.repeat)) {
      problems.push(place + ': "repeat" must be an object');
    } else {
      const max = o.repeat.max;
      const label = text(o.repeat, 'label', place + ' repeat', problems, true);
      const maxOk = Number.isInteger(max) && max >= 1 && max <= 20;
      if (!maxOk) problems.push(place + ': repeat max must be 1 to 20');
      if (label !== null && !label.includes(N)) problems.push(place + ': repeat label needs ' + N);
      if (maxOk && label !== null && label.includes(N)) repeat = { max, label };
    }
  }

  const fields = [];
  if (!Array.isArray(o.fields) || o.fields.length === 0) {
    problems.push(place + ': needs at least one field');
  } else {
    o.fields.forEach((f, j) => {
      if (!isObject(f)) {
        problems.push(place + ': field #' + (j + 1) + ' must be an object');
        return;
      }
      const field = parseField(f, j, place, isRepeat, seenKeys, problems);
      if (field) fields.push(field);
    });
  }

  if (sid === null || title === null) return null;
  return { id: sid, title, help, repeat, fields };
}

// Refuses expressions that could make a browser hang (ReDoS): backreferences, lookaround and a
// repeated group such as (a+)+. Simple classes and counts like [A-Za-z0-9]{1,32} stay fine.
// The tablet app applies the same rule (PluginManifest.kt).
export function isComplexPattern(p) {
  let inClass = false;
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '\\') {
      const nx = p[i + 1];
      if (!inClass && nx !== undefined && ((nx >= '1' && nx <= '9') || (nx === 'k' && p[i + 2] === '<'))) return true;
      i++;
      continue;
    }
    if (inClass) {
      if (c === ']') inClass = false;
      continue;
    }
    if (c === '[') {
      inClass = true;
    } else if (c === '(' && p[i + 1] === '?') {
      const rest = p.slice(i + 2, i + 4);
      if (rest[0] === '=' || rest[0] === '!' || rest === '<=' || rest === '<!') return true;
    } else if (c === ')') {
      const nx = p[i + 1];
      if (nx === '*' || nx === '+' || nx === '?' || nx === '{') return true;
    }
  }
  return false;
}

function parseField(f, index, sectionPlace, inRepeat, seenKeys, problems) {
  const key = text(f, 'key', sectionPlace + ': field #' + (index + 1), problems, true);
  const place = sectionPlace + ': field "' + (key !== null ? key : '#' + (index + 1)) + '"';
  if (key !== null) {
    const count = key.split(N).length - 1;
    if (inRepeat) {
      if (count !== 1) problems.push(place + ': key must contain ' + N + ' exactly once');
      else if (!KEY_RE.test(key.replace(N, '1'))) problems.push(place + ': bad key');
    } else if (count > 0) {
      problems.push(place + ': ' + N + ' is only allowed in repeat sections');
    } else if (!KEY_RE.test(key)) {
      problems.push(place + ': bad key');
    }
    if (seenKeys.has(key)) problems.push(place + ': key used twice');
    seenKeys.add(key);
  }
  const label = text(f, 'label', place, problems, true);

  const kindText = text(f, 'kind', place, problems, true);
  let kind = null;
  if (kindText !== null) {
    if (kindText === 'ip' || kindText === 'mac' || kindText === 'text') kind = kindText;
    else problems.push(place + ': unknown kind "' + kindText + '"');
  }
  const secret = flag(f, 'secret', place, problems);
  const required = flag(f, 'required', place, problems);
  const help = text(f, 'help', place, problems, false);
  const example = text(f, 'example', place, problems, false);

  let pattern = null;
  const patternText = text(f, 'pattern', place, problems, false);
  if (patternText !== null) {
    if (patternText.length > MAX_PATTERN) {
      problems.push(place + ': "pattern" is longer than ' + MAX_PATTERN + ' characters');
    } else if (isComplexPattern(patternText)) {
      problems.push(place + ': "pattern" is too complex');
    } else {
      try {
        // Whole-value match, like the tablet.
        pattern = new RegExp('^(?:' + patternText + ')$');
      } catch (e) {
        problems.push(place + ': "pattern" is not a valid expression');
      }
    }
  }

  if (key === null || label === null || kind === null) return null;
  return { key, label, kind, secret, required, help, example, pattern };
}

/** The saved key for repeat row number n (1, 2...) of a field. Fixed keys come back unchanged. */
export function keyFor(field, section, n) {
  return section.repeat ? field.key.replace(N, String(n)) : field.key;
}

/**
 * Finds the field that owns a saved key, like the tablet does. For repeat sections the number
 * must be digits only with no leading zero. Returns {section, field, n} or null.
 */
export function findField(manifest, key) {
  for (const section of manifest.sections) {
    for (const field of section.fields) {
      if (!section.repeat) {
        if (field.key === key) return { section, field, n: null };
      } else {
        const at = field.key.indexOf(N);
        if (at < 0) continue;
        const prefix = field.key.slice(0, at);
        const suffix = field.key.slice(at + N.length);
        if (key.length <= prefix.length + suffix.length) continue;
        if (!key.startsWith(prefix) || !key.endsWith(suffix)) continue;
        const digits = key.slice(prefix.length, key.length - suffix.length);
        if (digits[0] === '0' || !/^[0-9]+$/.test(digits)) continue;
        const n = Number(digits);
        if (!Number.isSafeInteger(n)) continue;
        return { section, field, n };
      }
    }
  }
  return null;
}

// ------------------------------------------------------------------ values

// Dotted IPv4 with no leading zeros and each part 0-255. Returns the four numbers or null.
function ipParts(s) {
  const parts = s.split('.');
  if (parts.length !== 4) return null;
  const nums = [];
  for (const p of parts) {
    if (p.length < 1 || p.length > 3 || !/^[0-9]+$/.test(p) || (p.length > 1 && p[0] === '0')) return null;
    const v = Number(p);
    if (v > 255) return null;
    nums.push(v);
  }
  return nums;
}

export function isIpv4(s) {
  return ipParts(s) !== null;
}

/** True only for a usable home-network IPv4 address (private or link-local, not .0 or .255). */
export function isHomeIpv4(s) {
  const p = ipParts(s);
  if (!p) return false;
  if (p[3] === 0 || p[3] === 255) return false;
  if (p[0] === 10) return true;
  if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
  if (p[0] === 192 && p[1] === 168) return true;
  if (p[0] === 169 && p[1] === 254) return true;
  return false;
}

// Same as Java's Character.isISOControl: U+0000-001F and U+007F-009F.
function hasControl(s) {
  return /[\u0000-\u001F\u007F-\u009F]/.test(s);
}

/**
 * Checks one typed value for a field.
 * Returns {blank:true} for empty input (left out of the code), {value} when good, or {error}.
 */
export function checkValue(field, raw) {
  const value = String(raw).trim();
  if (value === '') return { blank: true };
  let fixed = value;
  let error = null;
  if (field.kind === 'ip') {
    if (!isIpv4(value)) error = 'Not a valid IP address';
    else if (!isHomeIpv4(value)) error = 'Must be a home-network address';
  } else if (field.kind === 'mac') {
    if (MAC_RE.test(value)) fixed = value.replace(/-/g, ':').toUpperCase();
    else error = 'Not a valid MAC address';
  } else {
    if (value.length > MAX_VALUE_CHARS) error = 'Too long';
    else if (hasControl(value)) error = 'Has hidden characters';
    else if (/\s/.test(value)) error = 'Has spaces';
  }
  if (error === null && field.pattern && !field.pattern.test(fixed)) error = 'Not in the right format';
  if (error !== null) return { error };
  return { value: fixed };
}

// -------------------------------------------------------------------- code

/** The JSON text for one plugin: values is an object of key -> checked value. */
export function codeJson(pluginId, values) {
  return JSON.stringify({ format: FORMAT, plugins: [{ id: pluginId, values }] });
}

export function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(s) {
  let b = s.replace(/-/g, '+').replace(/_/g, '/');
  while (b.length % 4 !== 0) b += '=';
  const bin = atob(b);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function compressionSupported() {
  return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
}

async function pipeBytes(bytes, stream) {
  const writer = stream.writable.getWriter();
  writer.write(bytes).catch(() => {});
  writer.close().catch(() => {});
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

/** Builds the full setup code text from the JSON text. */
export async function packCode(json) {
  const raw = new TextEncoder().encode(json);
  const packed = await pipeBytes(raw, new CompressionStream('deflate-raw'));
  return CODE_PREFIX + toBase64Url(packed);
}

/** Reads a setup code back into its JSON text (used by the tests). Throws if damaged. */
export async function unpackCode(code) {
  const s = code.trim();
  if (!s.startsWith(CODE_PREFIX)) throw new Error('Not a setup code');
  const data = s.slice(CODE_PREFIX.length).split('&')[0];
  const bytes = await pipeBytes(fromBase64Url(data), new DecompressionStream('deflate-raw'));
  return new TextDecoder().decode(bytes);
}
