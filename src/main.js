// Entry point: load the data and images, then start the app
import { App } from './app.js';
import { createUniverse } from './universe.js';
import { Hud } from './ui/hud.js';
import { Input } from './ui/input.js';

function loadImage(src) {
    const image = new Image();
    image.src = src;
    return image.decode().then(() => image);
}

async function main() {
    const response = await fetch('data/bodies.json');
    if (!response.ok) throw new Error(`Could not load data/bodies.json (${response.status})`);
    const [data, voyager, satellite] = await Promise.all([
        response.json(),
        loadImage('img/voyager.png'),
        loadImage('img/satellite.png')
    ]);

    const canvas = document.getElementById('canvas');
    const app = new App({
        canvas,
        universe: createUniverse(data),
        images: { voyager, satellite },
        still: window.matchMedia('(prefers-reduced-motion: reduce)').matches
    });
    const hud = new Hud(document, app);
    new Input(canvas, app, hud);
    app.onFrame = () => hud.update();
    app.start();

    // For the console and the end-to-end tests
    window.celestial = { app, hud };
}

main().catch(error => {
    console.error(error);
    const message = document.getElementById('load-error');
    message.textContent = `Celestial could not start: ${error.message}`;
    message.hidden = false;
});
