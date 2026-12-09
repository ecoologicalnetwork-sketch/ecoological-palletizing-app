const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
require('./navigation.js');

const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
function section(start, end) {
  const a = html.indexOf(start), b = html.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a);
  return html.slice(a, b);
}

const noop = () => {};
const events = new Map();
const canvas = {
  addEventListener(name, fn) { events.set(name, fn); },
  classList: { add: noop, remove: noop },
  hasPointerCapture: () => false, setPointerCapture: noop,
  getBoundingClientRect: () => ({ left: 0, top: 0 })
};
const eventTarget = { addEventListener: noop };
const context = vm.createContext({
  canvas, CncNav, document: eventTarget, window: eventTarget, editor: null,
  stopPlaying: noop, stopRepeat: noop, hideHover: noop, updateHover: noop,
  draw: noop, dragging: false, lastX: 0, lastY: 0, hoverPosition: null,
  updateOrientation() {}, view: '3d', yaw: 0, tilt: Math.PI / 2 - .008, underside: false
});
vm.runInContext(section('function rotateView', 'function spinView') +
  section('let pointerOwner=', "canvas.addEventListener('wheel'"), context);
const event = (id, y, buttons) => ({pointerId:id, clientX:20, clientY:y, button:0, buttons});
const down = (id,y) => events.get('pointerdown')(event(id,y,1));
const move = (id,y,buttons) => events.get('pointermove')(event(id,y,buttons));
const normal = () => CncNav.orientation(context.yaw, context.tilt, 0)({x:0,y:0,z:1}).z;
const originalTilt = context.tilt;
assert.ok(Math.cos(originalTilt + 2*.008) < 0); // Former two-pixel crossing.
move(1,10,0);
assert.equal(context.tilt, originalTilt);
down(1,10);
move(2,500,1);
assert.equal(context.tilt, originalTilt);
events.get('pointerup')(event(2,500,0));
move(1,12,1);
assert.ok(normal() >= 0);
for(let n=0;n<100;n++){
  move(1,50,1);move(1,10,1);
  assert.equal(context.tilt,originalTilt,'closed drags restore the view after a tilt limit');
}
move(1,-2000,1);
assert.equal(context.tilt, 0);
move(1,2300,0); // A missed pointerup cannot keep the camera dragging.
move(1,2301,0);
assert.equal(context.tilt, 0);
context.switchFloorSide();
assert.ok(normal() < 0);
down(2,0);
for(const y of [-500,500,-500,500]) {
  move(2,y,1);
  assert.ok(context.tilt >= Math.PI/2 && context.tilt <= Math.PI);
}
context.switchFloorSide();
assert.ok(normal() > 0);

for(let n=0;n<100;n++)move(3,100*Math.sin(n),0);
assert.ok(normal()>0);
