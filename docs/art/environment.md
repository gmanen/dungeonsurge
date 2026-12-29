# Rooms, stone and props

How the lamplit archive was made, so that other rooms and biomes can follow it.
What things should look like is in `style-guide.md`; this file is about how to
get there in this code base.

Status: finished for the first biome, the stone dungeon, whose look Guillaume
approved on 24 December 2026. Change it when new work teaches something.

Where to start: for a prop, read "Props" and use its prompt. For a floor or a wall,
"Stone" and "A new surface". For a room, "Setting out a room". For a second biome,
all of it, beginning with "What a biome is made of".

## See it first

- `pnpm dev`, then `/look/?scene=archive`. `&party=1` puts people in it,
  `&party=2` stands them as close to the walls as the rules allow.
- `/look/?props=table.0.0,chair.1.0&size=4` shows any props together, each with its hex;
  without `size` in two rooms and the corridor between them (hexes 5 to 10, 0 and -1).
- `/look/?prop=<model>&q=0.6&r=-1&zoom=6` shows one prop by candles, against a wall
  and in the dark; `/look/?scene=<room id>` a whole room.
- `node look/shots.mjs <folder> archive party niche close dark corners` takes
  the pictures, on the real graphics card.
- Judge a change in three pictures: next to a lamp, away from one, close up.
  Then look at it in the game, where the camera is farther off.
- Compare numbers, not only impressions. Aimed at, inside the room: 35 to 40%
  of the pixels below 10% brightness, about 5% above 45%, red about twice blue.

## What a frame costs

- A dungeon has far more pieces than are ever in view. `scene/standing.ts` keeps their places and
  leaves out what is far from the picture before three.js looks at it, so nothing in the place's
  group may move by itself. What does move (rats, flames) must have `frustumCulled = false` and
  move the instances inside it.
- Walls and floors go through `Soup`, which lets triangles share the corners that are the same in
  every number. A colour or a texture coordinate that differs a little at every triangle for no
  visible reason undoes that: about one corner in five is left.
- Compare speed in a full fight at the lowest quality, both versions at the same moment, and show
  that a change leaves the picture alone by drawing one frozen moment with it and without.

## Order of work

Each step hides the faults of the one after it, so go in this order.

1. **Light.** Until the dark is dark, every texture looks washed out.
2. **Big shapes.** Straight high walls, slabs of all sizes, a pier, a buttress,
   a niche. A flat room stays flat whatever is on its walls.
3. **Surfaces.** Quiet stone with few cracks.
4. **Props**, shaped in Blender.
5. **One story.** A shelf that fell, books in a trail. One for each room.
6. **Taking away.** Half the cobwebs, moss, cracks and pale stones went.

## Light (`scene/lamplight.ts`)

- A lamp has two flat tones, hot and amber, with a drawn edge between them, then
  a faint brown. The brightest lamp counts; lamps are not added up.
- It ends two or three blocks away on a wall, and sooner on the floor. If a
  whole wall has one tone, the reach is too long.
- The top of a wall is nearly black. The foot of a wall and the floor along it are
  dark too: this strip gives more depth than any texture.
- One pale shaft at most, through a ragged hole with a beam across it, on the thing
  to find. Its edge is crisp. Its dust is drawn before the figures (`turns.ts`).
- Pale things (bone, paper, light stone) are held back near a flame and in the
  shaft, or they glare.
- The renderer's tone mapping takes blue out of dark colours and turns stone
  orange. The shader puts it back first. Look here before changing stone colours.
- Figures have their own light. Do not change it from here.

- The dark has a colour and a shape. Stone out of reach of every lamp is a cold slate
  (`look.dark` in `biomes.json`), in large soft patches of darker and lighter, or the
  floor between two lamps is one even brown.
- Nothing ends in black. What is hidden or not yet seen fades into a blue-grey haze
  in slow banks (`scene/murk.ts`), the same behind the place and over it, so that
  no unseen wall shows against it. It gives depth for almost nothing.

## Stone (`look/carve.ts`, `scene/masonry.ts`, `scene/stonework.ts`)

- Carve the height first and paint from it, then bake: `node look/bake.mjs slabs`.
  Look at any floor in any room with `/look/?scene=<room id>&floor=cobbles`.
- Stone colours are nearly neutral; the lamp makes them gold.
- Walls are built of blocks, not of bricks: a course is about 0.7 high and a block about
  twice as long, some as high as two courses. `blocks` in `masonry.ts` lays them along the
  whole straight line of a wall, so one block runs over several hex sides. Even, level
  courses of small stones look like a garden wall.
- Some stand out, some are set back, a few are missing or have lost a corner: at most
  0.065 out, or they swallow the flat pillars.
- What no lamp reaches is a dim brown (`dark.up` and `dark.side` of the look), lit a little
  from above on the left, so that every block still has a shape. About half of a room as
  seen on screen should lie between 10% and 25% brightness; the haze outside stays dark.
- In the dark, the tones of neighbouring blocks differ more than in the light (`BLOCKS` in
  `lamplight.ts`), or a wall out of the light is one flat shape.
- About one slab in five is broken. A crack never crosses a joint.
- There are three floors, and a room names its own (`floor` in `rooms.json`).
  Slabs: halls and corridors, laid with care. Cobbles: where people worked and
  walked. Broken slabs with earth: where monsters moved in or nobody came back.
- A floor must stay quieter than who stands on it. Keep joints narrow and the earth
  in them close to the stone's tone: wide dark joints turn small stones into a net.
- Earth covers stone along one clean, wandering line. Decide it from the slow
  shape of the ground, never from the fine grain, or it speckles like mould.
- Where two floors meet, the later one runs out over the other by its own
  height, so its last stones lie among the others and no seam shows.
- What looks the same each time it is seen, like a grate, comes once in a room.
- Earth lying open is a dark brown, a little under the stone's own tone. As dark as
  the joints, it looks like a hole wherever no lamp reaches.
- Stones of one size look like scales. Let some be two or three times as large, and
  let those lie in groups.
- Water is part of the floor, never a sheet laid on it (`WATER` in `surfaces.ts`). It
  has a level in the floor's own relief: the joints fill first, then the slabs that
  have sunk, and the stones make its edge. One sees the stones through the shallow
  part. A few level strokes of light, in the colour of the lamp near it, say "wet".
- A zigzag of wall hexes is built as one straight wall. The rules still count
  in hexes, so check people at walls and in corners after changing it.

## Props (`tools/props/`)

Run `blender --background --factory-startup --python build.py` in `tools/props`.
It writes `public/props/worn*.glb`; a model uses a prop with `b.worn(name)`.

