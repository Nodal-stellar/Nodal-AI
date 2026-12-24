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
            { text: 'Playground', link: '/guide/playground' },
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
            { text: 'MCP Server', link: '/guide/mcp' },
            { text: 'Use with AI assistants', link: '/guide/ai-assistants' }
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
            { text: 'On-Chain Policy', link: '/guide/design' },
            { text: 'A2A Protocol', link: '/design/a2a' },
            { text: 'AP2 Mandates', link: '/design/ap2' }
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
