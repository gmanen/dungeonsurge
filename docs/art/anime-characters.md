# Making anime characters

How to model, paint and shade a character or a piece of equipment for Dungeon
Surge. Read it before you touch a character's look.

Status: third version, 24 December 2026, from research, a shading test on
Isolde, the first rebuild of Brakk and eight rounds on Thessaly, the reference.
Guillaume approved her on 24 December 2026: she is the model for every other
character. Where
"What Thessaly taught" differs from an older section, it wins. Lines marked _(practice)_ are
ordinary modelling practice we have not sourced or tested here.

What characters and gear should look like is in the [style guide](style-guide.md);
this file is about how to get there.

**Hair, after two more rounds.** What made strips look like hair (`blade` in `tools/kit/hair.py`):

- Fewer, larger locks, thin at both ends: narrow at the root, widest at about 40% of the way, then a long taper to
  nothing. A lock never starts or ends in a straight cut.
- A cross-section like a leaf: rounded outside, hollow inside, two keen edges. A broad lock then lies round the head.
- Each lock's outer side is told where to look (`up`). Guessed from the head's middle, the ponytail folded like paper.
- The ponytail is one heart with a few large locks round it, which part only on the way down and end at different lengths,
  in one long S. Three thin strays are enough.
- The shine is slivers pointed at both ends, side by side at one height: a broken ring. Round drops look like water.

**Faces with moods** (`MOODS` in `faces.py`): brows and lids move first, then the mouth. Pain presses one eye shut and
raises the inner ends of the brows; both eyes shut looks like sleep. The game picks the mood (`feel` in `figure.ts`).

## The idea in one paragraph

The industry calls the whole field **stylised** or **non-photorealistic
rendering (NPR)**; the anime look is **cel shading**, also called **toon
shading**. Cel shading is only the first step. What makes a model look drawn is
that an artist decides where every shadow falls and what colour it has, and
the model, its textures and its shader are all built to obey. Guilty Gear,
Genshin Impact and Hi-Fi Rush all rest on this.

![Isolde, one technique added at a time](images/shading-steps.jpg)

## The words

| Term                     | What it means                                                                                                         |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Cel or toon shading      | Light falls in two or three flat tones with a clear edge, as in a drawn frame, not in a smooth gradient.              |
| Shade colour             | The colour of the dark tone. Painted or chosen per material: warm on skin, cool on hair and cloth. Never plain grey.  |
| Ramp                     | A small strip of colours that says how light turns into shade.                                                        |
| Normals                  | The direction each point of the surface claims to face. Light only sees normals, so changing them moves the shadows.  |
| Normal editing, transfer | Setting normals by hand, or copying them from a simpler shape (a ball for a head), so that shadows get simple shapes. |
| Face shadow map          | A picture that says, for each point of the face, at which light angle it goes dark. Also "SDF face shadow".           |
| Control map              | A texture that holds instructions, not colours: where it shines, where shade comes early. "ILM map" or "light map".   |
| Outline, inverted hull   | A slightly larger copy of the model, drawn inside out in a dark colour, so that only its edge shows.                  |
| Inner lines              | Drawn lines inside the shape: seams, folds, plate edges.                                                              |
| Rim light                | A thin bright edge that lifts the character off the background.                                                       |
| Matcap                   | A picture of a lit ball used as fake reflection. Good for metal.                                                      |
| Angel ring               | The band of shine across anime hair.                                                                                  |
| Silhouette               | The outline shape alone, filled in black.                                                                             |
| Topology, retopology     | How the polygons are laid out; laying them out again so that the surface bends and shades cleanly.                    |
| Base mesh                | A finished plain body or head from which characters start.                                                            |
| Skinning, weights        | How strongly each bone pulls each point.                                                                              |
| Spring bones             | Small bones that let hair and cloth swing.                                                                            |

## What our camera allows

The camera is orthographic and looks down at 40 degrees. On a 1920x1080 screen
a person is roughly 105 pixels tall in the action fight, 90 where a run starts
and 190 at the closest zoom. A face is 12 to 30 pixels. So:

1. **Judge at fight size first**, then at the closest zoom, then close up. A
   detail that only shows close up is still worth having (character test,
   future character sheet), but it comes last.
2. **Top of the head, hair, shoulders and back** are what the player sees most.
   Give them the design's best shapes.
3. **Three or four big colour blocks** a character, one accent colour. Light and
   dark differ between neighbours (hair and collar, coat and boots).
4. **Dark at the feet, lighter towards the head**, painted into the textures, so
   that the eye goes to the face and hands. Leave large quiet areas between
   detailed ones. Dota 2, also seen from above, works this way.
5. **Fine gold filigree turns into speckle** at fight size. Use one wide trim
   where three thin ones would go.

## What is built

The colour and light of step 7 in the picture above were accepted by Guillaume
as a good base on 23 December 2026. The shader in the game follows it, and
Brakk was rebuilt from our own parts to try it. The game now has a later Brakk,
modelled in Thessaly's style (`tools/kit/brakk.py`).

![Brakk before and now](images/brakk-before-and-now.jpg)

- `scene/cel.ts` shades every character with painted textures (VRoid and kit)
  and what they hold: one key light fixed to the camera, two tones, a shade
  colour per kind of surface (`CEL`), rim light, outlines that follow the zoom.
  Hair takes a warm or a cool shade by its own hue. Fires only tint.
- **Metal** is two flat tones and one narrow light, computed in the shader (see
  "Metal" below); there is no matcap.
  In the kit, the paints in `METALS` (`tools/kit/outfits.py`) are metal
  wherever they are used, down to a painted trim. For held things it is the
  colours in `METALS` of `models/gear.ts`.
- The kit's lighting normals are 16-bit (`tools/kit/pack.py`). In 8 bits, light
  on a smooth face shows steps: those were the facets on the kit's faces.
- **Leather** has a dull highlight: the paints in `LEATHERS` mark it.
- **Hair shines in a ring** (`ring` in `tools/kit/hair.py`, a height over the
  chin): every lock's picture is slid until its shine lies at that height. The
  shader makes it bright in the light and faint in the shade.
- **The hair casts a shadow on the face**: the hair is drawn once more, shifted
  down and to the right as the camera sees it, and darkens only pixels that show
  the face (`hairShadow` in `cel.ts`, a stencil). The game and the character
  test each make a renderer: both need `stencil: true`.
- **The outline lies two hundredths behind the surface** (`shade.ts`). At the same depth it came through between locks
  that touch, as dark specks from the camera of the game.
- **Outlines thin out** towards tips and on small parts: the length of `_HULL`
  is the line's width at that point (`tools/kit/mesh.py`).
- Not built: a face shadow map (rounded normals do) and a painted shade texture.

Guillaume's verdict on the first rebuild (23 December 2026): slightly better, but
use every technique here, and bring the model itself closer to the anime style,
of which Isolde is a good example.

What the work on Brakk taught:

- Put the new head next to Isolde's from the front, three quarters and the side,
  same light, same size. What was wrong showed at once: a narrow face, a long
  chin, small eyes set high, a thick neck.
- An anime face: cheeks widest just under the eyes, a small chin, eyes a third
  of the way up and nearly as tall as wide, nose and mouth low and close
  together, a slim neck.
- Hair: lay clumps over the scalp in rings from one whorl, and make each clump of
  two or three flat strands that start together and end apart, none as long as
  the next. One fat leaf a clump looks like an artichoke; more than three
  strands, or rim light on each, looks scratched. Mix about 70% of a smooth cap
  into the normals. Draw the inside of the hair too, in its shade colour.
- Ornament makes gear look costly: a gold edge with a dark line beside it, and
  tendrils (`scrolls` in `outfits.py`) on lapels, hems and guards. Keep them to
  borders and leave the large areas plain.
- Give the chest something to look at: collar, neckcloth, fastenings.
- A drawn shadow of the head on the neck, with a hard edge, does much for a face.
- Look at the ears from the side and from behind: ours were turned into the head
  and nobody had noticed.
- The face needs its key light nearly level, and its shade edge late (-0.3).
- Edges that turn over (lapels, cuffs, boot tops) give more depth than any
  amount of painted stitching. Remove scratches and other small noise.
- A cape needs room: stand it off the coat and make its springs stiff, or the
  back shows through when the character strikes.

## What Thessaly taught

![Thessaly: on the test stand, in the archive room, and close up](images/thessaly.jpg)

Thessaly, the evoker, is the first character drawn on their own instead of put
together from shared parts. Everything about her is in `tools/kit/thessaly.py`,
her face in `faces.py`. She has the kit's skeleton, dyes and shader and a file of
her own (`thessaly.glb`), about 47,000 triangles.

**The order that worked**

1. **Settle the design in flat pictures first**: front, side, back, a few faces.
   An image model on our own computer draws many quickly. Describe shapes and
   colours in the prompt, never an artist, a title or a character. Pick one
   sentence that sums her up and one sign she wears everywhere (a broken ring).
2. **Grey model, no paint.** Proportions, stance and the big shapes, compared
   with the design from the same angles. Stay here until the black shape is right.
3. **Drape the cloth.** Coat halves, mantle and the like fall in Blender on a
   smooth copy of the standing body (`tools/kit/drape.py`, its settings in
   `GARMENTS`). Start them wide, like an open umbrella, with as many folds as you
   want to keep (`gather`), a little wind, and gravity tilted towards the hip that
   carries the weight. Cloth shaped by formula always looked stiff.
4. **Paint**: flat colour, tinted shade in shapes with a hard edge, then pen lines
   along the folds that are really there (`folds` in `drawn.py` finds them).
5. **Face**, then hair, then ornament. Most of the rounds went into the face.
6. **Stand her in a real room**, by a lamp and in the dark, on guard, walking and
   casting, before calling a round done.

**Stance.** Weight on one leg, hips and shoulders tilted against each other, head a
little to one side, the two hands doing different things. This removed more of
the stiffness than any detail did.

**Face**

- A chin that comes to a soft point: narrow the face from the cheeks down, much
  more than seems right (over half at the chin), and set the chin behind the lips.
- Eyes taller than a first drawing has them, the iris cut by the upper lid and
  nearly filling the height. Dark top third, light foot, fine rays from the rim,
  one large highlight on the same side in both eyes. The upper lash is the
  heaviest line in the face, thickest outside; two or three short lashes below.
- Draw eyes from outlines (`EYES`), so that one kind can serve many characters.
- An even face looks blank. Sink the inner ends of the brows, set one brow higher
  and lift one corner of the mouth.
- Nose and mouth: one short pen stroke and a wedge of shade; no modelled lips.
- The game looks down at her. Keep the middle of the fringe short and the head
  level, or hair hides the face; bowing the head even 9 degrees was too much.

**Hair**

- Fringe locks of very different widths and lengths, some crossing a brow.
- A ponytail is four or five locks that part on the way down, no two ending
  together, and one that falls over the shoulder. As one mass it is a flat sheet.
- The shine is a thin, broken band in a lighter tone of the hair. Grey patches look
  like stickers. Leave it out on some locks.
- Hair is easily the most saturated thing in a scene. Make it greyer and darker
  than looks right on its own, and keep pure blue out of its shade.

**Clothes and ornament**

- Three clear colour blocks next to each other: grey mantle, wine sash, plum coat.
  When hair, mantle and sash were all teal, she read as one lump.
- A coat of unequal length, split behind, with a bright lining that shows.
- One sign, used large and seldom. On a hem: whole rings on flat cloth, sitting on
  one clean line. Many small rings, or two crossing threads, became scribbles.
- Put the largest ornament where the hair leaves it visible.
- Boots, belts and books earn their detail from edges, straps, corners and folds.

**Light.** One foot shadow under each figure ties it to the floor. Away from fires
characters are a little darker than their paint. Pale skin is held back next to a
lamp, or it burns out (`cel.ts`). The renderer's tone mapping makes dark
colours garish; `keepDarks` (`lamplight.ts`) gives part of that back, so check a
costume's colours in the room and not only in the paint.

**An image model as a critic.** Give it a picture of our own model and ask for the
same pose as a finished animated drawing. What it changes is a list of what is
missing: here rays in the iris, a pen stroke for the nose, a narrower chin. Redraw
those by hand; do not put its picture into the game.

**Triangles.** Coarser nets on sleeves, trousers, boots and locks, and leaving out
the scalp and chest nobody sees, took her from 66,000 to 47,000 with hardly a visible
change. The shapes that make the outline (hems, cuffs, boot folds) stayed.

**Work in rounds.** Take the same pictures every time, set them next to the last
round, list at most ten faults with the worst first, fix those, repeat. Have
someone other than the maker write the list.

### How to run it

```sh
export BLENDER=/path/to/blender          # only for draping
python tools/kit/drape.py thessaly       # after a change to GARMENTS or the body
python tools/kit/build.py thessaly       # all of her, or name parts: hair, outfit, face
pnpm dev                                 # then /look/?scene=archive&who=thessaly&fq=1&fr=-2&q=1&r=-3&zoom=9
```

Add `&cast=1` for the casting pose. The character test in the game's menu shows any
view close up. For a new character, copy the shape of `thessaly.py`, add the name to
`ALONE` in `build.py`, a face to `FACES`, and `"who"` to the build's look in
`companions.json`.

## Shading

In this order; each step was tried on Isolde, and the order is that of the
picture above.

1. **One key light a character.** Compute the tone from a single direction, the
   same for the whole figure. Point it from the side, slightly behind the
   character as the camera sees it: from the front everything is lit and the cel shading vanishes.
   Fires and torches only tint and brighten the result; they never add an edge
   of their own.
2. **Two tones**, edge just soft enough not to be jagged. A third, darker tone
   only for painted creases.
3. **Tinted shade.** Multiply the base texture by a shade colour per material.
   The values in use are in `CEL` (`scene/cel.ts`); change them there, for
   everybody. Later, a painted shade texture gives more control.
4. **The face has its own rules.** Flatten the light's height before shading it,
   or a high light puts half the face in shade (visible in the picture below).
   Then either:
   - rounded normals: replace the face's normals with those of a simple rounded
     shape. Cheap, works for every face, and enough at our distance. Start here.
   - a face shadow map: paint the face's shade for several light angles, blend
     them into one threshold picture, compare it with the light's angle around
     the head bone, mirrored for the other side. Better close up. Only if
     rounded normals disappoint.
5. **Outlines**: an inverted hull in a dark version of the neighbouring colour,
   never pure black.
   - Width follows the zoom: about 1 to 1.5 pixels on screen in fights, and no
     more than about 2 mm of the model close up. One fixed width cannot do both
     (picture below). Arc System Works scales it with distance too.
   - Keep the outline's directions (`_HULL` in the kit) apart from the lighting
     normals, smoothed across hard edges, or the line breaks open.
   - Store a width per vertex: thin on hair tips and small parts, almost none in
     valleys such as folds and cuffs, none at eyes and mouth.
6. **Rim light** on the lit side, narrow and with a hard edge, on hair and cloth,
   not on the face.
7. **Materials differ.** Hair: a painted angel ring that shows mostly in the
   light. Metal: two hard tones and one narrow light. Leather: a small dull
   highlight. Cloth: none. This difference is how gear tiers will read.