A new prop also needs a line in `apps/client/src/scene/models/wornFiles.json`, which
shares the props out among files so that a dungeon fetches only its own: `worn` for what
stands everywhere, the others for what only some dungeons have. When a prop moves to
another file, `python tools/props/split.py` is enough, without Blender.

- Every part holds something. The builder checks it: each part must touch another, all
  of them must hang together with one that stands on the floor or the wall, and both
  ends of each strap and rope must be fastened. It names what is loose and then writes
  nothing. An end that is meant to be free (a hook, a sprung hoop) says
  `piece.ends = None`. On its first run it found nails behind the chief's seat, and
  swords on a wall with nothing to carry them.
- The check cannot tell whether a part makes sense, nor see models written in
  TypeScript. Look at each strap, hinge, chain and bracket and name what it holds.
- A figure of stone or silk (`stone_guard`, `cocoon_sitting` in `remade.py`) is a body of `capsule`s and `blob`s
  melted together, plate for plate, or as one and pulled taut (`wrapped`). `bands` winds thread round it: the
  way is the hull of a cut through the body, so it runs straight over the hollows. Few broad bands read as a
  cocoon by torchlight; many fine ones become a black tangle, because each gets an outline.
- What hides a way or opens one is in `hidden.py`. A beast that has to be told from another across a room needs
  one outline of its own (wings, a muzzle, a neck out of coils, a dome), a head larger than in life, stone paler
  than its block, and a block without mouldings. Drawn from above, whatever hangs under a head is lost.
- What a town sells, stores and hangs up is in `goods.py`: fruit, cabbages, pumpkins, bottles, sacks, casks,
  pails, notices. Each is made with a seed, and `lying` tips a number of them into a box, large ones first,
  each to where it comes to rest. A grid of equal balls is what made the old market look cheap.
- What lies right under a flame is lit almost white, however dark its colour. Coals (`remade.py`) are
  `glow`, which takes no light, with their light and soot in their own colours, and only the splits and the
  gaps between them burn. `burns = True` keeps `shade` from darkening what glows.
- To hang things, make what they hang from first: two pegs for a sword's guard, a board
  nailed to the wall for a trophy. `settle` lets a loose board drop onto the others.
- Thin iron goes black before a dark floor. Give bars and chains a lighter colour
  (`#8b8386`) than a plate, one bar in five rust, and few sides: the first cage had
  36,000 triangles, a third as many look the same.
- Build a thing the way its maker would: boards, staves, hoops, nails, stones.
  Every part has its own width, lean and colour.
- `board`, `block`, `strap`, `rivet`, `rope` and `book` in `shapes.py` are never
  straight. `worn` rubs edges pale, darkens hollows and brings the triangles down.
- Melt round shapes together from eggs (`melted`), then press the hollows in, as
  the skull does. A plain ball reads as glass.
- Bend the finished thing a little as a whole. Nothing old stands square.
- Fit it to people, who are 1.95 high: the first door was too low for them.
- Cloth is a sheet shaped in code (`hanging`): tear its ends, fold a corner,
  put a dim pattern in its colours.
- A small flame can light a niche: give the model a `covered` flame.

### Walls

- A long bare wall is the first thing that looks unlike the references. `setOut`
  (`scene/dungeon.ts`) finds the straight stretches the camera sees and gives them flat
  pillars, arches that were never opened, and lamps. `look.bays` in the biome says which
  models, how far apart, and how many lamps a room has by its walls.
- A large room needs something heavy. `look.bays.great` names pieces about four units wide:
  two thick piers and an arch set back twice, or the same with a door nailed shut. One
  stands on the wall farthest from the camera, where the wall is free and high enough;
  halls with high arches have none. It needs a lamp of its own: in the dark, nobody sees it.
- The stone right behind a small lamp is hotter than its pool (`dsCore`), and the edges of
  stones near it are lit (`dsRim`), where away from lamps they are drawn dark.
- One room of a dungeon is remembered: its landmark. A room names one (`landmark` in
  `rooms.json`), and it is let into the rock behind the back corner, the one place that faces
  the camera squarely (`scene/landmarks.ts`, `models/landmarks.ts`). It is only drawn: in the
  rules it stays rock. Where a corridor or another room lies there or right behind it, the
  corner stays plain, about one dungeon in five.
  - Put the arch at the back of its platform and no more than two units behind the corner. In
    front it would hide the steps; further back it is above the top of the picture.
  - One strong light in a colour of its own, against the warm ones around it. Give the flame
    `onWall`: painted lamps burn at every quality, where of the real ones only two or three do.
  - One of a kind in a dungeon, in the first room where it fits (`landmarksIn`): what stands in
    every second room is nothing to remember a place by.
  - Each has a character of its own: the crypt's is built, shut and cold; the goblins' is tied
    together from what they found, open and warm. One large shape, known at a glance, and small
    things round it that are plainly worth nothing, so that nobody goes looking for loot.
  - What hangs over its fire needs light from the front, or its face lies in the dark: draw the
    flame with `reach: 0`, and give its light a place further out. A short `onWall` lets that light
    reach back into the hollow.
  - A flame shows its tips. One that is cut off by what hangs over it looks like a tube: draw a few
    small ones that end below it.
  - Cracks and seams are thin dark strips laid on the shape (`crack` in `build.py`). Its own colours
    are too coarse for a line.
  - Holes, such as the sockets of a skull, are filled with a black shape. Dark paint alone goes
    pale beside a flame.
- A step between two heights of rock is nearly as dark as the top of the rock. Lit like a wall, its
  stones seemed to hang in the air.
- A room where nothing happens still lives a little (`scene/life.ts`, `scene/rats.ts`): drops
  and their rings in still water, dust in daylight, cloth and webs in a draught, a rat that
  hides from the torch. Few, slow and never red, so that nothing is taken for a warning, and
  off at the lowest quality.
  - Rings belong in the water's own shader: the stones that stand out of it cut them off.
  - Hanging cloth is of the matter "hung": it moves more the further it is below its pole.
  - The rat runs from one thing to another over free floor, and lives only in rooms without
    monsters. It is drawn half as large again as life, or nobody would see it.
- Light on a wall counts for more than light on the floor. A room gets its lamps where it is
  darkest, on a pillar where there is one, with dark between them.
- These lamps are painted (`onWall` in a flame, `paintLamps` in `scene/lamplight.ts`): they cast
  no shadows, light no figures, and take none of the few real lights. Six are lit at once.
- Whole pieces of wall are higher than the rest (`higher`), so that the top is not one level line.

- A prop that a lamp can hang above belongs in `LOW_PROPS`; every other one keeps the wall
  behind it dark.
- What is round has a thin pale edge on its left in the dark (`dsEdge` in `lamplight.ts`):
  without it, a pillar away from the lamps is a black hole.

