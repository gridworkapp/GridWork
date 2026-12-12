// The GridWork setup page itself: loads a plugin manifest, draws the form, checks each value as
// it is typed, and shows the setup code as a QR that is blurred until the person holds a button.
//
// Privacy: the only network request is the one that loads the manifest. Nothing typed is sent
// anywhere, saved in storage, or written back into the page address.
// Safety: a plugin from another repository gets a permanent warning banner, values filled in from
// the link are marked "check this", the QR is only painted while shown (tap, then it hides itself
// after 30 seconds), and everything is wiped when the page is left.
// The checking and packing rules live in core.js (shared with the self-tests in test.html).
import {
  parseManifest, checkValue, findField, keyFor, codeJson, packCode, compressionSupported,
} from './core.js';

const CORE_MANIFEST = '../plugins/gridwork.core/deskdash-plugin.json';
const MAX_MANIFEST_CHARS = 100000;
const MAX_PREFILL_CHARS = 200;
const SHOW_SECONDS = 30;
const REPO_RE = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const REF_RE = /^[A-Za-z0-9._/-]{1,100}$/;

const $ = (id) => document.getElementById(id);

let manifest = null;
// rows[sectionId] = list of {fieldKey: typed text}; one entry per visible row (non-repeat: one).
const rows = {};
// Every input on the page, so it can be re-checked: {input, err, field, section, rowIndex}.
let controls = [];
let nextId = 1;
// The packed setup text for the current values. Kept here (not on the canvas) so nothing real is
// painted while the code is hidden.
let currentCode = null;
// Values that came from the link and haven't been edited: marks.get(rowValues) = Set of field keys.
let marks = new WeakMap();

// ------------------------------------------------------------------ loading

function showError(message) {
  const s = $('status');
  s.textContent = message;
  s.classList.add('error');
  s.hidden = false;
}

function manifestUrl() {
  const q = new URLSearchParams(location.search);
  const plugin = q.get('plugin');
  if (plugin === null) return { url: CORE_MANIFEST, external: false };
  if (!REPO_RE.test(plugin) || plugin.split('/')[1] === '.' || plugin.split('/')[1] === '..') {
    return { error: 'That plugin link is not valid. It should look like ?plugin=owner/repo' };
  }
  const ref = q.get('ref') === null ? 'HEAD' : q.get('ref');
  // No empty, "." or ".." parts, so a branch name can never climb out of the repository.
  const badRef = !REF_RE.test(ref) || ref.split('/').some((p) => p === '' || p === '.' || p === '..');
  if (badRef) return { error: 'That version (ref) is not valid.' };
  return {
    url: 'https://raw.githubusercontent.com/' + plugin + '/' + ref + '/deskdash-plugin.json',
    external: true,
    plugin,
    ref: q.get('ref') === null ? 'default branch' : ref,
  };
}

async function load() {
  if (!compressionSupported()) {
    showError('This browser is too old. Please use a recent version of Chrome, Edge, Safari or Firefox.');
    return;
  }
  const where = manifestUrl();
  if (where.error) {
    showError(where.error);
    return;
  }
  let body;
  try {
    const r = await fetch(where.url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (r.redirected) {
      showError('Could not load the plugin (it was redirected).');
      return;
    }
    if (!r.ok) {
      showError(r.status === 404 ? 'No deskdash-plugin.json was found for that plugin.' : 'Could not load the plugin (error ' + r.status + ').');
      return;
    }
    const declared = Number(r.headers.get('content-length'));
    if (declared > MAX_MANIFEST_CHARS) {
      showError('That plugin file is too big.');
      return;
    }
    body = await readLimited(r);
    if (body === null) {
      showError('That plugin file is too big.');
      return;
    }
  } catch (e) {
    showError('Could not load the plugin. Check your connection and try again.');
    return;
  }
  if (body.length > MAX_MANIFEST_CHARS) {
    showError('That plugin file is too big.');
    return;
  }
  const result = parseManifest(body);
  if (!result.ok) {
    showError('This plugin file has problems: ' + result.problems.slice(0, 5).join('; '));
    return;
  }
  if (where.external && (result.manifest.id === 'gridwork.core' || result.manifest.id.startsWith('gridwork.'))) {
    showError('That plugin may not use a gridwork. id.');
    return;
  }
  manifest = result.manifest;
  start(where);
}

// Reads the response in chunks and gives up (null) once it passes the size limit.
async function readLimited(r) {
  if (!r.body) {
    const t = await r.text();
    return t.length > MAX_MANIFEST_CHARS ? null : t;
  }
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_MANIFEST_CHARS) {
      try { await reader.cancel(); } catch (e) { /* already closed */ }
      return null;
    }
    out += decoder.decode(value, { stream: true });
  }
  return out + decoder.decode();
}

