// Reads the 3 most recently finished books from the Notion Library and
// rewrites the BOOKS list in bookshelf.html. Run by GitHub Actions nightly.
// Needs env NOTION_TOKEN (a Notion integration token with access to the Library).

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TOKEN = process.env.NOTION_TOKEN;
if (!TOKEN) { console.error("NOTION_TOKEN not set"); process.exit(1); }

const BOOKS_DB = "4384e259-65a2-814b-81a2-e740fcd85a7c"; // Library → Books
const COLORS = ["#3a2e28", "#2d3a33", "#2a2f3b", "#3a2f22", "#2f2a3a"];
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const text = (rt) => (rt || []).map((t) => t.plain_text).join("");

async function queryReadBooks() {
  const r = await fetch(`https://api.notion.com/v1/databases/${BOOKS_DB}/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json" },
    body: JSON.stringify({
      filter: { property: "Status", select: { equals: "Read" } },
      sorts: [{ property: "Finished", direction: "descending" }],
      page_size: 3,
    }),
  });
  if (!r.ok) throw new Error(`Notion ${r.status}: ${await r.text()}`);
  return (await r.json()).results;
}

async function coverFor(title, author) {
  try {
    const q = new URLSearchParams({ title, author, limit: "1" });
    const d = await (await fetch(`https://openlibrary.org/search.json?${q}`)).json();
    const cid = d.docs?.[0]?.cover_i;
    return cid ? `https://covers.openlibrary.org/b/id/${cid}-L.jpg` : "";
  } catch { return ""; }
}

const results = await queryReadBooks();
const books = [];
for (const [i, page] of results.entries()) {
  const p = page.properties;
  const title = text(p["Title"]?.title);
  const author = text(p["Author"]?.rich_text);
  books.push({ title, author, cover: await coverFor(title, author), color: COLORS[i % COLORS.length] });
}

if (!books.length) { console.log("No 'Read' books found — leaving the shelf unchanged."); process.exit(0); }

const file = join(ROOT, "bookshelf.html");
const html = readFileSync(file, "utf8");
const block = `/* BOOKS_START */\nconst BOOKS = ${JSON.stringify(books, null, 2)};\n/* BOOKS_END */`;
const updated = html.replace(/\/\* BOOKS_START \*\/[\s\S]*?\/\* BOOKS_END \*\//, block);
if (updated === html) { console.error("Could not find BOOKS markers in bookshelf.html"); process.exit(1); }
writeFileSync(file, updated);
console.log(`Shelf updated with: ${books.map((b) => b.title).join(", ")}`);
