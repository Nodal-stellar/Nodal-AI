/**
 * docs/.vitepress/config.ts
 *
 * VitePress documentation site configuration for Nodal AI.
 *
 * Versioning strategy
 * ───────────────────
 * - "next" (HEAD / main) is the default browsable version.
 * - Stable releases are linked from the version-picker nav item.
 * - Each stable release has its own "What's New in vX.Y.Z" page under
 *   docs/releases/ generated from CHANGELOG.md at release time.
 *
 * Local preview:
 *   npx vitepress dev docs
 *
 * Production build:
 *   npx vitepress build docs
 *
 * References:
 *   https://vitepress.dev/reference/site-config
 *   https://vitepress.dev/reference/default-theme-config
 */

import { defineConfig } from "vitepress";

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Released stable versions listed newest-first.
 * Update this list when cutting a new release.  The docs workflow
 * (.github/workflows/docs.yml) also reads CURRENT_RELEASE to generate the
 * matching What's New page automatically.
 */
const RELEASES: { version: string; label: string }[] = [
  // { version: "1.0.0", label: "v1.0.0" },   ← uncomment when v1.0.0 is tagged
];

const VERSION_PICKER_ITEMS = [
  { text: "next (main)", link: "/" },
  ...RELEASES.map((r) => ({
    text: r.label,
    link: `/releases/whats-new-${r.version}`,
  })),
];

// ─── Site config ──────────────────────────────────────────────────────────────

export default defineConfig({
  title: "Nodal AI",
  description:
    "Modular, production-ready Agent Kit for autonomous PayFi flows on the Stellar Network.",

  // Output directory for GitHub Pages deployment
  outDir: "../dist/docs",

  // Show last-updated timestamp on each page (uses git commit date)
  lastUpdated: true,

  // Markdown options
  markdown: {
    // Render Mermaid diagrams (used in ARCHITECTURE.md and README.md)
    // VitePress 1.x ships with @mermaid-js support; just enable the theme
    theme: {
      light: "github-light",
      dark: "github-dark",
    },
  },

  // ── Theme configuration ───────────────────────────────────────────────────
  themeConfig: {
    logo: "/logo.svg",
    siteTitle: "Nodal AI",

    // ── Version picker ───────────────────────────────────────────────────
    // Renders a dropdown in the nav bar so users can switch between the
    // "next" (HEAD) docs and the docs for any tagged release.
    nav: [
      { text: "Home", link: "/" },
      { text: "Architecture", link: "/architecture" },
      {
        text: "Tutorials",
        items: [
          {
            text: "AI wallet with spending limits",
            link: "/tutorials/ai-wallet-with-spending-limits",
          },
          {
            text: "Build a paid AI API with x402",
            link: "/tutorials/paid-ai-api-with-x402",
          },
        ],
      },
      {
        text: "Releases",
        items: VERSION_PICKER_ITEMS,
      },
      {
        text: "GitHub",
        link: "https://github.com/Nodal-stellar/Nodal-AI",
      },
    ],

    // ── Sidebar ──────────────────────────────────────────────────────────
    sidebar: [
      {
        text: "Getting Started",
        items: [
          { text: "Home", link: "/" },
          { text: "Architecture", link: "/architecture" },
        ],
      },
      {
        text: "Tutorials",
        items: [
          {
            text: "AI wallet with spending limits",
            link: "/tutorials/ai-wallet-with-spending-limits",
          },
          {
            text: "Build a paid AI API with x402",
            link: "/tutorials/paid-ai-api-with-x402",
          },
        ],
      },
      {
        text: "Releases",
        collapsed: false,
        items: [
          { text: "What's New", link: "/releases/whats-new" },
          ...RELEASES.map((r) => ({
            text: `v${r.version}`,
            link: `/releases/whats-new-${r.version}`,
          })),
        ],
      },
      {
        text: "Reference",
        items: [
          { text: "Load Testing", link: "/load-testing" },
        ],
      },
    ],

    // ── Social links ─────────────────────────────────────────────────────
    socialLinks: [
      { icon: "github", link: "https://github.com/Nodal-stellar/Nodal-AI" },
    ],

    // ── Footer ───────────────────────────────────────────────────────────
    footer: {
      message: "Released under the MIT License.",
      copyright: "Copyright © Nodal AI contributors",
    },

    // ── Edit link ────────────────────────────────────────────────────────
    editLink: {
      pattern:
        "https://github.com/Nodal-stellar/Nodal-AI/edit/main/docs/:path",
      text: "Edit this page on GitHub",
    },

    // ── Full-text search (built-in, no Algolia key required) ─────────────
    search: {
      provider: "local",
    },
  },

  // ── Head tags ─────────────────────────────────────────────────────────────
  head: [
    ["meta", { name: "theme-color", content: "#6366f1" }],
    ["meta", { property: "og:title", content: "Nodal AI — Stellar PayFi Agent Kit" }],
    [
      "meta",
      {
        property: "og:description",
        content:
          "Modular, production-ready Agent Kit for autonomous PayFi flows on the Stellar Network.",
      },
    ],
  ],
});
import { defineConfig } from 'vitepress'

