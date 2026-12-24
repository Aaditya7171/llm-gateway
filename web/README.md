# LLM Gateway Playground

The preview shows the responsive request and response panes and a static lifecycle overview. It runs independently of Express and PostgreSQL and needs no API keys.

Use Node.js 24 and npm. From `web/`, run `npm ci` and then `npm run dev`.

## Checks

- `npm run lint` checks TypeScript and React rules.
- `npm run format:check` checks formatting.
- `npm run build` type-checks the project and builds `dist/`.
- `npm run preview` serves the production build locally.

At widths below 768px the panes stack and the lifecycle runs vertically. Tab to the GitHub link to check the focus outline.
