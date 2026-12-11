import { defineConfig } from 'vite';

export default defineConfig({
    // HERE hosting sets APP_BASE_URL for its build; `./` keeps a local build loadable from any folder.
    base: process.env.APP_BASE_URL || './',
});
