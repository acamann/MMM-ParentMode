/* MMM-ParentMode
 * MagicMirror² module — Parent Mode (admin) for the family dashboard.
 *
 * Owns Parent Mode state. When Parent Mode is OFF, any calendar listed in
 * `parentOnlyCalendars` (calendar names as shown in the `calendar` module)
 * is filtered out of supported calendar views; when ON, no filter is
 * applied. Filtering is sent to calendar views that accept a `calendarSet`
 * (MMM-CalendarExt3 `CX3_SET_CONFIG`, MMM-CalendarExt3Journal
 * `CX3J_CONFIG`); `calendarSet: []` means "show every calendar".
 *
 * Gesture wiring (via MMM-GestureZone, when `wireGestureZone` is true):
 *   Parent Mode OFF bindings:
 *     [tap, swipeLeft]      → reload the page (refresh)
 *     [tap, tap, longPress] → PARENT_MODE_ON
 *   Parent Mode ON bindings:
 *     [tap, swipeLeft]      → reload the page (refresh)
 *     [tap]                 → PARENT_MODE_OFF
 *
 * Notifications received: PARENT_MODE_ON, PARENT_MODE_OFF, PARENT_MODE_TOGGLE
 * Notifications sent:     PARENT_MODE_CHANGED { active, previous, source, changedAt }
 *   plus calendar `calendarSet` updates and MMM-GestureZone commands.
 *
 * No node_helper.
 */

