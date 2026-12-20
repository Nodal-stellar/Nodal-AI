# Nodal AI

[English](https://github.com/Nodal-stellar/Nodal-AI/blob/main/README.md) · [Français](./README.fr.md) · [Español](./README.es.md) · [Português (Brasil)](./README.pt-BR.md) · **Hausa**

> Wannan fassara tana bin [README na Turanci](https://github.com/Nodal-stellar/Nodal-AI/blob/main/README.md), wanda shi ne tushe.

**Kayan aikin wakili (Agent Kit) mai sassa, wanda ke shirye don amfani, domin ayyukan PayFi masu zaman kansu a kan hanyar sadarwar Stellar.**

Nodal AI yana taimaka maka gina wakilai masu zaman kansu da ke gudanar da hada-hadar kuɗi masu sarƙaƙiya: biyan kuɗi tsakanin ƙasashe, hanyoyin biyan kuɗi tsakanin na'ura da na'ura, da aiwatar da kwangiloli masu wayo. Yana ba da abubuwan da ake bukata don yin hakan cikin aminci da inganci a kan Stellar.

## Me ya sa Nodal AI?

- **PayFi mai zaman kansa:** yana goyon bayan ma'aunin biyan kuɗi na `x402` don musayar daraja tsakanin na'ura da na'ura.
- **Tsarin sassa:** ƙara kayan aiki kuma haɗa ayyuka ba tare da taɓa tsarin sa hannu ba.
- **Tsaro da farko:** ana yin gwajin kowace ma'amala ta Soroban RPC kafin a aika ta, kuma ba a saka asirai a cikin lambar ba.

## Farawa da sauri

Abubuwan da ake buƙata: Node.js 22 ko sama, npm, Git, da kayan aikin Rust tare da `wasm32-unknown-unknown`.

1. **Kwafi (clone) ma'ajiyar kuma tabbatar da muhalli:**

   ```bash
   git clone https://github.com/Nodal-stellar/Nodal-AI.git
   cd Nodal-AI
   npm run doctor
   ```

2. **Saita muhalli:**

   ```bash
   cp .env.example .env
   npm run setup
   ```

   Rubutun `setup` zai tambaye ka ƙimar da ake buƙata (kana iya gyara `.env` da hannu). Aƙalla: `AGENT_SECRET_KEY`, `HORIZON_URL`, `SOROBAN_RPC_URL` da `X402_ASSET_ISSUER`. Yi amfani da makullin testnet kawai.

3. **Sanya dogaro (dependencies):**

   ```bash
   npm install
   ```

4. **Tabbatar da shigarwa:**

   ```bash
   npm run build
   npm run test:all
   ```

   `npm run test:all` yana gudanar da gwajin TypeScript da na Rust. Don TypeScript kawai: `npm run test:ts`.

Mataki na gaba: [cikakken README da Turanci](https://github.com/Nodal-stellar/Nodal-AI#readme), [takardun bayani](https://nodal-stellar.github.io/Nodal-AI/) da [jagorar bayar da gudummawa](https://github.com/Nodal-stellar/Nodal-AI/blob/main/CONTRIBUTING.md).
