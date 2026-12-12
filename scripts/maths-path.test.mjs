import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMathsPath, loadData, mathsPages, redirectPages, redirects, classRoute, chapterRoute } from './build-maths-path.mjs';
import { ARCHIVE_ROUTES, htmlTokens } from './build-site.mjs';
import { WIDGETS } from '../js/maths-path/widgets.mjs';
import { mountLessonCheck } from '../js/maths-path/check.mjs';
import { createProgress, PASS_MARK, CHECK_LENGTH, KEY } from '../js/maths-path/progress.mjs';
import { createMission } from '../js/space-academy/questions.mjs';
import { getChapter, getGrade } from '../js/space-academy/curriculum.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = loadData(root);
const live = data.classes.filter((c) => c.live);
const inventory = JSON.parse(readFileSync(join(root, '_data', 'public-pages.json'), 'utf8'));
const inventoried = new Set((inventory.pages ?? inventory).map((p) => p.route ?? p));

test('every live chapter has outcomes, vocabulary, 3-5 See-it screens and a Try-it activity', () => {
  assert.ok(live.length >= 1);
  for (const cls of live) for (const ch of cls.chapters) {
    const id = `${cls.id}/${ch.id}`;
    assert.ok(ch.outcomes?.length >= 3, `${id} outcomes`);
    assert.ok(ch.vocab?.length >= 2, `${id} vocab`);
    assert.ok(ch.see?.length >= 3 && ch.see.length <= 5, `${id} see-it screens`);
    assert.ok(ch.try?.length >= 1, `${id} try-it`);
    for (const t of ch.try) assert.ok(WIDGETS[t.widget.w] ?? Object.hasOwn(WIDGETS, t.widget.w), `${id} unknown widget ${t.widget.w}`);
    for (const s of ch.see) if (s.w) assert.ok(Object.hasOwn(WIDGETS, s.w.w), `${id} unknown see widget ${s.w.w}`);
  }
});

test('every class lists chapters with outcomes, and Class 1 chapters map to production Space Academy chapters', () => {
  for (const cls of data.classes) {
    assert.ok(cls.chapters.length >= 6, `${cls.id} chapters`);
    for (const ch of cls.chapters) assert.ok(ch.outcomes?.length, `${cls.id}/${ch.id} outcomes`);
  }
  for (const ch of data.classes.find((c) => c.id === 'class-1').chapters) assert.ok(getChapter('class-1', ch.source?.split('/')[1] ?? ch.id));
});