// eslint-disable-next-line no-undef
Module.register("MMM-ParentMode", {
	defaults: {
		// Calendar names (from `calendar` module entries' `name`) hidden
		// unless Parent Mode is active.
		parentOnlyCalendars: [],

		// Optional explicit full calendar list. When empty, calendar names
		// are discovered from the running `calendar` module; names in
		// `parentOnlyCalendars` are always considered part of the list.
		allCalendarNames: [],

		calendarModuleName: "calendar",

		// Calendar view targets
		journalNotification: "CX3J_CONFIG", // MMM-CalendarExt3Journal
		monthNotification: "CX3_SET_CONFIG", // MMM-CalendarExt3
		monthInstanceId: "fourWeekCalendar", // which MMM-CalendarExt3 instance

		// Which views receive updates
		updateJournal: true,
		updateMonth: true,

		// Notifications
		onNotification: "PARENT_MODE_ON",
		offNotification: "PARENT_MODE_OFF",
		toggleNotification: "PARENT_MODE_TOGGLE",
		changedNotification: "PARENT_MODE_CHANGED",

		// Gesture wiring
		wireGestureZone: true,
		gestureZoneSetBindingsNotification: "MMM_GESTURE_ZONE_SET_BINDINGS",
		gestureZoneSetIndicatorNotification: "MMM_GESTURE_ZONE_SET_INDICATOR",
		reloadGesture: ["tap", "swipeLeft"],
		parentModeOnGesture: ["tap", "tap", "longPress"],
		parentModeOffGesture: ["tap"],
		reloadBindingEnabled: true,
		reloadBindingId: "refresh",
		reloadDelay: 0, // ms of feedback before reload fires
		parentModeOnBindingId: "parentModeOn",
		parentModeOffBindingId: "parentModeOff",

		// Indicator (rendered inside MMM-GestureZone)
		indicatorEnabled: true,
		indicatorFadeOutMs: 800 // time `locked` shows before fading away on dismissal
	},

	getStyles () {
		return ["MMM-ParentMode.css"];
	},

	start () {
		this.parentMode = false;
		this._indicatorTimer = null;
		this._applyParentMode(); // push initial OFF filtering + gesture bindings
	},

	stop () {
		this._clearIndicatorTimer();
	},

	// ---------------------------------------------------------------
	// Notifications
	// ---------------------------------------------------------------
	notificationReceived (notification, payload, sender) {
		if (notification === this.config.onNotification) {
			this.setParentMode(true, payload?.source ?? sender?.name ?? "notification");
			return;
		}
		if (notification === this.config.offNotification) {
			this.setParentMode(false, payload?.source ?? sender?.name ?? "notification");
			return;
		}
		if (notification === this.config.toggleNotification) {
			this.setParentMode(!this.parentMode, payload?.source ?? sender?.name ?? "notification");
			return;
		}
		if (notification === "ALL_MODULES_STARTED" || notification === "DOM_OBJECTS_CREATED" || notification === "MODULE_DOM_CREATED") {
			this._applyParentMode(); // re-send once other modules are listening
		}
	},

	setParentMode (active, source = "api") {
		const next = Boolean(active);
		const previous = this.parentMode;
		if (previous === next) {
			this._applyParentMode(); // re-assert calendar + gesture state
			return;
		}

		this.parentMode = next;
		this._applyParentMode();

		this.sendNotification(this.config.changedNotification, {
			active: next,
			parentMode: next, // alias
			previous,
			source,
			changedAt: new Date().toISOString()
		});

		if (this.config.indicatorEnabled) {
			if (next) this._showUnlocked();
			else this._showLockedThenFade();
		}
	},

	// ---------------------------------------------------------------
	// State application
	// ---------------------------------------------------------------
	_applyParentMode () {
		this._sendCalendarSet();
		if (this.config.wireGestureZone) this._sendGestureBindings();
	},

	_sendCalendarSet () {
		const calendarSet = this._calendarSetForState(this.parentMode);
		if (calendarSet === null) return; // can't safely construct exclusion list; leave views unchanged

		if (this.config.updateJournal) {
			this.sendNotification(this.config.journalNotification, { calendarSet });
		}
		if (this.config.updateMonth) {
			this.sendNotification(this.config.monthNotification, {
				instanceId: this.config.monthInstanceId,
				calendarSet
			});
		}
	},

	_sendGestureBindings () {
		const bindings = [];

		if (this.config.reloadBindingEnabled) {
			bindings.push({
				id: this.config.reloadBindingId,
				gesture: [...(this.config.reloadGesture ?? ["tap", "swipeLeft"])],
				action: "reload",
				reloadDelay: this.config.reloadDelay
			});
		}

		if (this.parentMode) {
			bindings.push({
				id: this.config.parentModeOffBindingId,
				gesture: [...(this.config.parentModeOffGesture ?? ["tap"])],
				notification: this.config.offNotification,
				payload: { source: "gesture" }
			});
		} else {
			bindings.push({
				id: this.config.parentModeOnBindingId,
				gesture: [...(this.config.parentModeOnGesture ?? ["tap", "tap", "longPress"])],
				notification: this.config.onNotification,
				payload: { source: "gesture" }
			});
		}

		this.sendNotification(this.config.gestureZoneSetBindingsNotification, { bindings, reset: true });
	},

	/**
	 * @returns {string[]|null} calendar names to show; `[]` = show all; `null` = don't touch
	 */
	_calendarSetForState (on) {
		if (on) return []; // no filter: show every calendar
		const hidden = this._hiddenCalendars();
		if (hidden.length === 0) return [];

		const known = this._knownCalendarNames(); // explicitly listed + discovered, NOT including `hidden`
		if (known.length === 0) {
			// eslint-disable-next-line no-undef
			Log.warn("[MMM-ParentMode] Cannot construct calendarSet exclusion list: no calendar names discovered. Leaving calendar views unchanged.");
			return null;
		}

		const hiddenSet = new Set(hidden);
		return known.filter((name) => !hiddenSet.has(name));
	},

	_hiddenCalendars () {
		return (Array.isArray(this.config.parentOnlyCalendars) ? this.config.parentOnlyCalendars : [])
			.map((name) => String(name))
			.filter(Boolean);
	},

	_knownCalendarNames () {
		const names = [];

		// Explicitly provided names
		if (Array.isArray(this.config.allCalendarNames)) {
			for (const name of this.config.allCalendarNames) if (name) names.push(String(name));
		}

		// Discovered from the running `calendar` module
		try {
			// eslint-disable-next-line no-undef
			const mm = (typeof MM !== "undefined") ? MM : (typeof window !== "undefined" ? window.MM : null);
			const modules = mm?.getModules?.() ?? [];
			for (const module of modules) {
				if (module?.name !== this.config.calendarModuleName) continue;
				const calendars = module?.config?.calendars ?? [];
				for (const calendar of calendars) {
					if (calendar?.name) names.push(String(calendar.name));
				}
			}
		} catch { /* discovery optional */ }

		return [...new Set(names)].sort((a, b) => a.localeCompare(b));
	},

	_allCalendarNames () {
		return [...new Set([...this._knownCalendarNames(), ...this._hiddenCalendars()])].sort((a, b) => a.localeCompare(b));
	},

	// ---------------------------------------------------------------
	// Indicator (inside MMM-GestureZone)
	// ---------------------------------------------------------------
	_clearIndicatorTimer () {
		if (this._indicatorTimer) {
			clearTimeout(this._indicatorTimer);
			this._indicatorTimer = null;
		}
	},

	_sendIndicator (options) {
		this.sendNotification(this.config.gestureZoneSetIndicatorNotification, options);
	},

	_showUnlocked () {
		if (!this.config.wireGestureZone) return;
		this._clearIndicatorTimer();
		this._sendIndicator({ visible: true, icon: "unlocked" });
	},

	_showLockedThenFade () {
		if (!this.config.wireGestureZone) return;
		this._clearIndicatorTimer();
		this._sendIndicator({ visible: true, icon: "locked" });
		this._indicatorTimer = setTimeout(() => {
			this._indicatorTimer = null;
			this._sendIndicator({ visible: false, icon: "locked" });
		}, Math.max(0, Number(this.config.indicatorFadeOutMs) || 0));
	},

	// ---------------------------------------------------------------
	// Rendering — this module renders nothing itself.
	// ---------------------------------------------------------------
	getDom () {
		return document.createElement("div");
	}
});
