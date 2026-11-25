// What is inside the shield: the refuse truck of the approved variant 1.
const g = require('./shield.cjs');
const { circ, ring3, glyphs, GT } = g;
// Drawn clockwise like the body: the other way the overlap would cut a hole in the tyre.
const wheel = (x) => `M${x - 37} 576a37 37 0 1 1 74 0a37 37 0 1 1 -74 0Z`;
glyphs.mash = () => {
  const solid = 'M372 378H540a16 16 0 0 1 16 16V560H384L340 500a16 16 0 0 1 -2 -16L356 390a16 16 0 0 1 16 -12Z' +
    'M570 436H624a22 22 0 0 1 20 12L680 504a18 18 0 0 1 3 10V546a14 14 0 0 1 -14 14H570Z' + wheel(436) + wheel(618);
  const holes = 'M590 456H622L650 504H590Z' + circ(436, 576, 15) + circ(618, 576, 15);
  return { solid, holes, extra: `<g fill="none" stroke="#4b7d1a" stroke-width="7"><circle cx="436" cy="576" r="38"/><circle cx="618" cy="576" r="38"/></g><path d="M398 384L386 556" stroke="#4b7d1a" stroke-width="8"/><g fill="#4b7d1a"><path d="${ring3(474, 466, 46, 18, 26, 8)}"/></g>` };
};
GT.mash = 'translate(510 482) scale(.94) translate(-510 -482)';
const { solid, holes } = glyphs.mash();
const ringPath = ring3(474, 466, 46, 18, 26, 8);
module.exports = { ...g, solid, holes, ringPath };
