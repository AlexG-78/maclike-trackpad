// Three-Finger Drag - companion to libinput's three-finger drag (idea: github.com/rawneo/3-finger-drag, MIT)
// libinput drags by itself when three fingers start slowly. A faster start (5 mm in the first 80 ms) it reports
// as a three-finger swipe, which GNOME would turn into a workspace switch. This extension takes three-finger
// swipes away from GNOME and drags with them itself (drag.js); four-finger swipes still reach GNOME. While
// drag3=0 in ~/.config/mbp115/input.conf (preferences window, mbp115-touchpad) it does nothing. drag3_log=1
// writes what it does to the journal.
// It is an event filter, not a handler on the stage: while a window is being moved mutter grabs the input, and
// handlers on the stage see no events then.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Drag} from './drag.js';

const CONF = GLib.build_filenamev([GLib.get_user_config_dir(), 'mbp115', 'input.conf']);

function readConf() {
    try {
        const [, bytes] = GLib.file_get_contents(CONF);
        const text = new TextDecoder().decode(bytes);
        return {on: !/^drag3=0$/m.test(text), log: /^drag3_log=1$/m.test(text)};
    } catch {
        return {on: true, log: false};
    }
}

export default class ThreeFingerDrag extends Extension {
    enable() {
        this._conf = readConf();
        this._monitor = Gio.File.new_for_path(CONF).monitor_file(Gio.FileMonitorFlags.WATCH_MOVES, null);
        this._monitor.connect('changed', () => {
            this._conf = readConf();
            if (!this._conf.on)
                this._drag.reset();
        });
        this._drag = new Drag({
            press: () => this._button(Clutter.ButtonState.PRESSED),
            move: (dx, dy) => this._pointer().notify_relative_motion(GLib.get_monotonic_time(), dx, dy),
            release: () => this._button(Clutter.ButtonState.RELEASED),
        }, {
            set: (ms, fn) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => (fn(), GLib.SOURCE_REMOVE)),
            clear: id => GLib.source_remove(id),
        }, text => this._conf.log && console.log(`mbp115-3fg: ${text}`));
        this._filter = Clutter.Event.add_filter(global.stage, event => this._onEvent(event));
    }

    disable() {
        Clutter.Event.remove_filter(this._filter);
        this._filter = 0;
        this._drag.reset();
        this._drag = null;
        this._virtual = null;
        this._monitor.cancel();
        this._monitor = null;
    }

    // our own pointer device: its button and motion reach apps like the touchpad's
    _pointer() {
        this._virtual ??= global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        return this._virtual;
    }

    _button(state) {
        this._pointer().notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
    }

    _onEvent(event) {
        const type = event.type();
        if (type === Clutter.EventType.TOUCHPAD_SWIPE && event.get_touchpad_gesture_finger_count() === 3) {
            if (!this._conf.on)
                return Clutter.EVENT_PROPAGATE;
            const ms = event.get_time_us() / 1000;
            switch (event.get_gesture_phase()) {
            case Clutter.TouchpadGesturePhase.BEGIN:
                this._drag.begin(ms);
                break;
            case Clutter.TouchpadGesturePhase.UPDATE:
                this._drag.update(ms, ...event.get_gesture_motion_delta());
                break;
            case Clutter.TouchpadGesturePhase.END:
                this._drag.end();
                break;
            case Clutter.TouchpadGesturePhase.CANCEL:
                this._drag.end(true);
                break;
            }
            return Clutter.EVENT_STOP;
        }
        // While our button is down, the touchpad can only do something else once the swipe is over. Its own
        // pointer motion then is one finger, or libinput's drag that took over (its button is down by then).
        if (this._drag.held && (type === Clutter.EventType.TOUCHPAD_SWIPE || type === Clutter.EventType.TOUCHPAD_PINCH ||
            ((type === Clutter.EventType.MOTION || type === Clutter.EventType.SCROLL) &&
             event.get_source_device()?.get_device_type() === Clutter.InputDeviceType.TOUCHPAD_DEVICE)))
            this._drag.interrupt();
        return Clutter.EVENT_PROPAGATE;
    }
}
