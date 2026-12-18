const path = require("path");
const Module = require("module");

require("ts-node/register/transpile-only");

const projectRoot = __dirname;
const originalResolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request && request.startsWith("@/")) {
    const resolvedRequest = path.join(projectRoot, request.slice(2));
    return originalResolveFilename.call(
      this,
      resolvedRequest,
      parent,
      isMain,
      options
    );
  }

  return originalResolveFilename.call(this, request, parent, isMain, options);
};

const baseUrl = "https://www.growthepie.com";

const mainSitemaps = [
  "https://www.growthepie.com/server-sitemap.xml",
  "https://www.growthepie.com/server-applications-sitemap.xml",
  "https://www.growthepie.com/chains-sitemap.xml",
  "https://www.growthepie.com/fundamentals-sitemap.xml",
  "https://www.growthepie.com/quick-bites-sitemap.xml",
  "https://www.growthepie.com/answers-sitemap.xml",
];

// for www.growthepie.com & dev.growthepie.com
const gtpMain = {
  siteUrl: "https://www.growthepie.com",
  generateRobotsTxt: true,
  generateIndexSitemap: true,
  additionalPaths: async () => [
    {
      loc: "/",
      changefreq: "daily",
      priority: "1.0",
      lastmod: new Date().toISOString(),
    },
    {
      loc: "/sales",
      changefreq: "weekly",
      priority: 0.9,
      lastmod: new Date().toISOString(),
    },
    {
      loc: "/privacy-policy",
      changefreq: "monthly",
      priority: 0.7,
      lastmod: "2026-05-21T00:00:00.000Z",
    },
    {
      loc: "/data-terms",
      changefreq: "monthly",
      priority: 0.7,
      lastmod: "2026-06-02T00:00:00.000Z",
    },
  ],

  // Keep non-pages & internals out of XML sitemaps
  exclude: [
    "/server-sitemap.xml",
    "/applications-sitemap.xml",
    "/quick-bites-sitemap.xml",
    "/answers-sitemap.xml",
    // internals
    "/_next/*",
    "/_next/image*",
    "/api/*",
    "/testchart",
    "/icons",
    // existing
    "/blog",
    "/trackers/*",
    "/blockspace/*",
    "/chain-list", // placeholder page
    "/economics",
    "/scroll",
    "/labels",
    "/embed/*",
    "/embed",
    "/fees",
    "/helpers",
    "/fees-explainer",
    "/contracts",
    "/refactor",
    "/gtpplayground",
    "/debug/*",
  ],

  robotsTxtOptions: {
    // This actually controls the robots.txt content
    policies: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/_next/image",     // the image optimizer endpoint
          "/_next/static",
          "/embed/",
          "/refactor",
          "/gtpplayground",
          "/debug/",
        ],
      },
    ],
    exclude: ["/server-sitemap.xml", "/server-applications-sitemap.xml"],
    additionalSitemaps: mainSitemaps,
  },
};

// fees & labels variants unchanged except add the same robots policies + /_next/* excludes
const gtpFees = {
  siteUrl: "https://fees.growthepie.com",
  generateRobotsTxt: true,
  exclude: [
    "/_next/*",
    "/_next/image*",
    "/api/*",
    "/blog",
    "/embed/*",
    "/embed",
    "/trackers/*",
    "/blockspace/*",
    "/fees",
    "/contracts",
    "/contributors",
    "/imprint",
    "/privacy-policy",
    "/server-sitemap.xml",
    "/helpers",
    "/fees-explainer",
    "/economics",
    "/scroll",
    "/labels",
    "/refactor",
    "/gtpplayground",
    "/debug/*",
  ],
  robotsTxtOptions: {
    policies: [
      { userAgent: "*", allow: "/", disallow: ["/_next/image", "/api/", "/gtpplayground", "/debug/"] },
    ],
    exclude: ["/server-sitemap.xml"],
  },
};

const gtpLabels = {
  siteUrl: "https://labels.growthepie.com",
  generateRobotsTxt: true,
  exclude: [
    "/_next/*",
    "/_next/image*",
    "/api/*",
    "/blog",
    "/embed/*",
    "/embed",
    "/trackers/*",
    "/blockspace/*",
    "/fees",
    "/contracts",
    "/contributors",
    "/imprint",
    "/privacy-policy",
    "/server-sitemap.xml",
    "/helpers",
    "/fees-explainer",
    "/economics",
    "/scroll",
    "/labels",
    "/refactor",
    "/gtpplayground",
    "/debug/*",
  ],
  robotsTxtOptions: {
    policies: [
      { userAgent: "*", allow: "/", disallow: ["/_next/image", "/api/", "/gtpplayground", "/debug/"] },
    ],
    exclude: ["/server-sitemap.xml"],
  },
};

let exportOjb = gtpMain;
if (baseUrl.includes("labels.")) exportOjb = gtpLabels;
if (baseUrl.includes("fees.")) exportOjb = gtpFees;

module.exports = exportOjb;
