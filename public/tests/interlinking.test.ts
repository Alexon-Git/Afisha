import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { ARTICLE_LINKS, CALENDAR_SLUG, LANDING_TEXT, articlesForLanding, linksForArticle } from '../src/domain/interlinking.ts';

const articlesDir = new URL('../../backend/content/seo_articles/', import.meta.url);
const landingPaths = Object.keys(LANDING_TEXT);

test('every article in the link map has a source file', () => {
  for (const slug of Object.keys(ARTICLE_LINKS)) assert.ok(existsSync(new URL(`${slug}.md`, articlesDir)), slug);
});

test('article links point only to mapped articles and never to themselves', () => {
  for (const [slug, links] of Object.entries(ARTICLE_LINKS)) {
    for (const target of links.articles) {
      assert.notEqual(target, slug, `${slug} links to itself`);
      assert.ok(target in ARTICLE_LINKS, `${slug} -> unknown article ${target}`);
    }
    assert.equal(new Set(links.articles).size, links.articles.length, `${slug}: duplicate article links`);
    assert.equal(new Set(links.landings).size, links.landings.length, `${slug}: duplicate landing links`);
  }
});

test('article landings are known landing paths with unique text', () => {
  for (const [slug, links] of Object.entries(ARTICLE_LINKS))
    for (const path of links.landings) assert.ok(landingPaths.includes(path), `${slug} -> unknown landing ${path}`);
  const paragraphs = Object.values(LANDING_TEXT).flat().flatMap(section => section.p);
  assert.equal(new Set(paragraphs).size, paragraphs.length, 'duplicate landing paragraphs');
});

test('every landing is reachable from at least one article, calendar article exists', () => {
  for (const path of landingPaths) assert.ok(articlesForLanding(path).length > 0, `no article links to ${path}`);
  assert.ok(CALENDAR_SLUG in ARTICLE_LINKS);
  assert.deepEqual(linksForArticle('missing-slug'), { landings: [], articles: [] });
});
