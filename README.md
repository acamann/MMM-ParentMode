# MMM-ParentMode

Parent Mode (admin view) for a MagicMirror² family dashboard. Calendar names
in `parentOnlyCalendars` are hidden unless Parent Mode is on; Parent Mode ON
removes the `calendarSet` filter (`[]` = show all calendars). No `node_helper`.

## Requirements

- MagicMirror²
- [MMM-GestureZone](https://github.com/acamann/MMM-GestureZone.git) for the
  gesture wiring (optional if you drive `PARENT_MODE_ON` / `PARENT_MODE_OFF`
  yourself; set `wireGestureZone: false`).

Calendar filtering targets views that accept `calendarSet`, namely
[MMM-CalendarExt3Journal](https://github.com/MMRIZE/MMM-CalendarExt3Journal.git)
(`CX3J_CONFIG`) and
[MMM-CalendarExt3](https://github.com/MMRIZE/MMM-CalendarExt3.git)
(`CX3_SET_CONFIG`). `calendarSet` contains **calendar names** (the `name`
fields on `calendar` module calendars); it is not a filter on event titles.

## Configuration

```js
{
  module: "MMM-ParentMode",
  position: "top_right", // renders nothing; listed in MMM-pages `fixed`
  config: {
    parentOnlyCalendars: ["Sarah", "Andy"], // hidden unless Parent Mode

    calendarModuleName: "calendar",
    allCalendarNames: [], // optional; otherwise discovered from `calendar`

    updateJournal: true,
    journalNotification: "CX3J_CONFIG",

    updateMonth: true,
    monthNotification: "CX3_SET_CONFIG",
    monthInstanceId: "fourWeekCalendar",

    onNotification: "PARENT_MODE_ON",
    offNotification: "PARENT_MODE_OFF",
    toggleNotification: "PARENT_MODE_TOGGLE",
    changedNotification: "PARENT_MODE_CHANGED",

    wireGestureZone: true,
    gestureZoneSetBindingsNotification: "MMM_GESTURE_ZONE_SET_BINDINGS",
    gestureZoneSetIndicatorNotification: "MMM_GESTURE_ZONE_SET_INDICATOR",
    reloadGesture: ["tap", "swipeLeft"],
    parentModeOnGesture: ["tap", "tap", "longPress"],
    parentModeOffGesture: ["tap"],
    reloadBindingEnabled: true,
    reloadDelay: 0,
    reloadBindingId: "refresh",
    parentModeOnBindingId: "parentModeOn",
    parentModeOffBindingId: "parentModeOff",

    indicatorEnabled: true,
    indicatorFadeOutMs: 800
  }
}
```

## Notifications

Received: `PARENT_MODE_ON`, `PARENT_MODE_OFF`, `PARENT_MODE_TOGGLE`, and
`ALL_MODULES_STARTED` / `DOM_OBJECTS_CREATED` (state re-sent).

Sent:

- `PARENT_MODE_CHANGED` `{ active, parentMode, previous, source, changedAt }`
- `CX3J_CONFIG` `{ calendarSet }`
- `CX3_SET_CONFIG` `{ instanceId, calendarSet }`
- `MMM_GESTURE_ZONE_SET_BINDINGS`

### Gestures (via MMM-GestureZone)

Parent Mode **OFF**: `[tap,swipeLeft]` reload; `[tap,tap,longPress]` Parent
Mode on. Parent Mode **ON**: `[tap,swipeLeft]` reload; `[tap]` Parent Mode
off. MMM-GestureZone's conditional matching disambiguates `[tap]` from
`[tap,swipeLeft]`. A single `[tap]` is only active in Parent Mode.

### `calendarSet`

- Parent Mode ON: `[]`
- Parent Mode OFF with `parentOnlyCalendars`: all known calendar names (from
  `calendar` + `allCalendarNames` + `parentOnlyCalendars`) except hidden ones.
  `[]` would mean *show all*, so if no calendar names can be discovered,
  MMM-ParentMode leaves views unchanged instead of accidentally unhiding
  parent calendars.
- Parent Mode OFF with `parentOnlyCalendars: []`: `[]` (no filtering).

### Indicator

Parent Mode ON shows `unlocked`. Parent Mode OFF (dismissal) swaps to
`locked`, then `.is-visible` is removed after `indicatorFadeOutMs`, fading the
locked icon away. CSS opacity only.

## MMM-pages

Add `MMM-ParentMode` to `fixed`. It renders no content itself.

## Testing notes

Matcher unit tests live in [MMM-GestureZone](https://github.com/acamann/MMM-GestureZone.git);
contact streams, conditional matching, longest match, window reset, suffix
retention, and `checkPendingTail` scheduling are testable without a DOM.
ParentMode `calendarSet` construction depends on `MM.getModules()` finding a
`calendar` module and its `config.calendars[].name`.
