// How the reference is arranged. reference.mjs fails when the SDK exports something that isn't listed here.
const section = (title, names, text) => ({ title, names: names.split(' '), text })

export const widgetPages = {
  'reference/widgets.md': {
    title: 'Widgets and settings', description: 'The widget itself, its inputs, settings and tile.',
    sections: [
      section('The widget', 'widget preview presets'),
      section('Inputs', 'input historyInput calendarInput'),
      section('Settings', 'setting textSetting numberSetting toggleSetting choiceSetting listSetting iconSetting optionIconsSetting colorSetting backgroundSetting hourCycleSetting photosSetting'),
      section('Conditions and state', 'when among status environment surface backgroundTone'),
      section('Values from Haku', 'clock clockWeekDay sun photo backgroundPhoto event'),
      section('Tiles', 'capsule lit attention artwork weatherTint'),
      section('Pages and covers', 'shader imageColors colorFrom presents countdown dismissCover'),
      section('Complications', 'defineComplication slot slotDeclaration fmt concat'),
      { title: 'Types', text: `The tables name these types from the SDK:

| Type | Is |
| --- | --- |
| \`WidgetRef\` | A reference, such as \`sensor.field('value')\` |
| \`WidgetExpr\` | Text, a number, true or false, or a reference |
| \`WidgetNode\` | A part of a layout: what \`text\`, \`stack\` and the others return |
| \`Variant\` | A layout with options, such as \`{ padding: 'tight', root }\` |
| \`WidgetAction\` | What a control sends, such as \`lamp.action('setPower')\` |
| \`WidgetPredicate\` | A [condition](../widgets/index.md#references), such as \`{ field, equals: true }\` |
| \`WidgetSceneNumber\` | A number, a reference, or [arithmetic](drawing.md#numbers) on them |
| \`WidgetPolicy\` | \`{ send, feedback }\`: \`send\` is \`'release'\` or \`'continuous'\`, \`feedback\` is \`'confirmed'\` or \`'optimistic'\` |
| \`WidgetTypography\` | [Type](../widgets/text-and-icons.md#text): \`size\`, \`weight\`, \`family\` and more |
| \`WidgetTextLevel\` | \`'primary'\`, \`'secondary'\` or \`'tertiary'\` |
| \`WidgetInset\` | A named padding, such as \`'tight'\` |
| \`WidgetPageBackground\` | \`'page'\`, \`'theme'\` or a \`shader\` |
| \`WidgetScenePaint\` | A [gradient](../widgets/drawing.md#marks) |
| \`IconName\` | The name of a [Material Symbol](https://fonts.google.com/icons), such as \`air\` |` },
    ],
  },
  'reference/parts.md': {
    title: 'Parts of a layout', description: 'Stacks, text, lists, controls and the drawer.',
    sections: [
      section('Layout', 'stack row column baseline grid cell fixed intrinsic flex rule'),
      section('Modifiers', 'modify padding frame background clip bleed overlay tone scaleToFill opensCover'),
      section('When space is short', 'alternatives optional preferred layoutPriority fixedSize'),
      section('Text and values', 'text label caption value joined marquee level paint snap unredacted'),
      section('Icons and pictures', 'icon weatherCondition disc image strip'),
      section('Lists', 'fitList repeatList columns pager'),
      section('Bars', 'progress span gauge'),
      section('Calendars', 'monthGrid minical dayColumns weekColumns'),
      section('Controls', 'button toggle range stepper choice more'),
      section('Drawer', 'drawer section toggleRow levelRow stepperRow choiceRow pairRow togglesRow'),
    ],
  },
  'reference/charts.md': {
    title: 'Charts', description: 'Charts, their marks and their scales.',
    sections: [section('Charts', 'chart sparkline lineChart'), section('Marks', 'plot'), section('Time and columns', 'windowTime itemsTime band hourOfDay weekday categories'), section('Values and colours', 'fit zeroBased fixedDomain steps verticalFade')],
  },
  'reference/drawing.md': {
    title: 'Drawing', description: 'Scenes, their marks, and arithmetic on data.',
    sections: [
      section('Scenes', 'scene sceneSize'), section('Marks', 'line rect circle arc path sceneText hand'),
      section('Groups', 'group rotate repeat index glide transform rotation scale'),
      section('Numbers', 'add sub mul div min max clamp mapClamp sinDeg cosDeg coalesce select compare'),
    ],
  },
}
export const capabilityGroups = [], configPages = [], modulePages = [], testingSections = []

