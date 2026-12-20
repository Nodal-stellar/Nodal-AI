# Nodal AI

[English](https://github.com/Nodal-stellar/Nodal-AI/blob/main/README.md) · [Français](./README.fr.md) · **Español** · [Português (Brasil)](./README.pt-BR.md) · [Hausa](./README.ha.md)

> Esta traducción sigue el [README en inglés](https://github.com/Nodal-stellar/Nodal-AI/blob/main/README.md), que es la versión de referencia.

**Kit de agentes modular y listo para producción para flujos PayFi autónomos en la red Stellar.**

Nodal AI permite crear agentes autónomos que manejan interacciones financieras complejas: liquidaciones transfronterizas, pasarelas de pago entre máquinas y ejecución de contratos inteligentes. Ofrece las piezas para hacerlo de forma segura y eficiente en Stellar.

## ¿Por qué Nodal AI?

- **PayFi autónomo:** soporte del estándar de pago `x402` para el intercambio de valor entre máquinas.
- **Arquitectura modular:** agrega herramientas y encadena acciones sin tocar la lógica de firma.
- **Seguridad primero:** cada transacción se simula con Soroban RPC antes de enviarse, y los secretos nunca van en el código.

## Inicio rápido

Requisitos: Node.js 22 o superior, npm, Git y la cadena de herramientas de Rust con el objetivo `wasm32-unknown-unknown`.

1. **Clona el repositorio y verifica el entorno:**

   ```bash
   git clone https://github.com/Nodal-stellar/Nodal-AI.git
   cd Nodal-AI
   npm run doctor
   ```

2. **Configura el entorno:**

   ```bash
   cp .env.example .env
   npm run setup
   ```

   El script interactivo `setup` te pide los valores necesarios (también puedes editar `.env` a mano). Como mínimo: `AGENT_SECRET_KEY`, `HORIZON_URL`, `SOROBAN_RPC_URL` y `X402_ASSET_ISSUER`. Usa solo una clave de testnet.

3. **Instala las dependencias:**

   ```bash
   npm install
   ```

4. **Verifica la instalación:**

   ```bash
   npm run build
   npm run test:all
   ```

   `npm run test:all` ejecuta las pruebas de TypeScript y de Rust. Solo para TypeScript: `npm run test:ts`.

Siguientes pasos: [README completo en inglés](https://github.com/Nodal-stellar/Nodal-AI#readme), [documentación](https://nodal-stellar.github.io/Nodal-AI/) y [guía de contribución](https://github.com/Nodal-stellar/Nodal-AI/blob/main/CONTRIBUTING.md).