### Floors

- A room with nothing in its middle looks empty. `look.dressing.middle` names round patterns of
  cut stones let into the floor there, where nothing stands on them. Nothing let into
  a floor may stand higher than 0.025 in the scene: enemy warnings are drawn at 0.03 (`createGroundPen`
  in `fight/renderer.ts`), and a higher stone hides parts of them.

- Feet wear a floor. `tracks` (`scene/paths.ts`) finds the ways between the openings of a
  room, round what stands in it, and the floor there is about twice as light as beside it.
  Less than that is lost between the pools of light. Paint the paths red once to see them.
- Nothing lies on a path. Dust (`look.dust`), grit and broken slabs (`dressing.foot`) gather at
  the foot of the walls.

### Stone that came down

- Build a heap from separate stones (`collapse` in `build.py`), from big to small: two or three
  whole blocks a unit long, then a few broken ones half as long, then a handful of small ones.
  Many stones of one size look like noise. One surface bent into a mound looks like cloth or
  earth, whatever is laid on it.
- Lay the blocks nearly flat, one on another, with dust on top: the upper faces are what the
  light catches. Tipped as steep as the slope, they look like shards.
- Beside open floor a collapse runs down towards it (`downhill` in a model), and the walls next
  to it have lost their tops (`fallen` in `PlaceLook`), so that one sees where it came from.
- Most faces of a heap are never seen. `seen` (`shapes.py`) takes them out after shading:
  a cave-in went from about 9,000 triangles to 2,000 and looks the same.
- `cave-in` is higher than anybody and stops the view: no way through. `heap` can be seen
  over but not crossed. `rubble` can be walked on, and belongs at the foot of the others.
- `joined` in a model fills the gap to the next one of its kind and to a wall of full
  height, so that several cave-ins make one closed heap.

### Seats

A model with `seat` is drawn up to a table or a writing desk on a hex next to it and faces it.
Set a chair, stool or bench beside the table, and it needs no turn.

## A new surface

1. Carve its height and paint from it in `look/carve.ts`, next to `slabs` or `cobbles`.
2. Name it in `SURFACES` (`scene/surfaces.ts`).
3. With the dev server running: `node look/bake.mjs <name>`, then
   `python tools/surfaces.py <name>` from the repository's root. The first writes raw
   pictures to `look/baked`, which git ignores: never commit them. The second
   packs them into `public/surfaces`.
4. The stone of a wall also needs its name in `StoneSchema`; `look.wall` can then use it.
   A floor needs its name in `FloorSchema` (`packages/content/src/schemas/common.ts`)
   and in `FLOORS` and `floorSoups`, and a line each in `floor`, `floorOver` and
   `floorWet` in `placeMaterials` (all in `scene/dungeon.ts`). Then any room can name it.
5. Look at it in a lit room and an unlit one with `&floor=<name>`, with people on it.

## What a biome is made of

A biome is data: an entry in `biomes.json`. What needs code is what does not exist yet, a
new stone, floor, prop or piece of dressing; the data then calls it by its name.

| What                                                                    | Where                                                                      |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Tint of floor and wall, scattered props, lights, corridor width         | `biomes.json`                                                              |
| Where the party sits by the fire on the start screen                    | `camp` in `biomes.json`, a place in `arenas.json`                          |
| Colour of lamplight, embers, pale caps and daylight                     | `look.light` in `biomes.json`                                              |
| Colour of the dark, of the haze and of places seen before               | `look.dark`                                                                |
| The wall: its stone, its inside, height and colours of its blocks, moss | `look.wall`                                                                |
| The floor of corridors, and of rooms that name none                     | `look.floor`                                                               |
| What stands in the recesses of corridors                                | `look.corridors`: names in `RECESS_MODELS`                                 |
| What hangs on walls, wears them, lies about; cobwebs                    | `look.dressing`: names in `models/dressing.ts`; an empty list adds nothing |
| Gates between rooms                                                     | `look.gate`                                                                |
| Which biome a territory has, its rooms and path                         | `territories.json`                                                         |
| Rooms set out by hand, their floor, high walls, monsters                | `rooms.json`                                                               |
| The place of a single fight                                             | `arenas.json`, which names its `biome`                                     |
| Outlines of rooms, small groups of props                                | `shapes.json`, `scenes.json`; each room names its own in `rooms.json`      |
| Collapses, worn walls, length of corridors, how full rooms are          | `layout` in `biomes.json`                                                  |
| What a prop does in the rules, its model                                | `props.json`, and `PROP_MODELS` in `models/props.ts`                       |
| A new floor or stone                                                    | "A new surface" above                                                      |

The colours in `look.light` and `look.dark` are what a surface's painted colour is multiplied
with, in linear light: 1 leaves it as painted. `scene/tones.ts` hands them to the shaders.

Still the same in every biome: the height of walls, drains in slab floors, blocks fallen from
broken walls, how far a lamp reaches, the soft patches in the dark, and the stone colours that
props and dressing are made with (`STONE` and its like in `models/scenery.ts`). Split those
when a biome needs it.

An invented bright look, tried on the archive and on a fight, worked from data alone. Two things to
know from it: a lighter dark shows the cut tops of the walls and the edge of the place, and moss
shows far more on a light floor.

When you change how a look is read, the dungeon must stay as it is. Take the same views before
and after with the clock and `Math.random` frozen, and compare them pixel by pixel.

Decide on paper before any of it:

- **Who built it, and what happened since?** It decides the wall, the wear and the litter.
- **One stone or ground, one accent colour, one kind of lamp.** Not two of any.
- **What colour is its dark?** The dungeon's is cold slate against amber lamps. Choose
  the lamp first and the dark opposite it.
- **Three floors:** laid with care, worked on, given up.
- **Six rooms** with one story each, and what lives there.
- **Eight props that exist nowhere else.** Barrels and crates can be shared.

## Corridors (`scene/recesses.ts`, `scene/models/recesses.ts`)

- The long wall that faces the camera is what one sees of a corridor. One hex of its
  rock is opened up, about once a corridor, and something small stands in it with a
  light of its own: it gives depth where a thing on the wall only gives detail.
- A recess is only drawn. In the game it stays rock, so it changes no map, no path and
  no fight. It is seen when the floor in front of it is.
- What stands in it is low, under a metre and a half, and leaves the wall behind it in
  view. An arch belongs on that back wall, with a dark filling: standing in front, it
  hides what it should frame.
- To add one, write a model in `RECESS_MODELS`: opening towards +z, wall at the back
  near z = -0.85, about 1.3 wide. Nothing else needs to know of it.