/** What an option is, for all functions or for one (`function.option`), where its type has no comment for authors. */
export const optionDocs = {
  // Inputs and settings
  'input.optional': 'The widget also works without it',
  multiple: 'The Owner may pick several, at most `max`',
  footprints: 'Another request at some sizes, such as `4x4`',
  required: 'The Owner must pick one',
  'textSetting.multiline': 'Takes line breaks', 'textSetting.maxLength': 'Longest text, up to 4,096. 512 unless you say',
  'listSetting.max': 'How many the Owner can show, at most 20', 'listSetting.initial': 'What it starts with. `null` follows the device',
  'listSetting.offeredBy': 'A list from the device that narrows your own options', 'listSetting.cards': 'What Studio calls the two lists',
  'among.not': 'True when the word is not there',

  // Values
  'event.kind': 'Which event, such as `calendar.starting`', 'event.title': 'Its title', 'event.at': 'When it started', 'event.source': 'The name of what it came from',

  'clock.secondAngle': "For the angle of a group with `sweep: 'second'`", 'clock.shortTime': 'The time, such as 10:42 or 3:42 pm', 'clock.hours': 'The hour, such as 09 on a 24-hour clock or 9 on a 12-hour one', 'clock.minutes': 'The minutes, 00 to 59', 'clock.minute': 'The minutes as a number', 'clock.minuteOfDay': 'Minutes since midnight', 'clock.hourAngle': 'The angle of the hour hand, 0 at 12', 'clock.minuteAngle': 'The angle of the minute hand',
  'clock.words': '"Just after twenty to eleven". In English only, else the time', 'clock.wordsSentence': '"It’s just after twenty to eleven". In English only, else the time', 'clock.hour': 'The hour as a number, 0 to 23', 'clock.pm': 'True from noon', 'clock.dayPeriod': 'Such as am or pm. Show it with `h12`', 'clock.h12': 'True on a 12-hour clock',
  'clock.weekdayIndex': "Where today is in the household's week, from 0", 'clock.dayPadded': 'The day of the month, 01 to 31', 'clock.day': 'The day of the month', 'clock.dateWords': '"Tuesday, the fifteenth of December"', 'clock.dateWordsDay': '"Tuesday, the fifteenth"', 'clock.dateWordsMonth': '"of December". Empty in other languages', 'clock.week': 'The seven days of this week, for a `fitList`. Each has the fields of `clockWeekDay`',
  'clock.weekday': 'Tue', 'clock.weekdayLong': 'Tuesday', 'clock.month': 'The month, 1 to 12', 'clock.monthShort': 'Dec', 'clock.monthLong': 'December', 'clock.year': 'The year', 'clock.daysInMonth': 'How many days this month has', 'clock.weekNumber': 'The ISO week', 'clock.weeksInYear': 'How many ISO weeks this year has', 'clock.dayOfYear': 'The day of the year, from 1', 'clock.daysInYear': '365 or 366',
  'sun.nextRising': 'When the sun next rises', 'sun.nextSetting': 'When it next sets', 'sun.rising': "Today's sunrise, also after it has passed", 'sun.setting': "Today's sunset", 'sun.riseHour': "Today's sunrise as an hour, such as 6.97, to place it on a dial", 'sun.setHour': "Today's sunset as an hour", 'sun.riseTime': "Today's sunrise as text, such as 06:58", 'sun.setTime': "Today's sunset as text", 'sun.daylight': 'True between sunrise and sunset', 'sun.minutesToNext': 'Minutes until it next rises or sets', 'sun.untilNext': 'The same as text, such as "8 h 16 m"',

  // Tiles
  surface: '`brand` fills the tile with the key colour', 'capsule.padding': 'The space around the content',
  backdrop: 'Drawn under the content, to the edges of the tile', 'capsule.background': 'What is behind a page: its wallpaper, the plain theme, or a `shader`',
  ambient: 'Drawn instead while nobody is using the display', interactive: 'Drawn instead while someone is',
  orientation: 'For a display held this way', size: 'For small, medium or large displays',
  'capsule.lit': 'Lights the tile, as `lit` does', 'capsule.attention': 'Turns the tile amber, as `attention` does', 'capsule.artwork': 'Paints the tile from a picture, as `artwork` does', 'capsule.tint': 'Paints the tile for the weather, as `weatherTint` does',
  'lit.when': 'Lit while these hold', 'lit.mixed': 'Half lit while these hold', 'lit.tint': 'A colour temperature in kelvin',
  'artwork.image': 'The picture', 'artwork.when': 'Only while these hold', 'artwork.fill': "`tint` takes the picture's colour, `image` draws it over the tile", 'artwork.scrim': 'Shades the bottom, for a caption, while these hold', 'artwork.tap': 'With `photosSetting`: a tap shows the next photo',
  'shader.colors': 'Up to four hex colours, or colours from a picture or field', 'shader.speed': 'How fast it moves, 1 for normal', 'colorFrom.map': 'The field is a weather condition',

  // Complications
  'defineComplication.key': 'Its name in the package. It never changes', 'defineComplication.release': 'Its version', 'defineComplication.title': 'Its name in Studio', 'defineComplication.inputs': 'What it reads', 'defineComplication.settings': 'Its settings',
  'defineComplication.content': 'What it draws, what a screen reader says, and `short`, up to 10 characters for a small slot',
  'defineComplication.shape': '`inline` is an icon and up to 24 characters. `text` is up to 16 characters, and a label if you give one', 'defineComplication.tap': 'What a tap sends',
  'slotDeclaration.lines': 'How many lines its text may take', 'slotDeclaration.required': 'The page needs it filled',

  // Layout
  'stack.axis': 'Down or across', 'stack.align': 'Where the parts sit across the stack', 'stack.justify': 'Where they sit along it', 'stack.gap': 'The space between them', 'stack.fill': 'Shares the room equally',
  tinted: 'Keeps its colour on a Tinted tile',
  'scaleToFill.min': 'The smallest it gets, such as 0.5', 'scaleToFill.max': 'The largest it gets', 'scaleToFill.align': 'Where it sits across', 'scaleToFill.vertical': 'Where it sits down',

  // Text and values
  'value.unit': 'Drawn after the number', 'value.unitStyle': 'Draws the unit small', 'value.unitTypography': "The unit's type",
  'value.digits': 'How many decimals', 'value.fallback': 'Shown when there is no value', 'value.fallbackDigits': 'How many decimals when `digits` is -1',
  'value.level': 'How strong its colour is', level: 'How strong its colour is', 'value.paint': 'Its colour', paint: 'Its colour', typography: 'Its type', 'value.scale': 'A size: 24, 32 or 40',
  'value.words': 'Words for true, false or 0', 'value.transition': '`none` changes the text without moving', 'value.magnitude': 'Leaves out the minus sign', 'value.format': 'How to read the value. [Values](../widgets/text-and-icons.md#values) lists them', 'value.allDay': 'With `relativeTime`: true shows "All day" for the time', 'value.pad': '`2` lines up one-digit numbers with two-digit ones',
  transition: '`none` changes it without moving',

  // Lists
  limit: 'The most to show', count: 'Conditions. `list.count` is how many items meet them',
  'fitList.row': 'Draws an item', 'fitList.sortBy': 'The field to sort by', 'fitList.heading': 'Draws the heading of a group',
  item: 'Draws an item', gap: 'The space between items', ahead: 'Leaves out today and earlier days', empty: 'Drawn when there are none',
  'repeatList.axis': 'Down or across', 'repeatList.justify': 'Where the items sit along it', 'repeatList.fill': 'Shares the room equally', 'repeatList.fit': 'Shows as many whole items as fit', 'repeatList.separator': 'Drawn between items', 'repeatList.leading': 'Drawn before the first, when there are any',
  'repeatList.scale': "Two fields. `list.low` and `list.high` are their lowest and highest, for a `span`", 'repeatList.sort': 'Sorts by a number, before `limit`', 'repeatList.sum': 'A number field. `list.total` and `list.mean` are about it', 'repeatList.columns': 'Lays a list out in this many columns',
  'columns.minWidth': 'The narrowest a column gets', 'pager.count': 'Leaves out "1–4 of 6"',

  // Bars
  'progress.at': 'When `value` was read, so the bar keeps moving', 'progress.running': 'Moves only while this holds', 'progress.times': 'Shows the time played and the time left', 'progress.seek': 'Lets a finger move it, and sends the position as `arg`',
  'gauge.in': 'The lowest and highest value', 'gauge.thickness': 'How thick it is, or how wide a tick is', 'gauge.count': 'How many ticks: 24 unless you say, at most 96', 'gauge.center': 'Shows the number in the middle, with this many decimals', 'gauge.labels': 'What to write under its two ends', 'gauge.equivalent': 'What it says in words. The value unless you say',
  'gauge.style': 'Its shape: `ring` unless you say', 'gauge.paint': "The value's paint: `accent` unless you say", 'gauge.track': "The track's paint", 'gauge.unit': 'Spoken after the value', 'gauge.fallback': 'Spoken when there is no value',

  // Calendars
  slots: 'The most events in a day', month: '0 for this month, 1 for the next', header: 'Shows the names of the days', chip: 'Draws an event',
  'monthGrid.rows': '`six` keeps the same height every month', 'monthGrid.outside': 'The days of other months', 'monthGrid.marks': 'Marks days that have events', 'dayColumns.chip': 'Draws an all-day event', 'weekColumns.chip': 'Draws an all-day event', 'dayColumns.item': 'Draws an event with a time', 'weekColumns.item': 'Draws an event with a time', 'dayColumns.empty': 'Drawn on a day without events', 'weekColumns.empty': 'Drawn on a day without events',

  // Controls and drawer rows
  arg: 'The argument of the action that takes the new value', label: 'Its name, for a screen reader', style: 'Draws it your way. `state` has the value and whether it is busy',
  policy: 'When to send, and whether to show the new value at once or wait for the device', plain: "Leaves out Haku's own look", emphasis: 'The colour of a plain one', outset: 'A small glyph that is still easy to tap',
  'button.label': 'Its name, drawn when it has a `shape`', 'button.arg': 'With `sendValue`: the argument to send', 'button.args': "The action's arguments", 'button.sendValue': 'The value to send as `arg`',
  'button.shape': '`round` is a circle, `pill` fits its label, `wide` shares the row', 'button.look': '`accent` in the key colour, `regular` grey, `quiet` without a background, `danger` red', 'button.size': 'For rows of a list', 'button.color': "An `accent` button's colour",
  'button.icon': 'Its icon, or an icon setting', 'button.filled': 'Fills the icon', 'button.show': 'Its icon, its label or both. A round one shows its icon, the others both',
  'button.confirm': 'Needs a second tap within 4 seconds. A string says what it asks', 'button.busy': 'Shows it is working, and takes no taps, while these hold', 'button.disabled': 'Dimmed, and takes no taps, while these hold',
  min: 'The lowest value', max: 'The highest value', step: 'The size of a step', limits: "The device's own limits, inside `min` and `max`",
  'range.axis': 'Across or up', 'range.track': 'Fills the tile (`none`), or draws a `bar` or a thicker `groove`', 'range.ends': 'Icons at the ends of a `groove`', 'range.gradient': 'Paints the tile from warm to cool, for kelvin', 'range.meter': 'False hides the level',
  'range.drag': '`absolute` goes to the finger, `relative` moves with it', 'range.tap': 'Sends this action on a tap', 'range.tapStyle': 'Draws it when only the tap works', 'range.chip': 'A button in the top corner', 'range.travel': 'The device is still moving while these hold',
  domain: 'The limits and the step, or the choices', 'stepper.axis': 'Across or down', 'stepper.plain': 'Each half of the tile is a button', 'stepper.controls': 'Puts both buttons on one side', 'stepper.decrement': 'Draws the − button', 'stepper.increment': 'Draws the + button',
  options: "The device's list of options", labels: 'A name for each option', icons: 'An icon for each option', reported: "The device's own names and icons", owner: 'The order and icons the Owner chose, from `listSetting` and `optionIconsSetting`', exclude: 'Options to leave out',
  'choice.limit': 'The most options to show. The drawer has the rest', 'choice.arrangement': '`stack` is one in each row, `balanced` makes two rows', 'choice.show': 'Names, icons or both', 'choice.appearance': '`chips` draws round buttons', 'choice.selected': 'Lights the current option only while these hold',
  when: 'Shown only while these hold', unit: 'Drawn after the number', 'toggleRow.icon': 'Its icon, unless it is a power switch', 'levelRow.gradient': 'Paints it from warm to cool, for kelvin',
  'togglesRow.itemLabel': 'The name of an item', 'togglesRow.value': 'Whether an item is on', 'togglesRow.args': 'Says which item to switch',

  // Charts
  'chart.sources': 'The lists to draw, by a name of your own', 'chart.scales': 'How to place values: `x`, `y` and `color`', 'chart.axes': 'Which axes to draw', 'chart.legend': 'Names each series, with its latest value',
  x: 'The field for time', y: 'The field for the value', 'sparkline.domain': 'A scale from one number to another', 'lineChart.domain': 'A scale from one number to another', curve: 'How to join the points',
  'itemsTime.padding': 'Room for half a column at each end', 'fit.padding': '`none` takes the space above and below away', 'steps.of': 'Thresholds are shares of the largest value',

  'chart.summary': 'What a screen reader gets: the latest value, the lowest and highest, a comparison, a total, or when it changed', 'chart.paints': 'Gradients, by a name of your own. `[0, 0]` is the top left and `[1, 1]` the bottom right', 'chart.currentLabel': 'Puts the label of the current period in a pill', 'chart.reveal': 'Draws the lines in when the page first appears',
  'fit.fixed': "The Owner's own scale: from `min` to `max` while `when` is on", 'zeroBased.fixed': "The Owner's own scale: from `min` to `max` while `when` is on", 'fit.resolution': 'The smallest change worth showing', 'fit.minSpan': 'The scale covers at least this much, so small changes look small',
  gaps: '`break` stops at missing data', pattern: 'Solid, dashed or dotted', 'plot.line.stroke': 'How thick it is', 'plot.line.endDot': 'A dot on the latest point',
  baseline: "`plotMin` starts at the bottom of the plot, not at 0", 'plot.point.radius': 'How big the dots are',
  'plot.bar.x': 'The field for its column', 'plot.bar.x2': 'The field for when its period ends', 'plot.bar.y2': "The field for its other end, such as a day's highest", 'plot.bar.width': 'In pixels, or a share of its column', cornerRadius: 'In pixels, or `capsule` for round ends', 'plot.bar.squareBase': 'Keeps the foot square', 'plot.bar.track': 'Draws the empty part. `{ cut }` marks a value on it, such as a goal', 'plot.bar.currentDot': 'A field to mark with a dot on the current bar', 'plot.bar.emphasis': 'Which bars stand out', 'plot.bar.future': 'Dots for the hours or days still to come', 'plot.bar.dividers': 'Dashed lines between bars',
  'plot.interval.x': 'The field for when it starts', 'plot.interval.x2': 'The field for when it ends', 'plot.interval.where': 'Only items that match', 'plot.interval.openEnd': 'Draws one without an end up to now', 'plot.interval.emphasis': 'Makes earlier ones quieter',
  'plot.rect.x': 'The field for its column', 'plot.rect.y': 'The field for its row', 'plot.rect.color': 'The field for its colour', 'plot.rect.shape': '`dot` draws dots that grow with the value', 'plot.rule.align': 'Where its label sits',
  'plot.parts.value': 'The field for its share', 'plot.parts.shape': 'A split bar, or a donut', 'plot.parts.gap': 'The space between parts', 'plot.parts.thickness': 'How thick it is', 'plot.parts.center': 'Shows the total in the middle of a ring',

  // Drawing
  'scene.equivalent': 'What it says in words, or its value', 'scene.fallback': 'Said when there is no value', 'scene.unit': 'Said after the value', 'scene.cadence': 'Draws again every minute', 'scene.paints': 'Gradients, by a name of your own', 'scene.clips': 'Shapes to clip to, by a name of your own',
  'scene.align': 'Where it sits when its box has another shape',
  'sceneSize.width': 'How wide it is', 'sceneSize.height': 'How tall it is',
  join: 'How corners meet', fill: 'Fills it with a paint', cap: 'How a line ends', stroke: 'How thick its line is', dash: 'The lengths of dashes and gaps, in turn', 'path.fillRule': '`evenodd` leaves holes where the path crosses itself', 'path.transition': '`move` glides to new values', 'group.transition': '`move` glides to new values',
  family: 'Its typeface', weight: 'A name, or a number from 1 to 1,000', width: 'A name, or a percentage from 25 to 151', roundness: 'A name, or a number from 0 to 100', numerals: '`tabular` digits are equally wide', italic: 'Slanted', caseForms: 'Centres a colon or a dash on the digits',
  'sceneText.anchor': 'Which part of the text is at the point', 'sceneText.digits': 'How many decimals', 'sceneText.suffix': 'Drawn after a number, such as °', 'sceneText.grouping': '`false` writes 2026, not 2,026', 'sceneText.case': 'Draws capitals', 'sceneText.maxWidth': 'Draws longer text smaller',
  'hand.sweep': 'Turns smoothly, as this hand', 'group.sweep': 'Turns smoothly, as this hand. `rotate` must use the same angle of `clock`',
  'group.shadow': 'A soft shadow under it', 'group.blur': 'How much to blur it, at most 12. Draw lit marks again in a blurred group for a glow',
  'group.opacity': '0 to 1', 'group.clip': "The name of a clip, or `tile` for the tile's shape", 'group.transforms': 'Moves, turns or resizes it', 'group.rotate': 'An angle, and the point it turns around',
}
