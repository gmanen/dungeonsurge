# Style guide

What Dungeon Surge looks like, for characters, gear, dungeon and city. Read it
before you make or change anything visible. How to build and shade a character
is in [anime-characters.md](anime-characters.md); where the two differ on looks,
this file wins.

Status: third version, 24 December 2026. Guillaume chose the direction (D37) and
has approved the look of the dungeon and of Thessaly, the scene these rules were
tried on. The city is still a proposal. The dungeon and metal numbers were
corrected from that scene in the game's own renderer. The two pictures below are painted
stills, not the running game.

## The direction: animated film, dark below ground

Everything looks like a frame from a fantasy anime: clear shapes, flat tones, a
thin drawn line. Two moods share those rules. **The dungeon is dark**, nearly
black where no lamp reaches, with small pools of lantern light and now and then a
pale shaft from above. **The city is light**, clear and warm.

![The dungeon mood](images/style-dungeon.jpg)

![The same drawing rules with city brightness: only the light and the colours change](images/style-daylight-values.jpg)

## Rules for everything

1. **Nothing is ruler-straight.** Long edges bow, taper or lean by 1 to 3% of
   their length. No two planks, books or stones in a group are identical.
2. **Big, medium, small.** One large simple shape, a few medium ones, one small
   rich spot. Detail sits in clusters with calm areas between them; it is never
   spread evenly.
3. **Two flat tones, crisp edge.** A third, darker tone only in deep creases.
   No smooth gradients to show form. Folds and shade are large and few.
4. **Shade has a colour.** Darken each material towards its own richer, cooler
   neighbour, never towards grey: skin to rose, tan to brown, white to violet
   grey, wood to red-brown.
5. **The line is drawn, not computed.** A dark version of the local colour, never
   pure black, 1 to 1.5 pixels at fight size, a little uneven. Thicker on the
   outside contour, thinner inside, thinner in light. Faces have a contour too.
6. **Wear belongs to the material.** It takes a piece out (a chip, a split, a
   rubbed corner) where hands, feet and water reach. Nothing is stuck on top.
7. **Grain is quiet.** Stone and wood carry a faint second colour in soft-edged
   patches and a few thin lines. If grain reads before the shape, it is too strong.
8. **Every part holds something.** A strap runs from one thing to another and is
   fastened at both ends; a buckle sits on its strap, the way it would be pulled; a
   hinge joins a door to a post; a chain hangs from a ring; a sword hangs by its
   guard, above the belt. If you cannot say what a part is for, leave it out. This is
   the first thing Guillaume sees, on gear as on furniture.
9. **Original designs only.** References show a quality to reach. Do not copy
   an outfit, emblem, hairstyle or face from them, and never commit them.

## Characters

**Proportions.** Seven to seven and a half heads tall for adults. Head about 5%
larger than life, hands and boots 5 to 10% larger, legs slightly long.

**Stance.** Weight on one leg, hips and shoulders tilted opposite ways, head a
little off the axis. Left and right are never mirror images: one glove, one
pauldron, a bag on one side, a scarf that falls one way.

**Face.**

- Upper lashes are one heavy, fairly flat dark shape; lower lashes barely there.
- The iris is a tall oval, dark at the top and light at the bottom, partly under
  the lid, with one clear highlight. The white is slightly shaded under the lid.
- Expression comes from the lid's angle and the brow. The resting face is calm.
  The mouth is a short, nearly straight line; no built-in smile.
- The nose is a point or a small shadow. The contour runs along cheek and chin.
- Eye shape, brows and mouth differ by character: calm and half-lidded, sharp and
  narrow, wide and open. Older faces get planes and a few lines.

**Hair.** A clear silhouette first, then broad pointed locks, then a few strays.
One thin jagged band of light in a lighter tone of the hair's own colour, broken by
the locks; white or grey patches look like stickers. A ponytail or long hair is
several locks with gaps and an uneven end. Never a smooth helmet.

**Colour.** Two muted colours cover most of the figure, a light neutral separates
them, and one accent is seen from across the room. Dark at the feet, lighter
towards the face. Good pairs: ink teal and crimson, warm black and royal blue, ivory
and violet, bone white and black. Shapes that touch (hair, mantle, sash) need
different colours, or they merge into one at fight size. Hair is never the most
saturated thing in the picture, and coats are not plain black in the dungeon.

**The back counts.** The camera often shows it: give it a split, a belt or one large
sign between the shoulders, where hair leaves it visible.

**Check the face from the game's camera**, not only from the front. The fringe must
leave the near eye free, and most of the face stays in its light tone.

## Gear

- **Layers, from the inside out:** shirt or gambeson, main garment, belt, then
  armour or a mantle. At least two hems at different heights.
- **Armour is worn over cloth.** Plates overlap, have a rolled edge with real
  thickness, and leave cloth visible at elbow, waist and knee. Shoulder and
  forearm carry the shape; the chest stays calmer.
- **Engraving comes in clusters:** a shoulder, a knee, a belt plate, the hem of a
  coat or tabard. One motif per character, repeated two or three times, with
  strokes wide enough to survive at fight size. The rest is plain. Place motifs on
  flat cloth: a ring cut by a fold or seam reads as a letter.
