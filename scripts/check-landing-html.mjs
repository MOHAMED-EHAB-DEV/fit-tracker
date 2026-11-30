#!/usr/bin/env node
/**
 * Checks the prerendered landing page after a production build:
 *
 *   node scripts/check-landing-html.mjs [distDir]   (default: .next)
 *
 * Crawlers that do not run JavaScript read this HTML as it is, so the content
 * must be in the document flow (not in a hidden streamed segment), with one
 * <h1>, the head tags search engines read, and one JSON-LD block that matches
 * the visible FAQ. Needs APP_URL (or Vercel's production URL) at build time,
 * because the canonical link and the JSON-LD are absolute.
 */
import fs from "node:fs";
import path from "node:path";

const distDir = process.argv[2] || ".next";
const file = path.join(distDir, "server", "app", "index.html");
const failures = [];
const fail = (message) => failures.push(message);

if (!fs.existsSync(file)) {
  console.error(`check-landing-html: ${file} not found. Run a production build first (next build).`);
  process.exit(1);
}

const html = fs.readFileSync(file, "utf8");
const headEnd = html.indexOf("</head>");
const head = headEnd === -1 ? "" : html.slice(0, headEnd);
if (headEnd === -1) fail("no </head> found");

// 1. Content in the flow: no Suspense segment moved out of place.
if (html.includes('hidden id="S:') || html.includes('<template id="B:')) {
  fail(
    'the page has a hidden streamed segment (hidden id="S:" or <template id="B:"): a Suspense boundary ' +
      "(often a loading.tsx above the route) moved the content out of the HTML flow"
  );
}

// 2. Exactly one <h1>.
const h1Count = (html.match(/<h1[\s>]/g) || []).length;
if (h1Count !== 1) fail(`expected exactly one <h1>, found ${h1Count}`);

// 3. Head tags.
if (!/<title>[^<]+<\/title>/.test(head)) fail("<title> missing from <head>");
if (!/<link[^>]*rel="canonical"[^>]*>/.test(head)) fail('rel="canonical" missing from <head> (is APP_URL set for the build?)');
if (!/<meta[^>]*name="robots"[^>]*content="index, follow[^"]*"/.test(head)) {
  fail('robots meta with "index, follow" missing from <head>');
}

// 4. One JSON-LD block that parses and holds the expected nodes.
const blocks = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
if (blocks.length !== 1) {
  fail(`expected exactly one application/ld+json block, found ${blocks.length} (is APP_URL set for the build?)`);
} else {
  let data = null;
  try {
    data = JSON.parse(blocks[0]);
  } catch (error) {
    fail(`JSON-LD does not parse: ${error.message}`);
  }
  if (data) {
    const nodes = Array.isArray(data["@graph"]) ? data["@graph"] : [data];
    const byType = (type) => nodes.find((node) => node["@type"] === type);
    for (const type of ["WebSite", "WebApplication", "FAQPage"]) {
      if (!byType(type)) fail(`JSON-LD has no ${type} node`);
    }
    const faq = byType("FAQPage");
    const detailsCount = (html.match(/<details[\s>]/g) || []).length;
    const questions = Array.isArray(faq?.mainEntity) ? faq.mainEntity.length : 0;
    if (faq && questions !== detailsCount) {
      fail(`FAQPage has ${questions} questions but the page has ${detailsCount} <details> items`);
    }
    if (/"(aggregateRating|review)"/.test(blocks[0])) {
      fail("JSON-LD contains aggregateRating or review, which the page does not show");
    }
  }
}

if (failures.length) {
  console.error(`check-landing-html: ${file}`);
  for (const message of failures) console.error(`  ✗ ${message}`);
  process.exit(1);
}
console.log(`check-landing-html: ${file} OK (content in flow, one <h1>, head tags, JSON-LD matches the FAQ)`);