- A light belongs to something: candles, a lantern, pale caps, a fire below a grate.
  It reaches about four hexes. Only the eight strongest lights in view are drawn, so
  one more costs little, but it can take the place of a weaker one.

## Setting out a room (`packages/content/data/rooms.json`)

- `"tall": true` raises the back walls from 3 to 4.8, wherever nothing lies behind
  them that they would hide. It is for halls: next to it, a store room must feel low.
- An arch (`book-arch`, one hex outside the room) opens the tall wall. The wall goes on
  above it, the camera looks in under it, and a light deep inside makes it deep. Keep
  the two hexes before it free. What stands in it shows up to about 1.3 high.
- Whatever lies behind iron bars reads at once when it is lit from within: the bars
  stand dark against it. A cold light there, and warm ones everywhere else, tells
  where the danger is before anybody has moved.
- Thin things, like a web, vanish at the game's distance when they are a picture on a
  sheet. Build them from threads (`orb` in `scenery.ts`), with a little light of their
  own, and hang them before something lit.
- Show who lives in a room before they come: eyes in a hole, a bed of stolen rags, a
  lantern that still burns inside a cocoon.
- Pillars stand free of the walls and never on the line from the camera to what a
  room is about. Look for the candles, the niche or the chest they would cover.
- Three to five small lights, in groups along the walls, make a hall larger than one
  strong one does. Each room has its own mix: a torch, a lantern, candles, daylight.

A room template with `furniture` is set out by hand: that is its heart, around the
back corner. Its `scenes` fill what is left; a room without furniture gets props at
random. The old archive and the goblin den show how. The pieces that carry a
room's story are in `scene/models/stories.ts`.

- One story spot, and eight to twelve pieces in all. The archive's is a lectern
  in the daylight; the store room's is a pot over the embers and
  a bed, behind the crates.
- Put the story towards the far corner, `(radius, -radius)`: the walls there stand
  high and face the camera. Those nearest to the camera are cut low, and so is a wall that shows
  only its dark back beside a floor (`isLowWall` in `scene/stonework.ts`).
- `at` is counted from the room's middle. One hex outside the room hangs the
  piece in the wall: a torch, a niche.
- Doorways fall where the dungeon wants them. A piece in one stands a hex aside; one
  that hangs in the wall there is lost, so none of those may carry the room. The
  tests keep every hex within reach. Count over many seeds which wall keeps its
  piece most often: the alcove's bunk moved to the right-hand wall for that.
- A chest stands where the room is set out for it with `at`, if no corridor starts there.
- A room without monsters is remembered best, so it needs a second version when it can
  come up twice: another room template, named by `again`. Same size and mood, another
  story (the quiet hall has a shaft of daylight, the quiet chapel a saint and benches).
- Whatever tells what one room is stays out of the corridors: `look.corridors`.
- Give each room its own light, or they all look like one: the archive has a pale
  shaft and high lamps, the store room a red fire on the floor, the goblin den one
  high fire, the drowned hall pale mushrooms. A flame's `hue` (`embers`, `pale`)
  gives such a colour; `reach` says how far, where its size does not.
- Daylight comes with a prop (`daylight` in its model), at most one in a room.
- Leave a hex free in front of the story spot: people stand there and hide it.
  Give it its own small light, too.
- Where monsters live, keep the middle clear, and put the furniture behind them.
- Look at it alone first: `/look/?scene=<room id>`.
- Walk into it in a real run with several seeds before calling it done. A room
  alone on the look page has fewer lamps than one with a party in it.

## Shapes, scenes and collapses

- A shape (`shapes.json`) is drawn from the back corner, (0, 0): `q` runs from there
  down to below 0 along the upper wall, `r` from 0 up along the right one. Keep the
  back corner square, since the room's heart stands there, and cut the outline
  elsewhere: a long side, an L, a bay, a missing corner. The mirror image comes free.
- Bites go into the two back walls, where they make corners that catch the light. The
  front has nothing standing behind it, so a bite there shows only the dark: the data
  check refuses one deeper than a hex (`FRONT_BITE`), and worn walls keep to it too.
- In front of the cut walls the rock goes on for three rows, each darker than the last
  (`foreground` in `scene/dungeon.ts`), all at one level so that no hexes show.
- No part of a room is one hex wide: a fight would jam in it.
- A scene (`scenes.json`) is two to five things that somebody used together: a table
  and its stools, crates with a barrel and sacks, a row of shelves. One thing alone in
  the open looks lost. Give each piece the way it `faces` and mark what has its back to
  the wall.
- Tall things go against the back walls only (`turns` 0, 1, 2 and 5); near the camera
  they would hide the room.
- A collapse must read as closed at first sight: higher than a person, no gap between
  the heaps, loose stones at its foot, and a light so that it is seen from the room.
- See them in a real dungeon with `/look/?dungeon=<seed>&at=<room>`.

## The first room

What a player sees first (`warren-entrance`): a broken winding stair (`stair` in
`tools/props/build.py`) under the hole in the roof, rainwater at its foot, and the
things of somebody who waited there. A thing in the middle of a room has to make
sense from every side: a doorway standing alone there did not.

## Where a corridor opens into a room

`openings` (`scene/stonework.ts`) finds the gates. Each gets a pier at both ends of the
wall, a little higher than it and mostly inside it, or the stump of one where the wall
is cut low for the camera, and worn stones straight across the floor. Never put
anything overhead: whoever stands under it could not be seen.

## The place of a single fight (`packages/content/data/arenas.json`)

The floor and the blocked hexes are the encounter's. The arena says what they look
like: two arches in the back walls, a fire on the blocked hex nearest to the middle,
furniture on the others, something in each corner alcove. Keep a brazier at the left
and at the front: the party starts there, and the floor's edge must be seen.

## The city (`packages/content/data/city.json`)

Open it with "Visit the city" in the workshop, or `?city` (`?city=evening` for the other light).
The party arrives at `start`, in the square.
It is a fixed plan, not a generated one.

- **The plan.** Every place is `[right, away]` as the camera sees it, from the middle of the
  dungeon's entrance; `turn` is how many degrees a front looks to the right. To move, add or remove a
  building, change its line in `buildings`. One without a model yet is left out of the picture. A new
  workshop also needs its size in `SIZES` (`apps/client/src/town/walk.ts`), so that nobody walks through it.
- **The light.** All colours of a time of day stand under `lights`; `light` picks one. The shader
  (`scene/daylight.ts`) makes two flat tones of them: sun, and a shade that is a colour and never black.
- **The models** come from `tools/props/*.py` into files of their own, so the dungeon does not load
  them. `-- inn` builds one alone, into `streets-try.glb`. `town.py` holds the tools they share; of the workshops
  in it the city uses none, they are examples of a small shop.
