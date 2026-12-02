import { OrbitingBody } from './OrbitingBody.js';

// An artificial satellite, drawn as a picture
export class Satellite extends OrbitingBody {
    draw(view) {
        view.picture(this, 'satellite');
    }
}
