import { escapeHtml, positions, teams } from './demo.js';
import { incidents, portrait, renderPitch } from './presentation.js?v=pitch-header-20261201';

const staticPreview = document.documentElement.hasAttribute('data-static-preview');
const browserDemo = staticPreview ? await import('./browser-demo.js') : null;

const loginForm = document.querySelector('#login');
const publicationForm = document.querySelector('#publication');
const editor = document.querySelector('#editor');
const publish = document.querySelector('#publish');
const logout = document.querySelector('#logout');
const home = document.querySelector('#view-home');
const status = document.querySelector('#admin-status');
const preview = document.querySelector('#poster-preview');
const { kind, date, matchDate, poster, title, text } = publicationForm.elements;
const genericFields = document.querySelector('#generic-fields');
const imageLabel = document.querySelector('#publication-image-label');
if (browserDemo) kind.querySelector('[value="generica"]').remove();
const rosterEditor = document.querySelector('#rosters');
const publishLabels = { convocatoria: 'Publicar convocatoria', alineacion: 'Publicar alineación', puntos: 'Publicar puntos', generica: 'Publicar' };
const successMessages = { convocatoria: 'Convocatoria publicada.', alineacion: 'Alineación publicada.', puntos: 'Puntos publicados.', generica: 'Publicación creada.' };
const maxImageBytes = 8 * 1024 * 1024;
let selection = 0;
let imageUrl;

const statsEditor = document.querySelector('#match-stats');
const saveStats = document.querySelector('#save-stats');
const sections = document.querySelector('#admin-sections');
const playerForm = document.querySelector('#player-editor');
const playerFields = document.querySelector('#player-fields');
const photoPreview = document.querySelector('#photo-preview');
const { player: playerChoice, name: playerName, photo } = playerForm.elements;
const statFields = [['goals', 'Goles'], ['assists', 'Asistencias'], ['yellow', 'Amarillas'], ['red', 'Rojas'], ['points', 'Puntos']];
let league;
let photoUrl;
let rosters = [];
let rosterFields = [];

function fillMatches() {
  const selected = matchDate.value;
  const scores = new Map(league.history.map(match => [match.date, match.score.join(' – ')]));
  matchDate.innerHTML = league.dates.map(day => {
    const score = scores.get(day);
    return `<option value="${day}">${day.split('-').reverse().join('/')}${score ? ' · Blanco ' + score + ' Negro' : ''}</option>`;
  }).join('');
  if (league.dates.includes(selected)) matchDate.value = selected;
}

function fillPlayers() {
  const options = league.players.map(player => `<option value="${player.id}">${escapeHtml(player.name)}</option>`).join('');
  const selected = playerChoice.value;
  playerChoice.innerHTML = options;
  if (selected) playerChoice.value = selected;
  if (rosterFields.length) {
    for (const field of rosterFields) {
      const current = field.value;
      field.innerHTML = '<option value="">Elegir jugador</option>' + options;
      field.value = current;
    }
    updateOptions();
    return;
  }
  rosterEditor.innerHTML = teams.map((team, side) => `
    <fieldset class="roster"><legend>${team}</legend>
      ${positions.map((position, slot) => `<label class="roster-slot">
        <span>${slot + 1}<span class="slot-position"> · ${position}</span></span>
        <select name="player-${side}-${slot}" required>
          <option value="">Elegir jugador</option>
          ${options}
        </select>
      </label>`).join('')}
    </fieldset>`).join('');
  rosters = [...rosterEditor.querySelectorAll('.roster')].map(fieldset => [...fieldset.querySelectorAll('select')]);
  rosterFields = rosters.flat();
  for (const field of rosterFields) field.addEventListener('change', updateOptions);
}

const statDialog = document.querySelector('#stat-dialog');
const statForm = document.querySelector('#stat-form');
const { replacement, newName } = statForm.elements;
const statValues = document.querySelector('#stat-values');
let draftSides = [];
let editingSlot;
const emptyStats = { goals: 0, assists: 0, yellow: 0, red: 0, points: 0, late: false };

