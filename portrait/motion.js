import {abs, clamp, cos, lerp, max, min, sin, smooth, tau} from './geometry.js';

// A short closing stroke followed by a longer opening stroke, including
// occasional paired blinks. Timing is in seconds, independent of frame rate.
function blink(t) {
  const time = t % 13.6;
  for (const start of [3.14, 7.3, 7.63, 11.8]) {
    const x = time - start;
    if (x >= 0 && x < .24) return smooth(x, 0, .075) * (1 - smooth(x, .099, .24));
  }
  return 0;
}

function speech(t) {
  const beat = t * 5.1;
  const phrase = [0, .69, .21, .91, .35, .57, 0, .18, .8, .32, .69, .14, 0, 0];
  const i = Math.floor(beat);
  const open = lerp(phrase[i % phrase.length], phrase[(i + 1) % phrase.length],
    smooth(beat - i, 0, 1));
  return [open, smooth(sin(beat * 1.7), -.47, .85) * open];
}

export function motion(model) {
  let smile = 0, x = 0, y = 0, wind = 0, velocity = 0, previousYaw = 0;
  let follow = 0, lag = 0;
  return (state, dt) => {
    const {time, turn, wave, tap, reduced} = state;
    const idle = reduced ? 0 : 1;
    const ease = speed => reduced ? 1 : 1 - Math.exp(-dt * speed);
    const turnPhase = clamp((time - turn) / 5.45, 0, 1);
    const headTurn = sin(tau * turnPhase) * smooth(turnPhase, 0, .14) * (1 - smooth(turnPhase, .86, 1));
    const greet = time - wave;
    const lift = smooth(greet, .05, .76) * (1 - smooth(greet, 2.26, 2.95));
    const tapAge = time - tap;
    const react = smooth(tapAge, 0, .18) * (1 - smooth(tapAge, .48, 1.2));
    const softSmile = max(state.smile ? 1 : 0, lift * .78, react * .86);
    smile += (softSmile - smile) * ease(11);
    const faceFront = smooth(cos(state.yaw), .12, .9);
    const attention = (1 - smooth(time - state.focus, 1.2, 3.5)) * faceFront;
    follow += (attention - follow) * ease(4);
    x += (state.lookX * follow - x) * ease(7);
    y += (state.lookY * follow - y) * ease(7);

    const breathe = sin(time * 1.67) * idle;
    const sway = (.61 * sin(time * .88) + .33 * sin(time * .43)) * idle + .5 * headTurn;
    const nod = .016 * breathe + .096 * y + .075 * react + .027 * lift - .03 * abs(headTurn);
    const tilt = .029 * sin(time * 1.16) * idle - .051 * headTurn - .077 * lift + .066 * react;
    const yaw = .466 * headTurn + .146 * x + .046 * sin(time * .695) * idle - .047 * lift;
    const impulse = clamp((state.yaw + yaw) - previousYaw, -.13, .13);
    previousYaw = state.yaw + yaw;
    // Damped rotational follow-through on the hair. Integrate in short
    // steps so an underpowered device never injects energy into the spring.
    velocity += idle * impulse * 2.15;
    for (let step = dt; step > .0001; step -= 1 / 90) {
      const h = min(step, 1 / 90);
      velocity += (-52 * lag - 11 * velocity) * h;
      lag = clamp(lag + velocity * h, -.088, .088);
    }
    wind += ((.69 * sin(time * 1.75) + .26 * cos(time * .87)) * idle + .35 * headTurn - wind) * ease(4.8);
    const [mouth, round] = state.talk ? speech(time - state.talkStart) : [0,0];
    const eyes = max(idle * blink(time), .98 * smooth(tapAge, .05, .16) * (1 - smooth(tapAge, .25, .46)));
    const glances = .087 * sin(time * .81) + .05 * sin(time * 1.78);
    model.expression({
      closed: eyes, smile, mouth, round, surprise: .58 * react,
      lookX: clamp(.91 * x + .72 * headTurn + glances * idle, -1, 1),
      lookY: clamp(.77 * y + .078 * breathe, -1, 1)
    });
    model.pose({wave: lift, wavePhase: (greet - .96) * 10.6, breathe, tilt, yaw, nod, wind, sway, lag});
  };
}
