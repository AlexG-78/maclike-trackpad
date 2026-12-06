// Three-Finger Drag - the drag for three-finger swipes, kept apart from GNOME so test/drag.test.js can run it in gjs.
// libinput decides 80 ms after three fingers land. Moved less than 5 mm: it drags by itself (left button down,
// pointer motion, button up 700 ms after the fingers lift) and cancels the swipe it had begun. Moved farther:
// the whole gesture stays a swipe and the pointer would not move. Here such a swipe becomes the same drag: once
// libinput has decided, the button goes down and the pointer follows the swipe. The button comes up 700 ms after
// the fingers lift, or at once when the touchpad does something else. Fingers that come back in time drag on.
export const DECIDE_MS = 90;     // a swipe still running then stays one (libinput cancels after 80 ms at the latest)
export const RELEASE_MS = 700;   // libinput's own time to put the fingers back

const IDLE = 0, PENDING = 1, DRAGGING = 2, LIFTED = 3;

export class Drag {
    // pointer: {press(), move(dx, dy), release()}; timers: {set(ms, fn) -> id, clear(id)}, fn runs once; log: fn(text)
    constructor(pointer, timers, log = () => {}) {
        this._pointer = pointer;
        this._timers = timers;
        this._log = log;
        this._state = IDLE;
        this._timer = 0;
    }

    // the button is down
    get held() {
        return this._state === DRAGGING || this._state === LIFTED;
    }

    // a three-finger swipe begins (ms: the event's time)
    begin(ms) {
        if (this._state === LIFTED) {   // the fingers are back in time
            this._timers.clear(this._timer);
            this._timer = 0;
            this._state = DRAGGING;
            this._log('fingers back, dragging on');
        } else if (this._state !== DRAGGING) {
            this._state = PENDING;
            this._start = ms;
            this._dx = this._dy = 0;
            this._log('swipe begins');
        }
    }

    update(ms, dx, dy) {
        if (this._state === DRAGGING) {
            this._pointer.move(dx, dy);
        } else if (this._state === PENDING) {
            this._dx += dx;   // the way so far, made up for after the press
            this._dy += dy;
            if (ms - this._start < DECIDE_MS)
                return;
            this._state = DRAGGING;
            this._log('swipe stays: button down');
            this._pointer.press();
            if (this._dx || this._dy)
                this._pointer.move(this._dx, this._dy);
        }
    }

    // the swipe ends: the fingers lifted, or (cancelled) libinput changed its mind
    end(cancelled = false) {
        if (this._state === PENDING) {
            this._state = IDLE;
            this._log(cancelled ? 'swipe cancelled: libinput drags' : 'swipe too short');
        } else if (this._state === DRAGGING) {
            // cancelled here: libinput takes over, its own button press comes with its first motion
            this._state = LIFTED;
            this._timer = this._timers.set(RELEASE_MS, () => {
                this._timer = 0;
                this._release('time is up');
            });
            this._log(cancelled ? 'swipe cancelled, waiting' : 'fingers lifted, waiting');
        }
    }

    // the touchpad moves the pointer, scrolls or starts another gesture: the swipe is over, a held button comes up
    interrupt() {
        if (this.held)
            this._release('touchpad does something else');
    }

    // turned off or disabled: never leave the button down
    reset() {
        if (this.held)
            this._release('reset');
        this._state = IDLE;
    }

    _release(why) {
        if (this._timer)
            this._timers.clear(this._timer);
        this._timer = 0;
        this._state = IDLE;
        this._log(`button up (${why})`);
        this._pointer.release();
    }
}
