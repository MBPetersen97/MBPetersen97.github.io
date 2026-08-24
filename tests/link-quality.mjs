import { LinkChecker, LinkState } from "linkinator";
import { startStaticServer } from "./server-lib.mjs";

const base = "http://127.0.0.1:4175";
const expectedPageCount = 15;
const server = await startStaticServer({ port: 4175 });
const checker = new LinkChecker();
const crawledPages = new Set();

checker.on("pagestart", (url) => {
  const parsed = new URL(url);
  parsed.hash = "";
  parsed.search = "";
  crawledPages.add(parsed.href);
});

try {
  const result = await checker.check({
    path: base + "/",
    recurse: true,
    cleanUrls: true,
    checkFragments: true,
    timeout: 10000,
    linksToSkip: async (link) => {
      const parsed = new URL(link, base);
      return parsed.protocol === "mailto:" || parsed.origin !== base;
    }
  });
  const broken = result.links.filter((link) => link.state === LinkState.BROKEN);
  if (!result.passed || broken.length) {
    throw new Error("broken internal links: " + JSON.stringify(broken));
  }
  if (crawledPages.size < expectedPageCount) {
    throw new Error(`crawl coverage ${crawledPages.size}/${expectedPageCount} pages`);
  }
  console.log(JSON.stringify({
    ok: true,
    pages_crawled: crawledPages.size,
    links_checked: result.links.length,
    fragments_checked: true
  }));
} finally {
  await new Promise((resolveClose) => server.close(resolveClose));
}