- **A new house** begins with `shell` (stone, plaster, timbers, roof), `door`, `hatch` (the counter where
  one is served), `sign` and `wall_lamp`, and then gets one thing no other house has, large enough to tell
  it by from above: hides on frames, a dome, a crooked hat, a stone in a claw. What it sells lies on the counter.
- **Points where the shade is.** Shade is baked into points. A large plain face needs some in its middle,
  or the dark from its buried corners spreads over all of it.
- **What stands about** (`props`) goes where people would have left it, never before a door or a counter.
- **What the camera sees.** Something of height `h` hides `1.19 h` of ground behind it. A roof hides
  what lies deep in a workshop: put the fire, the counter and the goods within the front third, and the
  eave at 3.8 or higher.
- **A wall the sun only grazes looks spotted.** That is a `turn` of about 39 or 62 degrees: stay 7 away.
- **Houses open for the party.** Whoever of the party is behind something gets a round hole in it (`show`
  in `scene/town.ts`, `dsHole` in `scene/daylight.ts`). Every new material of the town needs it: `sunlit`
  with `sight`, or `opened` for what shines.
- **Small roofs on posts go whole.** Round holes left scraps of an awning in the air, so a stall and the well
  lose the whole roof while it hides somebody, and keep the frame (`STALL_ROOF`, `TOPS` in `scene/town.ts`).
  A new thing of this kind asks for it in `TOPS` (`scene/town.ts`), as the well does.
- **Who is hidden is asked of columns** (`scene/columns.ts`), not of triangles: each shape is boiled down once to its
  lowest and highest point on a grid of 0.4. With triangles, a large building cost 9 ms in every frame.
- **The people** are `folk` in `city.json`: where they stand, what they do, a `way` to stroll, what they
  wear, how old they are (`face`: one of six heads), their `build` and how `tall`. The trade decides: masters and old hands
  are heavy, stooped or grey, apprentices young and short. No two of one head stand side by side in the same clothes.
  Broad and stooped are the usual clothes, bent when somebody is loaded (`scene/models/builds.ts`): nothing more to
  download, and every pose works on them. The head is never bent, only carried along. Only `cloth` is dyed all over: `plain` and
  `leather` keep a white shirt. Who stands
  is worked out once and then only breathes (`scene/bystander.ts`): cheap. A stroller costs as much as
  one of the party, so keep those few; on the weakest machines they stand too.
- **The quartermasters are modelled people**, not made of the six heads: `who` names their model, `body` the shape and
  settings of their body (as for the party), `stance` how they stand (`scene/stances.ts`). They need no `face` or `wears`.
- **People in a yard do something its guild does**: `doing` is an activity of the figures (`idles.ts`), `holds` what they
  carry; to `practise` they need a weapon, and stand with the arm drawn back. Set them in small groups round one thing
  (`expedition`: a map on the ground and packs), a step apart so that nobody hides another, off the ways to the doors.
  They are drawn as they stand and cost far less than somebody who walks.
- **Whoever is put into a yard has to be seen**: buildings on the near side hide what is right behind them, so people stand
  on the far side of a bed or a wheel. Nobody stands within a step of a way. About three in a small yard are enough: each
  costs about as much to draw as a small house. What they hold throws a shadow only when it is large.
- **Rock breaks, it does not roll**: a plane bends two or three times on its way up, each time by another amount, and the
  worn edge between two planes is wide here and almost sharp there. Even bevels all the way up look like clay.
- **The wind is worked out on the graphics card** (`breeze.ts`): leaves stir by up to 5 cm, and cloth that hangs swings from
  its upper edge by up to 7 cm for a cloth one unit long. Which cloth hangs is read from its shape, so a new banner or line of
  washing moves without being named. Two slow waves cross the town: no two neighbours are in step. Smoke (`smoke.ts`) is
  one drawing call for all chimneys; which ones smoke is `CHIMNEYS` in `town.ts`, only where a fire is at work.
  Both stand still for whoever asks their system for less motion.
- **What costs time is the number of drawing calls, more than triangles.** So everything that stands in the town for good is drawn
  by paint, not by house (`together.ts`): one call for all timber, one for all tiles, and one for the shadows of them all. A
  new house of the same matters costs only its triangles; a new matter costs a call. Each piece is left out by itself when it
  is out of the picture, and its shadow when that falls outside, worked out from where the sun stands. Only roofs that
  open as a whole (stalls, the well) are drawn by themselves.
- **Leaves** (`leaves` in `town.py`) are round clumps grown into each other, each of one green, with drawn
  leaves lying on them. Loose flat leaves alone look like cut paper.
- **Plaster, cloth and tiles show the brush** (`strokes` in `scene/daylight.ts`): a few broad marks. The
  grain of stone looks like a rash on them.
- **Colour is held back** to what the approved afternoon painting has, but only the paint: the sun stays gold,
  or the square looks overcast. `colour` in a light of `city.json` says how much of the paint's colour is left:
  1 brings it all back. Leaves keep a little more; fire, lamps, windows and people keep theirs. `haze` and `hazy`
  are what the houses behind the square fade into.
- **Two kinds of roof**: faded brick on houses and the inn, copper or slate where a craft is at work; the
  alchemist alone has plum. Signs, cloth and what stands outside tell the workshops apart.
- **No workshop is one flat rectangle**: `gable` of `shell` (`with_gable` in `town.py`) puts a small roof across
  the front, by its middle, width and height. The main roof is cut away under it. `hatch` shows what a shop
  sells: hand it something that makes one ware.
- **The ground needs a story**, for it fills half of every picture: pale, even stones where people walk, cooler and
  uneven ones beside that, a few of them dark, cracked or gone. That fills a wide yard better than things would.
  A lawn ends stone by stone (each lies in it or does not, as a whole), never in a line of its own.
- **Paving is drawn, not built** (`paved` in `scene/daylight.ts`).
- **Houses behind the square** (`background`) are few models drawn many times. Nobody reaches them.
- **What stands before a house blocks walking** by `YARDS` in `town/walk.ts`: round things in the house's own
  measures, as in `town.py`. Move a table there, and move it here too.

**What its people hold in memory** counts as much as what they cost to draw: a phone has little, and there are seventy of
them, each dyed differently. A person's painted sheets take some 25 MB, and as much again on the graphics chip. So townspeople
have `passing` in their look (`kit.ts`), which halves the sheets: a quarter of the memory, and no difference even close by. The
party stays whole. Whatever unpacks a picture closes it when done (`putDown` in `joined.ts`), for the browser lets it lie.
Measured in all of Chrome, after four minutes with everybody there: 17.5 GB before both, 3.9 GB after.

