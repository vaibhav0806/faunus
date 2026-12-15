const params = new URLSearchParams(location.search);
const updated = params.get('v') === '2';
const member = params.has('member');
const projects = [
  {
    id: 'swell',
    name: 'Swell identity',
    type: 'Brand design',
    status: updated ? 'Approved' : 'In review',
    due: 'May 16',
    milestone: 'Deliver brand guidelines',
    team: ['Ava Lin', 'Noah Rose'],
    summary: 'A new identity for a community of cold-water swimmers on the Cornish coast.',
    brief: 'Build a bold, easy-to-read identity for Swell’s coastal swim clubs. The mark should feel as natural on a cap as it does on a flag at the water’s edge.',
    delivery: 'Supply a master wordmark, two seasonal palettes, swim cap artwork and a short guide for local chapters.',
    tasks: ['Explore type directions', 'Choose a primary palette', 'Review cap mockups', 'Deliver brand guidelines'],
    complete: updated ? 3 : 2,
  },
  {
    id: 'forma',
    name: 'Forma launch',
    type: 'Art direction',
    status: 'In progress',
    due: 'May 23',
    milestone: 'Studio shoot',
    team: ['Mira Chen', 'Ava Lin'],
    summary: 'A launch campaign for Forma’s first collection of modular furniture.',
    brief: 'Introduce the collection through simple arrangements of colour and form. Each frame should show how the same pieces adapt to different rooms.',
    delivery: 'Deliver one campaign hero, six product photographs and a set of portrait crops for the launch newsletter.',
    tasks: ['Collect visual references', 'Confirm locations', 'Studio shoot', 'Retouch selects', 'Export campaign assets'],
    complete: 1,
  },
];
const people = [
  { name: 'Ava Lin', title: 'Design director', color: '#c6d4ff' },
  { name: 'Noah Rose', title: 'Brand designer', color: '#dce99d' },
  { name: 'Mira Chen', title: 'Art director', color: '#ffc4a7' },
];
const routes = { projects: 'Projects', people: 'People', archive: 'Archive' };
if (updated) routes.schedule = 'Schedule';
const requested = params.get('view');
const project = projects.find(item => item.id === requested);
const view = project || Object.hasOwn(routes, requested) ? requested : 'projects';
const main = document.querySelector('main');

function url(id) {
  const target = new URL(location.pathname, location.origin);
  if (updated) target.searchParams.set('v', '2');
  if (member) target.searchParams.set('member', '1');
  if (id !== 'projects') target.searchParams.set('view', id);
  return target.pathname + target.search;
}

function avatar(person) {
  const initials = person.name.split(' ').map(part => part[0]).join('');
  return `<span class="avatar" style="background:${person.color}" aria-hidden="true">${initials}</span>`;
}

function cover(id) {
  if (id === 'swell') {
    return `<svg class="cover" viewBox="0 0 530 245" aria-hidden="true">
      <rect width="530" height="245" fill="#ddeb91"/>
      <path d="M-45 191 Q55 58 157 176 T362 164 T570 142 V260 H-45Z" fill="#233aae"/>
      <path d="M-45 235 Q55 102 157 220 T362 208 T570 186" fill="none" stroke="#ddeb91" stroke-width="10"/>
      <text x="40" y="124" font-family="Georgia, serif" font-size="142" letter-spacing="-10" font-style="italic" font-weight="bold" fill="#233aae">Swell</text>
      <circle cx="462" cy="55" r="21" fill="#233aae"/>
    </svg>`;
  }
  return `<svg class="cover" viewBox="0 0 530 245" aria-hidden="true">
    <rect width="530" height="245" fill="#fc683e"/>
    <g fill="#79252a" transform="rotate(-28 390 123)">
      <rect x="337" y="-72" width="83" height="397" rx="42"/>
      <rect x="429" y="-40" width="83" height="306" rx="42"/>
      <rect x="245" y="-15" width="83" height="295" rx="42"/>
    </g>
    <text x="34" y="161" font-family="Arial, sans-serif" font-size="108" letter-spacing="-9" font-weight="bold" fill="#fff0e5">Forma</text>
  </svg>`;
}

function status(item) {
  return `<span class="status ${item.id}">${item.status}</span>`;
}

function schedule() {
  return projects.map(item => `<div class="row">
    <time>${item.due}</time><strong>${item.milestone}</strong><span>${item.name}</span>
  </div>`).join('');
}