const base = process.env.BASE_URL || '/'
const siteUrl = 'https://nodal-stellar.github.io/Nodal-AI/'
const ogImage = `${siteUrl}og.png`

export default defineConfig({
  title: 'Nodal AI',
  description: 'Modular, secure Stellar Agent Kit with PayFi / x402 support',
  lang: 'en-US',
  
  base,
  sitemap: { hostname: siteUrl },

  head: [
    ['link', { rel: 'icon', type: 'image/png', href: `${base}logo.png` }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'Nodal AI' }],
    ['meta', { property: 'og:image', content: ogImage }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:image', content: ogImage }]
  ],

  transformPageData(pageData, { siteConfig }) {
    const path = pageData.relativePath.replace(/index\.md$/, '').replace(/\.md$/, '.html')
    const url = siteUrl + path
    const title = pageData.title || 'Nodal AI'
    const description = pageData.description || siteConfig.site.description
    pageData.frontmatter.head = [
      ...(pageData.frontmatter.head ?? []),
      ['link', { rel: 'canonical', href: url }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { name: 'twitter:title', content: title }],
      ['meta', { name: 'twitter:description', content: description }]
    ]
  },

  // TypeDoc's finished HTML site is published as static files, not compiled as pages.
  srcExclude: ['public/**'],
  
  themeConfig: {
    logo: '/logo.png',
    search: { provider: 'local' },

    nav: [
      { text: 'Guide', link: '/guide/introduction' },
      { text: 'Cookbook', link: '/cookbook/' },
      { text: 'API Reference', link: '/guide/api-reference' },
      { text: 'Design', link: '/guide/design' }
    ],

    sidebar: [
        {
          text: 'Getting Started',
          items: [
            { text: 'Introduction', link: '/guide/introduction' },
            { text: 'Why Nodal AI?', link: '/guide/why' },
            { text: 'Comparison', link: '/guide/comparison' },
            { text: 'Installation', link: '/guide/installation' },
            { text: 'Quick Start', link: '/guide/quick-start' },
            { text: 'Contributors', link: '/contributors' }
          ]
        },
        {
          text: 'Core Concepts',
          items: [
            { text: 'Architecture', link: '/guide/architecture' },
            { text: 'Agent Configuration', link: '/guide/agent-config' },
            { text: 'Tools System', link: '/guide/tools' },
            { text: 'Task Type Reference', link: '/guide/task-types/' },
            { text: 'MCP Server', link: '/guide/mcp' }
          ]
        },
        {
          text: 'AI & Automation',
          items: [
            { text: 'AI Payment Safety', link: '/guide/ai-safety' },
            { text: 'Planning & Confirmation', link: '/guide/planning' },
            { text: 'Triggers', link: '/guide/triggers' },
            { text: 'Approvals', link: '/guide/approvals' },
            { text: 'Chat Approvals', link: '/guide/chat-approvals' },
            { text: 'Tutorial: MCP Client', link: '/tutorials/mcp-client' },
            { text: 'Tutorial: Escrow Trigger', link: '/tutorials/trigger-escrow-release' }
          ]
        },
        {
          text: 'PayFi & x402',
          items: [
            { text: 'Payment Standard', link: '/guide/payfi' },
            { text: 'MPP Payments', link: '/guide/mpp' },
            { text: 'Security Model', link: '/guide/security' }
          ]
        },
        {
          text: 'Reference',
          items: [
            { text: 'Setup, Docker, Testing', link: '/reference/setup' },
            { text: 'Security and Operations', link: '/reference/operations' },
            { text: 'Payment Protocols', link: '/reference/protocols' },
            { text: 'Examples', link: '/reference/examples' }
          ]
        },
        {
          text: 'API',
          items: [
            { text: 'API Reference', link: '/guide/api-reference' }
          ]
        },
        {
          text: 'Design',
          items: [
            { text: 'On-Chain Policy', link: '/guide/design' }
          ]
        }
    ],

    socialLinks: [
      { icon: 'github', link: 'https://github.com/Nodal-stellar/Nodal-AI' }
    ],

    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2024-present Nodal AI'
    }
  }
})