// -------------------------------------------------------------------- build

function start(where) {
  if (where.external) {
    $('origin-banner').textContent = 'This form comes from github.com/' + where.plugin + ' (' + where.ref
      + '), not from GridWork. Never send these values to anyone \u2014 only show the code to your tablet.';
    $('origin-banner').hidden = false;
  }
  document.title = manifest.name + ' - GridWork setup';
  $('plugin-name').textContent = manifest.name;
  const v = $('plugin-version');
  v.textContent = 'Version ' + manifest.version;
  v.hidden = false;
  if (manifest.description) {
    $('plugin-desc').textContent = manifest.description;
    $('plugin-desc').hidden = false;
  }
  if (manifest.dependsOn.length > 0) {
    $('plugin-deps').textContent = 'Also needs: ' + manifest.dependsOn.join(', ');
    $('plugin-deps').hidden = false;
  }
  if (manifest.setup.length > 0) {
    const ol = $('steps');
    for (const step of manifest.setup) {
      const li = document.createElement('li');
      if (step.title) {
        const b = document.createElement('strong');
        b.textContent = step.title;
        li.append(b, document.createTextNode(' - '));
      }
      li.append(document.createTextNode(step.text));
      ol.append(li);
    }
    ol.hidden = false;
  }

  for (const section of manifest.sections) rows[section.id] = [{}];
  applyHashValues();
  renderForm();
  $('status').hidden = true;
  $('layout').hidden = false;
  refresh();
}

// Values may be pre-filled from the address hash (#KEY=value&...). Secret and unknown keys are
// ignored, and nothing is ever written back to the address.
function applyHashValues() {
  const hash = location.hash.startsWith('#') ? location.hash.slice(1) : '';
  if (!hash) return;
  let params;
  try {
    params = new URLSearchParams(hash);
  } catch (e) {
    return;
  }
  for (const [key, val] of params) {
    const m = findField(manifest, key);
    if (!m || m.field.secret) continue;
    const list = rows[m.section.id];
    if (m.section.repeat) {
      if (m.n < 1 || m.n > m.section.repeat.max) continue;
      while (list.length < m.n) list.push({});
      setPrefill(list[m.n - 1], m.field.key, val);
    } else {
      setPrefill(list[0], m.field.key, val);
    }
  }
}

function setPrefill(rowValues, key, val) {
  rowValues[key] = val.slice(0, MAX_PREFILL_CHARS);
  if (!marks.has(rowValues)) marks.set(rowValues, new Set());
  marks.get(rowValues).add(key);
}

function renderForm() {
  const form = $('form');
  form.replaceChildren();
  controls = [];
  for (const section of manifest.sections) form.append(buildSection(section));
}