**What the chip has, the page lets go.** The city's joined shapes (`together.ts`), and the pictures painted for one person
(`brief` in `rig.ts`), go from the page's memory once they are sent. A place names the surfaces it is made of
(`Surfaces.only`), and the others are given back: the city holds no dungeon stone. So a stage cannot be filled again
when a phone takes the graphics chip away. It ends (`Stage.onLost`), and `comeBack` in `main.ts` makes a new one and opens
the same screen on it. A run goes on from the same step, paused, also in the middle of a fight; a single fight from the
start screen begins anew. What reads a shape or a picture later than its first drawing needs a copy of its own.

**Measure with care.** A test that waits for `window.__ds.town` and is handed the town itself keeps that whole city in
memory: ask for `!!window.__ds.town`. The figure library reads every node of a file, so `pickParts` takes the shapes of
unwanted parts away, not only their places in the scene: before, each passer-by held the whole wardrobe.

### What the companions do there

They follow loosely (`town/company.ts`), by the dungeon's own rules: `run.explore.roam` for how far, how long and how often,
their personality for what they like.

- **What a thing offers** is in `things` of `city.json`, by the id of a building or the name of a model, so that every quest
  board offers its notices wherever it stands. An offer has an `idle` (one marked `offered` in `idles.json`, which is never done
  elsewhere), `at` (metres along the front, and before it from the middle of the thing), what it `faces` (`it`, or `away` from it
  for a back against a wall), and whose `interests` or `habits` it suits. Others pass it over more often than not.
- **What stands all over the town**, such as the guilds' walls, is offered with `inSight`: only where no house hides whoever is
  there. A place too near a gate, or one nobody can get to, drops out by itself (`town/company.ts`).
- **Look at each place with somebody at it** before it goes in: goods stand in front of the stalls, and beside a wall a few
  centimetres decide between leaning on it and standing in it.
- **Not where the view is blocked.** A roof between the camera and somebody reading opens up, but a board behind a stall is
  seen by nobody.
- **Greetings** (`greetings`) are a line and an answer, and name nobody. Often it is only a nod or a wave. One bubble at a time.
- Nobody stops before a door, a gate or the way down. Whoever has lost the first goes by the map (`way.ts`) and keeps to it until
  they are together again: changing between the map and what is in sight sent one to and fro at a corner for ever.

### What the player does there

The same things, at the same places (`town/use.ts`): nothing is written twice.

- **Beside something** a button above the hint offers it (`offered` in `idles.json` is what it says), beside somebody "Say
  hello". A tap on the thing or the person itself walks there and does it, also through a roof that is open for the party. A
  wall offers itself only by the button: whoever taps there means the ground.
- **It lasts until the next step.** Whoever holds the stick while they press the button first lets go of it.
- **Whatever one looks at says something**: `lines` of the thing in `city.json`, one after the other. No quests yet, nobody by
  name, and never a word about the dungeon's door or what lies behind it.
- **Companions** share a bench or a board, and make room if every place is taken (`claim` in `company.ts`).

### Its guilds, streets and cliff

- **The middle is the dungeon's door**, in a temple cut into a cliff (`entrance.model`: `cliff`). The city lies
  before it in a half circle, so every `away` is below 0. The door is as level as the square: no stair. What
  one cannot walk through there is `PORCH` in `town/walk.ts`.
- **Nothing explains the signs on the door.** Players learn only later what they are.
- **`files`** names the model files of a plan. The cliff, the guilds' walls and the far roofs come from
  `tools/props/city.py` into `city.glb`; the inn, the market, houses and trees from `streets.py`.
- **`edge`** says how far one gets (`round`: a half circle before the door), **`air`** where the haze begins and
  ends, **`lawns`** where grass grows instead of paving: round patches that run together.
  **`paths`** are the ways most people take, `wide` to either side: there the stones are pale and alike.
- **In the evening every lamp and lit window lights what is around it**, ground, walls and leaves (`glowOf` in
  `scene/town.ts`). They are found by what glows in the models and painted once into one picture, so a hundred cost
  as much as one: hang a `lantern` on a model and it shines. A small pane is a lamp and lights all round, a larger one
  a window that lights what lies before it. Warm pools need a cool, darker rest: the evening's own light is low.
  Only fires that flicker over a workplace are still in `FLAMES`.
- **People take on the light of the pool they stand in** (`Pools` in `scene/cel.ts`): one look at the same picture a
  figure, where it stands, so that it glides as they walk and costs nothing to speak of. The key light then comes from
  the lamp, still as two flat tones with one edge. Away from lamps they have the evening's `figures.dusk` (`city.json`):
  without it they look cut out. A place without such a picture, like the dungeon, does not change at all.
- **Hewn stone has no relief either**: each block is one tone with a few strokes, its edges cut and its joints dark.
  The variety comes from the blocks (`courses`, `round_block`, `pier`), so give every wall real ones. `STONE` in
  `scene/town.ts` weathers all of it at once.
- **Rock is broad planes** (`crag` in `tools/props/city.py`): few corners, each worn to a narrow band that catches the
  light, planes that bend once halfway up, uneven steps where it broke back, a thin crack here and there. Its matter
  `crag` has strokes but no relief: a fine texture on something this large reads as blotches. Grass (`turf`) is a
  cushion that rolls over the edge, with single blades hanging from it. Large masses stand beside small ones, or they
  look like columns; the rock is a little cooler than the temple.
- **A tree is one crown** (`crown` in `tools/props/town.py`): its lumps take light and shade as a whole, and sprays of
  drawn leaves break its outline, only on the side the camera sees. Crowns of separate round lumps looked like toys.
- **Bushes and poplars seen from afar are small crowns too** (`bush`, `poplar` in `tools/props/city.py`); a poplar's
  leaves point up.
- **The sunlit ground must not lead** (`dsVeiled` in `scene/daylight.ts`): it is the largest bright patch of the day, so
  its sun is calmer and less gold than on the walls, and wide soft patches of cloud lie on it. Not more than that: a
  first try with greyer light looked overcast.
- **In the evening pale roofs are held back** (`dsHush` in `scene/daylight.ts`), or the slates would outshine the lamps.
- **The cliff** is one front (`cliff`) and two stretches of rock 28 wide (`cliff-a`, `cliff-b`), set side by side.
  The temple is painted much bluer and lighter than it should look: the gold of the sun takes that away.
- **Before the cliff the camera looks up** (`LOOKS_UP` in `town/screen.ts`), or the temple would be cut off.
- **Beyond the wall stand simpler houses** (`far-roofs-a`, `far-roofs-b`): the houses' colours, with larger and fewer slates,
  16,000 triangles for a block of streets. They stand far out: beside a gate they looked coarse, so real houses stand there. As plain boxes they looked unfinished beside the houses at the gate.
