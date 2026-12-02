// Development server: serves the static site on PORT (default 3000)
import 'dotenv/config';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = process.env.PORT || 3000;
const app = express();

// Only the files the site is made of
app.get(['/', '/index.html'], (req, res) => res.sendFile(join(root, 'index.html')));
for (const dir of ['src', 'style', 'data', 'img']) {
    app.use(`/${dir}`, express.static(join(root, dir)));
}

app.listen(port, () => {
    console.log(`Celestial is running at http://localhost:${port}`);
});
