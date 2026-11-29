// Lighthouse CI: audits the production build served locally (no backend needed
// for these public pages). Run: npm run build && npm run lighthouse
module.exports = {
  ci: {
    collect: {
      startServerCommand: 'npx vite preview --port 4173 --strictPort',
      startServerReadyPattern: 'Local',
      url: ['http://localhost:4173/home', 'http://localhost:4173/login'],
      numberOfRuns: 1,
      settings: {
        preset: 'desktop',
        chromeFlags: '--no-sandbox --headless=new --disable-gpu',
      },
    },
    assert: {
      assertions: {
        // Accessibility is a hard gate; the others warn so they are visible without blocking.
        'categories:accessibility': ['error', { minScore: 0.9 }],
        'categories:performance': ['warn', { minScore: 0.8 }],
        'categories:best-practices': ['warn', { minScore: 0.9 }],
        'categories:seo': ['warn', { minScore: 0.9 }],
      },
    },
    upload: {
      // Keep reports private (CI artifact), never on a public upload server.
      target: 'filesystem',
      outputDir: './.lighthouseci-reports',
    },
  },
};
