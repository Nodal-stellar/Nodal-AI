import { defineConfig } from 'vitepress'

const base = process.env.BASE_URL || '/'

export default defineConfig({
  title: 'Nodal AI',
  description: 'Modular, secure Stellar Agent Kit with PayFi / x402 support',
  lang: 'en-US',
  
  base,

  // TypeDoc's finished HTML site is published as static files, not compiled as pages.
  srcExclude: ['public/**'],
  
  themeConfig: {
    nav: [
      { text: 'Guide', link: '/guide/introduction' },
      { text: 'Cookbook', link: '/cookbook/' },
      { text: 'API Reference', link: '/guide/api-reference' },
      { text: 'Design', link: '/guide/design' }
    ],

    sidebar: {
      '/guide/': [
        {
          text: 'Getting Started',
          items: [
            { text: 'Introduction', link: '/guide/introduction' },
            { text: 'Why Nodal AI?', link: '/guide/why' },
            { text: 'Installation', link: '/guide/installation' },
            { text: 'Quick Start', link: '/guide/quick-start' }
          ]
        },
        {
          text: 'Core Concepts',
          items: [
            { text: 'Architecture', link: '/guide/architecture' },
            { text: 'Agent Configuration', link: '/guide/agent-config' },
            { text: 'Tools System', link: '/guide/tools' },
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
      '/cookbook/': [
        {
          text: 'Cookbook',
          items: [
            { text: 'Overview', link: '/cookbook/' },
            { text: 'Send XLM', link: '/cookbook/send-xlm' },
            { text: 'Send USDC', link: '/cookbook/send-usdc' },
            { text: 'Pay in USDC via a path payment', link: '/cookbook/pay-usdc-via-path-payment' },
            { text: 'Pay many recipients at once', link: '/cookbook/batch-payout' },
            { text: 'Retry a payment safely', link: '/cookbook/idempotent-payments' },
            { text: 'Pay an x402 API', link: '/cookbook/pay-x402-api' },
            { text: 'Paywall an Express route', link: '/cookbook/paywall-express-route' },
            { text: 'Cap spending per asset', link: '/cookbook/cap-spending-per-asset' },
            { text: 'Require approval above $50', link: '/cookbook/require-approval' },
            { text: 'Handle failures by type', link: '/cookbook/handle-errors' },
            { text: 'Fund a testnet account', link: '/cookbook/fund-testnet-account' },
            { text: 'Add a trustline', link: '/cookbook/add-trustline' },
            { text: 'Check a balance', link: '/cookbook/check-balance' },
            { text: 'React to incoming payments', link: '/cookbook/listen-for-incoming-payments' },
            { text: 'Track transactions with events', link: '/cookbook/track-transactions' }
          ]
        }
      ]
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/your-org/nodal-ai' }
    ],

    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2024-present Nodal AI'
    }
  }
})
