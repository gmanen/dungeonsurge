# 6.4 Economy

- **Companion shops:** under D13 these become workshops: companions in town take crafting orders from customers. Workshops can be upgraded (more order slots, more customers).
- **Global market (async):** under D13 players don't trade items; they buy crafting services from other players' companions, supplying their own materials and paying a gold fee.
- **Dynamics:** supply and demand driven by player activity, niche specialisation (a player known for potions), economic events (market surges, shortages).

[CONFLICT] 8.3.0.6 and 8.4.0.3 say only crafted items reach the global market; 8.4.0.4 says looted items can also be sold there. Reading: loot can be sold in your own shops or to the town, but only crafted items go on the global market.

[DECIDED D13, first direction] Loot versus crafting, and what the economy trades:

- **Gear drops as loot,** mostly common (white) pieces, rarely higher rarities, so finding a big legendary sword stays a real thrill.
- **Looted gear can be equipped or disassembled into materials, but not sold.** This keeps crafting relevant even when loot is good.
- **What players sell is their craftsmen's time.** A player brings their own materials and orders an item from another player's craftsman (async). The buyer pays a gold fee to the crafting player, minus a tax that removes gold from the economy (a gold sink).
- An idea kept for later: crafting could be needed to "reveal" a looted item's full potential, which would tie loot and crafting together even more.

What this changes:

- The global market becomes a market of crafting services, not items.
- Companion shops become workshops that take orders.
- [GAP] In single-player, who places orders (townsfolk commissions?) and what sets the fee? Can crafted items or materials be traded between players? Are cartography maps an exception that can be sold (6.6)?

[GAP] In the single-player version (D1), who are the shop customers and what sets prices? A simulated town demand model is needed.

Direction (Guillaume): in single-player there are no customers to simulate. Unwanted gear is disassembled for materials, and gold comes from crafting **sell-only items** (trade goods) that sell to the "bank", turning materials into gold. The bank's prices are set in data, which makes it the main, easily tuned gold faucet. [GAP] Does the bank stay in async mode alongside player workshops?

Direction: the bank stays in async mode too. Its fixed prices act as a base price for materials, a floor that player-to-player workshop fees are measured against.

**Quartermasters** (Guillaume, 28 Dec 2026): each guild's quartermaster can be talked to and has things for sale to the player that belong to the guild, for example what maps are made of at the adventurers' guild.

*As built, to confirm:* money is called gold and the player starts with 30. Guilds sell plain common gear, supplies and materials at fixed prices, and buy only the materials of their own craft, for less than they sell them. Looted gear is not bought (D13). All of it is data (`guilds.json`).

[GAP] Gold sinks are not described (repairs, supplies, map crafting, shop upgrades are candidates). An economy with only faucets inflates quickly, especially a shared one.

Direction (Guillaume): **every craftsman job costs gold,** including your own companions' work and repairs. This is the main gold sink, next to the tax on player-to-player orders (D13). Repairs imply that gear has durability. [GAP] How fast does gear wear, and what happens at zero durability (broken until repaired, or destroyed)?