function home() {
  main.innerHTML = `<div class="heading"><h1>Projects</h1><a class="button" href="${url('archive')}">Archive</a></div>
    <div class="grid">${projects.map(item => `
      <a class="card" href="${url(item.id)}" aria-label="${item.name}">
        ${cover(item.id)}
        <div class="caption">
          <div class="heading"><h2>${item.name}</h2>${status(item)}</div>
          <div class="meta">${item.type} · ${item.complete} of ${item.tasks.length} tasks done</div>
        </div>
      </a>`).join('')}
    </div>
    <section><h2>Coming up</h2>${schedule()}</section>`;
}

function detail(item) {
  main.innerHTML = `<div class="heading"><h1>${item.name}</h1>${status(item)}</div>
    <div role="tablist" aria-label="Project view">
      <button id="overview" role="tab" aria-selected="true" aria-controls="summary">Overview</button>
      <button id="tasks" role="tab" aria-selected="false" aria-controls="checklist" tabindex="-1">Tasks</button>
    </div>
    <div role="tabpanel" id="summary" aria-labelledby="overview">
      <div class="detail-grid">
        ${cover(item.id)}
        <div><p class="lead">${item.summary}</p>
          <p>${item.team.join(' & ')} · Due ${item.due}</p>
          <button class="button primary" id="read">Read brief</button>
        </div>
      </div>
    </div>
    <div role="tabpanel" id="checklist" aria-labelledby="tasks" hidden>
      <h2>${item.complete} of ${item.tasks.length} tasks done</h2>
      ${item.tasks.map((task, i) => `<div class="row"><span class="mark ${i < item.complete ? 'done' : ''}" aria-hidden="true">${i < item.complete ? '✓' : ''}</span>
        <strong>${task}</strong><span>${i < item.complete ? 'Done' : 'To do'}</span></div>`).join('')}
    </div>
    <dialog aria-labelledby="brief-title">
      <h2 id="brief-title">${item.name} brief</h2>
      <p>${item.brief}</p><h3>Deliverables</h3><p>${item.delivery}</p>
      <button class="button primary" id="close">Close brief</button>
    </dialog>`;
  const tabs = [...main.querySelectorAll('[role="tab"]')];
  for (const tab of tabs) {
    tab.onclick = () => {
      for (const other of tabs) {
        other.setAttribute('aria-selected', String(other === tab));
        other.tabIndex = other === tab ? 0 : -1;
        document.getElementById(other.getAttribute('aria-controls')).hidden = other !== tab;
      }
    };
    tab.onkeydown = event => {
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        const next = tabs.find(other => other !== tab);
        next.focus();
        next.click();
      }
    };
  }
  const dialog = main.querySelector('dialog');
  main.querySelector('#read').onclick = () => dialog.showModal();
  main.querySelector('#close').onclick = () => dialog.close();
}

document.title = `${project?.name ?? routes[view]} · Orbit`;
document.querySelector('nav').innerHTML = Object.entries(routes)
  .filter(([id]) => id !== 'archive')
  .map(([id, title]) => id === view
    ? `<span aria-current="page">${title}</span>`
    : `<a href="${url(id)}">${title}</a>`)
  .join('');

if (member && !localStorage.getItem('orbit-demo')) {
  document.title = 'Sign in · Orbit';
  document.querySelector('nav').replaceChildren();
  main.innerHTML = `<section class="empty">
    <h1>Sign in</h1>
    <p>Try the member workspace with a fictional account. No password required.</p>
    <button class="button">Continue as a test member</button>
  </section>`;
  main.querySelector('button').onclick = () => {
    localStorage.setItem('orbit-demo', 'member');
    location.reload();
  };
} else if (project) {
  detail(project);
} else if (view === 'people') {
  main.innerHTML = `<h1>People</h1><section>${people.map(person => `
    <div class="row person">${avatar(person)}<strong>${person.name}</strong>
      <span>${person.title}</span></div>`).join('')}</section>`;
} else if (view === 'archive') {
  main.innerHTML = `<h1>Archive</h1><section class="empty">
    <svg viewBox="0 0 80 80" width="80" height="80" fill="none" stroke="#223494" stroke-width="3" aria-hidden="true">
      <rect x="13" y="23" width="54" height="46" rx="5" fill="#ddeb91"/>
      <rect x="8" y="11" width="64" height="14" rx="4" fill="#edf5c5"/>
      <path d="M29 37h22"/>
    </svg>
    <h2>No archived projects</h2><p>Completed projects will appear here once you archive them.</p>
    <a class="button" href="${url('projects')}">Back to projects</a></section>`;
} else if (view === 'schedule') {
  main.innerHTML = `<h1>Schedule</h1><section><h2>May milestones</h2>${schedule()}</section>`;
} else {
  home();
}
