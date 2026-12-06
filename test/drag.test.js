// The drag for three-finger swipes (extension/mbp115-3fg@alexg-78/drag.js) with a recorded pointer and timers.
//   gjs -m test/drag.test.js
import System from 'system';

import {DECIDE_MS, Drag, RELEASE_MS} from '../extension/mbp115-3fg@alexg-78/drag.js';

let failed = 0, count = 0;
function check(name, got, want) {
    count++;
    if (JSON.stringify(got) === JSON.stringify(want))
        return;
    failed++;
    print(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`);
}

// a pointer that writes down what it is told, timers that run when the test says so
function setup() {
    const did = [], timers = new Map();
    let next = 1;
    const drag = new Drag({
        press: () => did.push('press'),
        move: (dx, dy) => did.push(`move ${dx},${dy}`),
        release: () => did.push('release'),
    }, {
        set: (ms, fn) => (timers.set(next, {ms, fn}), next++),
        clear: id => {
            if (!timers.delete(id))
                did.push(`cleared unknown timer ${id}`);
        },
    });
    const fire = () => {   // the one pending timer runs
        const [[id, t]] = timers;
        timers.delete(id);
        t.fn();
    };
    // a swipe from time t: an update of 10,0 every 8 ms until `until` ms after the start
    const swipe = (t, until) => {
        drag.begin(t);
        for (let ms = 8; ms <= until; ms += 8)
            drag.update(t + ms, 10, 0);
    };
    return {drag, did, timers, fire, swipe};
}

{   // a slow start: libinput cancels the swipe after 80 ms and drags by itself
    const {drag, did, timers, swipe} = setup();
    swipe(1000, 80);
    drag.end(true);
    check('slow start: nothing pressed', did, []);
    check('slow start: no timer', timers.size, 0);
    check('slow start: not held', drag.held, false);
    drag.update(1300, 5, 5);
    check('slow start: the swipe is over', did, []);
}

{   // a fast start stays a swipe: button down once libinput has decided, the way so far is made up for
    const {drag, did, timers, fire, swipe} = setup();
    swipe(1000, 88);
    check('fast start: nothing before the decision', did, []);
    drag.update(1096, 10, 0);
    check('fast start: press, then the way so far', did, ['press', 'move 120,0']);
    drag.update(1104, 3, -2);
    check('fast start: follows the swipe', did.at(-1), 'move 3,-2');
    drag.end();
    check('fast start: held after the fingers lift', [drag.held, did.includes('release')], [true, false]);
    check('fast start: release timer', [...timers.values()].map(t => t.ms), [RELEASE_MS]);
    fire();
    check('fast start: released when the time is up', [drag.held, did.at(-1), did.filter(d => d === 'release').length], [false, 'release', 1]);
}

{   // the decision takes the event times, not the number of events
    const {drag, did} = setup();
    drag.begin(5000);
    drag.update(5000 + DECIDE_MS - 1, 4, 4);
    check('just before the decision', did, []);
    drag.update(5000 + DECIDE_MS, 1, 1);
    check('at the decision', did, ['press', 'move 5,5']);
}

{   // fingers lift and come back in time: the same drag goes on, at once
    const {drag, did, timers, fire, swipe} = setup();
    swipe(1000, 104);
    drag.end();
    did.length = 0;
    drag.begin(1500);
    check('continue: timer gone', timers.size, 0);
    drag.update(1508, 7, 0);
    check('continue: moves at once, no second press', did, ['move 7,0']);
    drag.end();
    fire();
    check('continue: one release', did, ['move 7,0', 'release']);
}

{   // fingers come back slowly: libinput cancels and drags itself, our button comes up with its first motion
    const {drag, did, timers, swipe} = setup();
    swipe(1000, 104);
    drag.end();
    did.length = 0;
    swipe(1500, 80);
    drag.end(true);
    check('take-over: still held', [drag.held, did.includes('release')], [true, false]);
    drag.interrupt();
    check('take-over: released at the touchpad\'s own motion', [drag.held, did.at(-1), timers.size], [false, 'release', 0]);
    drag.interrupt();
    check('take-over: released once', did.filter(d => d === 'release').length, 1);
}

{   // one finger moves the pointer while the button waits: the drag ends at once
    const {drag, did, timers, swipe} = setup();
    swipe(1000, 104);
    drag.end();
    drag.interrupt();
    check('one finger after lifting', [drag.held, did.at(-1), timers.size], [false, 'release', 0]);
}

{   // a flick ends before the decision
    const {drag, did, timers, swipe} = setup();
    swipe(1000, 64);
    drag.end();
    check('flick: nothing', [did, timers.size, drag.held], [[], 0, false]);
    swipe(2000, 104);
    check('flick: the next swipe drags', did[0], 'press');
}

{   // nothing is held: the touchpad doing something else changes nothing
    const {drag, did, swipe} = setup();
    drag.interrupt();
    swipe(1000, 40);
    drag.interrupt();
    drag.update(1096, 10, 0);
    check('interrupt while nothing is held', did, ['press', 'move 60,0']);
}

{   // an end got lost: the touchpad doing something else releases
    const {drag, did, swipe} = setup();
    swipe(1000, 104);
    drag.interrupt();
    check('lost end: released', [drag.held, did.at(-1)], [false, 'release']);
    drag.update(1200, 5, 5);
    check('lost end: later updates do nothing', did.at(-1), 'release');
}

{   // an end got lost and the next swipe begins: the drag goes on, the button is not pressed twice
    const {drag, did, swipe} = setup();
    swipe(1000, 104);
    did.length = 0;
    drag.begin(1300);
    drag.update(1308, 4, 0);
    check('lost end, next swipe: goes on', [drag.held, did], [true, ['move 4,0']]);
}

{   // turned off or disabled
    let s = setup();
    s.swipe(1000, 104);
    s.drag.reset();
    check('reset while dragging', [s.drag.held, s.did.at(-1)], [false, 'release']);
    s = setup();
    s.swipe(1000, 104);
    s.drag.end();
    s.drag.reset();
    check('reset after lifting', [s.drag.held, s.did.at(-1), s.timers.size], [false, 'release', 0]);
    s = setup();
    s.swipe(1000, 40);
    s.drag.reset();
    s.drag.update(1200, 5, 5);
    check('reset before the decision', s.did, []);
    s = setup();
    s.drag.reset();
    check('reset while idle', s.did, []);
}

{   // updates without a beginning (turned on in the middle of a swipe)
    const {drag, did} = setup();
    drag.update(1000, 5, 5);
    drag.update(1200, 5, 5);
    drag.end();
    check('no beginning', did, []);
}

print(failed ? `${failed} of ${count} checks failed` : `${count} checks passed`);
System.exit(failed ? 1 : 0);