![Today, and all steps, from the game's camera](images/game-camera.jpg)

![Outline widths on a figure about 140 pixels tall, a little larger than in a fight, enlarged four times](images/lines-at-fight-size.jpg)

In code this is `scene/cel.ts`, put into the materials by `scene/shade.ts`, which
adds the fog of war, `uTint`, `uFade` and `vGlow`. Figures do not receive cast
shadows. `MToonMaterial` (three-vrm) is a good reference for the
formula, but it lets every light draw its own edge and does not know our fog.
The heart of the shader, as tried in the test:

```glsl
float d = dot(normalize(vNormal), uKey) + shift;      // shift: 0.12 on the face
float lit = smoothstep(-0.025, 0.025, d);
vec3 color = base * mix(uShade, vec3(1.0), lit);
float edge = pow(1.0 - max(dot(n, toCamera), 0.0), 3.0);
color += base * smoothstep(0.32, 0.42, edge) * (0.25 + 0.75 * lit) * 0.55; // rim
```

## Metal

Tried on one shoulder before any armour was built (`shoulder_plates` in
`tools/kit/hale.py`, `METAL_TONES` in `scene/cel.ts`). Do the same for every new
material: one finished piece, photographed by a lamp and away from it.

- **Two flat tones, far apart.** The steel's own colour, a little lifted, and a
  quarter of it, blue brown. Too little contrast reads as grey stone, a third tone
  and a round glint as plastic, a violet shade as a toy.
- **One hard light**: a slanted streak with sharp ends across the upper third,
  painted in white (`GLEAM`) on each side of the crease. The shader finds it by its
  paleness and gives it its colour. Things without a picture get a bow along the
  upper edge instead.
- **Only that light and the lit edge follow the lamps**: warm orange by a lamp, dim
  cool blue away from one. The two tones hardly change, so the figure stays readable.
- **Paint it darker than you think** (`#66727f`): the light adds the rest.
- **The shape makes it armour.** One dome reads as a ball or a shell. Three plates
  that lie over each other, each of two nearly flat sides that meet in a crease, so
  that the shade breaks along a line; four corners, a lower edge that comes to a
  point and wavers a little, a rolled rim. No dents in the lit side: they break the
  shade into blobs.
- **Engraving is one sign** in a few bold lines: a dark cut with a bright lip under
  it. A border pattern all round is noise at the game's distance.
- **A plate is rigid**: it hangs on one bone only.

How this was carried on is under "What Hale taught".

Lower plates that lie in shade from one side are fine; their bright rims carry them.

## Modelling

**Work from large to small**, and do not start a level before the one above it
reads at fight size: proportions and silhouette, then big shapes, then medium
ones, then trim and folds.

**Body and head**

- Near-adult proportions, as in Guillaume's references. Never copy those images
  into the repo or the game.
- Start from a base mesh, not from nothing. Blender's Human Base Meshes are CC0
  and include stylised people; the head needs reshaping to anime proportions.
  Our kit body is the other start.
- An anime head is not a small realistic one _(practice)_: broad flat cheeks,
  small chin, a nose that is little more than a point, no modelled lips or
  nostrils, eyes large and set in shallow sockets. Check front, three-quarter
  and profile.
- Lay polygon rings around the eyes and the mouth _(practice)_. Points at the
  edge of the cheek decide the shadow's shape: keep them on one smooth curve.
- Eyes are layered pictures (white, iris, pupil, highlight, lashes) on almost
  flat surfaces. Lashes and upper lid are the darkest thing in the face; at
  distance they are the eyes.

**Hair**

- Three levels: a big shape that makes the silhouette, medium clumps over it,
  a few small strands that break away.
- Closed, tapered locks along curves, not flat cards full of thin strands
  _(practice)_: they take an outline and a clean two-tone shade.
- Take the lighting normals from a smooth cap over the whole hair, partly
  blended with the locks' own, so that shade falls in large pieces.
- Seen from above, the parting and crown are the hairstyle. Design them.

**Clothes and armour**

- Real thickness at hems, collars, cuffs and plate edges _(practice)_. A thick
  edge catches a line and a tone; a paper-thin one looks unfinished.
- Model what changes the silhouette (pauldrons, capes, belts, pouches, folds at
  elbow and waist). Paint or line what does not (stitches, engraving).
- Few, large, deliberate folds. Flat areas between them.
- Edit normals on big cloth so that a coat has one shade shape, not ten.
- Inner lines: paint them into the texture. For lines that must stay sharp close
  up, lay the UVs so that the line runs exactly along a row or column of pixels
  (the Guilty Gear method); save it for a few long seams.

**Swappable parts** (needed for customisation and gear)

- One skeleton for everybody. Every part is skinned to it on its own; copy the
  weights from the body, then correct them.
- Every outfit hides the skin under it, so nothing pokes through.
- Parts share the shader and the names of the dyes, so any two fit together.
- VRoid parts must not feed a character creator (pixiv asks for a separate
  licence). Make parts players can combine ourselves.

**Size.** Guilty Gear Xrd uses about 40,000 triangles a character, our VRoid
people 25,000 to 45,000, a kit person up to about 80,000. More polygons will not
make them look better; aim for 40,000 for a dressed character. Thessaly has about
47,000.

## Texturing

- Paint flat colour first, then soft large gradients (darker down, warmer at
  cheeks, knuckles, knees), then lines, then small accents.
- Do not paint directional light: the shader does that. Creases that are always
  dark may be painted.
- Put instructions in a control map, for example red: how much it shines, green:
  shade comes earlier or later, blue: which material. Genshin and Guilty Gear
  both steer their shaders with such data in textures or vertices.
- Keep dye masks, so colours stay changeable (`dye` in `models/kit.ts`).

## Tools

- **Blender, scripted** (`bpy`), for shapes, weights, normals and export. The
  Data Transfer modifier copies normals and weights from another mesh. Render
  from the game's angle after every step and look at it.
- **VRoid Studio** for predefined companions: good faces and hair quickly. Its
  output is a start; the shader above is what lifts it.
- **AI image-to-3D** is untested here and not part of the method. Expected use
  is a rough shape to model over: its meshes are one fused surface, no use for
  swappable parts as they come. Licences matter: Hunyuan3D 2.1's excludes the
  EU, the UK and South Korea, results included, so do not use it. TRELLIS.2 is
  MIT with some separately licensed dependencies.

## Before showing a character

- [ ] Filled in black at 105 pixels, it is recognisable and unlike the others.
- [ ] At 105 pixels in grey, face, body and legs are still distinct.
- [ ] Light turned all the way round the character: the face never shows a spot,
      a jagged edge or half a nose.
- [ ] No pure black line, no grey shade.
- [ ] Next to a torch and far from one, in the real dungeon, not only on a plain
      background.
- [ ] Walking, striking, fallen: nothing pokes through, no line floats.
- [ ] Every other hairstyle and outfit still fits (kit parts).
- [ ] Pictures for Guillaume: fight size, closest zoom, close up, next to the
      previous version.

## Prompt for a new character or piece of equipment

> Read docs/art/style-guide.md and docs/art/anime-characters.md, above all "What
> Thessaly taught". Make <who or what> for Dungeon Surge. In one sentence: <who
> they are>. Silhouette: <one sentence>. Colours: <main, second, accent>, all
> different from their neighbours. Sign: <one simple shape>. Materials: <cloth,
> leather, metal>. Tier: <common or rare>. First draw the design from the front,
> the side and the back and choose one. Then use the shared skeleton and shader and
> follow the order of the guide: grey shapes and stance, draped cloth, flat paint
> with hard-edged shade and pen lines, face, hair, ornament. After every round take
> the same pictures (test stand, face from three sides, by a lamp and in the dark
> from the game's camera), list the ten worst faults and fix them from the top.
> Finish with the checklist. Never copy a reference; take only techniques from it.

## Sources

- Arc System Works, [Guilty Gear toon line control](https://docswell.com/s/ASW_Academy/5LVY67-GG-Toonline-Eng): outlines, widths, valleys, separate outline normals.
- J. Motomura, [Guilty Gear Xrd's art style](https://www.ggxrd.com/Motomura_Junya_GuiltyGearXrd.pdf): one light a character, tint texture, edited normals, inner lines.
- [Genshin Impact character shading, analysed](https://juejin.cn/post/7207631397094948920) (Chinese, a fan's reconstruction) and [recreated in Blender](https://bjayers.artstation.com/blog/category/5): control map, ramps, face shadow.
- Neople, [natural toon shading](https://www.invenglobal.com/articles/22927/natural-toon-shading-techniques-from-a-dungeon-fighter-technical-artist-at-neople): shade colours per part, few tones.
- [Face shadow maps: how to make one](https://erichu33.github.io/ASPDocs/en/articles/face-shadow-map-creation-and-baking-workflow.html), [the shader](https://godotshaders.com/shader/anime-style-face-shader/), and [QuickSDFTool](https://yeczrtu.github.io/QuickSDFTool/material-setup/) (MIT).
- [MToon specification](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_materials_mtoon-1.0/README.md).
- [Hi-Fi Rush's toon rendering](https://80.lv/articles/the-making-of-hi-fi-rush-s-3d-toon-rendering-style): same approach across characters and world.
- [Hair in big, medium and small shapes](https://blog.cgcookie.com/posts/how-to-model-hair-in-blender/).
- Dota 2's character art guide, as summarised in [this thesis](https://www.theseus.fi/bitstream/handle/10024/904059/Olgskaia-Mustonen_Kristina.pdf?sequence=2&isAllowed=y) (the guide itself could not be opened).
- [Clothing swap workflow](https://forums.unrealengine.com/t/best-workflow-for-a-clothing-swap-system-in-ue5-blender-auto-rig-pro/2763194).
- [Blender's CC0 base meshes](https://www.cgchannel.com/2023/06/download-blender-studios-free-human-base-meshes), [Hunyuan3D 2.1 licence](https://gitserver.onethingai.com/ai-models/Hunyuan3D-2.1/raw/branch/main/LICENSE) (a mirror).

## The rest of the cast

People made of the shared parts, and the four from VRoid Studio, follow the
same colour rules without new models:

- **Clothes** about a third less saturated and a little darker than feels right
  on a white page: the lamps add colour. Whites are warm linen (`#cfc1a6`). One
  accent a person stays bright, usually the job's `trim`.
- **Hair** keeps its family, darker and less saturated, and no two people of a
  party share a tone. Its shine is one thin broken band, never a broad pale one.
  VRoid's own band is taken out by `"hair"` in `tools/characters.json`.
- **Steel** is a dark blue grey, for shields and blades as for armour; only a
  ground edge or a rivet is lighter.
- **Boots and trousers**: a cuff with a line under its fold, one strap, a dark
  sole, and two or three folds at knee and ankle, long, slanting, tapered and
  faint, others on the right leg than on the left. Short level ones read as
  bandages. `legs` and `boots` in `appearance.parts` dye them for each person, or a party looks like it wears a uniform.
- **Pale hair** is a warm ash grey: any grey with as much blue as red turns
  violet in the shade.
- **Hems**: a thin accent line with a darker border under it.
- **The top of the head** is what the game's camera sees most. Look at every
  hairstyle from above, from four sides, before calling it done.

Colours that changed when this was done, should anyone want one back:

| Where             | Whose           | What      | Old       | New       |
| ----------------- | --------------- | --------- | --------- | --------- |
| `jobs.json`       | Warrior         | main      | `#9c2f2f` | `#7c3630` |
| `jobs.json`       | Acolyte         | main      | `#e8e2d0` | `#cbc2ac` |
| `jobs.json`       | Acolyte         | trim      | `#4f7fc0` | `#465a70` |
| `jobs.json`       | Mage            | main      | `#3f3f92` | `#3b3e55` |
| `jobs.json`       | Thief           | main      | `#4a3f5c` | `#4a4253` |
| `jobs.json`       | Knight          | main      | `#27508f` | `#36455a` |
| `jobs.json`       | Knight          | trim      | `#e6c25a` | `#c0a25e` |
| `jobs.json`       | Knight          | cape      | `#8f2430` | `#7a2d35` |
| `jobs.json`       | Master at Arms  | main      | `#7a2f1f` | `#69372a` |
| `jobs.json`       | Master at Arms  | trim      | `#c0c4cc` | `#a3a7ae` |
| `jobs.json`       | Priest          | main      | `#f3eede` | `#cfc1a6` |
| `jobs.json`       | Priest          | cape      | `#f3eede` | `#cfc1a6` |
| `jobs.json`       | Monk            | main      | `#d07a2a` | `#a5683a` |
| `jobs.json`       | Monk            | trim      | `#5c2f1a` | `#5c3a26` |
| `jobs.json`       | Wizard          | main      | `#4b2a86` | `#413a50` |
| `jobs.json`       | Wizard          | trim      | `#5fd0e0` | `#6fabb5` |
| `jobs.json`       | Wizard          | cape      | `#2f1d5c` | `#2f2547` |
| `jobs.json`       | Sage            | main      | `#2f6f6a` | `#3a625e` |
| `jobs.json`       | Sage            | trim      | `#e0d8a0` | `#c6bd94` |
| `jobs.json`       | Sage            | cape      | `#24504c` | `#2a4a46` |
| `jobs.json`       | Assassin        | main      | `#26242e` | `#2b2932` |
| `jobs.json`       | Assassin        | cape      | `#1b1a22` | `#1f1e26` |
| `jobs.json`       | Shieldbearer    | main      | `#4d6478` | `#465a70` |
| `jobs.json`       | Shieldbearer    | trim      | `#d8dde4` | `#cfc1a6` |
| `jobs.json`       | Marksman        | main      | `#3d6b45` | `#46573a` |
| `jobs.json`       | Marksman        | cape      | `#2c4a33` | `#2f4434` |
| `jobs.json`       | Chaplain        | main      | `#d9cfb4` | `#cfc1a6` |
| `jobs.json`       | Evoker          | main      | `#a8452c` | `#7d3b2a` |
| `companions.json` | Dorn            | hairColor | `#a85a2c` | `#86694a` |
| `companions.json` | Finch           | hairColor | `#d8a040` | `#b58d4e` |
| `companions.json` | Quill           | hairColor | `#e06a2c` | `#a05c36` |
| `companions.json` | Hale            | hairColor | `#8a8c94` | `#7a7264` |
| `companions.json` | Rhosyn          | hairColor | `#8c3a24` | `#5c2c24` |
| `presets.json`    | Brakk           | hairColor | `#7a3b1e` | `#5e2f22` |
| `presets.json`    | Sister Elin     | hairColor | `#f0d48a` | `#d9bd80` |
| `presets.json`    | Orwen           | hairColor | `#d0482a` | `#7c3d2a` |
| `presets.json`    | Pim             | hairColor | `#4c8a78` | `#4a6158` |
| `presets.json`    | Ilse            | hairColor | `#e8e4ee` | `#b3a68e` |
| `presets.json`    | Brother Tomas   | hairColor | `#5c4028` | `#4a3426` |
| `presets.json`    | Wren            | hairColor | `#a8642c` | `#8f5a30` |
| `presets.json`    | Dame Ysolt      | hairColor | `#8c1f34` | `#5e2a32` |
| `presets.json`    | Veska           | hairColor | `#3a4a7c` | `#343b4c` |
| `presets.json`    | Mother Anselma  | hairColor | `#c8c4c0` | `#a0957f` |
| `presets.json`    | Magister Corvin | hairColor | `#5a3a9c` | `#4b4459` |
| `presets.json`    | Shade           | hairColor | `#1f1d28` | `#26242e` |

In the VRoid models (`tools/characters.json`): Dorn's coat was `#50708f` and
`#3f5b7a`, his trousers `#57504a`; Finch's greens `#3f6b3c`, `#345a34` and
`#6f7f3c`; Odo's cape `#b98d3e` and robe `#e6dac0`. Steel in
`models/gear.ts` was `#b4bdcc`, `#7d8696` and `#e9edf4`.

## Monsters

Figures built in code (`rig.ts`: every monster, and whoever has no model file) are drawn with the
same cel shader as the cast: same two tones, steel, thin tinted line and colour correction. People
are `gear`; monsters are `monster`, which adds a cool edge so that dull bodies show on dark stone. In `models/humanoid.ts` the steel, dark steel and chain colours are metal wherever a
body uses them.

- **Stance:** goblins and skeletons stand stooped (`poseStooped` in `pose.ts`). A blow being wound up
  straightens them, so the warning changes the outline.
- **Heads** are about a third smaller than those first built, eyes are small with a faint glow: dull
  red for the rat, pale violet for the spider, yellow-green for goblins, cold blue-green for the dead.
- **Colours** are in `monsters.json`. What stands near a lamp shows stronger than its value, greens
  most of all, so pick them duller than they should look and judge them in the archive
  (`&monsters=goblin-scout,giant-rat` on the look page).

- **Plates and stiff cloth need bones of their own.** A plate hung on the upper arm turns over with it when a sword goes up; a skirt hung on the thighs swells, because the hips turn lower than the belt it hangs from. `follower` and `hinges` in `outfits.py` make small bones that go part of the way with a limb, and `scene/models/character.ts` turns them. Look at such a part in the lunge, running, kneeling and sitting cross-legged: each one showed a fault that the others hid.
- **A boss, a shield, a breastplate: one upright ridge,** so that one half is light and the other dark. A lozenge without one reads as a line drawn on the steel.
- **A weapon can look its owner's part** without new data: `own` in `gear.ts`, by `who`.

### What the goblin scout taught

The first monster made like Thessaly: a file for its kind (`goblins.glb`, built by `tools/kit/goblin.py`)
with one body, its faces and what each goblin wears. In `monsters.json`, `"model": "goblins:scout"`
picks it; until it has loaded, or if it cannot, the body built in code stands in.

- **Living shapes are melted, not stacked** (`solid.py`): a few balls and bars run into each other, and a
  net is cast over them. Brow, muzzle, knuckles and calves then grow out of one skin.
- **The deep places paint themselves** (`hollows`): flat shade wherever the solid closes in on itself. Pen
  strokes by hand only where skin folds: knuckles, knees, elbows, between the brows.
- **The face is painted from the front onto the head's own net**, so nothing shows through. Its light falls
  as on a simpler head (`calm`), or brow and sockets break the shade into splinters.
- **No outline in hollows** (`thin`): it would come out through the other side.
- **Clothes that do not fit** are what make it a thief: cloth fallen in Blender (`GARMENTS`), torn hems
  (`ragged`), a rope for a belt, a boot for a quiver, a buckle from a hero. Few trinkets, and large.
- **Three stuffs, three colours:** rust hood, brown jerkin, pale rope and wraps. All brown, it is one lump.
- **Ears tell a goblin from above:** out sideways first, drooping only from the middle, one torn.
- **It shoots low** (`poseCrouched`): legs wide, back bent, so the warning is a wider and lower shape.

A new goblin: add what it wears as a function in `WEARS` and its name to `PARTS`, then run
`python3 tools/kit/drape.py goblin` for new cloth and `python3 tools/kit/build.py goblins`. Judge it with
`/look/?scene=archive&party=1&monsters=goblin-scout` and `&aim=0.95` or `&down=1`.

### What the rest of the band taught

The shieldbearer (`tools/kit/shieldbearer.py`) and the chief (`tools/kit/chief.py`) are the same goblin,
grown another way, each in a file of its own. A fight downloads only the ones in it.

- **Change the body before the gear** (`goblin.grown` with a `FORM`): each bone is stretched, and all that
  hangs on it follows, face and hands included. Black in, the scout is a hook, the shieldbearer a box, the
  chief a tent with a flag. If two outlines look alike, a third belt will not help.
- **One joke or story each, and large:** a cooking pot with its feet in the air, a cellar door with its ring,
  a hero's shoulder plate that sits on a goblin like a bowl.
- **One tall shape for the leader.** The pennant shows over a crowd, also when the chief stands behind others.
- **Mail is drawn, not modelled** (`links`): rows of small arcs, darker toward the folds.
- **Metal needs few, hard steps:** one light plane, one dark, a thin bright edge, some dents and rust.
- **Thin lines keep their own colour.** Dyed with the cloth, gold trim on red fades to white.
- **Both ears droop.** An upright one reads as a feather from the side.
- **Cloth away from the lamps goes brown.** What must stay red starts out lighter than looks right up close.
- **Look at it running, in a real fight.** The shieldbearer was fine in every still, and vanished on its first
  steps: its legs were too short for a stride made for people (`strideOf`). `scene.test.ts` runs legs of
  all lengths now.
- **A second boss on the same body** (Hask, `tools/kit/hask.py`, an outfit in the chief's file): nothing of the
  first one's may be left. Where the chief has cloth that hangs and a pole that stands up, Hask has a black
  hide over the hump, which is what the game's camera sees of him, one large pale shape (a beast's skull)
  beside the head, and a row of small bright ones round the belt. Every place he wears something was chosen
  from above first. What he is known for hangs where the hands never cover all of it, larger than it is.
- **What lies on the back starts on the hump** (`on_hump`): rows that only go round the trunk leave a bald
  spot that no view from the front shows.
- **A weapon too heavy to hold up rests** (`rests` in `pose.ts`): its head stands on the floor while its owner
  waits, and the arms stop moving, or it would sink in and lift off with every breath. Struck, the body reels and the
  head of it stays where it is, or it would fly up at every hit as if it weighed nothing.
- **A bow is alive** (`strung` in `gear.ts`): the string follows the fingers, the wood gives, the arrow lies on
  it. All archers have this, and it tells a player what is coming before the red line does.

### What Corvin taught

Magister Corvin (`tools/kit/corvin.py`) is the second person made like Thessaly, and differs from her in every large shape: wide where she is slim, grey and slate blue where she is plum and ochre, closed and symmetrical where she is slit and slanted, his cape blown back.

- **Feathers are tiles.** `feathers()` lays rows of large single feathers over a cloth that fell in Blender. The cloth is smoothed first, or feathers sink into its folds, and ends above their tips, or it shows between them. Four rows, each a step darker than the one above, about 70 in all. Short and broad ones read as stone chips, very narrow ones as fur: about four times as long as wide is right. Beside an opening they sweep back from it, or the edge looks like a plain lapel.
- **Two round studs on a chest are a pair of eyes.** Fasten a cape with lozenges, or with something on one side only.
- **Hair swept back** runs from the hairline over the head at a height that sinks towards the sides. Led over the crown, the side locks pile up into a crest.
- **Under a closed robe there are no thighs.** A stride pushes them through. Leave out what nobody sees; the robe's back goes with the shin, its front with the thigh.
- **A lining is always in shade.** Paint it two steps lighter than it should look; dark cloth turns black there.
- **Hair is made as it hangs.** His was first made streaming, and streamed while he stood still. Now its bones go over the edge of the collar and down on the cape; walking lifts it. Keep them a hand before the cape, or the feathers swallow the ends.
- **Hair in the wind is one mass.** Four broad locks lie edge over edge as far as the points, and only then do they part. Loose locks alone look like spikes from the front.
- **Age** is a few strokes: a hollow under the cheekbone, a line from nose to mouth, one under each eye, heavy brows. Dark brows with grey hair keep the look readable from afar. A beard is a thin raised band along the jaw with a longer tuft on the chin: painted on the face it looked like a shadow.

His earlier look is still in the data: take `"who": "corvin"` out of `wizard-storm` in `presets.json` and he wears the shared parts again.

### What Maren taught

Maren (`tools/kit/maren.py`) is short and broad beside the other two: a bell with a round bun on top, grey linen with an amber-brown shawl. Outline and main colour were settled before the first drawing, so that no two companions share both.

- **A point follows four bones at most.** A long skirt asks for five: hips, two thighs, two shins. The weakest is dropped, now one and now another, and the cloth tears where that changes. `with_legs()` in `body.py` shares it out safely; use it for every long skirt.
- **Test a stray mark with a loud colour.** Paint lining, stockings and boots pink, green and blue for one build. It shows at once which part comes through; guessing cost three rounds.
- **A skirt falls over a petticoat.** `drape_on` puts a bell under it that is not in the game. Blender gives the hang, and a few pleats at chosen places are pressed in afterwards, painted and shaped alike.
- **Knitting is a ridge and a pen line**, along an edge and on one band only. All over a shawl it reads as bark. Each cable is a low ridge in the shape and a column of slanting stitches in the paint.
- **Paint light and warm cloth darker than the colour you want.** The lamps of the dungeon add a good step of yellow and light. Linen painted cream was the brightest thing in the room; nobody but the player's own figure should pull the eye.
- **A bell is not a cone.** Four deep folds, no two alike, with the cloth swelling on either side of each, and a hem that hangs lower on one side.
- **What hangs from a belt lies on the skirt** (`hang()` follows the cloth) and has a painted shadow beside it. Without both it floats.
- **Age is in the lash line.** A flat upper lash, a longer chin, less blush: ten years older than round eyes on a round face.
- **Evenly spaced ornaments** go by the length of the hem, not by the columns of the net, which lie closer in the folds.
- **A braid** is three tubes round one ring, each a third of a turn behind the last. Nine turns round a head read as a braid, thirteen as a rope.

The earlier look is still in the data: take `"who": "maren"` out of `maren` in `companions.json`.

### What Hale taught

Hale (`tools/kit/hale.py`) is broad and heavy: steel over a quilted coat, brick red at the skirt, one great shoulder.

- **Every strap, buckle and hook holds something.** Ask of each: what does it carry, and where are its two ends? The straps over the shoulders hold breast and back plate together, those behind the legs hold the greaves, the hook on the back carries the shield by its loop. A belt drawn across the front of a shield holds nothing, and it was the first thing the player saw.
- **A shield is held from behind**: two loops on iron bands, a wide one for the forearm and a narrow one for the fist. The face lies 8 cm before the fist, or the fingers come through it.
- **A sword is put away in a sheath, with its guard above the belt.** The sheath (`sheath` in `gear.ts`, `hangSheath` in `figure.ts`) stays at the belt, empty, while the sword is in the hand; both use one place and one turn, so that the sword always fits. Its point is swung out from the skirt, and lies level behind somebody who sits.
- **One side carries the weight.** Three plates on the sword arm, the uppermost the largest and the only one engraved; a cap on the arm the shield covers.
- **Panels of a skirt flare little** (`flare` in `panel`), or they stand off like a bell. The linen under them has to flare as much, or it comes through.

The earlier look is still in the data: take `"who": "hale"` out of `hale` in `companions.json`.

### What Rhosyn taught

- **A hat is judged from above first.** The camera looks down 40 degrees, so a brim
  hides the eyes long before it does from the front. Hers sits high on the brow, is
  short and turned up before the face, and wide and low behind.
- **Cloth over the arms is made as it lies on hanging arms** and moved only by how far
  an arm leaves the body's side (`cloth_over`, `Over` bones in `character.ts`). Let the
  share change slowly round the body: fully at the arm, none at the middle of breast and
  back. A quick change folds the cloth through itself when the arm swings back.
- **What is worn under a wide garment takes its colour.** Something will show through in
  one pose or another; in the same tone nobody sees it.
- **A woven band is measured on the finished cloth**, from the nearest point of the hem
  (`metres`, `woven`), not in the picture's own u and v, or it stretches at the points.
- **A shape that closes at the top must end in one point**, not in a small ring: a hole
  of two millimetres shows as a black line.

### What Brakk taught

- **Hair's own grey stays under 210.** A lighter grey in a dyed picture goes towards
  white, so a whole lock turns pale mauve on dark hair. Light belongs in `shine`.
- **Fur is one mass.** Many narrow locks in rows over a dome, their normals almost
  the dome's own, hardly a line inside (`chunk[5]` near 0.2) and a full line only on
  the last row. With a line round each lock it reads as leaves.
- **What trails must pass under what is carried.** The scarf's tails lie on the back
  down to the belt, below the shield's rim, and swing only from there.

### What Dorn taught

- **Stout is girth, not size.** Everybody is scaled to one height, so shorter legs
  make a bigger head and chest; the belly comes from `_wide`, most at the girdle.
  His file has a bone `belt` that says where a sword hangs, clear of all that.
- **A coat's sides stay nearly straight** where the hands hang; it flares before and
  behind. Otherwise he stands with his hands inside it.
- **A beard needs a ground.** A dark shell along the jaw and under the chin, then few
  broad locks that all lead to one point; the moustache goes on last.

### What Finch taught

- **An arm under a cape is thin.** The sleeve there is drawn close to the arm, and
  the cape goes `cloth_over(75)` of the way with it; a full sleeve comes through.
- Behind the arm a cape needs `gives_way` as well. `cloth_over` moves only what lies on the arm, so the elbow came
  through the cloth behind it at every step of a run, and with a hand on the hip. What lies on such cloth has to go
  with it: a strap takes the same weights (`rides`), the stiff holder of a bow moves as one piece and takes the bow
  along (`gives` of `sling`). A strap bends sharply where the cloth begins to give way, so let that begin softly there.
  Cloth that reaches far below the elbow gives way less towards its hem (`hem`), or it stands out like a wing.
  Long capes on chains (Corvin's feathers) stand out like a tent with it: leave them.
- Long loose hair lies on a back, and a back is flat: laid round the body its sides run inside every cape and shoulder
  plate. It starts on its way behind the shoulder beside the jaw, not on the shoulder. A set with a cape says
  `under_hair(0.022)`: what the hair hangs on goes back by so much. Give a chain of hair four joints or more with a
  list for `stiff`, softer from one to the next; with one stiffness for all it folds at the first joint in a run. Look at it exactly from
  the side too: the locks on top stand off further down and end higher, or it runs out into one needle.
- Look at such a cape at six moments of the run, three of a blow, sitting on the floor and on a bench, from both sides.
- **A cape on one shoulder** is a ring cut short: over the arm it follows the arm,
  behind it swings on three chains, and a strap under the other arm holds it.
- **A sash's ends hang from the hips,** not from the thigh, or they fly forward
  with every stride.

### What Odo taught

- **A robe goes with the thigh down to the knee, and with the shin below it.**
  With the thigh alone, the hem stands up in the air when he sits.
- **A hood that lies on the shoulders** gets wider towards its edge at the sides
  than in front, or the shoulders come through it.
- **A bald head needs strong brows and a beard:** they are the only dark shapes
  left on it, and the face is read by them from afar.

### What Quill taught

- **A torn hem is cut into the cloth's length:** a few big tears, one side steep,
  the scorch painted in tongues above each. Many small ones read as noise.
- **Glasses are thin rims before the face, with nothing in them.** The fringe
  parts wide enough to leave both rims free.
- **What lies on the back has a strap that is seen from the front,** with its
  buckle, and bands that hold it to that strap.
- **Close cloth needs a higher share of the thigh** (0.97 in front) than a wide
  robe (0.84), or the knee comes through it in every stride.

### What Isolde taught

- **Fur is a thick roll under five rows of short pointed locks.** Each row starts a little further round the roll, in
  three close greys, and only the lowest row has a clear outline.
- **Pale is a matter of what stands next to it.** By a lamp a white boot glows: fur and boots are painted a middle
  cool grey, and read as white beside the navy.
- **An open coat is held by something,** here a chain from one end of the fur to the other.
- **Long straight hair hangs on three chains side by side** and shares their weights across, so that it moves as one
  sheet. Locks before the shoulders need more gravity and little stiffness, or they stand off the chest.
- **Calm is a level brow over a heavy lid.** Brows that come down towards the nose look angry at the game's distance.

### What Elin taught

- **What lies on a skirt is cut from the same function as the skirt** (`skirt_at(a, t, off)`), a finger's breadth
  further out and with the same weights: an apron then has the skirt's folds and never sinks into it.
- **One sign, once, and large.** The sun is on the bib and nowhere else on the clothes; the shield has its own.
- **Undyed is a colour too:** a grey brown linen keeps her apart from Maren's cream, and lets the straw yellow speak.
- **A headscarf lies close, and is gathered in one place.** Its folds are valleys in the cloth that run out from the knot
  over the back of the head and die away before the brow; the front stays smooth. The locks under it are held flat until
  they come out at its edge (`held` in `elin.hair`), or they come through. Below the edge the hair may be full again.
- **Head shapes differ in the jaw, the brow and the nose,** not only in width: `planes.sturdy` is broad at the jaw, with
  a straight brow. A small old nick through one brow and brown eyes did the rest beside Maren.
- **An apron is tied, so show where it pulls:** folds from the two buttons, short gathers over the band, straps that go
  under the band, and a bow made of a flat ribbon that goes out and comes back (`elin.bow`), not of two rings.
- **A tight belt spans the dips.** Take the distance of the cloth under it all round, and let the belt lie on the outer
  hull. It has the skirt's weights, and what hangs on it has the weights of the one place where it hangs: so it stays stiff,
  and goes along when she sits down.
- **Things on the back lie close if the back is flat:** a bone named `flatback` in the outfit says how close.
- **A wide skirt must survive one raised knee.** Between the knee and the floor its cloth is pulled apart: keep the folds
  at the sides shallow, let the lining go with the bones of the cloth outside it (`sheet(..., as_one=True)`) and make the
  cloth thin there (`thick` may differ from place to place). Otherwise the lining folds through itself and shows a dark slit.

### What Isolde taught

- **Long straight hair is one surface, not a bundle of locks** (`mane` in `isolde.py`): a dome of rows from the crown, which goes over into a free fall at the back of the head and never follows the skull in to the neck. It parts into seven strands of different width only near the ends. A darker, longer layer under it shows between them. Locks laid side by side made steps at the temples and a dent in the crown.
- **All rows of the dome start in one point at the crown,** or a hole is left there that only the game's camera sees.
- **A lock before the ear is four strands** of different width that end nearly level. One broad blade looked like a board.
- **A coat is one cloth from the shoulders to the hem** (`coat_at`): the fitted half and the skirt are two formulas, mixed over nine centimetres at the waist. A seam between two parts there always showed.
- **What hangs between two legs goes with the hips in its middle** (`sags`). Pulled from thigh to thigh it stands over the lap like a tent when she rests.
- **Under an open coat the tunic may only bulge where the coat is open,** or it comes through the coat's folds at the sides.
- **Things that hang outside a coat need something outside it to hang from:** a strap from the belt round each hip to the half belt behind carries the wand's sheath and the ring for the orb.
- **Fur behind long hair is flat.** Thick fur pushed the hair out into a hump.
- **In the picture tool a runner always moves to the right.** Look at a run from her right side (turn about 1.0): from the other one the wind blows her hair forward through her, which never happens in play.
- **The chin line is finer on a narrow chin:** the second value of `planes.under_chin`.

### What Orwen taught

- **Burnt cloth is cut, then painted.** `torn(u, seed, n, deep)` shortens the cloth along its edge in notches of all
  sizes, steep on one side; `burnt` paints two layers of tongues above it, brown and then black. Either alone looks like
  a saw or like dirt.
- **A bright lining needs openings:** three separate tails, the front turned back into lapels, the collar open. The
  outside stays charcoal, and he can still be told from afar by the orange.
- **A hairline under swept-back hair sits lower** (0.178 instead of 0.194), and a few locks fall over the brow; without
  them the forehead is half of the face.
- **A moustache drawn as locks makes a young face look stern.** A thin edge along the jaw and a small beard are enough.
- **Staves and spears are carried head up** (`headUp` in `gear.ts`), and lie flatter on the back of somebody who sits.

### What Pim taught

- **A hood is a dome round the face, not a cap on the head:** `dome(phi, psi)`, `phi` round the face and `psi` from the
  edge to the back. Its edge lies over the brow, runs back past the cheeks and ends behind the neck, under a loose roll
  that also hides where the cape begins.
- **Hood and point are one surface** (`hood_at`): rings round the face go over, behind the head, into rings along a middle line that runs up, over and down. A point stuck on as a tube of its own shows a step where it starts. It swings on three joints, and how far a place goes with them follows from its share of the way, not from where it lies.
- **What hangs at the belt hangs in something:** a tongue of leather over the belt and a loop round the sheath (`frog`). The bone `belt` puts the sheath's mouth into that loop, and the bone `frog` turns the loop with the sheath when she sits or rests her hand on the hilt. There is one loop: with two daggers, which nobody carries yet, the second sheath still lies across the first without one.
- **A hair tie has a colour of its own.** The trim changes with somebody's work, and a gold cord turned pink in the game.
- **A long pointed ear** is a leaf: a round lobe, a lower edge that swings in and out, an upper one in a single soft bow, thin at a tip that is a real point.
- **A face like a fox** (`planes.sly`): high cheekbones, cheeks that run in at once to a narrow soft point, eyes that slant upwards, one corner of the mouth higher.
- **Ears come through slits that are only painted:** a dark almond along the ear, a sewn edge round it, and the ear
  pushed through the cloth. The ears have to be longer than usual, or nothing of them is left outside.
- **Stripes at the ankle, one patch on the back:** small things that are seen when somebody walks away from the camera,
  which is most of the time.

### What Wren taught

- **Feathers are one cloth and many tiles:** `plumage` in `wren.py` lays rows of them over any grid of points (`corvin.feathers` makes the longer, torn ones); the cloth under them ends sooner and draws back from the opening (`narrowed`), or its corners look out in front.
- **A feather is round at its end, hollow, and has a pale quill.** Pointed ones with a zigzag of colour looked like leather scales. A light tip under one thin dark bar, both as round as the feather, stays calm at the size of the game; bars across the whole feather flicker.
- **Hair drawn up to a cord is one surface too** (`gathered`): every hair runs the shortest way over the head from its place at the hairline to the cord, seen from the middle of the skull. The strands are ridges in that surface, each a little wider or narrower than the next, and the drawn lines lie between them.
- **A tail starts narrow.** For its first quarter the strands lie on one another in the cord and only then spread, or their edges stick out beside it. Five full strands stay hair when she runs; nine thin ones became threads.
- **The tail falls close to the head.** Far off, it looked like the handle of a jug from the side.
- **A heart-shaped face** (`planes.pert`): broad over the cheekbones, straight down to a small pointed chin, a short nose with its tip turned up. With freckles and one corner of the mouth higher she is told from the others without hair.
- **She stands with her head turned** (`wary`): straight ahead is a turn of about 0.35 in the picture tool.

### What Ilse taught

- **One large picture beats two small ones:** a white bird as tall as the back is still a bird from the camera of the game.
  Wrap the cloth from 0 to 360 degrees, so that the seam lies in front and the picture is painted in one piece.
- **Hair makes way for it:** the tail is tied low and comes forward over one shoulder.
- **Mail is one flat grey with rows of small hanging arcs** in one darker grey; the shade over it is drawn like on cloth.
  From afar it turns into an even grey and does not flicker.

### What Rurik taught

- **Fur is pointed tufts in clumps of three**, the middle one longest, over a plain ground of the darkest tone; each tuft
  bends and takes the light as the ground under it does (`tuft` in `rurik.py`). Broad at the root and with hardly a line
  between them. Narrow at the root they looked like feathers.
- **A big weapon on the back needs a holder on the body:** a sleeve on the shoulder strap, modelled where the blade hangs
  when it is put away. It stays when the sword is drawn.

### What Tomas taught

- **Trousers under a long habit take its dark tone.** A knee that comes through the cloth when somebody sits then reads
  as a shadow, where another colour is a hole.
- **A thing at the belt needs a tab to the belt:** clear of a wide skirt the mace's loop hung in the air (`loop` in
  `tomas.py`).
- **A strap that crosses a sash climbs over it:** let its distance from the body follow what lies under it.

### What Aldric taught

- **Two in steel are told apart by the edge, not the grey:** Hale's plates are worn and unlike each other, Aldric's are
  polished, alike on both sides and edged in gold. The cloth between the plates carries the colour.
- **A sign on cloth is a few round shapes** as wide as half the cloth. The first leaf had many small lobes, and read as a
  fir tree from the game's height.
- **Look at the crown from above:** locks that start in a ring round it leave a hole that nobody sees from in front.

### What Ysolt taught

- **A heavy head goes up, and rests on something:** the hammer hangs in a loop under its head (`slung` in
  `scene/models/gear.ts`), and turns in that loop when she sits, so the handle stays off the floor.
- **Quilting large enough to count:** five lozenges over the breast. Twenty, as under Hale's armour, flicker at the
  game's size when they cover a whole coat.
- **Long loose hair falls down the back, with two or three locks over the shoulder where no gear is.** All of it swept
  round one shoulder looked unnatural. See "Long hair".

### What Veska taught

- **Scales are modelled, each as large as a palm:** seven rows on the chest (`veska.bronze_scales`). Painted ones, with a
  cut and a pale lip, looked drawn on. See "Detail that answers the light".
- **A loop on the back must be where the weapon is:** the game hangs back gear at the chest plus (0, 0.12, -0.29) in its
  own size, which is (0, 1.223, -0.240) in the kit for somebody of Veska's build. Check it from the side, not from behind.
- **Sweep hair by angles that never jump past 180:** write -210, not 150, when a blade goes round the back.

### What Anselma taught

- **Age in three strokes:** one beside the mouth, one at the outer corner of each eye (`lines="kind"`), short and pale.
  Longer or darker, the strokes beside the mouth read as a muzzle.
- **A short cape needs room above and below:** thin sleeves and no fullness on the shoulders under it, and nothing at the
  belt that reaches up into its hem. The mace hangs a hand lower for that reason (`tomas.loop(s, low)`).
- **An orb gets a ring of its own:** a bone named `orb` in the outfit says where it rests out of a fight.

### What Shade taught

- **Somebody in grey needs one pale thing:** the ash scarf is what the eye finds in a dark room; its thin violet edge is
  all the colour there is. Red stays with the eyes, because red on the ground and in the air means danger.
- **Wrapped, not buttoned:** a second layer from the throat to the hip with a dark bound edge (`shade.tunic`) says old
  cloth at once; seams, pockets and yokes say today.
- **A weapon may follow its owner:** `own` in `scene/models/gear.ts` gives one person's dagger a dark grip, whatever the
  item's own colour is.

### A head, eyes and locks of their own

- `tools/kit/heads.py` bends the one head into five: young, woman, lean man, broad man, old. Call `head(p, kind)` first in a
  person's `build()`, for everything that is not worn, so that hair and painted face follow. A grown man has a longer face
  below the eyes, narrower cheeks, a squarer chin, a nose that starts at the brow and smaller eyes.
- Eyes with `fine` in `faces.py`: a flat heavy lid, the iris taller than the opening and dark above, so that it starts under
  the lid and runs out behind the lower one. Almost no white shows below.
- Hair: `Hair(...).planes(bases)` gives each lock a shade of its own, one dark side and one line into the tip. Use 5 to 8
  large locks that overlap and end apart; let two or three fall over the brow to eye height and lift the ends at the nape
  and the ears off the head, so that the outline has gaps. Keep `round` near 0.4: higher, and one half of the hair goes dark
  in one piece. The two skins with a glint go on locks that lie on top; under others the glint breaks into scraps.

### Detail that answers the light

Tried on Dame Ysolt and Veska. Detail that is only painted looks drawn on, because it stays the same when a lamp moves.

- Larger than about 2.5 cm: a real shape (`relief.scales`, the cushions of `relief.folded_along_seams`). Between 0.3 and
  2.5 cm: relief. Only dyes, wear and dirt are paint. Never paint a highlight.
- Relief is a second, grey picture per figure. `Patch.emboss(fn)` takes heights in millimetres, up to 3 either way;
  `relief.quilted`, `mail`, `dents` and `engraved` are ready to use. The shader (`cel.ts`) turns it into flat steps of light,
  fades it where it would be finer than a pixel or two, and leaves it out at the two lowest qualities.
- A scale is a flat plate with a bevelled edge, tilted a little differently from its neighbours. Dents on something that
  small only look like noise.
- Quilting needs height more than lines: high cushions, stitches and a thin dark seam. `relief.cushions` gives every cushion
  one clean light side and one clean dark one. Fine puckers, or normals shared across a seam, tear the light into scraps
  that look like camouflage. The extra steps of light from relief are for metal only.
- Metal needs a hard, bright glint on a few pieces. Brown with soft light looks like leather. Bow each scale slightly, so
  that the glint crosses some and not others. On a plate, a few small dents are better than many wide ones.
- At most 85,000 triangles a person. Leave out linings nobody sees first.
- Check: photograph the figure with a lamp on the left, in front, on the right and behind. The armour must differ each time.

### A calm smile

- **A smile gets wider, not rounder.** A narrow mouth whose corners turn up is a crescent, and looks put on. Closed (`smile` in
  `faces.py`), the mouth grows by about a fifth while the corners rise 2 to 3 mm in one even curve, the same on both sides, a
  little darker near the corners than in the middle and fading out at the ends. `smile` near 0.002 to 0.0038 is enough.
- **An open smile has a nearly straight upper lip,** and a lower one that is almost as wide: a D that lies on its back, with a
  tongue. The corners stand no more than 1.5 mm over the middle.
- **Teeth are one small calm shape:** only the middle of the upper row, slightly off-white, its lower edge nearly level, shaded
  under the lip and ending well before the corners of the mouth. A white strip that follows the whole lip hangs over the dark
  like a crescent, most of all from half turned.
- The rest of the face goes along: the lower lids rise a little (`rise`), the brows lift, the cheeks get their breath of red. Lids
  that come down at the same time look sleepy.
- **A mouth painted on a round face droops:** the ends lie further back, and from a little below they sink. Heads of clean planes
  have a flat place there; for the others the paint is bent upwards to both sides (`BOW` in `faces.py`, `bow` for one person).
- Thessaly has a head from before that. Built anew her face would change, so a new smile is laid into her file with
  `tools/kit/newmouth.py`, and nothing else of hers is touched.
- Judge it from the front, half turned, and as small as in the game.
- No two people share a calm face, and "pleased" must be clearly more than calm. Under a full beard the smile shows in the
  cheeks, the lower lids and the ends of the moustache.

### Plain gear that is not empty

Simple gear for the start of the game still needs four things: no straight line longer than a hand, no empty face larger
than a palm, two materials with a join that would really hold, and one trace of its owner that is not mirrored.

- Clothes: `relief.creased` for pressed folds, `relief.mended` for a patch with stitches (`size` below 1 on a wide garment),
  `belt_end` for the loose end of a belt and `orb_ring` for the ring an orb hangs in. Keep a patch close to the cloth's
  colour: a dark one reads as a hole.
- Weapons: `scene/models/smith.ts` has the parts (`shaft`, `bound`, `ground`, `grip`, `forged`, `nail`), `forged.ts` and
  `arms.ts` the weapons. `inTwo` builds each twice, whole and short, for near and far.
- **From the game's camera a staff is its head** (`staves.ts`): each kind of magic has an outline of its own there (ice stands in
  spikes, light is half a sun over a bar), not only a colour. Throwing knives (`knives.ts`) are held spread, points up, by their
  own way of standing ready (`throw` in `pose.ts`); one flies as the `knife` of `cutouts.ts`, listed in `MISSILES` (`spells.ts`).
- A grip thicker than the closed hand comes out through the fingers. Bind it above and below the hand instead.
- Cloth over cloth needs about 2 cm of room at the knee, or the lower layer shows through in a stride.
- Look at every new piece in the fighting stance, walking and sitting, not only standing.

### Long hair

- Separate locks, each a chain of bones, softer toward the tips, of uneven length. Most go down the back.
- Colliders on shoulder, breast, back and upper arm (`PADDING` in a person's module) keep locks on top of thick clothes.
  Look at the lock while the head turns, not only in the first moment.
- `Hair.wisps` sets short hairs along brow, temple and nape. Vary length and width, or they look like a comb.

### A small chin

- From the side one shallow curve runs from the lips to the throat, and the tip of the chin lies a little behind the lips.
  From the front the cheeks narrow smoothly to a small rounded point. Older men get a wider jaw, not a larger chin.
- In soft light from the front a chin has the same tone as the neck and melts into it, because the outline runs dry there.
  Give a remade head `JAW = planes.under_chin(<its planes>)`: a line along the edge of the face, and shade under it.
- **Look at every new head from three quarters, from both sides, at rest, smiling and sad.** The front and the profile
  can both be right while the edge from cheek to chin falls in between them, which gives a young face jowls. It comes
  from a head that is too narrow between chin and mouth (`out` at heights 2 to 6 in `planes.py`), too flat ahead there
  (`front`), or too pointed in section (`round` below 1.9). The edge should run from ear to chin in one slightly
  rounded line.
- **The shadow under the jaw is an edge too, and it can sag on its own.** Painted level and then dropping to the chin in a
  step, it reads as a bag of skin. `under_chin(climb=0.4)` lets it rise in one line from the chin to the ear. Let the
  jaw itself climb as well (`rise` 3): then the chin can be small and the cheek still tapers into it. Closing a dip only
  by filling out the lower face makes it heavy.
- **The line under the chin has to run out towards the ear.** Where it reached its greatest height it bent and went on level: a
  bump at the back of the jaw, and the outline above it stopped short with a hook. `under_chin(runs_out=42)` lets it leave the
  outline of the face at that angle and rise evenly, thinner and thinner. `high` says where it ends: too low leaves a small V at
  the corner of the jaw, too high a round patch of shade on the cheek. A head held high needs more of it.
- **Look at everybody as a phone draws them too.** People small on the screen are drawn from a short list of triangles
  (`tools/kit/far.mjs`). Two layers that lie closer than a few millimetres cut through each other there: leather over a cuff came out
  in dark spikes. Let one layer end where the other begins, and leave out what is hidden, buttons too. A skirt narrower than half a
  metre counts as wide cloth and keeps more triangles, or its lining comes through the folds.
- The jaw climbs from the chin to the ear. A jaw that runs level makes the lower face a box, most of all in three-quarter
  view. It starts to climb a little behind the tip of the chin, or the chin becomes a beak. `heads.py` does it for all heads.
- From the front the tip of the chin is round, about as wide as the middle of the mouth, and the edge bends evenly from there
  to the ear. A straight jaw that meets in the middle is a sharp point; one that dips only at the tip is a knob.
- Short hair at the temple and the nape is a few locks of uneven length and width. A row of equal ones looks like a comb.
- Hairline about a fifth of the face lower than on a real head, larger irises, the lash line darkest, thin tapered brows.
- When a head is bent (`heads.py`), only what lies on the face may move with it, or the locks beside it get a kink.
- Check the side view in all four expressions.

### Hair and cloth in a fast turn

Somebody who turns round at once would leave hair and cape in front of the body, and they would come back through it. So
swinging bones trail as in a turn of five radians a second, whatever the turn, and the body carries them the rest of the
way (`carried` in `scene/models/character.ts`). Nothing has to be set for a new person.

### Long cloth on somebody who sits

A skirt that hangs on the thighs stands up like a board when they do, and one that goes with the shins shows them.
So long cloth has bones of its own, and the game places them (`scene/models/lap.ts`):

- `s.drops(...)` gives a coat or a robe eight joints: at the belt and at the knee, before and behind each leg. While
  somebody walks, the upper ones go part of the way with the thigh and the lower ones with a bent knee (`shins`).
- When the hips are low, the front lies on the thigh as far as the knee and falls from there; behind, the cloth hangs
  from the belt. Whatever is longer than the way to the floor lies on it. Under a raised thigh the back goes forward
  and closes the side.
- Over raised knees such a front ends as a lid and shows its lining. `falls` gives it two more joints a side: beside the
  knee and between the knees the cloth falls straight down, and only the strip over the shin lies on it. It does not suit
  every robe: a pattern near the knee is pulled out of shape (Maren), and through one that ends at the ankles the shins
  come (Corvin). A pouch in front would sink into the lap; behind the hip it hangs free.
- The lining of such a robe lies about a centimetre behind the cloth and has no ink of its own (`ink=0.0` of `sheet`). Four
  centimetres behind it, it came through where a fold turns over a raised knee, as a dark slit.
  The game leaves out the outline of cloth without ink (`outlined` in `scene/models/joined.ts`): with no width its back would still be
  drawn dark, and this close it comes through while somebody runs.
- A coat that swings on `chains` whose name begins with `long` keeps swinging, and each of its lines is laid down on the
  floor when somebody sits.
- A poncho (`cloth_over(share, fold)`) follows the arm down to the height `fold`; below that it hangs. Without it, a
  raised arm blows it up like a balloon.
- What lies over a robe (a cord, an apron, a pouch) takes the same weights as the robe (`s.low`), or it stays behind.
- Look at `sit`, `trace` (a knee on the floor) and `meditate` in the wardrobe from the side and from behind, then at
  `walk` and `run`.

### Small files

Character files travel squeezed: `tools/kit/squeeze.py` packs them when they are built (`pack.py` and `pack-character.py` call it), and `scene/models/squeezed.ts` unpacks them in the browser before anything reads them. Nine tenths of a file was mesh numbers; written as steps from one point to the next and deflated, all files together went from 40.2 to 9.3 MB. Points move by at most 0.025 mm. No other tool can open a squeezed file: take it apart with `unsqueeze`, or build it with `container(gltf, bytes(out))` alone in `pack.py`.

### Light figures

A phone draws ten figures at once. Four things keep that cheap, and a new figure gets them without work:

- **One mesh for each kind of paint, one for the outline** (`scene/models/joined.ts`): the parts of a figure are joined when it is loaded, on one picture and one skeleton.
- **A short list of triangles** over the same points (`tools/kit/far.mjs`, called when a file is built): about a third of them, and no surface moves by more than 7 mm. Wide cloth over the legs keeps more of its triangles, and a stole or panel in front of it keeps all: otherwise fringes and borders use them up, dark patches of the lining come through the folds, and a panel of a few long strips can't follow a bent knee. Every quality draws it while people are less than about 240 pixels high on the screen (`fromAfar`), which is so in every fight and at the usual distance in rooms and in the town; grain, relief and the movement of hair and cloth stay. The whole list is for near views. The two lower qualities always draw the short one, and the second one casts shadows from it (`figures` in `scene/stage.ts`). `python3 tools/kit/squeeze.py apps/client/public/characters/*.glb` makes the lists anew.
- **Bones that did not move are left alone**: fingers turn only when a hand opens or closes. At the lower qualities hair and cloth swing every other frame.
- **The dead lie still** (`COMES_TO_REST` in `scene/figure.ts`, `scene/still.ts`): four seconds after a monster has come to rest it is no longer posed, its bones are no longer sent to the graphics chip, and what it held is drawn as one piece. Whatever changes about it wakes it.

Compare pictures of the same moment before and after such a change, with chance and the clock held still. Two runs of the old code have to give the same picture first, or the comparison says nothing.

### What the rat and the spider taught

Beasts are made with the same tools as people (`tools/kit/rat.py`, `tools/kit/spider.py`), with these differences.

- **Their own bones.** A beast's file has no human skeleton. Its bones carry the names its movements turn (`poseRat` and `poseSpider` in `scene/pose.ts`), and stand where those movements expect them at rest. A test compares the two.
- **Give legs the joints the animal has.** The rat's hind leg folds at three places. One stiff leg from hip to floor was most of what made the old one look like a toy.
- **Fur is a few big locks, not a texture.** They follow the spine, long in the middle and short at the sides, narrow, and no two alike. Equal, wide locks read as a pine cone. Let them stand up enough to break the outline: seen from above, the outline is what shows. The rest of the coat is short pen strokes in groups.
- **Locks take the normals of the body under them**, so light falls on the whole coat and not on each lock.
- **Hard legs are drawn in bands.** Pale bands, dark joints and a bulge before each joint keep eight thin legs readable on a dark floor.
- **One mark that tells the animal from far away.** The pale false face on the spider's abdomen, and the rat's bare tail and spines. Put it where the game's camera looks: on top.
- **Something opens before the bite.** The rat's jaw and the spider's fangs open during the whole warning.
- **Pale lines between two dyes** came from the colouring code, not the painting: at the seam it coloured one dye's share and left the rest grey. It now colours every share.

- **A coat has two colours before any light falls on it:** darker along the back, down to a line that ends in points (`saddle`). On it lie few, large locks, each only its shadow (`clumps`); many small ones are noise at the game's distance, and dashes for hairs leave the animal bald. Real locks (`tuft`) stand only where the outline is: the hind edge of a leg, the hem over a bare shank, the line where dark turns to pale.
- **Colours above 210 in a dyed picture lose their hue** and go to white. For a paler coat change the dye.
- **Legs are muscles, not tubes:** ham, thigh, knee, calf and heel are balls melted into the bar.
- **A back that bends** (the bone `rump`) is most of how a beast runs, and all of how it is hit: `recoil` in `pose.ts` comes at once, holds, and is slow to go. Struck down, its legs give way first (`BUCKLES`), then it rolls over and kicks. A beast that draws back for a bite keeps to it when it is hit, for players dodge by it.

- **A round body needs something that goes round it.** The spider's abdomen was a smooth ball until it had a dark leaf over the back with a pale, scalloped edge (`field`), creases down the flanks that are shaped as well as drawn (`folds`), and rows of locks along that edge (`coat`). What sits on a back in another variant takes the place of the locks: they are an outfit, `outfit:plain`.
- **A dead spider's legs come up and curl in over its belly**, one after the other, with the shins folded towards the body. Folded the other way they look like stumps.
- **What an empty surface needs is something that happened to it.** The chief's cape was a banner once (a sun, half its gold gone), was mended with other people's cloth and never washed; what they count is cut into the one bare arm. `sewn`, `stitches`, `raised` and `lumps` in `drawn.py` draw such things and give them real relief. A scar needs a colour of its own: a tint of the skin does not show.
- **Cloth reads as cloth by how it was made:** seams where pieces meet, a turned hem, one or two patches, mud up to an uneven line (`seam`, `sewn`, `stitches`, `muddy` in `drawn.py`). Each variant is mended in other places. Mail shows its links everywhere, in relief, with a few holes and edges laced with hide; broad patches of shade on it look like camouflage.
- **A monster waits with its weapon low** (`lowGuard` in `pose.ts`): held upright, it stands before the face from most sides. Low, the face is free, and drawing back for a blow lifts it all the way from the floor, which warns better.

### What the skeletons taught

One set of bones (`tools/kit/bones.py`) carries three monsters; what they wear (`bones.py`, `boneclothes.py`) and hold (`models/gear.ts`) tells them apart.

- **Fewer, thicker bones.** Five ribs a side, not twelve, with gaps as wide as the ribs. Thin bones in the right number turn to noise at the game's distance. Every long bone is a knob, a narrow middle and a knob.
- **Keep some light coming through.** The two bones of the forearm and of the shin stand apart, and the ribs are real tubes round an empty chest.
- **A hole is painted, not only cut.** Eye sockets and nose are filled with one flat dark paint. The shading of the skull ignores the holes, so its light and shade stay two large shapes.
- **Eyes are lights.** Two small flat ovals that take no shade (`glow` in `scene/cel.ts`), slanted inwards. They have no lids, so they never blink, and go out when it falls.
- **One big shape each.** The warrior has a pointed helmet and a broken shield, the archer a cloak and a tall bow, the priest a split headdress and a light on a staff.
- **Look at every hat from above.** The game's camera sees into anything open at the top: close it from inside.
- **A helmet flared over the neck looks like a modern army's.** Use a point, ribs and a nose bar.
- **Cloth that fell over hanging arms is already where the arms are.** Tie it to the arms only a little, or it moves twice.
- **What lies on a robe takes the robe's own points and bones**, a little further out. Hung on its own, the robe comes through it at the first step.

### What a pack of warriors taught

A monster may have `variants` in `monsters.json`: other clothes, weapon, shield, colours and up to a tenth more or less height, out of the same file. `packTurns` in `scene/appearance.ts` deals them out in turn, so neighbours differ, and always the same way for the same pack. The warrior's two are in `tools/kit/bonekin.py`, what they hold is in `models/graves.ts`.

- **Change the outline from above first:** a point, a wide brim, a bare skull. Seen by the game's camera, the head and the shield are half of the figure.
- **Keep what names the monster.** Every warrior has a one-handed blade as long as the first one's and a shield; a hood or a bow would make it an archer. A test compares the hands and the kind of blow.
- **No red and no archer's green in the clothes.** Red is the colour of a warning on the ground.
- **A cape on half the back** leaves ribs to see on the other half, and is no cloak.
- **A breastplate needs room behind** for the thorns of the spine, and shows its straps: over both shoulders and twice under each arm.
- **Smaller pictures** (768 instead of 1024) for those who are only seen in a pack.

Look at them with `/look/?scene=archive&party=1&monsters=skeleton-warrior,skeleton-warrior:1,skeleton-warrior:2`.

The scout, the shieldbearer and the skeleton archer have two more each as well: goblins in `tools/kit/goblinkin.py`, archers in `bonekin.py`, hats in `felt.py`, what they hold in `models/stolen.ts` and `models/bows.ts`.

- **One large patch of colour each,** next to another outline of the head: a tan cape, a blue quilt, a pale collar. From the game's camera a different weapon alone hardly shows.
- **The role stays the largest thing.** Every shield covers its owner from shoulder to knee, every bow is as long as the first one of its kind, thicker and of another shape. Players choose their targets by these.
- **A new bow keeps its half length and its `strung`,** or the string misses its ends.
- **Half as many points each way** (`plain = 2` on a goblin's `Wear`) and pictures of 640 cannot be told apart at the game's distance, and took a sixth off the goblins' file.
- **What is hard goes outside what is soft:** the barrel only worked once it was wider than the shirt in it, and its hoops follow the staves.

Rats and spiders have two more each in `tools/kit/vermin.py`, the bone priest in `bonekin.py`.

- **An animal is told by its back.** The body stays the same one in other dyes; what grows on it, or what it is stuck in, is an `outfit:` part of its file. The rat's bristles are such a part too (`outfit:plain`), so that another rat can do without them.
- **Mushrooms need a flat cap with a pale rim,** or they are eggs. A broken jar needs a few long straight points and a hard light on the glaze, or it is a scarf.
- **A headdress must be round.** A flat wheel behind the skull was a line from the side, and the stoop laid it on its back. A ring of ribs reads from everywhere.
- **Without a mantle the robe stands 3 cm off the spine,** or the thorns come through.
- **Each extra part costs a little** where there are many: 13 rats take a quarter of a millisecond more than before.

## Quill, the example for the cast

Quill was made again from nothing, one step at a time, each step approved before the next: a drawing, a head, the head in
the game's light, clothes, movement, moods. The rest of the cast follows this order.

1. **Draw first.** A front, a side, a three-quarter and a back view, of the head and then of the whole figure. They are a guide
   for shapes and for what hangs where; nothing is copied from them point by point.
2. **The head from outlines** (`tools/kit/planes.py`). A front and a side outline make the skull; `bend` lays the shared head,
   its face and its moods on it. Compare front, both three-quarters, side and back before anything is painted.
3. **Hair of a few large locks** (`tools/kit/locks.py`). About twenty, and every lock has a picture of its own: two or three
   long lines, short ones that gather in the tip, one darker side, one broken light. Broad quiet shapes on top and at the back,
   uneven ends at the jaw. A darker side that is too wide looks like a hole at the back of the head: turn it off there (`dark=0`).
4. **Eyes in one clear run of colour** (`ramp` in `EYES`): dark brown under the lid, amber, gold, pale yellow at the foot. That
   bright foot is what makes them alive. The eyes' dye then colours only the rim.
5. **Clothes in layers, each with a fold of its own.** See below.
6. **Movement**, then **moods**, then the phone.

What was learned about hair and glasses:

- The hair's paint at grey 200 shows its dye as it is. Lighter paint turns red hair pink.
- What stands before the eyes and is not hair (glasses) belongs to the `ears:` part. Among the clothes, the eyes shine through it.
- Loose hair swings as one mass (`swing` in `quill.py`): four strings round the head, and how much a point goes with each
  follows from its place alone. Locks that lie on one another then stay so. Above the ears nothing moves.

What was learned about clothes:

- One list of folds makes both the shape and the drawn crease (`creases` with `relief.creased`), so they never lie apart. Few
  and large: about twelve on the whole breast.
- Cloth that is drawn in must fall over what draws it in. The robe comes out 3 cm above the sash and hangs over its edge.
- What lies on cloth asks the cloth where it is (`lies`): the book's strap follows every bulge, and never cuts into it.
- Knitting is a row of real cords with a dark line between two. Two thick rolls that slip past each other look like wool; one
  even ring looks like a lifebelt. Keep it low at the sides, so that the ends of the hair stand free.
- A cuff needs a dark inside that is deep. A flat end looks like a plate the hand is stuck to.
- Cloth that turns back on itself needs its picture laid along the cloth, or it runs into its neighbour's colours.
- A patch must have its true shape on a slanting skirt: look for each point by steps, not by one straight guess.
- Burnt edges are jagged and dark, with small nicks between large tears. A burn on wool is small, with a brown rim round it.
- Everything hangs from something that can be seen: a loop round the belt, a thong, then the ring. What hangs before the thigh
  goes with the cloth over the thigh (`rightFrontFollow80`), or it sinks in at every step.
- A hem swings when the lower joints of the robe (`drops`) carry one string each (`swinging_hem`). It goes with the legs first and
  trails on top of that, so it never leaves them.
- Those lower joints sit a little above the knee, not at it, when the robe ends just below the knee. Then the hem falls over the
  knee of somebody who sits; with the joint at the knee it stood up in a bunch.
- Large plain cloth gets its sewing: a seam down each side and the back, and a tuck that goes round. Thin lines close to the
  cloth's colour, with short stitches beside them.
- Folded hands: the upper one lies stretched across the other, about 6 cm in front of it, or both melt into one lump.

What was learned about moods:

- If somebody smiles at rest, "glad" needs its own mouth, wider and deeper (`beam`), and not only other eyes.
- Pain reads at once as two lines that meet at the nose, the upper one thick.
- Effort is low brows drawn together and clenched teeth. With an open mouth it looked like surprise.
- An eager run (`gait` in `companions.json`) leans 10 degrees further, turns the shoulders against the hips and stays off the
  ground a little longer, while the head looks ahead. It is set for each person, so the others keep theirs.
- Look at each mood from the front and from both sides, after the hair has come to rest.

### Starting the next one

What was made by hand for Quill is shared now. A new person's module (`tools/kit/quill.py` is the example) needs only what is
their own: outlines, folds, clothes, locks.

| For                                  | Use                                                                                                                                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The head, for play and for close-ups | A `Planes` of its own in `planes.py` (outlines from the front, the side, the back), then `surface, build, bare = planes.wearer(...)`. `build.py` makes both files from it.                              |
| Hair                                 | `Locks` in `locks.py`: `sheet` for the quiet surfaces, `painted` and `lock` for each lock. Both sizes come from one list.                                                                               |
| Hair that swings                     | `trailing.loose(h, angles)` and `weights=` on every lock                                                                                                                                                |
| A hem that swings                    | `s.low = trailing.hem(s, s.drops(...))`                                                                                                                                                                 |
| Folds with a shape                   | `relief.creases` for the shape and `relief.creased` for the ink, with the same lines                                                                                                                    |
| Seams                                | `relief.seam`                                                                                                                                                                                           |
| Moods                                | One line in `FACES` (`faces.py`): `effort`, `hurt`, `surprised`, `worried`, `pleased` change what `MOODS` says for everybody                                                                            |
| The way they run                     | `gait` beside `stance` in `companions.json`: `lean`, `shoulders`, `bounce` (0 as everybody, 1 like Quill, at most 2) and `trail` (1 as the hem was made). `trail` needs a hem made with `trailing.hem`. |
| Pictures                             | `python3 tools/kit/sheets.py quill --out folder`: outfit, moods, resting, running and a film, always the same views. Add names to make only some: `outfit`, `moods`, `rest`, `run`, `film`.             |

What Rhosyn, the second one, taught:

- **A face of one's own is made before the hair.** Look at the bare heads side by side: if they cannot be told apart, longer hair will not help. What tells most is the shape of the upper lid, then the width of the jaw, then the nose. `keen` in `planes.py` is a grown woman (mouth and nose higher, a bridge, a narrow jaw), `young` somebody Quill's age.
- **Brows and mouth carry the temper:** level brows close over the eye and a mouth that only one corner lifts say "I have seen you" without a frown.
- **Under a hat only the edge of the hair counts:** five locks for the fringe, a pair before each ear, four broad ones drawn back. The locks still start at the crown, or they stand off the brim.
- **A fold is a shape first.** Her poncho is made by hand from three profiles (over the arm, before, behind) and a list of
  large valleys (`FALLS`), 2 to 4 cm deep, that end in a hem which rises where the cloth goes in. Hardly even out its
  normals (`ease` at 0.06), or the light passes over the folds and only the ink is left. Draped over arms held out and
  then turned down with them, the same cloth folded through itself and its lining showed as dark blocks.
- **A strap presses into wool.** `pressed` in `maren.py` lowers the cloth under a strap by a centimetre and lets it swell on
  either side, and turns the normals with it: a strap that only lies on cloth looks glued on.
- **Hair under a braid or a band** starts there, not at the crown: `lock(..., whorl=False)`.
- **Look at the head alone at the size of play, and in grey.** A braid all round and a ball on top in one tone read as a knitted
  hat: leave the back open, comb the hair under the braid smooth and a shade darker, and coil the bun low.
- **A fringe ends above the eyes as seen from the game's camera**, not only from the front; the same goes for hat brims.
- **A wide skirt or robe needs `sides`** in `drops`: of somebody who sits, the front lies on the knees and the back on the floor.
  Where the two part within a hand's breadth, the lining comes out in scraps; from 40 to 108 degrees round the side they do not.
- **Short cloth in front needs `drops`, not `hinges`,** or it lies over the knees like a board when somebody sits.
- **Painted shade on cloth that hangs smoothly looks like a stain.** Press a few folds in (`relief.creased`) where the cloth is held, and let woven stripes follow the hem to break the large surface.

The figure has about 75,000 triangles, 54,000 of them clothes; its file is 0.92 MB, the close-up head another 0.76 MB.

What Dorn, a stout man past fifty, taught:

- **A beard is one body, not many splinters.** `Beard.row` in `beards.py` makes a sheet on the jaw that its hem cuts into five to seven broad locks, each of its own length and width; a shorter row lies over it, a lock over each notch. The moustache is two single locks. It starts behind the edge of the hair at the ear, or skin shows between the two from the side.
- **A good beard makes a man young.** Age has to stay visible around it: the wings of a broad nose, bags under the eyes, short lines beside the nose, two faint ones on the forehead (`lines="weathered"`), hair close to the skull and grey at the temples (`h.hue`).
- **The beard decides the outline of the head.** Fullest beside the mouth, it makes a head broad; longest in the middle, it makes it long.
- **Quilting is shape.** Lozenges as large as a hand, `relief.puff` in the surface and `relief.cushions` for the light. A net of painted lines flickers from afar and is flat from near.
- **A deep fold over the thigh lets the leg through.** Keep folds at the sides of a skirt under 1.5 cm; the deep ones belong before and behind.
- **What always lies under something else is left out** (`unseen` in `dorn.py`): the coat under its yoke, the sleeve under the shoulder.
- **Put him beside his old picture before anything else is judged.** Whoever knows him has to know him again.

What Finch, a slim young man with longer hair, taught:

- **Smooth hair to the collar makes a woman of him.** What keeps a young man: a chin cut straight and a clear corner to the jaw, firm level brows, and hair in storeys with ragged ends, a lower layer into the collar, a shorter one over it that turns out, two or three broken locks on top.
- **A wave needs a parting.** Every lock of it starts there (`wave` in `finch.py`), goes up, over the crown and down, and none ends where its neighbour does. The hairline climbs into the parting; a level one looks like the rim of a cap.
- **The front lock passes beside the eye** in the pure profile too, not only from the front.
- **A sash is rolls, not lines.** Three swellings side by side, none level (`rolls` in `finch.py`), take the light calmly; shallow creases pressed into a flat band broke the shade into spots.
- **Pulls across a tight vest look like a drawn moustache.** Leave them out, and keep the ones that run down into the belt.

What Odo, an old man without hair, taught:

- **A bare skull is lower than one with hair on it**, since all of its height shows: `build` in `odo.py` takes a seventh off everything above the brow. Its very top must be closed, and the seam at the back needs the same light on both sides (`pate` in `body.py`).
- **The shade at the nape has no edge.** It deepens down into the neck; a dark field with an upper border looks like a patch sewn on.
- **A short beard** is Dorn's method with half the thickness, close at the cheeks and narrowed below the jaw. The moustache lies on the lip and runs out into the beard, or it stands off like a stick in profile.
- **A hood that lies on the shoulders** hangs in bows before, one below the other, and runs into a point behind (`ROLL` in `odo.py`); its folds go in square to the cloth, not towards the neck.
- **A deep fold at the side of a robe lets the calf through.** Under 1.5 cm there, deep ones before and behind.

What Shade, straight black hair and grey wool, taught:

- **Straight heavy hair is one surface, not locks.** On hair this plain every edge of a lock shows as a step, from above most of all. `Wig.fall` (`herohair.py`) lays it from the crown to a cut hem; between the seams it swells, straight behind it lies closer to the head. The fringe and the strands before the ears stay separate and come out from under it. What lies below for depth starts at ear height, or it comes through the crown.
- **In profile the eye and the cheek stay free.** Side hair that starts at 72 degrees closes like a curtain; at 82 it frames.
- **Two layers of cloth share their folds.** With `FALLS` (`shade.py`) at the same angles and depths in both, neither comes through the other.
- **Cloth over cloth folds less than the gap between them**, and its folds run to where it is tied, not straight down.
- **Bands round an arm** are a step that winds along it (`wound`): each turn rises from under its neighbour and ends in an edge.
- **Black needs a lighter dye than it looks.** With her hair colour a base of 208 shows the grooves; at 196 the hair is one dark shape.

What Ilse, hair combed back to a tie and a picture on her back, taught:

- **Hair combed to one place is one surface too.** `Wig.gathered` (`herohair.py`) takes it from the hairline and the parting to the tie. Every strand needs a place it passes on the way (`PAST` in `ilse.py`): the shortest way from the brow to the nape leads across the face.
- **A tail brought forward is tied on that side**, behind the ear. Tied at the middle of the nape it has to run sideways first, and looks like a handle. Over a steel collar the tie sits high enough that the tail runs out of it and across the edge in sight.
- **A forehead without a fringe looks higher than it is.** Two or three strands that fall into the brow, further on one side, keep the frame.
- **Nothing crosses a picture that is worn.** The strap for the spear comes out from under the collar and runs down beside the heron (`way` in `sling`, `outfits.py`), and no fold runs into it.
- **A steel rim that lies on a shoulder** drops less at the sides than in front, or the mail comes through it.

What Veska, short hair and scales, taught:

- **Short hair takes away what usually says woman.** Then the lips need a colour of their own (`lips` in `faces.py`), the jaw has to narrow, and the armour needs a waist with hips under it.
- **Forty is two thin strokes on each side**: a short light fold beside the mouth, a thread under the eye (`led`). The folds that suit somebody in the street (dark, from the nose down) make a companion sixty.
- **Hair thrown over from a parting** is six locks, the longest first; the last ones end on the brow. A strand of grey lies on top of them, thin, only a little lighter than the rest.
- **A sash wound twice** is one band whose rolls run slanting round the body, with the ink in the grooves.
- **A ledge beside the chin is not in the numbers.** Beside the neck the skin of the jaw used to stay as wide as on the shared head. A head with a narrow jaw says `free=True` (`Planes`, `planes.py`), and the line runs on to one small chin.
- **What is mended with another metal** must be lighter than what it mends: a darker plate looks like a hole in the shade.
- **Nothing round lies under folded cloth.** The strip of hide on the edge of the skirt came through every fold of the sash; where cloth covers an edge, leave the strip out.

### What Orwen, hair like fire, taught

- **A flame is long strands, not spikes.** Each starts flat at the brow, runs back over the head and comes free only in its last sixth (`swept`, with the height given along the way). Ends of different heights that lean a little aside look alive; ends of one height look like a crown.
- The first row hides the hairline, so it starts in front of the rows behind it. A fringe combed level there reads as the edge of a cap.
- **A free forehead needs a shape.** A level hairline with two corners makes a box of the skin. Give it a soft point in the middle, higher beside it, round at the temples, in a few broad points, and lay one or two thin strands over the brow, off the middle.
- The sides go back over the ear and rise at the end. In pure profile nothing crosses the cheek but the edge of the beard, which joins the hair before the ear.
- **A short beard** is a close edge along the jaw with one point on the chin. A moustache drawn round a small mouth hides the smile.
- Who widens a coat looks again at all that lies on it or under it: the belt came through, the pouch sank in, and the strap of the staff ended on the open back. `rim` in `sling` says how high the collar begins that the strap goes in under.

### What Dame Ysolt, long hair over a shoulder, taught

- **Long hair needs a reason to lie where it lies.** Loose hair that parts round a shoulder, half before and half behind, looked glued on. Now all of it goes one way: round the skull to one place low behind the ear (`gathered`), over the shoulder as one bundle, and a band on the breast holds it. The hammer behind her is free as well.
- **Show where it comes from.** A thick level roll that begins under the ear reads as a scarf. The strands on the head run down to one place at the nape, narrow there, and four of them go on through it into the bundle. The bundle is thinnest at that place (a quarter of its breadth), lies flat with its broad side up on the shoulder, and is widest only below the band.
- The bundle waves as a whole, along its middle line; the single locks stray from that only a little. Above the band they lie together, below it each goes its own way.
- **A fringe swept to one side makes a woman older, a row of points makes her a girl.** Broad locks from the parting that overlap in one curve, and one or two thin ones that will not stay in it.
- **Who carries the head high shows the underside of the chin,** and the jaw beside it sinks below it: from the front the chin ends in a wave as broad as the neck. Lift the jaw itself (`rise=2.1` in the head) and let the shaded edge climb on beside the chin (`under_chin(..., ends=(60, 20), lean=0.30, high=0.0265)`), until one curve is left, lowest in the middle. Look at it from the front and close. Such a face also needs narrower cheeks low down and a little more smile than others, or the smile is lost from below.

### What Ser Aldric, short tidy hair and full plate, taught

- **Tidy hair turns into a helmet from the side** when one layer runs from the crown to the neck. Cut it in two steps: a layer close to the neck, over it a longer one whose ends turn out by three more units, and an uneven edge at the neck. If the outline stays round, it is the skull: give the head a flatter `back` of its own.
- **Look at the forehead with the head level** (`fold-arms` holds it so). A head held high makes every forehead slope, and hides whether the forehead itself does. Steep from a small dip at the root of the nose is right.
- **Stern is the inner end of the brows, a little lower and closer, and a lighter upper lid.** A heavy lid on a raised head looks sleepy or smug. Try the brows from the game's camera too: from above they look much steeper than from the front.
- **Under a raised chin, let the shade begin low at the sides** (`lean=0.20, high=0.0130`), or it eats the corners of the jaw and the face looks short. The slim look comes from the head: straight sides from the mouth to a chin narrower than the neck.
- **Large plates need three kinds of break:** laps that slide over each other, a border in a second metal, and one trace of its owner on one side only (a riveted repair, a sign laid in gold). Put the sign where no strap crosses it. Gold work thinner than half a centimetre falls apart into pixels.
- Every strap ends in a rivet or a buckle on the plate it holds, also behind. In the bend of the arm it comes and goes in the folds of the mail: rivet the cup of the elbow to the sleeve instead.

### What Rurik, black hair and a wolf's fur, taught

- **Black hair needs tones that lie close together** (a base of 192 to 214). Lighter ones turn into grey stripes, one single tone into a black lump without a shape. Only the few strands that lift get the light one.
- Hair combed back shows the whole forehead: give its edge few, wide points and one at each temple, or the forehead looks like a rectangle.
- Hair that ends on a strong neck has to be led off the neck early, or the locks sink into it and end in a square cut.
- A beard gathers towards the chin into one blunt end, a little to one side. Points of one length look like a comb.
- A moustache grows from under the nose and lies on the cheek; only the last bit turns up. If it runs into the beard, it makes a ring round the mouth.
- **Fur is clumps with a direction**, here from the breast back over the shoulders, each with two or three drawn hairs. Tufts of one hair's width, strewn over it, stand off the shoulders like straw. Beside the throat the clumps are narrower.
- A strap that ends at the belt ends in nothing: lead it over the hip to the other half. A cord goes round the neck of its button.

### What Brother Tomas, cropped hair and a full beard, taught

- **Three beards must be three outlines:** Dorn's is broad and square down to the collar, Rurik's short and gathered to one end, Tomas's follows the jaw closely and ends in one calm curve. Decide the outline before the locks.
- A moustache may run into the beard if the mouth has room under it: the halves pass well outside its corners, and the lower lip stays free. Let the halves meet under the nose, or they begin like two cut ends.
- **A bob must not close like a cap.** The game looks at the back of the head most of the time, so its outline has to break
  there: two layers, the lower one darker, the upper one ending in separate locks, and two of them turned outwards at the
  jaw. Down there the head faces the floor: a lock given more `off` below a height of about 9 grows longer, not wider.
  Lay the hair behind one ear, so that one profile shows ear, cheek and jaw; what lies flat above that ear needs strands
  of its own, or the scalp shows as a dark band. Inside, beside the neck, the ends are seen from the front: points there too.
  A lock that turns outwards needs two or three shorter ones below it that turn out less, or from the front it hangs beside
  the neck cut loose from the hair. Look at every new head of hair in twelve steps all round.
  Sleek hair keeps one calm surface (`Wig.fall`) and gets its shape from three things: a hem that runs out in broad points
  of different heights (`points`), a parting pressed into the crown (`parting`), and one or two long locks that lie over
  the collar or scarf, where the game sees them. The roots of locks laid on top of the crown read as a cap.
  Gathered hair shows its pull in two ways: sheets of unequal width with real valleys between them (`Wig.gathered`, uneven
  `seams`, `swell` about 1.6, `tight` towards the nape), and a few strands that go on into the bundle. A sheet that begins
  where the parting ends opens from one point and looks like a leaf laid on the head, so its seam belongs on the parting
  itself; the strands begin there too. Take the path of a strand from the surface that `gathered` returns; guessed places
  stand off the head like handles. Loose hairs at the neck: two or three, thin, of different lengths, before bare skin.
- **Cropped hair is cropped behind too:** lift the edge at the neck (the last numbers of `rim`, the `hairline`, `nape`) together, or it hangs like a bob. The upper layer ends at the top of the ear.
- Hair brushed up from the brow starts close to the skin and stands off only at its tips. Too much room at its root rolls it into a quiff. No single pale lock in the middle: it looks like a tooth.
- A bracer round a bare wrist stands open like a bucket. Something soft has to fill it: here quilted linen that turns out at the hand.
- Dents are soft (`relief.dents` at 0.7 to 0.8). Deeper ones look like holes.

### What Corvin, a sharp face and long hair over a collar, taught

- **Thin and old is drawn by the outline, not by more lines.** Cheekbones at the height of the ears, one straight line from there to the smallest chin of all, a high bridge on the nose. The folds stay as few as on anybody.
- **Long hair that is swept back follows the skull before it falls.** Led straight from the crown to the back it stands off like a board. It goes down the back of the head, over the collar in one bend, into the hollow behind it, and then lies on the cape: measure where collar and cape are and lead the joints of its chains a finger's breadth above them. The collar is cut lower behind, so that the hair has a way out.
- **A pointed beard is strands, not a cone.** Each starts at a height of its own, thin at the root and inside the short beard (on bare skin the roots look like claws); most meet in one point, the outer ones end sooner.
- **Grey hair needs a light tone of its own.** The dye alone, in shade, came out nearly black; the white streak then looked like paint on it. The streak is one lock and its neighbour, not a row of them.
- **Where locks part to both sides of the crown, a hole opens behind.** One broad lock lies under the parting, close to the skin, or the outline gets a bump.
- **A boot that comes through a long robe when somebody sits** is a matter of the robe's front joint (`drops`): the nearer it lies to the leg, the further the cloth stands off the shin. Too near, and the forearm on the knee sinks into the cloth. Look at `sit`, `brood` and `ache`. If the hands sink into the lap, set the joint at the belt deeper (`belt`), not the one at the knee.
- **A boot that comes through the back of a long robe when somebody runs:** the raised shin is as thick as it is, so the rear joint lies a hand above the knee, and the cloth goes almost all the way with the shin (0.96).
- **Long hair that goes over a collar and down a cape** needs its chain to rest on the collar (`rest`): hung from the head alone, it stands up like a plume as soon as the head is bowed.
- **The ends of a sash go with the cloth they lie on.** On chains of their own they went through the robe at a run. Their line is laid on the robe's surface, and only a trace of wind is left to them.

### What Mother Anselma, an old face and a fringe, taught

- **An old woman's age is in the shape** (`tender`): hollows below the cheekbones, cheeks that lie low and soft, lips drawn in, so that chin and nose come forward. The lines stay few. The chin stays small.
- **From the front, age is in the eyes and the outline:** smaller eyes, a fold of the upper lid that sinks over the outer corner (`hood`), short lashes, thin grey brows (`ash`), and a soft bend in the outline where the cheek hangs beside the mouth. With smooth cheeks and a girl's eyes she looked forty, whatever her profile said.
- Shade under a cheekbone is a thin slanting stroke, melted a little at its edge. A flat patch looks like a smudge, and one that reaches the outline spills over it.
- Grey hair in warm light needs a cool grey for its colour. A brownish one reads as blonde.
- Brows that fall towards the nose look stern from above, however kind they are from in front. Raise their inner ends (`EYES["motherly"]`) and look from the game's camera.
- **A fringe is thread beside thread** (`fringe` in `anselma.py`): about a centimetre apart, blunt at the end, not quite equally long, every third one darker. Thick ones that taper look like teeth.
- **Look at a skirt at one picture point for each point of the screen, walking.** The outline is widest there, and the dark hull of a lining 6 mm behind the cloth came through the folds of the townswomen's gowns as black patches; at two or three it did not. 24 mm behind, except at both edges, it stays hidden (`skirt` in `folk.py`); behind the deep folds of Corvin's robe it takes 50, and a lining that goes with the bones of the cloth before it (`as_one`).
- **Look at a fringe from playing distance too.** Hundreds of threads leave fewer triangles for the skirt (see the short list above), and an old face with thin pale lashes has no eyes there. Hers are a little larger and darker than they look right from near.
- **A border is sewn on:** two cords, and between them a stem that winds with a leaf in each bend, all as thick as thread really lies.
- A circlet follows the hair, not the skull: measure it at the brow, the temple and the back, and let no lock cross it.
- **Cloth over the arms is weighted for each side by itself.** She leans back on her right hand, and the cape went with that arm until the robe came through; on her left the mace needs the room.

### What Hale, remade, taught

- **Fifty is not seventy:** grey of a middle, neutral tone (`hairColor`), dark brows, a clear corner to the jaw and a broad neck (`flinty`). Nearly white hair and a narrow chin made him as old as Anselma.
- **Standing hair is several ragged rows,** each lock leaning its own way. One row of equal spikes looks like an artichoke, a smooth crown with a rim of tips like a bowl.
- **Steel that has been used shows it in its shape:** laps with a real step, shallow dents, one repair in another metal with a rivet at each corner. Painted streaks of light went.
- **An engraved sign faces forward and is as large as a palm,** its ground a tone darker (`warden`). On top of the shoulder nobody saw it, and thin lines on bright steel are gone at playing distance.
- **Quilting is cushions,** eight across a sleeve with four steps each (`stuffed`, `relief.cushions`), and a border sewn over the ends of its seams. It stands out by 8 mm at most: a thicker skirt swallows the forearm in a run.
- **The upper of two flaps lies a clear step further out** (`flap`, 7 mm or more), or their borders tear through each other. Each is thinner than that step, or its lining comes out under the linen beneath.
- **What never shows is left out** (`unseen` in `mesh.py`): the lining behind a breastplate, under a border, the sleeve in a bracer. That was a fifth of his triangles.
- **A thick bracer can't lie along a hilt.** `LEAN` in `scene/stances.ts` lets a sword tip less under the hand, which then comes to the pommel from outside. That keeps the guard above the belt too. The end of the hilt belongs in the palm, not at the wrist, with the fingers closed over it, and a cuff covers the open end of a bent wrist.

## The people in the street

Six heads (`tools/kit/crowd.py`): `elder`, `granny`, `heavy`, `matron`, `lad`, `lass`. The name goes where a face is named, and brings the head, the ears and the hair with it.

- **Age and sex are in the outline.** From the game's camera a face is a few pixels: a beard, a bun, a moustache, hair on the shoulder, a tail say who it is. White hair on a boy's head stays a boy.
- **A woman ages in her face too**, not in her hair alone: smaller eyes, a fold from the nose past the mouth, a fan at the corners of the eyes, cheeks that sink and lie soft along the jaw (`aged`, `settled` in `faces.py`). The strokes are twice as wide as on a companion, or they are gone from the game's camera.
- **Half the net is enough**: 41 points round a head instead of 65, locks of nine rows, a picture of 512 for the hair. With its hair such a head has 9,500 to 12,200 triangles, where the older ones have 24,000 to 28,000.
- **They fit every town outfit**, for a head changes nothing below the collar. A build of the body must leave what lies above it alone.
- **Eyes for many people have no colour of their own** (`any-…` in `faces.py`): the second light in the eyes of a companion is fixed and shows through another dye.
- **None has the face of a companion.** Three take the shape of a head the player may choose, three have their own.

## The mouth and the nose from the side

- **From nose to chin it is one slant,** in shares of the way from the nose's tip to the chin's lowest point. The upper lip comes forward a little, the line turns in where the mouth is, a soft lower lip stays behind the upper one, and a small chin ends about a quarter of that way behind the nose (`LINES` in `tools/kit/heads.py`).
- **The mouth line starts in the dip between the lips,** dark and thick there and thin at its corner. Drawn on a flat stretch of the outline it hangs in the air, however good it looks from the front.
- **What a mouth needs from the side is a second drawing.** A thin shade on the underside of the upper lip, a small one under the lower, the wing of the nose, and skin over the marks made for the front. It fades in between 37 and 50 degrees, so the front never changes.
- **The far corner of the mouth goes first.** Half turned, it comes out again behind the lip as a loose dot. The skin over it follows the turn from the corner inwards.
- **No outline across the face.** Lips and nose would each draw a jagged piece of it at three quarters. Between nose and chin the outline lies 9 cm back, so it only shows in front of what is behind the head.
- **Paint over skin takes the skin's light:** the same shader settings and the same smoothed normals, or it shows as a patch as soon as the shade reaches it.
- Look at it held still, near, at eight steps from the front to the side and from both sides, calm, worried and with an open mouth.

## A mouth that talks

- **Three mouths are enough:** a small flat one, a wide one, a round one (`TALK` in `tools/kit/faces.py`). `models/speech.ts` shows another one every 0.09 to 0.17 seconds while the words appear, and lets the lips meet now and then. The last word closes them.
- **They lie on a patch of skin over whatever face there is,** so somebody can talk while pleased or worried, and eyes and brows stay. They are in the files for close-ups only: `speaks` in a figure's state.
- **Eyes that wander look rude in a talk.** `attentive` keeps them within a quarter of their way.
- **Hands on a counter:** the palm lies on its edge, the elbow points back, and she leans forward a little, or the arms are too short (`serving` in `scene/stances.ts`).

## Eyes that move, for close-ups

- **The iris is a picture of its own,** 256 pixels wide, laid between the lids by the shader (`models/gaze.ts`). The face's picture keeps what stays: the white, the lashes, where the opening is, the lid's shadow. So the iris slides under the lids and is shaded by them.
- **The lights follow the iris about two thirds of the way.** Left where they are, they end on the white and bite into the iris's rim.
- **Eyes jump, they never glide.** They stay for one to four seconds, go back to the middle often, and half of the longer jumps go with a blink.
- **Paint on skin counts as 3 mm nearer than it is** (`laidOn` in `scene/cel.ts`). Skin and paint do not bend at the same points, and on the nose the skin came through in steps.
- **Two heads, one source.** `tools/kit/build.py <who>` writes both. At the game's distance neither sparkles more than the head before; what the near one adds only shows from near.

## Eyes, moods and hair for everybody

- **Every pair of eyes is its own drawing** (`EYES` with `"deep"` in `tools/kit/faces.py`): the line of the upper lid says who somebody is. Rising outwards is proud or cool, hanging outwards tired or kind, level sworn to something. The upper lid covers a fifth to a quarter of the iris, the lower one touches it, white shows on both sides.
- **Nobody is angry in the same way.** Clenched teeth, lips pressed together, teeth bared on one side, a shout: `EFFORT` gives each person one of the four. The same strip of teeth on every face looks like a stamp.
- **Hair is light on some locks and dark on others, not on each lock.** `Hair.drawn(base, step, lift)`: a base of 180 to 186, 8 less a step and 24 to 30 more for the light locks. Over about 210 a dye turns pale. Black hair takes far less, 194, 6 and 15, or it goes grey; so does very long pale hair, 186, 4 and 16, or it flickers while walking.
- **A few narrow locks over the joins** break the row of broad ones: three or four in a fringe, five behind. Short hair at a shaved side is many thin wisps in the dark tones; wide ones look like leaves.
- **`Hair.front()` is for heads with a fringe.** On an open forehead it makes bangs, and it turns a spiky fringe into a comb.
- **A full beard is two rows of tapering locks** over a ground that follows the jaw's own edge to the throat. A flat strip under the jaw shows from the side. The upper row is light, the lower one dark: mixed, the tones look like tiles. No shine on it.
- **From the side one soft line runs from the hair to the nose,** with no more than a shallow dip at the eyes. Look at every new head in pure
  profile, from both sides, first without hair. The planes on which the eyes lie must turn into the round of the forehead slowly, up into the
  hair (`_shape` in `planes.py`): where they ended just above the brow, the forehead hung over the eyes like a shelf. The front line may come
  forward by half a unit between the bridge of the nose and the forehead, not by two.
- **A fringe has a side too.** A lock at the temple, between the fringe and the hair before the ear, covers the edge of the forehead; it ends
  beside the eye, and leaves it free from the front and from the game's camera.
- **What changes a head must end at the neck.** The profile once pushed the breast forward too, and skin came through three collars (`chest` in `tools/kit/build.py`). Look at every throat from four sides after a change to `heads.py`.
- **Measure flicker, do not guess it:** sixty frames of walking at the game's camera, and count the pixels that jump and come straight back, before and after.

## Gear that is really carried

Everything on a back or a belt needs something that holds it, and has to lie on what is worn, not in it.

- **A bow or a staff on the back** lies in the loops of a strap: `outfits.sling()`, called last. It finds how far back the clothes reach (`behind()`) and leaves two bones, `bow` and `bowfoot`: the game lays the wood along them. `bend=0` is for a staff: the strap then crosses it, or it would hide behind it. A bow gets a stitched leather holder, wider than its wood and as thick as the gap behind it, with two riveted loops at the ends of the grip: anything narrower the wood hides, and the bow floats. It hangs on a bone of its own, `bowrest`, that turns with the bow when somebody sits. A quiver (`rhosyn.quiver`) hangs by two straps that go up over the belt and in behind it: give it the belt's edges (`belt=`), and `out=` for how far it stands off the hip.
- **A shield on the back** hangs from `outfits.guige()`: over the right shoulder, under the left arm, a buckle in front and two rings behind. Call it before what lies over it, a hood or shoulder plates. The strap is the hull of a slanted cut through everything worn so far, so it is tight by itself and never sinks in.
- **Under an arm a strap lies close to the cloth, but whole.** Sunk into it, it shows two open ends as soon as the arm goes up; as thick as elsewhere, it comes through the sleeve when the arm hangs down. Look at both. A strap that ends at a belt takes the belt's weights there (`belt` in `sling`), or it swings loose in a run, and one over the shoulder passes on the neck's side of a shoulder plate.
- **What lies on a skirt moves with it.** A sash or a belt that hangs lower than the waist takes the skirt's own weights at its lower edge (`near` in `veska.py`'s `sash`); held by the hips alone, it lets the scales come through in a run. What is sewn to the belt and carries something on the back goes with the belt at one end and with the chest at the other (`tie` in `rurik.py`).
- **A bow in the hand is turned outwards** (`CANT` in `scene/figure.ts`), so that its string passes the forearm, and comes upright as it is drawn.

## Small things that make a head

- **An open hairline** is one clean edge: `Hair.roots()` draws it with the first lines of the hair, and the locks start 3 to 20 mm behind it, no two alike, with pointed roots. Locks that begin at the edge itself look like a row of teeth.
- **A bald head** needs a soft light on the crown, shade at the nape and a crease or two. Paint them on the head's own skin (`pate` in the person's file): a layer over it is shaded like cloth and shows its edge.
- **A strap of beard** widens along the jaw into the goatee. A thin line with a block under it looks stuck on.

## Heads the player chooses

- **One skull, one net.** The heads (`heroes.py`) differ only below the brow: jaw, cheeks, chin, nose, neck. So every hairstyle fits all of them, and painted eyes made once lie right on each. Look at every combination once, a few in pure profile.
- **A shape has to be told apart at the size of its picture on a phone.** Change the jaw's width and where its corner sits, not small things; two faces that needed a second look were pulled further apart.
- A head says what is looked for, the eyes how it looks: narrow eyes on a soft face are a third person. Each face starts with the eyes that suit it, so nobody has to choose.
- **Lines on dark skin go towards black,** and light goes on the lower lip and the tip of the nose (`lit`), or mouth and nose vanish.
- **Short hair needs a broken edge:** temples that run in, tufts of different length. A smooth line round the head is a cap.
- To add one: a head in `HEADS`, eyes in `CHOSEN` or hair in `WIGS`, its line in `registration.json`, `build.py heroes`, `scripts/choices.mjs`.

## What the player's own figure wears

- **One outfit for everybody** (`tools/kit/starter.py`): it is cut on the man's body, and the women get a narrower one when it is loaded (`slender` in `scene/models/builds.ts`, chosen by `build` in `registration.json`). Less cloth on the upper arm does more for a figure than a narrower waist. Whatever is made next for the player has to look right in both.
- **It has colours nobody in the cast has,** so that the player is found at a glance: undyed wool, faded blue, one warm brown. Put it beside the companions at the game's camera before anything else.
- **What it tells is small:** a hem let down in newer cloth, a darn, a patch on one elbow and one knee, one cuff turned back. No two of them on the same height, none mirrored.
- **Pale cloth takes a weave of 0.008 at most.** More looks like clouds. Folds and seams have to do the work.
- **The loop for the sword is there only with a sword** (`frog`): empty, it hangs round the wrist.
- **The strap for the back is a part of its own** (`STRAPS` in `outfits.py`, `STRAPPED` in `models/kit.ts`): shown with a shield, a bow or a long weapon only. Each new set needs `STRAP` and `under_strap`.
- **Every set of armour is a file of its own** (`SETS` in `outfits.py`): `build.py clothes leather:rare` makes one, and nothing else changes. The sheath and what lies on the back take their places from the file that is worn (`belt`, `bow`, `bowfoot`).
- **Leather is few large pieces, each with a pale rubbed edge** (`hide.py`): breast, yoke, caps, four plates. The edges carry it at playing distance; the seams and scratches are for close by. Brown on brown goes dark in the dungeon: paint it a step lighter than it looks right on the sheet, and let a colour show between the pieces.
- **The robe is the smock grown long** (`gown.py`): undyed wool with blue edges and a short blue cape, for mage and healer alike. In purple it was a fine robe, and Quill's: only the row beside the companions showed it. Three sets are told apart by their outline (to the thigh, broad at the shoulder, to the shin with a cape), and belong together by their colours.
- **Plain plate is mail first** (`mail.py`), for chain and plate share a model: dark rings over the blue wool, a row of brass at each hem, and only a breast plate, two caps that don't match, knee cups and bracers. No back plate: the crossed straps say what holds the front one, and nobody else has them. Metal goes nearly black from the game's camera, so it is painted a step lighter than steel looks right on the sheet.
- **A fine set is another garment, not the plain one in a new colour** (`hunt.py`, the leather): a coat to the knee over the shirt, long leaves of hide over the coat, bands cut in waves at the waist, and one silver line along every edge. Compare it from behind with long hair and from the height of the game: there only what is below the belt counts, so the leaves there are the lightest, the boots the darkest, and the coat ends in two tails.
- **A robe for him and her is laid out for him** (`vesper.py`): straight from a belt that hardly draws in, for the women's cut (`slender`) narrows the waist by itself. With a bell for a skirt it was a gown on him. Straight has a limit: with less than about 12 cm of flare to the metre before, the knees of somebody sitting cross-legged come through.
- **Pale cloth in a neckline looks like skin,** most of all from the height of the game. A cooler white, a crossed edge with its shade and a lace say that it is a shirt.
- **Sewn branches need the shade they throw** (`vesper.branch`): height alone still looked printed. A soft shadow down and to one side, and a rib in each leaf, lift them off the cloth.
- **Plates get richer through their shape** (`laurel.py`): one shape, the leaf, comes back at the waist, on the shoulders, over the knees and down the shins, each with a rib, veins and a silver edge. Two steels keep the plates apart from each other, and the blued one keeps the player's colour where steel covers the cloth.
- **Ridges on a breastplate break the line between light and shade into scraps.** Keep them for the back and the sides; in front cut lines do.
- **A coat that somebody sits on lies in the floor where its folds go inwards.** The rear joint of `drops` close to the body lifts it, and flatter folds near the hem do the rest. A coat that ends just past the knee also falls over it when somebody sits cross-legged; a shorter one sticks out as a board.
- **These sets aren't dyed,** so nobody whose clothes have to show a guild's colours can wear them: they have the tunic of `folk.py` (`town:tunic`), a leather jerkin or a guard's plate (`town:jerkin`, `town:guard`, `guild.py`).
- **What a guild hands out is the opposite of the player's:** new, in pairs that match, bound in one colour along every edge, and the leather itself is dyed. Brown leather with a dyed scarf still looked like the player.
- **Steel beside a dyed coat is a warm grey** (`STEEL` in `guild.py`), and listed in `METALS`: a bluish one turned as blue as the coat in the city's shade.
- **Something has to show from behind too:** the ends of a scarf hang down the back, for the camera sees backs as often as faces.
- **What lies under mail or plate always is left out** (`unseen`, then the points without a face): that made the heaviest set lighter than the leather.
- **Several skirts in one file**, and skirts that may meet hair with a chain, need `drops(..., shared=True)`, or the lap takes another outfit's joint at the belt, and whoever sits shows the lining or a knee.
- **Caps on the shoulder follow the arm** by 60 to 75 hundredths. At 35 they stand out like wings as soon as the arms hang.
- **The stance** is `ready`: one hand at the belt, the other on the hilt, or hanging when there is none. Two hands at the buckle look like a stomach ache.
- **A chin that looks broad is mostly its line.** `under_chin` with a fine line that ends early did as much for the eight heads as narrower jaws.

## Clothes of ordinary people

What breaks a plain surface, and still tells a story, in this order: folds pressed in (`relief.creased`), a seam that is sewn (`stitches`), a hem or edge in a second stuff (`relief.strapped`), one patch or one darn (`relief.mended`, `relief.darned`), and one thing only this person would have on them: candle wax, herbs in a pocket, holes from sparks. One of each is enough. The widths of `stitches` and `relief.darned` are shares of the picture's width, not pixels.

- **The plainest person needs a shape, not a pattern.** Shade got a mantle of two layers over one shoulder, in the same greys.
- **Paint on a shield is old paint.** The bright second colour of a person shouts there like a warning; `paint` in `scene/models/soldier.ts` gives a duller one.

## Stances, folds, and drawing a weapon

- A stance is data: `"stance"` beside `"who"` in `presets.json` and `companions.json`, one of the names in `scene/stances.ts`. Nobody in a ready-made party shares one (`test/stances.test.ts`). It sets the resting pose, the arm that carries the torch, and the walking hands. Clothes that stand out need an entry in `ROUND`, or the hands sink into them.
- Deep folds start at the belt, few and uneven, and the hem follows them (`tools/kit/pleats.py`). Long skirts need `soft=0.11` in `drops`, or they crumple when the knee lifts. Cloth that lies over a hanging arm is weighted with `cloth_over`, not to the arm itself.
- Side locks end in a few long points (`points(least=, long=)`); many small tips flicker and look torn.
- Drawing and putting away (`scene/reach.ts`): the hand reaches the weapon, only then does the weapon change its place, and what is left of the way it glides. A hilt over the shoulder is reached with a raised elbow, a shield or bow behind the side. A blow that begins meanwhile puts the weapon in the hand in the same frame.

## Blows with the whole body

- A blow is three drawings, not a swing of the arm (`scene/blows.ts`): drawn back, on the target, carried through. Each says where the hips and the shoulders turn, where the hand is and where the weapon points; the arms and legs are worked out from that. It has to read in three stills without the white streak.
- The weight goes back, then in. The front foot steps, the back foot stays and only its heel comes up. The hips turn first, the shoulders a little later, the weapon last. What makes it heavy is how low the body sinks and how far it leans, not how fast it is.
- The rules own the place and the moment. The step is only drawn: when the blow is over the figure stands over its own place again, and a foot on the floor never slides, also when the rules push the figure along (`test/blows.test.ts`).
- The next cut of a chain comes back from the side where the last one ended. A monster always draws back in the same way, the heaviest straight up over its head: players dodge by it.
- The white streak (`scene/trails.ts`) is laid along the way the blade really took. It is at its full width only where the blow lands, so check its reach against the move's when a weapon or a blow changes.
- **On the move a body has weight** (`carryWeight` in `pose.ts`): it leans into setting off and into corners, sits back against a stop with bent knees, one hip sinks over the lifted foot and the shoulders answer. Arms swing against the legs, bent double at a run. In a fight all of it is smaller, so that eyes and weapon stay on the enemy.
- **A blade held in one hand is swept back at a full run** and comes forward again to strike, to stop or to back off (`trail`, `armedRun`). Everything else that is held sways with the steps.
- **A dodge is a leap, not a crouch** (`leapAside` in `blows.ts`): the whole body lies low towards where it goes (`drift`), one foot pushes off, the foot on that side lands first and the knees catch the weight.
- **A spell is not a blow** (`cast` and `bless` in `blows.ts`): one at an enemy is gathered beside the shoulder and sent out at arm's length, standing upright; one for a friend is gathered before the chest with the head bowed, then lifted up high. So one sees from afar whom it is for. A shield moves aside, so that the casting hand is seen. `fight/bearing.ts` chooses by what the move is in the data; plain attacks with a wand or a staff stay blows.
- **A healing draught is drunk** (gesture `drink`, trinket `flask`): with the left hand, so that the right keeps its torch, and the head goes back while the flask is tipped (`tipped`). Handed over in "Party and pack", it's drunk once the pack is closed. A fight cuts it short.
- Whoever is struck gives way with the whole body: the hips go first, the foot on that side steps after them, the arms are late (`reelWith`). Not while they draw back for a blow of their own, which others have to see coming.
- Nobody falls like a plank. The knees give first (`giveWay`), then the back goes down. People lie across the view: with the feet to the camera the player looks up a robe and sees no face (`backAcross`).
- An archer stands side on, the weight on the back leg until the arrow leaves. A war cry is a breath drawn in, then the chest out and both arms wide.
- Whoever lies down lies on the floor, whatever they wear: `scene/settle.ts` measures the skin, lets the back down until it touches, then the head, the arms and the legs, a moment later. A pose alone left everybody a hand or two in the air, which only a view from the side at floor height shows: look at every lying pose from there. Skirts sink onto the legs as far as they stand off them.
- Magic struck with the weapon (Smite) is drawn back like a blow and lands like a bolt of its kind, small, on each of those it hits.
