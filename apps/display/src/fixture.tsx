import { createRoot } from 'react-dom/client'
import { BackgroundsFixture, LightFixture, PrimitivesFixture, RangeFixture, StyleMatrixFixture } from '@haku/renderer-react/fixture'
import '@haku/renderer-react/style.css'
import './react-runtime.css'
import { CustomFixture, TemplatesFixture, type Theme } from './templates-fixture.tsx'
import { climateTiles, HomeFixture, iconReviewTiles, mediaTiles } from './home-fixture.tsx'
import { ShaderThumbs } from './shader-thumbs.tsx'
import { BuiltinsFixture } from './builtins-fixture.tsx'
import { CoversFixture } from './covers-fixture.tsx'
import { LightsFixture } from './lights-fixture.tsx'
import { MediaFixture } from './media-fixture.tsx'
import { CalendarFixture } from './calendar-fixture.tsx'
import { FansFixture } from './fans-fixture.tsx'
import { WeatherFixture } from './weather-fixture.tsx'
import { BareFixture } from './bare-fixture.tsx'
import { DrawerFixture, type DrawerPage } from './drawer-fixture.tsx'
import { PagingFixture } from './paging-fixture.tsx'
import { SettingsFixture } from './settings-fixture.tsx'

// /display/fixture?tags adds the status tag row (R20) beside the Kitchen light.
// /display/fixture?styles shows version 2 widgets in every display style (HAK-112); ?key=%23e8a33d picks the key colour.
const params = new URLSearchParams(location.search)
// /display/fixture?primitives shows the remaining version 2 primitives (HAK-113); ?ranges the groove and bar (HAK-159).
const keyColor = params.get('key') ?? undefined
// /display/fixture?backgrounds shows every background kind (HAK-127); add &light, &glass or &lowPower.
// /display/fixture?templates&theme=glass-light rebuilds the Haku DS template board (ADR-032); &lowPower drops the glows,
// &night shows night dimming; the states row sits below the board. ?custom shows widget backgrounds (HAK-138).
// /display/fixture?climate&theme=solid-dark shows Climate at 4×4, 4×2, 2×2 and 2×1.
// /display/fixture?media&theme=solid-dark shows the Media catalog. Add &idle or &long for alternate metadata,
// or &artwork=available, missing or failed to put every tile in the same artwork state.
// /display/fixture?home&theme=solid-dark rebuilds the Home · Final v2 board from the built-ins (HAK-140).
// Add &corners=0.5 … 1.5 for the Corners setting (squircle corners, ADR-032).
// /display/fixture?paging swipes three pages through the real pager (display paging plan); &lowPower turns Low power on, &inPane draws page backgrounds in their panes, &withSettings adds Settings.
// /display/fixture?settings draws the Settings page at the window's size; add &light, or &dialog for Unpair.
// /display/fixture?covers&theme=solid-dark shows Blind, Cover and Garage door in each state.
// /display/fixture?fans&theme=solid-dark shows Fan at each size; long-press a 2×2 for its drawer.
// /display/fixture?agenda&theme=solid-dark shows Calendar at each size over several calendars combined.
// /display/fixture?weather&theme=solid-dark shows the weather widgets (Weather, Hourly, Daily, Forecast) at every size.
// /display/fixture?bare&theme=solid-dark shows Clock with its background off on five page backgrounds; &lowPower for Low power.
// /display/fixture?mediaOptions&theme=solid-dark shows Media at each size with shuffle, repeat and Playing from; &only=4x4 for one size.
// /display/fixture?lights&theme=solid-dark shows Light and Warmth across the warmth range; long-press a Light for its drawer.
// ?builtins, ?mediaOptions, ?covers and ?lights take &zoom=75 (or 125, 150, 200) for the display zoom setting.
// /display/fixture?drawer&theme=solid-dark&page=root opens the More drawer (HAK-143); page is root, list, long, one or track.
createRoot(document.getElementById('app')!).render(params.has('settings') ? <SettingsFixture light={params.has('light')} dialog={params.has('dialog')} paged={params.has('paged')} backdrop={params.has('backdrop')} />
  : params.has('paging') ? <PagingFixture lowPower={params.has('lowPower')} fades={!params.has('inPane')} withSettings={params.has('withSettings')} />
  : params.has('templates')
  ? <TemplatesFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} keyColor={keyColor} lowPower={params.has('lowPower')} night={params.has('night')} />
  : params.has('iconReview') ? <HomeFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} tiles={iconReviewTiles(!params.has('off'))} />
  : params.has('home') ? <HomeFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} keyColor={keyColor} lowPower={params.has('lowPower')} cornerScale={Number(params.get('corners') ?? 1)} />
  : params.has('climate') ? <HomeFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} keyColor={keyColor} tiles={climateTiles} />
  : params.has('weather') ? <WeatherFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} only={params.get('only') ?? undefined} placesShown={params.get('places') ?? undefined} />
  : params.has('bare') ? <BareFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} lowPower={params.has('lowPower')} />
  : params.has('agenda') ? <CalendarFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} />
  : params.has('fans') ? <FansFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} />
  : params.has('mediaOptions') ? <MediaFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} only={params.get('only') ?? undefined} />
  : params.has('media') ? <HomeFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} keyColor={keyColor} lowPower={params.has('lowPower')}
    tiles={mediaTiles(params.has('idle') ? 'idle' : params.has('long') ? 'long' : 'playing', params.get('artwork'))} width={1280} height={520} />
  : params.has('drawer') ? <DrawerFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} page={(params.get('page') ?? 'root') as DrawerPage} paged={params.has('paged')} />
  : params.has('builtins') ? <BuiltinsFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} />
  : params.has('covers') ? <CoversFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} />
  : params.has('lights') ? <LightsFixture theme={(params.get('theme') ?? 'solid-dark') as Theme} />
  : params.has('shaderThumbs') ? <ShaderThumbs appearance={params.has('light') ? 'light' : 'dark'} />
  : params.has('custom') ? <CustomFixture lowPower={params.has('lowPower')} tinted={params.has('tinted')} />
  : params.has('backgrounds')
  ? <BackgroundsFixture appearance={params.has('light') ? 'light' : 'dark'} surface={params.has('glass') ? 'glass' : 'solid'} lowPower={params.has('lowPower')} />
  : params.has('styles') ? <StyleMatrixFixture keyColor={keyColor} />
  : params.has('primitives') ? <PrimitivesFixture keyColor={keyColor} />
  : params.has('ranges') ? <RangeFixture keyColor={keyColor} />
  : <LightFixture statusTags={params.has('tags')} />)