function buildSection(section) {
  const card = document.createElement('section');
  card.className = 'card';
  const h = document.createElement('h2');
  h.textContent = section.title;
  card.append(h);
  if (section.help) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = section.help;
    card.append(p);
  }

  const list = rows[section.id];
  list.forEach((rowValues, rowIndex) => {
    const row = document.createElement('div');
    row.className = 'row';
    if (section.repeat) {
      const t = document.createElement('p');
      t.className = 'row-title';
      t.textContent = section.repeat.label.replace('{n}', String(rowIndex + 1));
      row.append(t);
    }
    for (const field of section.fields) row.append(buildField(section, field, rowIndex, rowValues));
    if (section.repeat && rowIndex > 0) {
      const tools = document.createElement('div');
      tools.className = 'row-tools';
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'btn small';
      rm.textContent = 'Remove';
      rm.addEventListener('click', () => {
        list.splice(rowIndex, 1);
        renderForm();
        refresh();
      });
      tools.append(rm);
      row.append(tools);
    }
    card.append(row);
  });

  if (section.repeat) {
    const tools = document.createElement('div');
    tools.className = 'row-tools';
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'btn';
    add.textContent = 'Add another';
    add.disabled = list.length >= section.repeat.max;
    add.addEventListener('click', () => {
      if (list.length >= section.repeat.max) return;
      list.push({});
      renderForm();
      refresh();
    });
    tools.append(add);
    card.append(tools);
    const note = document.createElement('p');
    note.className = 'help';
    note.textContent = 'The tablet only fills in the ' + section.title.toLowerCase() + ' it already knows about.';
    card.append(note);
  }
  return card;
}

function buildField(section, field, rowIndex, rowValues) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const id = 'f' + nextId++;

  const label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = field.label + (field.required ? ' (required)' : '');
  wrap.append(label);

  const input = document.createElement('input');
  input.id = id;
  input.type = field.secret ? 'password' : 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('autocorrect', 'off');
  if (field.example) input.placeholder = field.example; // a hint only, never the value
  input.value = rowValues[field.key] || '';

  const line = document.createElement('div');
  line.className = 'input-line';
  line.append(input);
  if (field.secret) {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'btn';
    toggle.textContent = 'Show';
    toggle.setAttribute('aria-pressed', 'false');
    toggle.addEventListener('click', () => {
      const showing = input.type === 'password';
      input.type = showing ? 'text' : 'password';
      toggle.textContent = showing ? 'Hide' : 'Show';
      toggle.setAttribute('aria-pressed', String(showing));
    });
    line.append(toggle);
  }
  wrap.append(line);

  if (field.help) {
    const help = document.createElement('div');
    help.className = 'help';
    help.textContent = field.help;
    wrap.append(help);
  }
  let note = null;
  if (marks.has(rowValues) && marks.get(rowValues).has(field.key)) {
    note = document.createElement('div');
    note.className = 'help prefill';
    note.textContent = 'Filled in from the link \u2014 check this';
    wrap.append(note);
  }
  const err = document.createElement('div');
  err.className = 'err';
  err.setAttribute('aria-live', 'polite');
  wrap.append(err);

  input.addEventListener('input', () => {
    rowValues[field.key] = input.value;
    const set = marks.get(rowValues);
    if (set) set.delete(field.key);
    if (note) {
      note.remove();
      note = null;
    }
    refresh();
  });
  controls.push({ input, err, field, section, rowIndex, rowValues });
  return wrap;
}

// -------------------------------------------------------------- live checks

// Checks every box, shows reasons, and returns the good values in code order.
function collectValues() {
  for (const c of controls) {
    const r = checkValue(c.field, c.input.value);
    c.err.textContent = r.error || '';
    c.input.classList.toggle('bad', Boolean(r.error));
    c.input.classList.toggle('good', Boolean(r.value));
  }
  const values = {};
  for (const section of manifest.sections) {
    rows[section.id].forEach((rowValues, rowIndex) => {
      for (const field of section.fields) {
        const r = checkValue(field, rowValues[field.key] || '');
        if (r.value !== undefined) values[keyFor(field, section, rowIndex + 1)] = r.value;
      }
    });
  }
  return values;
}

let drawToken = 0;
let showing = false;
let timerId = null;
let deadline = 0;

function refresh() {
  const values = collectValues();
  const count = Object.keys(values).length;
  $('summary').textContent = count === 1 ? '1 setting in this code' : count + ' settings in this code';
  updatePrefillList();
  drawCode(values, count);
}

