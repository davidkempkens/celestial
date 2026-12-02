import { defineConfig, devices } from '@playwright/test';

const PORT = 4321;

export default defineConfig({
    testDir: 'test/e2e',
    fullyParallel: true,
    // Each worker renders a full-screen canvas in software every frame; more of them starve each other
    workers: 3,
    forbidOnly: !!process.env.CI,
    reporter: 'list',
    use: {
        baseURL: `http://localhost:${PORT}`,
        trace: 'retain-on-failure'
    },
    projects: [
        {
            name: 'desktop',
            testMatch: 'desktop.spec.js',
            use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }
        },
        {
            name: 'phone',
            testMatch: 'phone.spec.js',
            use: { ...devices['Pixel 7'] }
        }
    ],
    webServer: {
        command: 'node index.js',
        env: { PORT: String(PORT) },
        url: `http://localhost:${PORT}`,
        reuseExistingServer: !process.env.CI
    }
});
