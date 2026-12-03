// Entry point: load the data and start the app. Pictures load alongside and appear when ready.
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
    // Pictures aren't needed to start: until one is ready, its body is drawn as a disc
    const images = {};
    for (const [key, src] of [['voyager', 'img/voyager.png'], ['satellite', 'img/satellite.png']]) {
        loadImage(src).then(image => { images[key] = image; }, error => console.warn(`Could not load ${src}`, error));
    }

    const response = await fetch('data/bodies.json');
    if (!response.ok) throw new Error(`Could not load data/bodies.json (${response.status})`);
    const data = await response.json();

    const canvas = document.getElementById('canvas');
    const app = new App({
        canvas,
        universe: createUniverse(data),
        images,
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
