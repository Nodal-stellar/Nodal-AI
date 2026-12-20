# Nodal AI

[English](https://github.com/Nodal-stellar/Nodal-AI/blob/main/README.md) · [Français](./README.fr.md) · [Español](./README.es.md) · **Português (Brasil)** · [Hausa](./README.ha.md)

> Esta tradução acompanha o [README em inglês](https://github.com/Nodal-stellar/Nodal-AI/blob/main/README.md), que é a versão de referência.

**Kit de agentes modular e pronto para produção para fluxos PayFi autônomos na rede Stellar.**

O Nodal AI permite criar agentes autônomos que lidam com interações financeiras complexas: liquidações internacionais, gateways de pagamento entre máquinas e execução de contratos inteligentes. Ele oferece os componentes para fazer isso com segurança e eficiência na Stellar.

## Por que o Nodal AI?

- **PayFi autônomo:** suporte ao padrão de pagamento `x402`, para troca de valor entre máquinas.
- **Arquitetura modular:** adicione ferramentas e encadeie ações sem mexer na lógica de assinatura.
- **Segurança em primeiro lugar:** cada transação é simulada via Soroban RPC antes de ser enviada, e os segredos ficam fora do código.

## Início rápido

Pré-requisitos: Node.js 22 ou superior, npm, Git e o toolchain do Rust com o alvo `wasm32-unknown-unknown`.

1. **Clone o repositório e verifique o ambiente:**

   ```bash
   git clone https://github.com/Nodal-stellar/Nodal-AI.git
   cd Nodal-AI
   npm run doctor
   ```

2. **Configure o ambiente:**

   ```bash
   cp .env.example .env
   npm run setup
   ```

   O script interativo `setup` pergunta os valores necessários (você também pode editar o `.env` manualmente). No mínimo: `AGENT_SECRET_KEY`, `HORIZON_URL`, `SOROBAN_RPC_URL` e `X402_ASSET_ISSUER`. Use apenas uma chave de testnet.

3. **Instale as dependências:**

   ```bash
   npm install
   ```

4. **Verifique a instalação:**

   ```bash
   npm run build
   npm run test:all
   ```

   `npm run test:all` executa os testes de TypeScript e de Rust. Somente TypeScript: `npm run test:ts`.

Próximos passos: [README completo em inglês](https://github.com/Nodal-stellar/Nodal-AI#readme), [documentação](https://nodal-stellar.github.io/Nodal-AI/) e [guia de contribuição](https://github.com/Nodal-stellar/Nodal-AI/blob/main/CONTRIBUTING.md).