// Lists the boxes that were filled in from the link and not yet touched.
function updatePrefillList() {
  const box = $('prefill-list');
  const labels = [];
  for (const c of controls) {
    const set = marks.get(c.rowValues);
    if (set && set.has(c.field.key)) labels.push(c.field.label);
  }
  if (labels.length === 0) {
    box.hidden = true;
    box.textContent = '';
    return;
  }
  box.textContent = 'Check these filled-in values: ' + labels.join(', ');
  box.hidden = false;
}

// Works out the packed text. Nothing is painted here; paint happens only in show() (or while shown).
async function drawCode(values, count) {
  const token = ++drawToken;
  const hold = $('hold');
  const note = $('qr-note');
  if (count === 0) {
    currentCode = null;
    hold.disabled = true;
    note.textContent = 'Fill in at least one setting to make a code.';
    hide();
    return;
  }
  let code;
  try {
    code = await packCode(codeJson(manifest.id, values));
  } catch (e) {
    if (token !== drawToken) return;
    currentCode = null;
    hold.disabled = true;
    note.textContent = 'This browser is too old.';
    hide();
    return;
  }
  if (token !== drawToken) return; // a newer edit already replaced this one
  try {
    buildQr(code); // only checks that it fits; nothing is drawn
  } catch (e) {
    currentCode = null;
    hold.disabled = true;
    note.textContent = 'Too much data for one code. Leave some settings blank.';
    hide();
    return;
  }
  currentCode = code;
  hold.disabled = false;
  note.textContent = '';
  if (showing) paintQr($('qr'), currentCode);
}

function clearCanvas(canvas) {
  canvas.width = 320;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function buildQr(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr;
}

// Dark squares on white with a 4-square white border, at least 320 px wide.
function paintQr(canvas, text) {
  const qr = buildQr(text);
  const modules = qr.getModuleCount();
  const quiet = 4;
  const cell = Math.max(4, Math.ceil(320 / (modules + quiet * 2)));
  const size = (modules + quiet * 2) * cell;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#000000';
  for (let r = 0; r < modules; r++) {
    for (let c = 0; c < modules; c++) {
      if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
    }
  }
}

// ------------------------------------------------------- tap to show, timer to hide

function show() {
  if ($('hold').disabled || currentCode === null) return;
  try {
    paintQr($('qr'), currentCode);
  } catch (e) {
    return;
  }
  showing = true;
  $('qr').classList.remove('blurred');
  $('qr-cover').classList.remove('on');
  $('hold').textContent = 'Hide code';
  deadline = Date.now() + SHOW_SECONDS * 1000;
  updateCountdown();
  $('countdown').hidden = false;
  if (timerId !== null) clearInterval(timerId);
  timerId = setInterval(updateCountdown, 500);
}

function updateCountdown() {
  const left = Math.ceil((deadline - Date.now()) / 1000);
  if (left <= 0) {
    hide();
    return;
  }
  $('countdown').textContent = 'Hides in ' + left + ' s';
}

// Hides the code and wipes the canvas, so nothing real stays painted.
function hide() {
  showing = false;
  if (timerId !== null) {
    clearInterval(timerId);
    timerId = null;
  }
  clearCanvas($('qr'));
  $('qr').classList.add('blurred');
  $('qr-cover').classList.add('on');
  $('hold').textContent = 'Show code';
  $('countdown').hidden = true;
  $('countdown').textContent = '';
}

// Empties every box, puts repeat rows back to one, and hides the code.
function clearAll() {
  hide();
  currentCode = null;
  drawToken++;
  if (manifest === null) return;
  marks = new WeakMap();
  for (const section of manifest.sections) rows[section.id] = [{}];
  renderForm(); // fresh, empty boxes
  refresh();
}

function wireHold() {
  const hold = $('hold');
  hold.addEventListener('click', () => {
    if (showing) hide();
    else show();
  });
  $('clear-all').addEventListener('click', clearAll);
  window.addEventListener('blur', hide);
  window.addEventListener('pagehide', clearAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hide();
  });
  hide();
}

function init() {
  if (window.top !== window.self) {
    showError('Open this page directly.');
    return;
  }
  $('form').addEventListener('submit', (e) => e.preventDefault());
  wireHold();
  load();
}

init();
