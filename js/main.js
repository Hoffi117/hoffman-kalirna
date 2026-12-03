document.getElementById('year').textContent = new Date().getFullYear();

// Klik na službu ji předvyplní ve formuláři
document.querySelectorAll('[data-sluzba]').forEach((tile) => tile.addEventListener('click', () => {
  const select = document.getElementById('sluzba');
  select.value = tile.dataset.sluzba;
  select.dispatchEvent(new Event('change'));
}));

// Šipky u karet služeb
const cards = document.getElementById('karty');
const arrows = document.querySelectorAll('.arrows button');
arrows.forEach((arrow, i) => arrow.addEventListener('click', () => cards.scrollBy({ left: (i ? .6 : -.6) * cards.clientWidth })));
cards.addEventListener('scroll', () => {
  arrows[0].setAttribute('aria-disabled', cards.scrollLeft < 2);
  arrows[1].setAttribute('aria-disabled', cards.scrollLeft > cards.scrollWidth - cards.clientWidth - 2);
}, { passive: true });

// Menu na mobilu
const toggle = document.querySelector('.menu-toggle');
const menu = document.getElementById('menu');
const setMenu = (open) => {
  menu.classList.toggle('open', open);
  toggle.setAttribute('aria-expanded', open);
};
toggle.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
menu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu.classList.contains('open')) {
    setMenu(false);
    toggle.focus();
  }
});

// Spodní lišta na mobilu se schová, když jsou vidět tlačítka v úvodu, formulář nebo patička
const quick = document.getElementById('quick');
const visible = new Set();
const quickObserver = new IntersectionObserver((entries) => {
  entries.forEach((e) => visible[e.isIntersecting ? 'add' : 'delete'](e.target));
  quick.classList.toggle('hidden', visible.size > 0);
});
quickObserver.observe(document.querySelector('.actions'));
quickObserver.observe(document.getElementById('poptavka'));
quickObserver.observe(document.querySelector('.footer'));

// Mapa až po kliknutí
const map = document.getElementById('map');
map.querySelector('button').addEventListener('click', () => {
  map.innerHTML = '<iframe title="Mapa: Hoffman Kalírna" src="https://maps.google.com/maps?q=' +
    encodeURIComponent('Hoffman Kalírna Mikoláše Alše 453/8 Valašské Meziříčí') + '&z=16&output=embed"></iframe>';
});

// Přílohy (stejné limity má backend/form-handler.php)
const MAX_FILES = 5;
const MAX_MB = 15;
const ALLOWED = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'dwg', 'dxf', 'step', 'stp', 'doc', 'docx'];
const input = document.getElementById('prilohy');
const list = document.getElementById('fileList');
const filesError = document.getElementById('filesError');
const extension = (file) => file.name.split('.').pop().toLowerCase();
let files = [];

function showFiles() {
  const transfer = new DataTransfer();
  files.forEach((file) => transfer.items.add(file));
  input.files = transfer.files;

  list.querySelectorAll('img').forEach((img) => URL.revokeObjectURL(img.src));
  list.replaceChildren(...files.map((file, index) => {
    const item = document.createElement('li');

    let preview = document.createElement('span');
    preview.className = 'ext';
    preview.textContent = extension(file).toUpperCase();
    if (['jpg', 'jpeg', 'png', 'webp'].includes(extension(file))) {
      preview = document.createElement('img');
      preview.alt = '';
      preview.src = URL.createObjectURL(file);
    }

    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = file.name;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Odebrat';
    remove.setAttribute('aria-label', 'Odebrat ' + file.name);
    remove.addEventListener('click', () => {
      files.splice(index, 1);
      filesError.textContent = '';
      showFiles();
      input.focus();
    });

    item.append(preview, name, remove);
    return item;
  }));
}

input.addEventListener('change', () => {
  const errors = new Set();
  for (const file of input.files) {
    const size = files.reduce((sum, f) => sum + f.size, file.size);
    if (!ALLOWED.includes(extension(file))) errors.add(`Soubor ${file.name} má nepodporovaný formát.`);
    else if (files.length >= MAX_FILES) errors.add(`Přiložit jde nejvýš ${MAX_FILES} souborů.`);
    else if (size > MAX_MB * 1048576) errors.add(`Soubor ${file.name} se nevejde do limitu ${MAX_MB} MB.`);
    else files.push(file);
  }
  filesError.textContent = [...errors].join(' ');
  showFiles();
});

// Kontrola polí
const form = document.getElementById('poptavkaForm');
const status = document.getElementById('formStatus');
const messages = {
  jmeno: 'Vyplňte jméno.',
  telefon: 'Vyplňte telefon.',
  email: 'Vyplňte e-mail ve tvaru jmeno@domena.cz.',
  sluzba: 'Vyberte, co potřebujete.',
  popis: 'Popište zakázku, stačí pár vět.',
  gdpr: 'Bez souhlasu poptávku nemůžeme přijmout.'
};
form.noValidate = true;

function check(field) {
  const id = field.id + 'Error';
  document.getElementById(id)?.remove();
  field.removeAttribute('aria-invalid');
  field.removeAttribute('aria-describedby');
  if (field.validity.valid) return true;
  const error = document.createElement('p');
  error.id = id;
  error.className = 'error';
  error.textContent = messages[field.name];
  field.closest('.form > div').append(error);
  field.setAttribute('aria-invalid', 'true');
  field.setAttribute('aria-describedby', id);
  return false;
}

const required = [...form.querySelectorAll('[required]')];
required.forEach((field) => field.addEventListener('change', () => check(field)));

// Odeslání
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  status.textContent = '';
  const invalid = required.filter((field) => !check(field));
  if (invalid.length) {
    invalid[0].focus();
    return;
  }

  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  button.textContent = 'Odesílám…';
  let error = '';
  try {
    const response = await fetch(form.action, {
      method: 'POST',
      body: new FormData(form),
      headers: { 'X-Requested-With': 'XMLHttpRequest' }
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok) error = data?.error || 'Poptávku se nepodařilo odeslat. Zkuste to znovu, nebo zavolejte.';
  } catch {
    error = 'Spojení se přerušilo. Zkuste to znovu, nebo zavolejte.';
  }

  if (!error) {
    form.reset();
    files = [];
    showFiles();
  }
  status.classList.toggle('failed', !!error);
  status.textContent = error || 'Děkujeme, poptávka je odeslaná. Ozveme se do 24 hodin.';
  status.focus();
  button.disabled = false;
  button.textContent = 'Odeslat poptávku';
});
