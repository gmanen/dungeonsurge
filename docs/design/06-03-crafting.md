# 6.3 Crafting

- **Who crafts:** companions, each with one profession. Examples: Blacksmith (weapons, armour), Alchemist (potions, elixirs), Tailor (clothing, light armour), Jeweler (accessories, enchanted items). Cartography is the main character's craft, see 6.6.
- **Order queue:** the player assigns and prioritises orders for companions staying in town. Orders advance while the party is in the dungeon.
- **Materials:** found in the dungeon. Tier rises with depth (copper near the surface, mithril deepest). Each biome yields its own resource types (ores in caves, herbs in forests).
- **Material-driven attributes:** material tier sets base quality; specific materials grant specific bonuses (copper sword favours dexterity, iron favours strength); mixing materials creates hybrid items with several bonuses. 6.8 proposes that materials also add combat effects, not only stats.
- **Profession progression:** crafting gives profession XP; levels unlock recipes and efficiency; professions can further specialise (a Blacksmith focusing on swords or on armour).

**Rarity in crafting (D12):** materials have a rarity too, and an item's rarity (and so its number of affixes) is capped by the rarity of the materials used. A natural fit with material-driven attributes: the materials could also decide which affixes the item gets (open, see 6.1).

[DECIDED D4] The main character does not take a crafting profession; their craft is cartography (6.6). Companions handle all other professions.

[DECIDED D3] Orders advance per completed run. Each run produces an amount of **elapsed time** (for example in days) that depends on its length and depth, and each order takes a number of days. A short surface run advances orders a little; a long deep run advances them a lot. This also makes "quick run to let the forge finish" a real choice. [GAP] Exact formula and order lengths.

[GAP] Recipe discovery, crafting failure or quality variance are undefined.

**As built for now (30 December 2026).** Guillaume asked for something simple first, to try out more weapons than the sword: materials make an item, lower-level gear only, no complex system. The full design above waits.

- Each crafting guild makes the things of its craft from the player's materials, at once and for no money: weapons, a shield and armour at the smiths' great anvil, bows and leather at the great hide, robes at the great spool, staves at the great stone. The same page opens from the guild's quartermaster.
- Every weapon type of the Adventurer and of the first jobs can be made, as plain gear without affixes. A new adventurer can pay for a bow or a fire staff with what they start with.
- What is missing can be bought on the spot, for what the guilds ask.
- Recipes are data (`recipes.json`). Taken apart, a thing never gives more than it took to make.

*To confirm:* that guilds make things (so D4 and D27 hold: neither the player nor a companion crafts here) rather than the player; no fee, although "every craftsman job costs gold" (6.4); orders to companions, uncommon gear with essences, and what an alchemist brews come later.

**Link with cartography:** map-making consumes inputs that other professions can supply (for example parchment from a Tailor, inks from an Alchemist), so the crafting web includes the main character's craft.