- **Metal** has more contrast than cloth: a light tone, a much darker blue-brown
  shade, a bright rim and one hard streak of light with sharp ends that runs to an
  edge or crease. By a lamp the streak and rim turn warm orange; away from lamps, dim
  blue at about half strength. Plates have creases and nearly flat sides; a round
  dome reads as stone.
- **Things for travelling:** a wide belt that sags, pouches on one side, wraps on
  forearms or shins, tall boots with folded cuffs.
- **Long shapes move:** a split coat, tabard, sash or scarf gives each figure one
  sweeping line. Cloth hangs from where it is held and folds there.
- **Weapons** are slightly large, with a clear outline: a detailed guard or head,
  a plain blade or shaft. Staffs are crooked, grown wood.
- **Tiers.** Common: plain cloth and leather, one trim, visible repairs. Rare: the
  same shapes with better cut, one engraved cluster and a second metal. Higher: a
  changed silhouette. More trim everywhere is not a tier.

## Dungeon

- **Stone** is warm, dark and uneven: large slabs and blocks with worn corners,
  ledges, thick arches and piers. Colour varies a little from block to block.
  Paint it in the range `#4a4340` to `#82735f`; light makes it golden.
- **Warm lamps, cool dark.** Lanterns, candles and torches are the main light,
  each a small pool that ends within two or three metres. Leave dark gaps between
  pools. Unlit stone keeps some blue: when a room looks too orange, the dark tones
  are usually missing blue, and the lamps are fine.
- **Light hugs the walls.** It fades within two or three blocks of its lamp, the top
  row of a wall is darker, and a dark strip marks where wall meets floor. Floor pools
  are smaller and dimmer, with a ragged edge. Every patch of light has a visible
  source.
- **Walls have depth:** a niche, a buttress or a pier in each corner that matters.
  Wall tops are nearly black and plain, or they become the busiest thing in view.
- **Damage is rare.** About one floor slab in four is cracked, and no crack crosses a
  joint. Joints are thin and broken, not thick black lines.
- **Two steps of lamplight:** hot next to the flame, amber further out, with a
  visible edge between them. Stone further away only gets a faint brown.
- **At most one pale shaft of daylight or moonlight in a view**, through a ragged
  hole, with a little dust in it. It marks something: loot, an exit, a boss. Its haze
  is drawn behind characters, never over them.
- **No fill light that lifts the whole room.** Measure a picture from the game's
  camera, leaving out the black outside the room. Aim for 35 to 40% of pixels nearly
  black (below 10% brightness), a similar share dark (10 to 25%) and about one in
  twenty bright (above 45%). Average red over average blue is about 2; near 3 looks
  orange. Lighten if play suffers.
- **One small story per room:** a leaning bookcase with its books spilled, a niche
  with candles. One spot, not clutter everywhere.
- **The party, enemies and things to pick up stay readable.** Characters keep their
  own key light and a thin cool rim even in the dark. A hazard or enemy is never
  hidden by darkness alone.
- **A thin pale line shows where the floor ends** (a trial, asked for by Guillaume on 29 Dec 2026):
  along walls and round whatever is in the way. It is faint (Guillaume, the same day, after
  playing: fainter than at first), more so round things than along walls, cool and never red, lies under every warning, and
  stays thin so that signs at the foot of a wall can be seen. It never marks anything hidden.
- **Colour is scarce.** Stone, wood and iron are muted, so scarves, spells, banners
  and loot stand out. Enemies' effects use colours no lamp has.
- **Each biome changes** the stone, one accent colour and the kind of lamp. Line,
  tones and wear stay the same.

## City

Not built yet; these rules keep its look compatible.

- Same shapes, line and two tones. Daylight or golden evening, sky-blue to violet
  shade, and no black corners.
- Plaster, timber, tiles and cloth awnings in clear, light colours. Plants and
  flowers are allowed to be bright.
- Wear means use and repair: patched plaster, polished steps, mended wood. The
  dungeon crumbles, the city is looked after.

## What it may cost

On 23 December the dungeon ran at roughly 90 to 100 frames per second, uncapped,
at best quality on Guillaume's PC (RTX 4090), from single runs. The reshaped
props cost nothing measurable; shadows from every torch did. Slower machines have
less room, so:

- Lamps: only the few nearest ones cast real light and shadow. Bake or fake the
  rest as a painted pool on floor and wall.
- Prefer lines and folds painted in textures over geometry or a full-screen pass.
- Dust shafts are a flat transparent shape, not volumetric light.
- Measure before and after each change on a real graphics card.

## Before showing anything

- [ ] Recognisable as a black shape at fight size.
- [ ] No perfectly straight long edge, no two identical neighbours.
- [ ] One calm area and one detailed area can be pointed out.
- [ ] Shade has a colour; no pure black line.
- [ ] Shown in the real dungeon light, next to a lamp and away from one.
- [ ] Character and room in one picture look drawn by the same hand.
- [ ] Every strap, buckle, hinge, chain and bracket: what does each end hold?
- [ ] Nothing copied from a reference.
