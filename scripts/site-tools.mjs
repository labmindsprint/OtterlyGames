// Static Tools hub catalogue. _data\tools.json is the only tool data source; this module only
// decides how its tools are grouped, iconned and described so the hub renders without scripting.
const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

const ICONS = new Map(Object.entries({
  'hour-hand': 'i-hour', 'minute-hand': 'i-minute', 'am-pm': 'i-sun-moon', 'clock-lessons': 'i-clock',
  'multiplication-practice': 'i-times', 'division-practice': 'i-divide', 'multiplication-table': 'i-grid',
  'column-multiplication': 'i-stack', 'long-division': 'i-bracket', 'math-quiz': 'i-bolt',
  'calculator': 'i-calc', 'worksheet-builder': 'i-printer', 'spelling-bee': 'i-spell',
}));

const BEST_FOR = new Map(Object.entries({
  'hour-hand': 'reading o\u2019clock times',
  'minute-hand': 'counting minutes past the hour',
  'am-pm': 'morning and afternoon words',
  'clock-lessons': 'reading a full analogue clock',
  'multiplication-practice': 'untimed times-table recall',
  'division-practice': 'exact division facts',
  'multiplication-table': 'looking up facts and spotting patterns',
  'column-multiplication': 'the written multiplication method',
  'long-division': 'bracket division with remainders',
  'math-quiz': 'a short, optional timed warm-up',
  'calculator': 'checking homework answers',
  'worksheet-builder': 'maths, picture practice and Olympiad-style papers',
  'spelling-bee': 'hearing a word and typing it',
}));

// Each id is the target of a jump chip on the hub, so group ids and accents are part of the page contract.
export const TOOL_GROUPS = [
  { id: 'time', title: 'Telling the time', accent: 'blue', icon: 'i-clock',
    intro: 'Start with the hour hand, then minutes, AM and PM, and finally whole-clock reading.',
    ids: ['hour-hand', 'minute-hand', 'am-pm', 'clock-lessons'] },
  { id: 'times-tables', title: 'Times tables & division', accent: 'purple', icon: 'i-times',
    intro: 'Look up the facts, practise them without a timer, then try the written methods.',
    ids: ['multiplication-practice', 'division-practice', 'multiplication-table', 'column-multiplication', 'long-division', 'math-quiz', 'calculator'],
    featured: 'multiplication-practice' },
  { id: 'spelling', title: 'Spelling', accent: 'amber', icon: 'i-spell', duo: true,
    intro: 'Hear a word, read the hint and type it.',
    ids: ['spelling-bee'] },
  { id: 'printables', title: 'Printables', accent: 'green', icon: 'i-printer', duo: true,
    intro: 'Print maths, clock pictures and Space Academy practice, with optional worked answers.',
    ids: ['worksheet-builder'] },
];

// Tools that no group claims (for example a newly registered tool) still render, under this group.
const MORE_GROUP = { id: 'more', title: 'More tools', accent: 'pink', icon: 'i-compass',
  intro: 'More small activities to try together.' };

const icon = (id) => `<svg class="icon" aria-hidden="true"><use href="/images/icons.svg#${escape(id)}"></use></svg>`;

function card(tool, featured) {
  const best = BEST_FOR.get(tool.id);
  const cta = String(tool.cta || 'Open').replace(/\s*\u2192\s*$/, '');
  return [
    `<a class="tools-card${featured ? ' tools-card--feature' : ''}" href="${escape(tool.url)}">`,
    `  <div class="tools-card-top"><span class="tools-ico">${icon(ICONS.get(tool.id) ?? 'i-compass')}</span>${tool.ageRange ? `<span class="chip">${escape(tool.ageRange)}</span>` : ''}</div>`,
    `  <h3>${escape(tool.title)}</h3>`,
    `  <p class="tools-desc">${escape(tool.fullDescription || tool.description || '')}</p>`,
    ...(best ? [`  <p class="tools-best"><strong>Best for: </strong>${escape(best)}</p>`] : []),
    `  <span class="tools-cta">${escape(cta)}${icon('i-arrow-right')}</span>`,
    '</a>',
  ].map((line) => `    ${line}`).join('\n');
}

const indent = (html) => html.split('\n').map((line) => `  ${line}`).join('\n');

function section(spec, tools) {
  const lines = [
    `<section class="tools-group tools-accent-${spec.accent}" id="${spec.id}" aria-labelledby="${spec.id}-title">`,
    '  <div class="tools-group-head">',
    `    <span class="tools-group-ico">${icon(spec.icon)}</span>`,
    `    <div><h2 id="${spec.id}-title">${escape(spec.title)}</h2><p>${escape(spec.intro)}</p></div>`,
    '  </div>',
    '  <div class="tools-cards">',
    ...tools.map((tool) => card(tool, spec.featured !== undefined && spec.featured === tool.id)),
    '  </div>',
    '</section>',
  ];
  return lines.join('\n');
}

// Splits registry tools into the configured groups plus "More tools"; every tool lands in exactly one group.
export function toolGroups(tools) {
  const home = new Map();
  TOOL_GROUPS.forEach((spec) => spec.ids.forEach((id) => home.set(id, spec)));
  const groups = TOOL_GROUPS.map((spec) => ({
    spec,
    tools: tools.filter((tool) => home.get(tool.id) === spec)
      .sort((a, b) => spec.ids.indexOf(a.id) - spec.ids.indexOf(b.id)),
  }));
  const extra = tools.filter((tool) => !home.has(tool.id));
  if (extra.length) groups.push({ spec: MORE_GROUP, tools: extra });
  return groups.filter((group) => group.tools.length);
}

// tools: registry items already sorted by category then order (build-site registryItems).
export function renderToolsCatalogue(tools) {
  const groups = toolGroups(tools);
  const out = [];
  let duo = null;
  for (const { spec, tools: members } of groups) {
    const html = section(spec, members);
    if (!spec.duo) { out.push(html); continue; }
    if (!duo) { duo = []; out.push(duo); }
    duo.push(html);
  }
  return out.map((part) => Array.isArray(part)
    ? `<div class="tools-duo">\n${part.map(indent).join('\n')}\n</div>`
    : part).join('\n');
}

export const toolGroupIds = (tools) => toolGroups(tools).map((group) => group.spec.id);