test('generated pages are inventoried, link to inventoried routes, and avoid unaffiliated exam names', () => {
  const pages = [...mathsPages(data), ...redirectPages(data)];
  const routes = new Set(mathsPages(data).map((p) => p.route));
  for (const page of mathsPages(data)) assert.ok(inventoried.has(page.route), `${page.route} missing from public-pages.json`);
  for (const page of pages) {
    assert.doesNotMatch(page.html, /\b(IMO|SOF)\b/, `${page.route} names an unaffiliated body`);
    for (const [, href] of page.html.matchAll(/href="(\/learn\/maths\/[^"#?]*)/g)) assert.ok(routes.has(href), `${page.route} links to missing ${href}`);
    for (const [, src] of page.html.matchAll(/(?:src|href)="(\/(?:images|js|css|tools)\/[^"#?]+)/g)) assert.ok(existsSync(join(root, ...src.slice(1).split('/'))), `${page.route} references missing ${src}`);
  }
  for (const cls of live) for (const ch of cls.chapters) assert.ok(routes.has(chapterRoute(cls, ch)));
  for (const cls of data.classes.filter((c) => !c.live)) {
    const html = mathsPages(data).find((p) => p.route === classRoute(cls)).html;
    assert.match(html, /Lesson coming/);
    for (const ch of cls.chapters) assert.ok(!routes.has(chapterRoute(cls, ch)), `${cls.id}/${ch.id} must not have a page yet`);
  }
});

test('chapter pages keep the five steps, a no-JS lesson and a parents box', () => {
  const html = mathsPages(data).find((p) => p.route === '/learn/maths/class-1/time/').html;
  for (const step of ['See it', 'Try it', 'Practise it', 'Print it', 'Check it']) assert.ok(html.includes(step), step);
  assert.match(html, /For parents/);
  assert.match(html, /Play Clock Master/);
  assert.match(html, /worksheet-builder\.html\?activity=academy&(amp;)?grade=class-1/);
  assert.match(html, /class="mp-screen"/);
});

test('high-value entry pages link directly to the Maths Path and matching pilot lessons without JavaScript', () => {
  const entryPoints = [
    ['index.html', ['/learn/maths/']],
    ['tools/calculator.html', ['/learn/maths/class-4/money/']],
    ['tools/worksheet-builder.html', ['/learn/maths/class-4/money/', '/learn/maths/class-2/geometry/']],
    ['blog/how-to-teach-fractions-to-kids.html', ['/learn/maths/class-3/fractions/']],
  ];
  for (const [file, destinations] of entryPoints) {
    const tokens = htmlTokens(readFileSync(join(root, ...file.split('/')), 'utf8'), file);
    const mainStart = tokens.findIndex((t) => t.kind === 'open' && t.name === 'main');
    const mainEnd = tokens.findIndex((t) => t.kind === 'close' && t.name === 'main');
    assert.ok(mainStart >= 0 && mainEnd > mainStart, `${file} must have main content`);
    const links = tokens.slice(mainStart, mainEnd)
      .filter((t) => t.kind === 'open' && t.name === 'a')
      .map((t) => t.raw.match(/\shref="([^"#?]+)/)?.[1]);
    for (const route of destinations) {
      assert.ok(inventoried.has(route), `${route} is not publicly inventoried`);
      assert.ok(links.includes(route), `${file} must link to ${route} in its main content`);
    }
  }
});

test('readiness copy follows the data and game links make no chapter or level promise', () => {
  const hub = mathsPages(data).find((p) => p.route === '/learn/maths/').html;
  const learn = readFileSync(join(root, 'learn', 'index.html'), 'utf8');
  for (const text of [hub, learn]) assert.doesNotMatch(text, /Class 1 is ready now|will open one at a time|added one at a time/);
  assert.match(hub, new RegExp(`All ${data.classes.length} classes, PP1 to Class 5, are ready with 59 chapters`));
  assert.match(learn, /All 7 classes, PP1 to Class 5, are ready with 59 chapters/);
  const chapters = mathsPages(data).filter((p) => /^\/learn\/maths\/[^/]+\/[^/]+\/$/.test(p.route));
  assert.equal(chapters.length, 59);
  for (const { html } of chapters) {
    assert.doesNotMatch(html, /Play this chapter in|Level \d: [^<]*<\/a>/);
    assert.doesNotMatch(html, /space-academy\.html\?/);
    assert.match(html, /does not load this chapter or level/);
  }
});

test('old Class 1 Olympiad-style pages redirect to inventoried new pages and are archive routes', () => {
  const list = redirects(data);
  // Redirects cover the old Space Academy pages, the old hub and the renamed preparation guide; a Maths Path chapter without an old page (PP2 time) has none.
  assert.equal(list.length, 2 + live.reduce((n, cls) => n + 1 + getGrade(cls.grade ?? cls.id).chapters.length, 0));
  for (const { from, to } of list) {
    assert.ok(ARCHIVE_ROUTES.includes(from), `${from} not in ARCHIVE_ROUTES`);
    assert.ok(inventoried.has(to), `${to} not inventoried`);
    assert.ok(!inventoried.has(from), `${from} still inventoried`);
  }
});

test('generation is deterministic and the committed files are current', () => {
  assert.deepEqual(mathsPages(data).map((p) => p.html), mathsPages(loadData(root)).map((p) => p.html));
  const result = buildMathsPath({ root, write: false });
  assert.equal(result.changed, 0, `stale: ${result.files?.join(', ')}`);
});

test('mastery check uses the production generator with enough questions for a 4/5 pass', () => {
  assert.equal(PASS_MARK, 4);
  assert.equal(CHECK_LENGTH, 5);
  for (const ch of data.classes.find((c) => c.id === 'class-1').chapters) {
    const id = ch.source?.split('/')[1] ?? ch.id;
    const a = createMission({ grade: 'class-1', chapter: id, level: 1, seed: 'mp-test-a' });
    const b = createMission({ grade: 'class-1', chapter: id, level: 1, seed: 'mp-test-b' });
    assert.ok(a.questions.length >= CHECK_LENGTH);
    assert.notDeepEqual(a.questions.map((q) => q.prompt), b.questions.map((q) => q.prompt));
  }
});

function memoryStorage({ failSet = false } = {}) {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, removeItem: (k) => map.delete(k), setItem(k, v) { if (failSet) throw new Error('quota'); map.set(k, v); } };
}

function lessonCheck(cls, chapter, storage) {
  const html = readFileSync(join(root, ...chapterRoute(cls, chapter).slice(1).split('/'), 'index.html'), 'utf8');
  const lesson = html.match(/<div data-mp-chapter [^>]+>/)[0];
  const dataset = Object.fromEntries([...lesson.matchAll(/data-([\w-]+)="([^"]*)"/g)]
    .map(([, key, value]) => [key.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), value]));
  const card = html.match(/<div [^>]*data-mp-next[^>]*>[\s\S]*?<\/div>/)[0];
  const completion = { hidden: /<span data-mp-complete hidden>/.test(card) };
  const keepGoing = { hidden: /<span data-mp-keep-going hidden>/.test(card) };
  const notice = {
    hidden: /data-mp-next hidden/.test(card),
    querySelector: (selector) => ({ '[data-mp-complete]': completion, '[data-mp-keep-going]': keepGoing })[selector],
  };
  const clicks = new Map();
  const bind = (selector) => ({ addEventListener: (_, click) => clicks.set(selector, click), focus() {} });
  const quiz = {
    innerHTML: '',
    querySelector: bind,
    querySelectorAll: () => [...quiz.innerHTML.matchAll(/data-i="(\d+)"/g)]
      .map(([, i]) => ({ dataset: { i }, ...bind(i) })),
  };
  const page = { dataset, querySelector: (selector) => selector === '[data-mp-next]' ? notice : null };
  const check = mountLessonCheck(page, quiz, createProgress(storage));
  return {
    notice, completion, keepGoing, quiz,
    pass() {
      clicks.get('[data-start]')();
      const { grade, source = dataset.chapter } = dataset;
      const { questions } = createMission({ grade, chapter: source, level: 1, seed: check.seedUsed() });
      for (const q of questions.slice(0, CHECK_LENGTH)) clicks.get(String(q.correctIndex))();
    },
  };
}

test('going directly to the final lesson is not class completion; all passes count in any order and survive reload', () => {
  const cls = live.find((item) => item.id === 'pp1');
  const store = memoryStorage();
  const order = [...cls.chapters].reverse();
  for (const [i, chapter] of order.entries()) {
    const lesson = lessonCheck(cls, chapter, store);
    assert.ok(lesson.notice.hidden, 'no pre-existing pass for this lesson');
    lesson.pass();
    assert.match(lesson.quiz.innerHTML, /You passed: 5 out of 5!/);
    assert.ok(!lesson.notice.hidden, 'a saved chapter pass is visible');
    assert.equal(lesson.completion.hidden, i !== order.length - 1);
    if (i === 0) {
      const reloaded = lessonCheck(cls, chapter, store);
      assert.equal(reloaded.notice.hidden, false);
      assert.equal(reloaded.completion.hidden, true, 'the final lesson alone still does not complete the class');
      assert.equal(reloaded.keepGoing.hidden, false);
    }
  }
  const complete = lessonCheck(cls, order[0], store);
  assert.equal(complete.notice.hidden, false);
  assert.equal(complete.completion.hidden, false);
  assert.equal(complete.keepGoing.hidden, true);
});

test('an unsaved quiz pass cannot announce class completion', () => {
  const cls = live.find((item) => item.id === 'pp1');
  const store = memoryStorage();
  const progress = createProgress(store);
  for (const chapter of cls.chapters.slice(0, -1)) progress.recordCheck(cls.id, chapter.id, PASS_MARK);
  const final = cls.chapters.at(-1);
  const quota = lessonCheck(cls, final, { ...store, setItem(key, value) {
    if (key === KEY) throw new Error('quota');
    store.setItem(key, value);
  } });
  quota.pass();
  assert.match(quota.quiz.innerHTML, /You passed: 5 out of 5!/);
  assert.match(quota.quiz.innerHTML, /Could not save your result/);
  assert.equal(quota.notice.hidden, true);
  assert.equal(quota.completion.hidden, true);
  assert.equal(lessonCheck(cls, final, store).notice.hidden, true);

  const blocked = lessonCheck(cls, final, null);
  assert.match(blocked.quiz.innerHTML, /open any chapter/);
  blocked.pass();
  assert.match(blocked.quiz.innerHTML, /This result was not saved/);
  assert.equal(blocked.notice.hidden, true);
});

test('progress passes at 4/5, keeps the best score, and reports storage failures instead of hiding them', () => {
  const store = memoryStorage();
  const p = createProgress(store);
  assert.equal(p.saves, true);
  p.recordCheck('class-1', 'time', 3);
  assert.equal(p.get('class-1', 'time').passed, false);
  p.recordCheck('class-1', 'time', 4);
  p.recordCheck('class-1', 'time', 2);
  assert.deepEqual([p.get('class-1', 'time').passed, p.get('class-1', 'time').best, p.get('class-1', 'time').attempts], [true, 4, 3]);
  assert.ok(createProgress(store).get('class-1', 'time').passed, 'persisted');
  const blocked = createProgress(memoryStorage({ failSet: true }));
  assert.equal(blocked.problem, 'unavailable');
  assert.equal(blocked.recordCheck('class-1', 'time', 5), false);
  const none = createProgress(null);
  assert.equal(none.saves, false);
  const corrupt = memoryStorage(); corrupt.setItem(KEY, '{bad');
  const c = createProgress(corrupt);
  assert.equal(c.get('class-1', 'time').passed, undefined);
  assert.equal(c.problem, 'read');
});

import { seoProblems, isLearnSeoRoute } from './maths-path-seo.mjs';
import { generateAcademyWorksheet } from '../js/worksheet-academy.mjs';

const mathsRoutes = () => [...inventoried].filter((r) => isLearnSeoRoute(r));
const origin = 'https://otterlygames.com';

test('every /learn/ and Maths Path page passes the SEO rules and has a unique title and description', () => {
  const titles = new Set(); const descriptions = new Set();
  const routes = mathsRoutes();
  assert.ok(routes.includes('/learn/') && routes.includes('/learn/maths/class-1/numbers/'));
  for (const route of routes) {
    const file = join(root, ...route.slice(1).split('/'), 'index.html');
    const html = readFileSync(file, 'utf8');
    assert.deepEqual(seoProblems(html, route, origin), [], route);
    const title = html.match(/<title>([^<]*)/)[1]; const description = html.match(/name="description" content="([^"]*)"/)[1];
    assert.ok(!titles.has(title) && !descriptions.has(description), `${route} duplicates metadata`);
    titles.add(title); descriptions.add(description);
  }
});

test('every live class and lesson exposes the authored search promise and examples in static HTML', () => {
  const pages = new Map(mathsPages(data).map(({ route, html }) => [route, html]));
  const decode = (value) => value.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, key) =>
    ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' })[key]);
  const checkMetadata = (route, search) => {
    const html = pages.get(route);
    assert.equal(decode(html.match(/<title>([^<]*)<\/title>/)[1]), `${search.title} | Otterly Games`, route);
    assert.equal(decode(html.match(/<meta name="description" content="([^"]*)"/)[1]), search.description, route);
    return html;
  };
  for (const cls of live) {
    checkMetadata(classRoute(cls), cls.search);
    for (const chapter of cls.chapters) {
      const route = chapterRoute(cls, chapter);
      const html = decode(checkMetadata(route, chapter.search));
      const example = html.match(/<section\b[^>]*id="worked-example"[^>]*>([\s\S]*?)<\/section>/)?.[1];
      assert.ok(example?.includes(chapter.search.example.answer), `${route} has no worked answer`);
      const answers = [...html.matchAll(/<details class="mp-vocab mp-answer">([\s\S]*?)<\/details>/g)];
      assert.equal(answers.length, chapter.search.questions.length, route);
      for (const [index, question] of chapter.search.questions.entries()) {
        assert.ok(answers[index][1].includes(question.answer), `${route} missing the static answer to question ${index + 1}`);
      }
      assert.match(html, /href="#print-it">Printable worksheet/, route);
    }
  }
});

test('the hub and class maps link every lesson, with worksheet shortcuts on the class maps', () => {
  const pages = new Map(mathsPages(data).map(({ route, html }) => [route, html]));
  const hub = pages.get('/learn/maths/');
  for (const cls of live) {
    const map = pages.get(classRoute(cls));
    for (const chapter of cls.chapters) {
      const lesson = chapterRoute(cls, chapter);
      assert.ok(hub.includes(`href="${lesson}"`), `${lesson} is not linked from the hub`);
      assert.ok(map.includes(`href="${lesson}" data-mp-chapter-link="${chapter.id}"`), lesson);
      assert.ok(map.includes(`href="${lesson}#print-it"`), `${lesson} has no direct worksheet link`);
      assert.match(pages.get(lesson), /<section[^>]*id="print-it"/, lesson);
    }
  }
});

test('pre-primary chapters finish at the next class instead of a nonexistent practice paper', () => {
  const pages = new Map(mathsPages(data).map(({ route, html }) => [route, html]));
  for (const [from, to] of [['pp1', 'pp2'], ['pp2', 'class-1']]) {
    const cls = live.find((item) => item.id === from);
    const lesson = pages.get(chapterRoute(cls, cls.chapters.at(-1)));
    assert.doesNotMatch(lesson, new RegExp(`#paper-${from}`));
    const finish = [lesson.match(/<div[^>]*data-mp-next[^>]*>([\s\S]*?)<\/div>/)?.[1],
      lesson.match(/<nav[^>]*class="mp-pager"[^>]*>([\s\S]*?)<\/nav>/)?.[1]];
    for (const block of finish) assert.ok(block?.includes(`href="/learn/maths/${to}/"`), from);
  }
});

test('game breadcrumbs and the About call to action point to the playable catalogue', () => {
  assert.ok(inventoried.has('/play/'));
  const about = readFileSync(join(root, 'about.html'), 'utf8');
  assert.match(about, /href="\/play\/"[^>]*>Try Our Games/);
  for (const app of ['clock-master', 'math-tank', 'otter-element', 'space-academy']) {
    const html = readFileSync(join(root, 'apps', `${app}.html`), 'utf8');
    assert.match(html, /href="\/play\/">Games<\/a>/, app);
    const crumbs = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map(([, json]) => JSON.parse(json)).find((item) => item['@type'] === 'BreadcrumbList');
    assert.equal(crumbs.itemListElement.find((step) => step.name === 'Games')?.item, `${origin}/play/`, app);
  }
});

test('the SEO checker rejects ratings, a missing LearningResource and a missing canonical', () => {
  const route = '/learn/maths/class-1/numbers/';
  const html = readFileSync(join(root, 'learn', 'maths', 'class-1', 'numbers', 'index.html'), 'utf8');
  assert.ok(seoProblems(html.replace('"isAccessibleForFree":true', '"aggregateRating":{"ratingValue":5}'), route, origin).length);
  assert.ok(seoProblems(html.replace('rel="canonical"', 'rel="alternate"'), route, origin).length);
  assert.ok(seoProblems(html.replace('<h1', '<h1 data-x></h1><h1'), route, origin).length);
});

test('lesson redirects stay crawlable, point to the canonical target and are absent from the sitemap', () => {
  const sitemap = readFileSync(join(root, 'sitemap.xml'), 'utf8');
  for (const { from, to } of redirects(data)) {
    assert.ok(ARCHIVE_ROUTES.includes(from) || ARCHIVE_ROUTES.has?.(from), from);
    assert.ok(!sitemap.includes(`${origin}${from}<`), `${from} must not be in the sitemap`);
    assert.ok(sitemap.includes(`${origin}${to}<`), `${to} must be in the sitemap`);
    const html = readFileSync(join(root, ...from.slice(1).split('/'), ...(from.endsWith('/') ? ['index.html'] : [])), 'utf8');
    assert.doesNotMatch(html, /<meta\b[^>]*\bname="robots"/i, from);
    assert.ok(html.includes(`<meta http-equiv="refresh" content="0; url=${to}">`), `${from} must redirect to ${to}`);
    assert.ok(html.includes(`<link rel="canonical" href="${origin}${to}">`), `${from} must consolidate into ${to}`);
    assert.ok(html.includes(`<a href="${to}">`), `${from} must link to ${to}`);
  }
  for (const route of mathsRoutes()) assert.ok(sitemap.includes(`<loc>${origin}${route}</loc>`), `${route} in sitemap`);
});

test('chapter pages mount in-page Practise and Print widgets with static fallbacks and a back/next pager', () => {
  for (const cls of live) for (const ch of cls.chapters) {
    const html = readFileSync(join(root, ...chapterRoute(cls, ch).slice(1).split('/'), 'index.html'), 'utf8');
    const grade = ch.source?.split('/')[0] ?? cls.grade ?? cls.id;
    assert.match(html, new RegExp(`data-mp-practice data-grade="${grade}"`));
    assert.match(html, new RegExp(`data-mp-print data-grade="${grade}"`));
    assert.match(html, /data-mp-printed hidden/);
    assert.match(html, /Open the full worksheet builder|open the full worksheet builder/);
    assert.match(html, /aria-label="Chapter navigation"/);
    assert.ok(html.includes(`Back to ${cls.label} map`));
  }
});

test('the worksheet generator serves every chapter at every level and count the Print step offers', () => {
  for (const cls of live) for (const ch of cls.chapters) {
    const [grade, chapter] = (ch.source ?? `${cls.id}/${ch.id}`).split('/');
    for (const level of [1, 2, 3]) for (const count of [5, 10, 12, 20]) {
      const sheet = generateAcademyWorksheet({ grade, chapter, level, count, seed: 'all-lessons-release' });
      assert.equal(sheet.questions.length, count, `${grade}/${chapter} level ${level} count ${count}`);
    }
  }
});

test('Maths Path pages and scripts use no cookies, analytics, ads or third-party requests', () => {
  for (const route of mathsRoutes()) {
    const html = readFileSync(join(root, ...route.slice(1).split('/'), 'index.html'), 'utf8');
    assert.ok(!/document\.cookie|adsbygoogle|googletagmanager|google-analytics|gtag\(|<iframe/i.test(html), route);
    for (const [, src] of html.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)) assert.ok(src.startsWith(origin), `${route} external ${src}`);
  }
  for (const file of ['app', 'core', 'check', 'progress', 'print', 'practice']) {
    assert.ok(!/document\.cookie|fetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(readFileSync(join(root, 'js', 'maths-path', `${file}.mjs`), 'utf8')), file);
  }
});

test('progress records printed and reports when it cannot be saved', () => {
  const p = createProgress(memoryStorage());
  assert.equal(p.update('class-1', 'time', { printed: true }), true);
  assert.equal(p.get('class-1', 'time').printed, true);
  assert.equal(createProgress(memoryStorage({ failSet: true })).update('class-1', 'time', { printed: true }), false);
});

import { dataProblems } from './maths-path-schema.mjs';
import { syncInventoryText, pickList } from './build-maths-path.mjs';
import { runProgram } from '../js/maths-path/logic-board.mjs';
import { weekdayOf } from '../js/maths-path/calendar.mjs';

test('content lives in one file per class and the index lists them in order', () => {
  const index = JSON.parse(readFileSync(join(root, '_data', 'maths-path.json'), 'utf8'));
  assert.deepEqual(loadData(root).classes.map((c) => c.id), index.classes);
  for (const id of index.classes) assert.equal(JSON.parse(readFileSync(join(root, '_data', 'maths-path', `${id}.json`), 'utf8')).id, id);
});

test('the data validator accepts the shipped data and explains common authoring mistakes', () => {
  assert.deepEqual(dataProblems(data, { root }), []);
  const broken = structuredClone(data);
  const ch = broken.classes.find((c) => c.id === 'class-1').chapters[0];
  ch.outcomes = ['I can count.'];
  ch.see[0].widget = { w: 'nope', c: {} };
  ch.see[1].text = ['This is IMO practice.'];
  ch.try[0].target = null;
  ch.play = { game: 'other' };
  const problems = dataProblems(broken, { root }).join('\n');
  for (const part of ['at least 3 outcomes', 'unknown widget "nope"', 'IMO or SOF', 'needs a target object', 'play.game must be one of']) assert.ok(problems.includes(part), part);
});

test('lesson search previews reject unanswered questions and metadata for a different class', () => {
  const broken = structuredClone(data);
  delete broken.classes.find((c) => c.id === 'pp1').search;
  delete broken.classes.find((c) => c.id === 'pp2').chapters[0].search;
  const geometry = broken.classes.find((c) => c.id === 'class-2').chapters.find((ch) => ch.id === 'geometry');
  geometry.search.title = 'Class 5 lines, shapes and solids worksheet';
  delete geometry.search.questions[0].answer;
  geometry.search.example.steps = [];
  const problems = dataProblems(broken, { root }).join('\n');
  assert.match(problems, /class pp1\.search: needs a title and description/);
  assert.match(problems, /pp2\/numbers\.search: needs a title, description, worked example and practice questions/);
  assert.match(problems, /class-2\/geometry\.search\.title: must start with the class label "Class 2"/);
  assert.match(problems, /class-2\/geometry\.search\.questions\[0\]\.answer: needs text/);
  assert.match(problems, /class-2\/geometry\.search\.example: steps must be/);
});

test('the inventory sync keeps the committed block and the learn class picker is generated', () => {
  const text = readFileSync(join(root, '_data', 'public-pages.json'), 'utf8');
  assert.equal(syncInventoryText(text, mathsPages(data).map((p) => p.route)), text);
  assert.ok(syncInventoryText(text, ['/learn/maths/', '/learn/maths/x/']).includes('"/learn/maths/x/"'));
  assert.ok(readFileSync(join(root, 'learn', 'index.html'), 'utf8').replaceAll('\r\n', '\n').includes(pickList(data)));
});

test('inventory sync preserves known freshness only for routes it keeps', () => {
  const text = [
    '{ "pages": [',
    '    { "route": "/learn/maths/", "lastmod": "2026-12-05" },',
    '    { "route": "/learn/maths/retired/", "lastmod": "2026-11-30" },',
    '    { "route": "/blog/" }',
    '] }',
  ].join('\r\n');
  const result = syncInventoryText(text, ['/learn/maths/', '/learn/maths/new/']);
  assert.deepEqual(JSON.parse(result).pages, [
    { route: '/learn/maths/', lastmod: '2026-12-05' },
    { route: '/learn/maths/new/' },
    { route: '/blog/' },
  ]);
  assert.equal(result.replaceAll('\r\n', '').includes('\n'), false);
});

test('every widget renders without undefined values and the new manipulatives ship a working sample', () => {
  for (const name of ['fractionBars', 'array', 'grid', 'chart', 'calendar', 'logicBoard']) {
    const w = WIDGETS[name];
    assert.ok(w?.sample?.config && w.sample.target, `${name} sample`);
    const html = w.render(w.sample.config);
    assert.ok(html.length > 50 && !/undefined|NaN|\[object/.test(html), name);
    assert.equal(typeof w.mount, 'function');
  }
  assert.equal(runProgram(WIDGETS.logicBoard.sample.config, ['E', 'E', 'N', 'N']).atGoal, true);
  assert.equal(runProgram(WIDGETS.logicBoard.sample.config, ['N', 'N']).atGoal, false);
  assert.equal(runProgram({ ...WIDGETS.logicBoard.sample.config, commands: 'turtle' }, ['forward', 'left', 'forward']).path.length, 2);
  assert.equal(weekdayOf(WIDGETS.calendar.sample.config, 1), 'Sunday');
  assert.equal(weekdayOf(WIDGETS.calendar.sample.config, 8), 'Sunday');
});

test('old Space Academy pages of a live class redirect to the chapter that teaches them, or to the class map', () => {
  const map = new Map(redirects(data).map((r) => [r.from, r.to]));
  assert.equal(map.get('/learn/olympiad/class-1/'), '/learn/maths/class-1/');
  assert.equal(map.get('/learn/olympiad/class-1/time.html'), '/learn/maths/class-1/time/');
  const fake = structuredClone(data);
  const c3 = fake.classes.find((c) => c.id === 'class-3'); c3.live = true; c3.grade = 'class-3';
  const rd = new Map(redirects(fake).map((r) => [r.from, r.to]));
  assert.equal(rd.get('/learn/olympiad/class-3/reasoning.html'), '/learn/maths/class-3/patterns/', 'first chapter that uses the source wins');
  assert.ok(rd.get('/learn/olympiad/class-3/'));
});


test('hub and old guide URL redirect to canonical pages and are excluded from the sitemap', () => {
  const map = new Map(redirects(data).map((r) => [r.from, r.to]));
  assert.equal(map.get('/learn/olympiad/'), '/learn/maths/');
  assert.equal(map.get('/learn/imo-preparation.html'), '/learn/olympiad-style-maths-preparation.html');
  const sitemap = readFileSync(join(root, 'sitemap.xml'), 'utf8');
  for (const from of map.keys()) assert.ok(!sitemap.includes(`otterlygames.com${from}<`), `${from} must not be in the sitemap`);
  assert.ok(sitemap.includes('/learn/olympiad-style-maths-preparation.html<'));
  assert.ok(inventoried.has('/learn/olympiad-style-maths-preparation.html'));
  assert.ok(!inventoried.has('/learn/imo-preparation.html'));
});

test('public HTML, metadata, JSON-LD and user-visible JS strings never name IMO or SOF', () => {
  const files = [];
  for (const route of inventoried) files.push(join(root, ...route.slice(1).split('/'), ...(route.endsWith('/') ? ['index.html'] : [])));
  for (const from of redirects(data).map((r) => r.from)) files.push(join(root, ...from.slice(1).split('/'), ...(from.endsWith('/') ? ['index.html'] : [])));
  for (const rel of ['js/worksheet-builder.js', 'js/space-academy/app.mjs', 'js/space-academy/curriculum.mjs', 'js/space-academy/curriculum-v1.mjs']) files.push(join(root, rel));
  for (const file of files) {
    if (!existsSync(file)) continue;
    let text = readFileSync(file, 'utf8');
    if (/\.m?js$/.test(file)) text = text.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
    assert.doesNotMatch(text, /\b(IMO|SOF)\b/, `${file} names IMO or SOF`);
  }
});