statValues.innerHTML = statFields.map(([key, label]) => `<label>${label}
  <input data-stat="${key}" type="number" required
    ${key === 'points' ? 'step="any" min="-99999" max="99999"' : 'min="0" max="999"'}>
</label>`).join('');

function drawStats() {
  statsEditor.innerHTML = renderPitch(draftSides, 'campo-admin', (player, side) => `
    <button class="player edit-player" type="button" data-side="${side}" data-slot="${player.slot}"
      aria-label="Editar ${escapeHtml(player.name)}, ${positions[player.slot]}, ${teams[side]}">
      <span class="face">${portrait(player)}${incidents(player)}</span>
      <span class="player-name">${escapeHtml(player.name)}</span>
      <span class="player-value">${player.points}</span>
    </button>`);
}

function setStatInputs(stats) {
  for (const input of statForm.querySelectorAll('[data-stat]')) {
    if (input.type === 'checkbox') input.checked = stats[input.dataset.stat];
    else input.value = stats[input.dataset.stat];
  }
}

function chooseReplacement() {
  const { player } = editingSlot;
  const isNew = replacement.value === 'new';
  newName.closest('label').hidden = newName.disabled = !isNew;
  newName.required = isNew;
  newName.setCustomValidity('');
  newName.value = isNew ? player.newName ?? '' : '';
  setStatInputs(replacement.value === String(player.id) || (isNew && player.newName) ? player : emptyStats);
}

statsEditor.addEventListener('click', event => {
  const button = event.target.closest('.edit-player');
  if (!button) return;
  const side = Number(button.dataset.side);
  const slot = Number(button.dataset.slot);
  const player = draftSides[side][slot];
  const occupied = new Set(draftSides.flat().filter(other => other !== player).map(other => other.id));
  const options = league.players.filter(other => !occupied.has(other.id))
    .map(other => `<option value="${other.id}">${escapeHtml(other.name)}</option>`).join('');
  editingSlot = { side, slot, player };
  document.querySelector('#stat-title').textContent = player.name;
  replacement.innerHTML = options + '<option value="new">Nuevo jugador…</option>';
  replacement.value = player.newName ? 'new' : String(player.id);
  chooseReplacement();
  statDialog.showModal();
});

replacement.addEventListener('change', chooseReplacement);
document.querySelector('#close-stats').addEventListener('click', () => statDialog.close());
statForm.addEventListener('submit', event => {
  event.preventDefault();
  const { side, slot } = editingSlot;
  const isNew = replacement.value === 'new';
  const name = newName.value.trim();
  if (isNew && !name) {
    newName.setCustomValidity('Introduce el nombre del jugador.');
    newName.reportValidity();
    return;
  }
  const player = isNew
    ? { id: -1 - side * 8 - slot, name, newName: name }
    : league.players.find(other => other.id === Number(replacement.value));
  const stats = Object.fromEntries([...statForm.querySelectorAll('[data-stat]')].map(input =>
    [input.dataset.stat, input.type === 'checkbox' ? input.checked : input.valueAsNumber]));
  draftSides[side][slot] = { ...player, slot, ...stats };
  statDialog.close();
  drawStats();
  statsEditor.querySelector(`[data-side="${side}"][data-slot="${slot}"]`).focus({ preventScroll: true });
});
newName.addEventListener('input', () => newName.setCustomValidity(''));

function readStats() {
  return draftSides.map(side => side.map(({ id, newName, goals, assists, yellow, red, points, late }) =>
    ({ id, newName, goals, assists, yellow, red, points, late })));
}

async function api(path, body) {
  if (browserDemo) return browserDemo.demoRequest(path, body);
  const request = body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
  const response = await fetch('/api/admin/' + path, request);
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && path !== 'login') showLogin();
    throw new Error(data.error);
  }
  return data;
}

function showLogin() {
  selection++;
  if (statDialog.open) statDialog.close();
  publicationForm.hidden = playerForm.hidden = sections.hidden = logout.hidden = true;
  loginForm.hidden = false;
}

