# Nodal AI

[English](https://github.com/Nodal-stellar/Nodal-AI/blob/main/README.md) · **Français** · [Español](./README.es.md) · [Português (Brasil)](./README.pt-BR.md) · [Hausa](./README.ha.md)

> Cette traduction suit le [README anglais](https://github.com/Nodal-stellar/Nodal-AI/blob/main/README.md), qui fait foi.

**Kit d'agent modulaire, prêt pour la production, pour les flux PayFi autonomes sur le réseau Stellar.**

Nodal AI permet de créer des agents autonomes capables de gérer des interactions financières complexes : règlements transfrontaliers, passerelles de paiement machine à machine, exécution de contrats intelligents. Il fournit les briques pour le faire de façon sûre et efficace sur Stellar.

## Pourquoi Nodal AI ?

- **PayFi autonome :** prise en charge du standard de paiement `x402`, pour des échanges de valeur machine à machine.
- **Architecture modulaire :** ajoutez des outils et enchaînez des actions sans toucher à la logique de signature.
- **Sécurité d'abord :** chaque transaction est simulée via Soroban RPC avant diffusion, et les secrets restent hors du code.

## Démarrage rapide

Prérequis : Node.js 22 ou plus récent, npm, Git et la chaîne d'outils Rust avec la cible `wasm32-unknown-unknown`.

1. **Cloner le dépôt et vérifier l'environnement :**

   ```bash
   git clone https://github.com/Nodal-stellar/Nodal-AI.git
   cd Nodal-AI
   npm run doctor
   ```

2. **Configurer l'environnement :**

   ```bash
   cp .env.example .env
   npm run setup
   ```

   Le script interactif `setup` demande les valeurs requises (vous pouvez aussi modifier `.env` à la main). Au minimum : `AGENT_SECRET_KEY`, `HORIZON_URL`, `SOROBAN_RPC_URL` et `X402_ASSET_ISSUER`. Utilisez une clé de testnet uniquement.

3. **Installer les dépendances :**

   ```bash
   npm install
   ```

4. **Vérifier l'installation :**

   ```bash
   npm run build
   npm run test:all
   ```

   `npm run test:all` lance les tests TypeScript et Rust. Pour TypeScript seulement : `npm run test:ts`.

Suite : [README complet en anglais](https://github.com/Nodal-stellar/Nodal-AI#readme), [documentation](https://nodal-stellar.github.io/Nodal-AI/) et [guide de contribution](https://github.com/Nodal-stellar/Nodal-AI/blob/main/CONTRIBUTING.md).
