import { Board } from './board';

const canvas = document.getElementById('board');
if (!(canvas instanceof HTMLCanvasElement)) throw new Error('#board is not a canvas');
new Board(canvas);
