# HERE Hosted template

The starting point is a Vite app in vanilla JavaScript with pnpm. Change the framework, CSS tooling, build tool or package manager when the widget is better served by another one.

- Entry: `index.html` at the root.
- Code: `src/main.js` and further modules under `src/`.
- Styles: `src/styles.css` is the main stylesheet. It holds the theme CSS variables.
- Static files that must keep their names go in `public/`.
- Build config: `vite.config.ts`. Its `base` reads `APP_BASE_URL`; keep that when you change or replace the build config.
- Dependencies: add each new one at its current major version, never an older major from memory (for example, not React 18, Tailwind CSS 3 or Svelte 4).
- Connectors: `@here-io/studio` is a dependency. Import `connect` from it as `get_api_catalog()` describes.
- HERE Studio manages `.github/`. Don't edit it.
