const assert = require('node:assert/strict');
require('./gcode-io.js');
require('./navigation.js');
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-9, a+' versus '+b);
const p = {x:3,y:5,z:7};
for(const [yaw,tilt,u,v] of [[0,0,3,5],[0,Math.PI/2,3,7],[Math.PI/2,Math.PI/2,5,7]]){
  const original=CncNav.orientation(yaw,tilt,0)(p);
  close(original.x,u);close(original.y,v);
  const spun=CncNav.orientation(yaw,tilt,Math.PI/2)(p);
  close(spun.x,v);close(spun.y,-u);close(spun.z,original.z);
}
const zAxis={x:0,y:0,z:1};
const before=CncNav.orientation(.2,.83,.41)(zAxis);
const after=CncNav.orientation(1.2,.83,.41)(zAxis);
assert.deepEqual(before,after);
const points=[0,1,2,10].map(x=>({x,y:0,z:0}));
assert.deepEqual(CncNav.midpoint(points,0,3),{x:5,y:0,z:0});

const source='G20\nT6\n(INDEX POSITION)\nG01X1F2100\nG01X2F200\nG01X3\nG01X4F2100\nG01X5\nG01X6F200\nG0X7\nG01X8F200\nT1\nG01X9F200\nG01X10F2100\n';
const program=CncNav.markPositioning(CncIO.parse(source));
assert.deepEqual(CncNav.pass(program.pts,3),[2,3]);
assert.deepEqual(CncNav.pass(program.pts,5),[4,5]);
assert.deepEqual(CncNav.pass(program.pts,8),[8,8]);
assert.deepEqual(CncNav.pass(program.pts,9),[9,10]);
assert.deepEqual(CncNav.pass(program.pts,3,[2,6]),[3,6]);
assert.equal(CncIO.exportProgram(source,program.pts,program.pts),source);
console.log('PASS: machine-Z orbit, plane and oblique roll, path midpoint, pass limits, source-preserving navigation.');