- **The homes at the gates** (`tools/props/homes.py`) are seen from above, so they differ in their roofs: gables, dormers,
  chimneys, five colours of tiles. Two of each size with the same ground plan, so that one can take the other's place; a new
  one needs its size in `SIZES` (`town/walk.ts`).
- **The signs over the door** (`SIGNS` in `city.py`) are arcs, hooks and dots, so that nobody reads letters in them.
- **What stands in the guilds' grounds** comes from `tools/props/guilds.py` into `guilds.glb`. A guild has a hall, a
  lodging house over its quartermaster's store, workshops, a quest board and a court. They must look as if many
  people live there: three floors, a wing with its gable to the court, galleries with a door for every room.
  The high ones stand on the side away from the camera, the workshops on the near side, low and open all round: a
  roof of 5 hides 6 of ground behind it, one of 12 hides 14. The quest board hangs on the wall of the lodging
  house. What is under a gallery cannot be seen, so a counter comes out to its edge. A guild on the city's
  near side has no side away from the camera: there the hall goes next to the gate and the lodging house along a
  side wall, its gable to the camera. What shows that people
  live and work there stands in clusters: linen and flowers on the galleries, tools on a rail beside the fire, a
  hoist, lamps along the way; the middle of the court stays calm. Small things that many places share are models of
  their own in `background` (`lamp-post`, `bushes-a`), and what burns at any model is in `FLAMES` (`scene/town.ts`).
- **The jewelers' ground** (`tools/props/jewelers.py`, `jewelers.glb`) is the smallest: 22 degrees of the half circle where
  the blacksmiths have 26, its hall and lodgings about four fifths as long. The others lie between the two. Each guild
  has a file of its own from here on, shapes that only it has (dome, glass roof) and one colour of roof for its hall.
  It lies to the right of the door, so what steps down at its outer gate is the other way round (`rampart-low-right`).
- **The other four** have a file each (`alchemists.py`, `tailors.py`, `leatherworkers.py`, `adventurers.py`); what they
  share is in `campus.py` (`lodging`, `plinth`). Each is known from afar by the colour and outline of its hall and by
  what stands in the middle of its court: violet slates, a crooked tower and a cauldron; plum gables, awnings and a
  spool; a deep brown roof with antlers and a stretched hide; blue slates, a clock tower and a globe. The adventurers and
  the tailors have no side away from the camera: their gate is at one end of their wall, beside the hall.
- **Every building is parallel to a wall of its guild's ground**, never turned towards the camera instead. Where a hall
  stands in a corner, the front wall is straight and square to the side wall there, so that the hall is parallel to
  both. A house along a side wall shows the camera its end: that end has windows and the quest board, and the
  quartermaster's counter is at that end of its front.
- **A front that lies in shade gets lamps** at its door and counter, each group with one painted light in `FLAMES`; at most
  six lights are painted at a time. A cloth over the counter shows from afar where it is.
- **A front the sun only grazes counts as turned away** (`turned_away` in `campus.py`), or light and shade lie on it in
  small spots: the front of the leatherworkers' two houses, the end of the tailors' lodgings and the board on it.
- **What belongs to the city looks like no guild**: the bank (`tools/props/bank.py`) is a block of cut stone, the same to
  the left and to the right, with a flat roof of lead, and has no timber, no gable and no colours hung out.
  A round sign of gold passes for a sun unless it has a milled edge, a rim, beads, and a picture without rays.
- **What is shared by all streets** (`tools/props/streets.py`) is only what stands in the city, and of it
  only what is ever seen (`seen.py`; what stands turned in many ways is looked at every ten degrees).
  Whatever new thing of `town.py` the plan uses goes into `FROM_TOWN` there. Build it again after a house
  is turned farther than any other of its kind.
- **Washing hangs where one sees it**: on grass beside the houses, not behind a roof, and never red.
- **Street lamps are painted into the ground** (`STREET_LAMP` in `scene/town.ts`), in the picture that says where grass
  grows. So there can be as many as one likes; of the other lamps (`FLAMES`) only six are painted at a time.
- **In the evening roofs lose part of their colour** (`dsLate` in `scene/daylight.ts`), or they shine out blue and violet
  beside the calm paving. Not more than now, or one could not tell the guilds apart.
- **On the ground lamplight is yellow, never pink or red**: red on the floor warns of a blow. It takes the place of the
  violet shade there (`dsFloor` in `scene/daylight.ts`). For the same reason nothing red is spilled on the ground.
- **A picture on a wall is drawn for the size one sees it at** (`mural` in `adventurers.py`): few strong tones, a dark rim,
  each star or line at least 0.05 wide. The sun takes away half of the contrast.
- **The city wall on the camera's side is half as high** (`rampart-near`, 3.6): at its full height it would hide the
  backs of the courts. Towers stand between two guilds, not before one. Where the sun only grazes the wall, light and
  shade would lie on it in blotches: there it is `rampart-shade`, whose front counts as turned away.
- **One gets as far as the guilds' outer walls** (`edge.round`), and through a gate a little farther (`edge.beyond`,
  overlapping circles). Between those walls and the city's there is hardly room for a person: whoever takes that way
  is wedged in at a tower.
- **A building of the city is only built as far as it is seen** (`tools/props/seen.py`): the camera never turns and each
  building stands in one place, so what neither camera nor sun reaches is left out, about half of it. The order is
  therefore: first the plan (`city.json`) with the building's place and turn, then the model. Whoever turns one by more
  than 6 degrees builds its file again. A `lathe` must run from bottom to top, or it is inside out and is left out.
- **Heat and steel in the city** (`tools/props/guilds.py`): `molten` paints fire and melt from a pale core to a red rim,
  with dark crust, and coals are coloured by how near the middle they lie; one flat orange reads as paper. `forged`
  gives what the guild made clean dark steel with light edges. Rust, which is in the picture of `iron`, is for ore, scrap
  and old fittings. Whatever hangs or leans shows what holds it, and nothing hangs in front of a lit window.
- **A guild has a gate at its back too**, so that people from the outer streets walk through its court to the square.
  It stands before the middle of a stretch of the city's wall, where `city-gate` takes the stretch's place, and the
  stretch nearer to the camera steps down (`rampart-low`): at its full height of 6.2 it would hide the way. Nothing
  stands within 2.7 of the line from gate to gate, and grass comes up to it on both sides, so that the paving shows it.
  Outside, `edge.beyond` lets the party a few steps out. The city's bar (`toll-bar`) stands open there beside the guard,
  its weight down and its end up, well out of the way: a bar across an open street closes nothing. The street goes on
  between a few real houses, and those who live there pass by. Houses on the near side of the street stand farther off.