function updateOptions() {
  const selected = new Set(rosterFields.map(field => field.value));
  for (const field of rosterFields) {
    for (const option of field.options) {
      option.disabled = option.value !== '' && option.value !== field.value && selected.has(option.value);
    }
  }
}

function showImage(url) {
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = url?.startsWith('blob:') ? url : undefined;
  if (url) preview.src = url;
  else preview.removeAttribute('src');
  preview.hidden = !url;
}

function showSavedPoster(saved) {
  showImage(saved.image ? URL.createObjectURL(saved.image) : '/carteles/' + saved.revision);
}

async function loadSelection() {
  const current = ++selection;
  const type = kind.value;
  const points = type === 'puntos';
  const alignment = type === 'alineacion';
  const generic = type === 'generica';
  const day = points ? matchDate.value : date.value;
  date.closest('label').hidden = date.disabled = points || generic;
  matchDate.closest('label').hidden = matchDate.disabled = !points;
  genericFields.hidden = title.disabled = text.disabled = !generic;
  imageLabel.textContent = generic ? 'Imagen' : 'Imagen del cartel';
  rosterEditor.hidden = points || generic;
  statsEditor.hidden = !points;
  statsEditor.replaceChildren();
  draftSides = [];
  saveStats.hidden = true;
  poster.required = true;
  status.textContent = '';
  home.hidden = true;
  poster.value = '';
  poster.setCustomValidity('');
  showImage();
  publish.textContent = publishLabels[type];
  rosterEditor.classList.toggle('has-positions', alignment);
  rosterFields.forEach(field => {
    field.value = '';
    field.disabled = points || generic;
  });
  updateOptions();
  publish.disabled = !generic;
  if (generic || !day) return;

  try {
    const saved = await api(`publicacion?tipo=${type}&fecha=${day}`);
    const source = saved ?? (alignment ? await api(`publicacion?tipo=convocatoria&fecha=${day}`) : null);
    if (current !== selection) return;
    if (source?.roster) {
      rosters.forEach((side, index) => side.forEach((field, slot) => { field.value = source.roster[index][slot]; }));
      updateOptions();
    }
    if (points) {
      draftSides = saved.sides;
      drawStats();
      saveStats.hidden = !league.history.some(match => match.date === day);
      poster.required = !saved.revision;
    }
    if (saved?.revision) {
      showSavedPoster(saved);
      status.textContent = 'Ya hay un cartel para esta fecha. Sube otro para sustituirlo.';
    } else if (source?.roster) {
      status.textContent = 'Jugadores cargados desde la convocatoria. Ajusta las posiciones antes de publicar.';
    }
    publish.disabled = false;
  } catch (error) {
    if (current === selection || publicationForm.hidden) status.textContent = error.message;
  }
}

function showEditor(data) {
  league = data;
  loginForm.hidden = true;
  sections.hidden = logout.hidden = false;
  showSection('publication');
  fillMatches();
  fillPlayers();
  loadPlayer();
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  date.value = now.toISOString().slice(0, 10);
  loadSelection();
}

loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = loginForm.querySelector('button');
  button.disabled = true;
  status.textContent = '';
  try {
    await api('login', { password: loginForm.elements.password?.value });
    loginForm.reset();
    showEditor(await api('session'));
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

logout.addEventListener('click', async () => {
  try {
    await api('logout', {});
    showLogin();
    status.textContent = 'Sesión cerrada.';
  } catch (error) {
    status.textContent = error.message;
  }
});

kind.addEventListener('change', loadSelection);
date.addEventListener('change', loadSelection);
matchDate.addEventListener('change', loadSelection);
poster.addEventListener('change', () => {
  const file = poster.files[0];
  poster.setCustomValidity(file?.size > maxImageBytes ? 'La imagen supera los 8 MB.' : '');
  showImage(file && !poster.validationMessage ? URL.createObjectURL(file) : undefined);
  poster.reportValidity();
});

function encodeImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(reader.result.split(',')[1]));
    reader.addEventListener('error', () => reject(new Error('No se pudo leer la imagen.')));
    reader.readAsDataURL(file);
  });
}

publicationForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (editor.disabled || publish.disabled) return;
  const correcting = event.submitter === saveStats;
  const file = poster.files[0];
  editor.disabled = logout.disabled = true;
  home.hidden = true;
  status.textContent = 'Publicando…';
  try {
    if (file && !correcting) {
      try {
        await preview.decode();
      } catch {
        throw new Error('No se pudo abrir la imagen. Selecciona otro archivo.');
      }
    }
    const type = kind.value;
    const points = type === 'puntos';
    const generic = type === 'generica';
    const encoded = file && !correcting ? await encodeImage(file) : undefined;
    const result = await api(correcting ? 'resultado' : 'publicacion', generic ? {
      kind: type, title: title.value, text: text.value, poster: encoded,
    } : {
      kind: type,
      date: points ? matchDate.value : date.value,
      roster: points ? null : rosters.map(side => side.map(field => Number(field.value))),
      stats: points ? readStats() : undefined,
      poster: encoded,
    });
    if (result.revision) {
      poster.value = '';
      showSavedPoster(result);
      poster.required = !points;
      home.hidden = false;
      if (generic) title.value = text.value = '';
    }
    if (points || type === 'alineacion') {
      league = await api('session');
      fillMatches();
      if (points) {
        const saved = league.history.find(match => match.date === matchDate.value);
        draftSides = saved.sides;
        drawStats();
        saveStats.hidden = false;
        fillPlayers();
      }
    }
    status.textContent = correcting ? 'Estadísticas guardadas.' : successMessages[type];
  } catch (error) {
    status.textContent = error.message;
  } finally {
    editor.disabled = logout.disabled = false;
  }
});

function showSection(id) {
  publicationForm.hidden = id !== 'publication';
  playerForm.hidden = id !== 'player-editor';
  for (const button of sections.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', button.dataset.section === id);
  }
  status.textContent = '';
}

for (const button of sections.querySelectorAll('button')) {
  button.addEventListener('click', () => showSection(button.dataset.section));
}

function showPhoto(url) {
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = url?.startsWith('blob:') ? url : undefined;
  if (url) photoPreview.src = url;
  else photoPreview.removeAttribute('src');
  photoPreview.hidden = !url;
}

function loadPlayer() {
  const player = league.players.find(player => player.id === Number(playerChoice.value));
  playerName.value = player.name;
  photo.value = '';
  photo.setCustomValidity('');
  showPhoto(player.photoUrl ?? (player.photo ? '/fotos/' + player.photo : undefined));
}

playerChoice.addEventListener('change', loadPlayer);
photo.addEventListener('change', () => {
  const file = photo.files[0];
  photo.setCustomValidity(file?.size > maxImageBytes ? 'La imagen supera los 8 MB.' : '');
  if (file && !photo.validationMessage) showPhoto(URL.createObjectURL(file));
  else {
    const player = league.players.find(player => player.id === Number(playerChoice.value));
    showPhoto(player.photoUrl ?? (player.photo ? '/fotos/' + player.photo : undefined));
  }
  photo.reportValidity();
});
playerForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (playerFields.disabled) return;
  playerFields.disabled = true;
  try {
    const file = photo.files[0];
    if (file) await photoPreview.decode();
    const updated = await api('jugador', {
      id: Number(playerChoice.value),
      name: playerName.value,
      photo: file ? await encodeImage(file) : undefined,
    });
    league.players = league.players.map(player => player.id === updated.id ? updated : player);
    fillPlayers();
    if (draftSides.length) {
      draftSides = draftSides.map(side => side.map(player => player.id === updated.id ? { ...player, ...updated } : player));
      drawStats();
    }
    loadPlayer();
    status.textContent = 'Jugador guardado.';
  } catch (error) {
    status.textContent = error instanceof DOMException ? 'No se pudo abrir la foto.' : error.message;
  } finally {
    playerFields.disabled = false;
  }
});

api('session').then(showEditor, showLogin);

const portraitSheet = new Image();
portraitSheet.addEventListener('load', () => document.documentElement.classList.add('avatar-sheet'));
portraitSheet.src = 'portraits.webp';