- **Ways are found** (`town/way.ts`): a tap beyond a wall leads through the gate. `clear` alone says what is in the
  way. A companion who cannot see the one ahead goes where that one passed. Which squares of the
  ground are free is found out once, a little in every frame after the city opens (`Ground`), and a tap only reads
  that. Where no way leads, one goes to the nearest place there is a way to.
- **A tap on a building leads to its door** (`scene/fronts.ts`), wherever on its front or roof it lands: the ground
  under the finger lies far behind a high house. A building whose door or counter is not in the middle of its front
  gets a line in `DOORS` (`town/walk.ts`).
- **What is far from the picture is not drawn**: houses of a kind are drawn together only where they stand
  together (`CELL` in `scene/town.ts`).

## A prompt for a new prop

> Add a `<prop>` to Dungeon Surge. Read `docs/art/style-guide.md` and
> `docs/art/environment.md`. Shape it in `tools/props/build.py` out of the parts
> it would really be made of, each a little different, with wear where hands,
> feet and water reach. Every strap, hinge, chain and bracket holds something at
> both ends, and the builder reports nothing loose. Put one rich spot on it and leave the rest calm. Keep its
> colours within those of the room, with at most one accent. Use it with
> `b.worn`, look at it with `/look/?prop=<prop>`, and take pictures next to a
> lamp, away from one, close up and in the game. Compare it with the chest, the leaning
> bookcase and the chief's seat; it should look made by the same hand. Then run the tests.

## Somebody who died, and what they left

The end of the first run is told by a few quiet things (`tools/props/fallen.py`, `models/fallen.ts`):

- **Cloth over a body.** Do not draw the folds. Shape a simple body out of eggs, lay a
  flat sheet over it and let Blender drop it (`drape`). Then darken what lies between
  the folds and lighten their backs. Cut the sheet long enough that nothing shows at
  either end.
- **Respect.** No face, no hands, no blood. A clasp, a candle, and a calm place in the room.
- **Guild cards** have the colours of the card in `guild.css`: blue head, gold star, cream
  paper, a picture. Lines stand for the writing; nobody is named on them. Those who have
  hung longest are the most worn.
- **What a hammer did to the floor** is drawn in small pieces near the blow and large ones
  further off, never in rings and spokes. It stays under 0.026 so that the warnings on the
  floor lie over it.
- **Flat things and frames** get no dark patch under them: name them in the list in
  `dungeon.ts` beside `rug` and `papers`.

The hammer (`floor-maul`) and the sword (`kept-sword`) are held things, in `models/kept.ts`.

## The one thing a room is known by

The rooms of the Market cellars each have a landmark of their own (`tools/props/cellars.py`,
`models/cellars.ts`): stolen goods with a goose in a cage, a table with bread and stuck
knives beside hanging hams, a slit sack that runs out in a golden heap, wicker cages with
rats, and a bricked-up doorway knocked through from within.

- **One bright spot in a clear outline.** On a phone the whole prop is as high as a
  thumbnail. The white goose, the clock's pale face and the yellow grain are seen first;
  everything round them is wood and sackcloth. Things on a table are a third larger than life.
- **Place it towards the middle of the room**, one hex in from the furniture on the far
  wall. Against the wall it is out of the picture for whoever has just come in.
- **What belongs in the wall** (the broken wall) goes in `RECESS_MODELS` and one hex outside
  the room, or the rock is not opened and hides it. The dark in it stands at z = -0.62:
  further back the stones of the wall poke through. Scatter what fell out of it into the
  room, for a phone shows the back wall only once one stands before it.
- **Thin things** (wicker, wire) are drawn mostly by their own shadows: paint them two steps
  paler than they should look, and stand a lamp before them, not behind.
- **Warm the cloth.** A grey beige turns to mossy green by torchlight.
- **Patterns painted by point** (carpets, the painting) need soft edges (`over`), or every
  triangle shows as a step.

## A prompt for a new room

> Set out a `<room>` for Dungeon Surge. Read `docs/art/style-guide.md` and "Setting
> out a room" in `docs/art/environment.md`. Say in one sentence what happened here,
> and show it in one spot towards the far corner, with a light of its own. Use eight
> to twelve pieces, three to five small lights, one floor, and nothing in the middle if
> there is a fight. Look at it with `/look/?scene=<room>`, then walk into it in a
> run with three seeds. Then run the tests.

## A prompt for a new biome

> Make a `<biome>` for Dungeon Surge from the archive. Read
> `docs/art/style-guide.md` and `docs/art/environment.md`. Keep the line, the
> flat tones, the wear and the darkness. First answer the questions in "What a biome is
> made of" on one page. Then add an entry to `biomes.json`, beginning as a copy of the
> dungeon, with a territory of its own; the dungeon itself does not change. Change
> the stone or ground, one accent colour, the kind of lamp, and what the one story in
> each room is. Finish one room before starting a second. Follow the order of work:
> light, big shapes, surfaces, props, story, taking away. Send pictures after each
> round, and measure brightness and frame rate before and after.

## Check before sending pictures

- [ ] No wall has one even tone, and the dark parts are not orange.
- [ ] The eye goes to one place first, and it is the right one.
- [ ] No two neighbours are the same; nothing is ruler-straight or a plain ball.
- [ ] Every strap, hinge, chain and bracket holds something at both ends.
- [ ] People fit through doors and stand well at walls and in corners.
- [ ] No haze over a figure, no white glare, no light without a source.
- [ ] Tests, smoke run and build pass; frame rate measured on the same machine.

## What a dungeon holds in memory

- `scene/sent.ts`: what the graphics chip has, the page lets go. Walls and floors keep only where their points are
  (`keepOnlyPoints`), because `scene/pick.ts` points at them. The stage is made anew when the chip is lost, so nothing is
  sent twice. Whatever reads a shape later needs a copy of its own.
- `scene/models/alike.ts`: monsters that look the same share pictures and shapes. The first of a look dresses, the others
  wait for its clothes, and the last to go puts them away. Bones and materials stay each one's own, and with them colour,
  fading, blows and edges. So **nothing may change a monster's picture or shape after it is dressed**, or all of its look
  change with it; people do not share, their faces move by their pictures.
- Monsters that the next place does not need go before that place is shown, also on the start screen. A second run
  therefore opens about two and a half seconds later than when they were kept, about half of a first one's time.

Measured in Chrome on the PC at phone size (page and graphics together): the usual dungeon 4.2 GB, now 2.4; the largest
of 300 (19 rooms, 60 monsters) 5.5 GB, now 2.6; the first run's 2.5 GB, now 1.8. A new look costs memory, one more
monster of a look hardly any.
